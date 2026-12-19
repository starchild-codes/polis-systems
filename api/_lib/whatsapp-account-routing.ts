import { getWhatsAppInboundAt } from "./whatsapp-inbound-window.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadActiveWhatsAppServerConfig, loadWhatsAppServerConfig, whatsappCutoverAt } from "./supabase-webhook-store.js";
import { TwilioReviewNotificationSender } from "./supabase-review-notification-store.js";

/** Select the account that owned the submitted work. Never fall back on lookup errors. */
export async function resolveWhatsAppReviewDelivery(db: SupabaseClient, notificationId: string, organizationId: string, phone?: string) {
  const active = loadActiveWhatsAppServerConfig();
  const cutoff = whatsappCutoverAt();
  if (cutoff == null) return {
    sender: new TwilioReviewNotificationSender(active),
    approvedContentSid: active.twilioReviewApprovedContentSid,
    rejectedContentSid: active.twilioReviewRejectedContentSid,
  };
  const { data: notification, error: notificationError } = await db.from("whatsapp_review_notifications")
    .select("submission_id, collector_id").eq("id", notificationId).eq("organization_id", organizationId).single();
  if (notificationError || !notification) throw new Error("account_route_unavailable");
  const { data: submission, error: submissionError } = await db.from("submissions")
    .select("submitted_at").eq("id", notification.submission_id).eq("organization_id", organizationId).single();
  const submitted = Date.parse(submission?.submitted_at || "");
  if (submissionError || !Number.isFinite(submitted)) throw new Error("account_route_unavailable");
  const legacy = submitted < cutoff;
  const config = legacy ? loadWhatsAppServerConfig() : active;
  if (!legacy) {
    if (!phone) throw new Error("account_route_unavailable");
    return {
      sender: new TwilioReviewNotificationSender(config),
      approvedContentSid: config.twilioReviewApprovedContentSid,
      rejectedContentSid: config.twilioReviewRejectedContentSid,
      lastInteractionAt: await getWhatsAppInboundAt(config, phone, cutoff),
    };
  }
  let query = db.from("whatsapp_webhook_events").select("created_at")
    .eq("organization_id", organizationId).eq("collector_id", notification.collector_id).eq("event_type", "inbound");
  const boundary = new Date(cutoff).toISOString();
  query = legacy ? query.lt("created_at", boundary) : query.gte("created_at", boundary);
  const { data: inbound, error: inboundError } = await query.order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (inboundError) throw new Error("account_route_unavailable");
  return {
    sender: new TwilioReviewNotificationSender(config),
    approvedContentSid: config.twilioReviewApprovedContentSid,
    rejectedContentSid: config.twilioReviewRejectedContentSid,
    lastInteractionAt: (inbound?.created_at as string | undefined) || null,
  };
}
