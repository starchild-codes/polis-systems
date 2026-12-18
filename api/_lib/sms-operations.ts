import type { SupabaseClient } from "@supabase/supabase-js";
import twilio from "twilio";
import { canUseSms, type SmsConfig } from "./sms-config.js";
import { SupabaseTaskAssignmentStore } from "./supabase-task-assignment-store.js";
import type { AssignmentRequest, AssignmentResponse } from "./task-assignment.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export interface SmsOperationsStore {
  authorize(token: string, adminOnly: boolean): Promise<{ actorId: string; organizationId: string } | null>;
  rpc(name: string, input: Record<string, unknown>): Promise<any>;
}
export class SupabaseSmsOperationsStore implements SmsOperationsStore {
  constructor(private readonly db: SupabaseClient) {}
  async authorize(token: string, adminOnly: boolean) {
    const identity = new SupabaseTaskAssignmentStore(this.db);
    const user = await identity.authenticate(token);
    if (!user) return null;
    const profile = await identity.getProfile(user.id);
    if (!profile?.activeOrganizationId) return null;
    const membership = await identity.getMembership(user.id, profile.activeOrganizationId);
    if (!membership?.isActive || !["admin", ...(adminOnly ? [] : ["operator"])].includes(membership.role)) return null;
    return { actorId: user.id, organizationId: profile.activeOrganizationId };
  }
  async rpc(name: string, input: Record<string, unknown>) {
    const { data, error } = await this.db.rpc(name, input);
    if (error) throw new Error("sms_database_transition_failed");
    return data;
  }
}
export interface SmsSender { send(to: string, body: string): Promise<string> }
export function createSmsSender(config: SmsConfig, baseUrl: string): SmsSender {
  const origin = new URL(baseUrl);
  if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw new Error("invalid_sms_callback_origin");
  const client = twilio(config.accountSid, config.authToken);
  return {
    async send(to, body) {
      if (!canUseSms(config, to)) throw new Error("sms_disabled");
      const message = await client.messages.create({ to, from: config.from, body,
        statusCallback: `${origin.origin}/api/twilio/message-status?channel=sms` });
      return message.sid;
    },
  };
}
function json(status: number, payload: unknown): AssignmentResponse {
  return { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(payload) };
}

export async function handleSmsOperation(request: AssignmentRequest, kind: "assignment" | "review" | "retry", deps: {
  config: SmsConfig; store: SmsOperationsStore; sender: SmsSender;
}): Promise<AssignmentResponse> {
  if (request.method !== "POST") return { ...json(405, { error: "Method Not Allowed" }), headers: { Allow: "POST" } };
  const authKey = Object.keys(request.headers).find(k => k.toLowerCase() === "authorization");
  const authorization = authKey && request.headers[authKey];
  const token = typeof authorization === "string" ? authorization.match(/^Bearer\s+(\S+)$/i)?.[1] : null;
  if (!token) return json(401, { error: "Authentication required." });
  const body = request.body as Record<string, unknown> | null;
  const id = body?.[kind === "assignment" ? "taskId" : kind === "review" ? "submissionId" : "notificationId"];
  if (typeof id !== "string" || !UUID.test(id)) return json(400, { error: "A valid record is required." });
  const decision = body?.decision;
  const reason = typeof body?.rejectionReason === "string" ? body.rejectionReason.trim() : null;
  if (kind === "review" && (!["approved", "rejected"].includes(String(decision)) || (decision === "rejected" && (!reason || reason.length > 500)))) {
    return json(400, { error: "A valid decision and rejection reason (up to 500 characters) are required." });
  }
  let prepared: { id: string; kind: "assignment" | "notification" } | null = null;
  let sendAttempted = false;
  let reviewSaved = false;
  let notificationId: string | null = kind === "retry" ? id : null;
  const outcome = (status: string, message: string, retryable = false) => json(200, {
    reviewSaved, decision,
    notification: { notificationId, status, message, retryable, channel: "sms" },
  });
  try {
    const actor = await deps.store.authorize(token, kind !== "assignment");
    if (!actor) return json(403, { error: "Active organization access is required; SMS reviews require an admin." });
    const actorArgs = { p_actor_id: actor.actorId, p_organization_id: actor.organizationId };
    if (kind === "review") {
      const reviewed = await deps.store.rpc("review_sms_submission", { ...actorArgs, p_submission_id: id, p_decision: decision, p_reason: reason });
      notificationId = reviewed.notification_id;
      reviewSaved = true;
    }
    if (kind === "assignment" && (deps.config.mode === "disabled" || (deps.config.productionDeployment && deps.config.mode === "trial")
      || (deps.config.mode === "production" && !deps.config.registrationApproved))) {
      return json(503, { error: "SMS sending is disabled until sender registration and consent requirements are satisfied." });
    }
    const row = await deps.store.rpc(kind === "assignment" ? "prepare_sms_assignment" : "claim_sms_notification", {
      ...actorArgs, ...(kind === "assignment" ? { p_task_id: id, p_account_sid: deps.config.accountSid } : { p_notification_id: notificationId }),
    });
    if (kind === "retry") reviewSaved = true;
    if (row.result === "busy" && kind !== "assignment") return outcome("sending", "Review saved. SMS is already processing or has reached its retry limit.");
    if (row.result === "already_sent") return kind === "assignment" ? json(200, { sent: false, duplicate: true }) : outcome("sent", "Review saved; SMS was already accepted by Twilio.");
    if (row.result !== "prepared") return kind === "assignment" ? json(409, { error: "SMS unavailable: confirm collector consent, task assignment, and no active messaging workflow." }) : outcome("failed", "Review saved. SMS could not be sent; verify consent and delivery configuration.", true);
    prepared = { id: row.id, kind: kind === "assignment" ? "assignment" : "notification" };
    if (!canUseSms(deps.config, row.phone) || row.account_sid !== deps.config.accountSid) throw new Error("sms_disabled");
    const message = kind === "assignment"
      ? `Polis Systems: ${String(row.title).slice(0, 160)}\nLocation: ${String(row.address || "Contact your administrator").slice(0, 200)}\nReply ACCEPT or DECLINE. Text-only reporting; no photos. Reply STOP to opt out, HELP for help.`
      : `Polis Systems: ${String(row.title).slice(0, 160)} — ${row.decision === "approved" ? "approved" : "rejected"}.${row.decision === "rejected" ? ` Reason: ${row.reason}` : ""}\nText-only submission; no photo verification. Contact your administrator for next steps. Reply STOP to opt out.`;
    sendAttempted = true;
    const sid = await deps.sender.send(row.phone, message);
    if (!/^SM[0-9a-f]{32}$/i.test(sid)) throw new Error("sms_send_failed");
    await deps.store.rpc("finish_sms_send", { p_id: prepared.id, p_kind: prepared.kind, p_message_sid: sid, p_failed: false });
    return kind === "assignment" ? json(200, { sent: true, duplicate: false, message: "SMS accepted by Twilio; delivery is pending." }) : outcome("sent", "Review saved. SMS accepted by Twilio; delivery is pending.");
  } catch {
    if (prepared && !sendAttempted) {
      try { await deps.store.rpc("finish_sms_send", { p_id: prepared.id, p_kind: prepared.kind, p_message_sid: null, p_failed: true }); } catch { /* leave sending locked; never blindly retry */ }
    }
    if (reviewSaved) return outcome(sendAttempted ? "sending" : "failed", sendAttempted
      ? "Review saved. SMS send outcome is uncertain. Do not resend."
      : "Review saved, but SMS was not sent. Check sender eligibility and collector consent.", !sendAttempted);
    return json(sendAttempted ? 409 : 503, { error: sendAttempted
      ? "SMS send outcome is uncertain. Do not resend; contact your administrator."
      : "SMS could not be sent. Verify task access, consent, sender configuration, and service availability." });
  }
}
