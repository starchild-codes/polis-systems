import twilio from "twilio";
import { parseFormBody, reconstructPublicWebhookUrl, type WebhookRequest, type WebhookResponse } from "./whatsapp-webhook.js";
import { createMessagingTwiml } from "./twiml.js";
import { canUseSms, type SmsConfig } from "./sms-config.js";

export const SMS_RESPONSES: Record<string, string> = {
  start: "Polis Systems SMS enabled. Task assignments and review updates; frequency varies. Msg & data rates may apply. Reply STOP to opt out or HELP for help.",
  help: "Polis Systems cleanup tasks: ACCEPT or DECLINE an assignment, then send waste type, quantity and notes or SKIP. No photos. Contact your organization administrator for support. Reply STOP to opt out.",
  acceptance: "Polis Systems: reply ACCEPT or DECLINE for your assigned task.",
  declined: "Task declined. Your organization has been informed.",
  waste_type: "Task accepted. When your cleanup is complete, reply with the waste type. SMS does not collect photo evidence.",
  waste_quantity: "Waste type saved. Reply with quantity and units, for example 3 bags or 12 kg.",
  notes: "Quantity saved. Reply with notes, or SKIP. Your text-only submission will go to admin Review.",
  submitted: "Text-only submission received for admin Review. This is not photo-verified evidence. We will send your review outcome by SMS.",
  unavailable: "No available SMS task. Contact your organization administrator.",
  media: "SMS submissions do not accept photos. Please reply with text only.",
  invalid: "That reply is not valid for this step. Reply HELP for instructions.",
};

export interface SmsInboundStore {
  process(input: { messageSid: string; accountSid: string; phone: string; body: string; optOut: string; hasMedia: boolean; enabled: boolean }): Promise<string>;
}

export function signedTwilioForm(request: WebhookRequest, accountSid: string, token: string): Record<string, string> | null {
  const signatureKey = Object.keys(request.headers).find(x => x.toLowerCase() === "x-twilio-signature");
  const signature = signatureKey ? request.headers[signatureKey] : null;
  const contentKey = Object.keys(request.headers).find(x => x.toLowerCase() === "content-type");
  const contentType = contentKey ? request.headers[contentKey] : null;
  const params = parseFormBody(request.body);
  const url = reconstructPublicWebhookUrl(request);
  if (typeof signature !== "string" || typeof contentType !== "string"
      || !contentType.toLowerCase().startsWith("application/x-www-form-urlencoded")
      || !params || !url || !url.startsWith("https://") || params.AccountSid !== accountSid) return null;
  try { return twilio.validateRequest(token, signature, url, params) ? params : null; }
  catch { return null; }
}

export async function handleSmsWebhook(request: WebhookRequest, config: SmsConfig, store: SmsInboundStore): Promise<WebhookResponse> {
  const headers = { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-store" };
  if (request.method !== "POST") return { status: 405, headers: { ...headers, Allow: "POST" }, body: "Method Not Allowed" };
  const p = signedTwilioForm(request, config.accountSid, config.authToken);
  if (!p || p.To !== config.from || !/^\+1\d{10}$/.test(p.From || "")) return { status: 403, headers, body: "Forbidden" };
  if (!/^SM[0-9a-f]{32}$/i.test(p.MessageSid || "") || (p.Body || "").length > 1600
      || !/^\d{1,2}$/.test(p.NumMedia || "0")) return { status: 400, headers, body: "Invalid request" };
  const command = (p.Body || "").trim().toUpperCase();
  const optOut = p.OptOutType || (new Set(["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "REVOKE", "OPTOUT"]).has(command)
    ? "STOP" : ["START", "UNSTOP", "YES"].includes(command) ? "START" : ["HELP", "INFO"].includes(command) ? "HELP" : "");
  if (optOut && !["STOP", "START", "HELP"].includes(optOut)) return { status: 400, headers, body: "Invalid request" };
  try {
    const code = await store.process({ messageSid: p.MessageSid, accountSid: p.AccountSid, phone: p.From,
      body: p.Body || "", optOut, hasMedia: Number(p.NumMedia || "0") > 0 || Boolean(p.MediaUrl0), enabled: canUseSms(config, p.From) });
    // Twilio has already answered Advanced Opt-Out; never send another reply.
    // STOP and disabled/ambiguous/duplicate requests also produce no outbound SMS.
    const message = !canUseSms(config, p.From) || p.OptOutType || optOut === "STOP" ? undefined : SMS_RESPONSES[code];
    return { status: 200, headers, body: message ? createMessagingTwiml(message) : "<Response/>" };
  } catch {
    return { status: 503, headers, body: "<Response/>" }; // retry transaction; no success before commit
  }
}
