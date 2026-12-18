import { signedTwilioForm } from "./sms-webhook.js";
import type { WebhookRequest, WebhookResponse } from "./whatsapp-webhook.js";

export const DELIVERY_STATUSES = new Set(["accepted", "scheduled", "queued", "sending", "sent", "delivered", "undelivered", "failed", "read", "canceled"]);

/** Append deduplicated receipts, not last-write-wins status: callbacks can arrive out of order. */
export async function handleMessageStatus(request: WebhookRequest, config: {
  channel: "sms" | "whatsapp"; accountSid: string; authToken: string; from: string;
}, record: (event: { channel: string; accountSid: string; messageSid: string; status: string; errorCode: string | null }) => Promise<void>): Promise<WebhookResponse> {
  const headers = { "Content-Type": "text/plain", "Cache-Control": "no-store" };
  if (request.method !== "POST") return { status: 405, headers: { ...headers, Allow: "POST" }, body: "Method Not Allowed" };
  const p = signedTwilioForm(request, config.accountSid, config.authToken);
  if (!p || (p.From && p.From !== config.from) || (p.To && (p.To.startsWith("whatsapp:") !== (config.channel === "whatsapp")))) {
    return { status: 403, headers, body: "Forbidden" };
  }
  if (!/^SM[0-9a-f]{32}$/i.test(p.MessageSid || "") || !DELIVERY_STATUSES.has(p.MessageStatus)
      || (p.ErrorCode && !/^\d{3,6}$/.test(p.ErrorCode))) return { status: 400, headers, body: "Invalid callback" };
  try {
    await record({ channel: config.channel, accountSid: p.AccountSid, messageSid: p.MessageSid, status: p.MessageStatus, errorCode: p.ErrorCode || null });
    return { status: 204, headers, body: "" };
  } catch { return { status: 503, headers, body: "Unavailable" }; }
}
