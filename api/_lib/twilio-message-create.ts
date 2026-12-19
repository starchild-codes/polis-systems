import type { WhatsAppServerConfig } from "./supabase-webhook-store.js";

/** Build exactly one Twilio message representation, keeping template fields together. */
export async function createTwilioWhatsAppMessage(config: WhatsAppServerConfig,
  input: Record<string, unknown>, request: typeof fetch = fetch): Promise<{ sid: string }> {
  if (!/^AC[0-9a-f]{32}$/iu.test(config.twilioAccountSid)) throw new Error("invalid_twilio_account");
  const form = new URLSearchParams();
  for (const [key, field] of [["from", "From"], ["to", "To"], ["statusCallback", "StatusCallback"]] as const) {
    if (typeof input[key] === "string" && input[key]) form.set(field, input[key] as string);
  }
  if (!form.has("From") || !form.has("To")) throw new Error("invalid_twilio_destination");
  if (input.contentSid) {
    if (typeof input.contentSid !== "string" || !/^HX[0-9a-f]{32}$/iu.test(input.contentSid))
      throw new Error("invalid_twilio_template");
    form.set("ContentSid", input.contentSid);
    if (typeof input.contentVariables === "string") form.set("ContentVariables", input.contentVariables);
  } else {
    if (input.contentVariables != null || typeof input.body !== "string" || !input.body)
      throw new Error("invalid_twilio_message");
    form.set("Body", input.body);
  }
  const response = await request(
    "https://api.twilio.com/2010-04-01/Accounts/" + config.twilioAccountSid + "/Messages.json",
    { method: "POST", headers: {
      Authorization: "Basic " + Buffer.from(config.twilioAccountSid + ":" + config.twilioAuthToken).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    }, body: form.toString() },
  );
  const result = await response.json() as { sid?: string; code?: number };
  if (!response.ok || !result.sid) {
    console.warn("twilio_whatsapp_request_shape", {
      fields: [...form.keys()].sort(),
      code: Number.isSafeInteger(result.code) ? result.code : null,
      status: response.status,
    });
    throw Object.assign(new Error("twilio_message_create_failed"), { code: result.code, status: response.status });
  }
  return { sid: result.sid };
}
