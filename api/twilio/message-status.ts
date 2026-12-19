import type { IncomingHttpHeaders } from "node:http";
import { parseFormBody } from "../_lib/whatsapp-webhook.js";
import { handleMessageStatus } from "../_lib/message-status.js";
import { loadSmsConfig, smsDatabase } from "../_lib/sms-config.js";
import { whatsappConfigForAccount, createWebhookSupabaseClient } from "../_lib/supabase-webhook-store.js";
interface Request { method?: string; url?: string; headers: IncomingHttpHeaders; body?: unknown }
interface Response { status(code: number): this; setHeader(name: string, value: string): this; send(body: string): this }
export default async function handler(request: Request, response: Response) {
  if (request.method !== "POST") { response.status(405).setHeader("Allow", "POST").send("Method Not Allowed"); return; }
  if (!request.headers["x-twilio-signature"]) { response.status(403).send("Forbidden"); return; }
  try {
    const channel = new URL(request.url || "", "https://www.poliss.app").searchParams.get("channel");
    if (channel !== "sms" && channel !== "whatsapp") { response.status(400).send("Invalid channel"); return; }
    const sms = channel === "sms" ? loadSmsConfig() : null;
    const wa = channel === "whatsapp" ? whatsappConfigForAccount(parseFormBody(request.body)?.AccountSid) : null;
    if (channel === "whatsapp" && !wa) { response.status(403).send("Forbidden"); return; }
    const db = sms ? smsDatabase(sms) : createWebhookSupabaseClient(wa!);
    const result = await handleMessageStatus({ method: request.method, url: request.url, headers: request.headers, body: request.body }, {
      channel, accountSid: sms?.accountSid || wa!.twilioAccountSid,
      authToken: sms?.authToken || wa!.twilioAuthToken, from: sms?.from || wa!.twilioWhatsAppFrom,
    }, async event => {
      const { error } = await db.rpc("record_messaging_delivery", { p_channel: event.channel, p_account_sid: event.accountSid,
        p_message_sid: event.messageSid, p_status: event.status, p_error_code: event.errorCode });
      if (error) throw new Error("delivery_receipt_failed");
    });
    for (const [key, value] of Object.entries(result.headers)) response.setHeader(key, value);
    response.status(result.status).send(result.body);
  } catch { response.status(503).send("Unavailable"); }
}
