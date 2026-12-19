import assert from "node:assert/strict";
import { it } from "node:test";
import { createTwilioWhatsAppMessage } from "./twilio-message-create.js";
import type { WhatsAppServerConfig } from "./supabase-webhook-store.js";
const config: WhatsAppServerConfig = { twilioAccountSid: "AC" + "1".repeat(32), twilioAuthToken: "test",
  twilioWhatsAppFrom: "whatsapp:+15550000001", supabaseUrl: "https://example.supabase.co",
  supabaseServiceRoleKey: "test", whatsappMediaMaxBytes: 100 };
it("keeps plain text and template fields separate", async () => {
  const forms: URLSearchParams[] = [];
  const request = (async (_url: unknown, init?: RequestInit) => {
    forms.push(new URLSearchParams(String(init?.body)));
    return new Response(JSON.stringify({ sid: "SM" + "1".repeat(32) }), { status: 201 });
  }) as typeof fetch;
  await createTwilioWhatsAppMessage(config, { from: config.twilioWhatsAppFrom, to: "whatsapp:+15550000002", body: "hello" }, request);
  assert.equal(forms[0].get("Body"), "hello");
  assert.equal(forms[0].has("ContentVariables"), false);
  await createTwilioWhatsAppMessage(config, { from: config.twilioWhatsAppFrom, to: "whatsapp:+15550000002",
    contentSid: "HX" + "1".repeat(32), contentVariables: '{"1":"test"}' }, request);
  assert.equal(forms[1].has("Body"), false);
  assert.equal(forms[1].has("ContentSid"), true);
  await assert.rejects(createTwilioWhatsAppMessage(config, { from: config.twilioWhatsAppFrom, to: "whatsapp:+15550000002",
    body: "hello", contentVariables: "{}" }, request));
});
