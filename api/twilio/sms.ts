import type { IncomingHttpHeaders } from "node:http";
import { loadSmsConfig, smsDatabase } from "../_lib/sms-config.js";
import { handleSmsWebhook } from "../_lib/sms-webhook.js";

interface Request { method?: string; url?: string; headers: IncomingHttpHeaders; body?: unknown }
interface Response { status(code: number): this; setHeader(name: string, value: string): this; send(body: string): this }

export default async function handler(request: Request, response: Response) {
  if (request.method !== "POST") { response.status(405).setHeader("Allow", "POST").send("Method Not Allowed"); return; }
  if (!request.headers["x-twilio-signature"]) { response.status(403).send("Forbidden"); return; }
  try {
    const config = loadSmsConfig();
    const database = smsDatabase(config);
    const result = await handleSmsWebhook({ method: request.method, url: request.url, headers: request.headers, body: request.body }, config, {
      async process(input) {
        const { data, error } = await database.rpc("process_sms_inbound", {
          p_message_sid: input.messageSid, p_account_sid: input.accountSid, p_phone: input.phone,
          p_body: input.body, p_opt_out: input.optOut, p_has_media: input.hasMedia, p_enabled: input.enabled,
        });
        if (error || typeof data !== "string") throw new Error("sms_transition_failed");
        return data;
      },
    });
    for (const [key, value] of Object.entries(result.headers)) response.setHeader(key, value);
    response.status(result.status).send(result.body);
  } catch {
    response.status(503).setHeader("Content-Type", "application/xml").send("<Response/>");
  }
}
