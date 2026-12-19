import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadActiveWhatsAppServerConfig, whatsappConfigForAccount, whatsappCutoverAt } from "./supabase-webhook-store.js";

const legacySid = "AC" + "1".repeat(32);
const newSid = "AC" + "2".repeat(32);
const base = {
  TWILIO_ACCOUNT_SID: legacySid, TWILIO_AUTH_TOKEN: "legacy-test",
  TWILIO_WHATSAPP_FROM: "whatsapp:+15550000001",
  SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test",
  TWILIO_TASK_ASSIGNMENT_CONTENT_SID: "legacy-template",
};
const v2 = {
  TWILIO_WHATSAPP_V2_ACCOUNT_SID: newSid, TWILIO_WHATSAPP_V2_AUTH_TOKEN: "new-test",
  TWILIO_WHATSAPP_V2_FROM: "whatsapp:+15550000002",
  TWILIO_WHATSAPP_V2_CUTOVER_AT: "2026-12-19T00:00:00Z",
};
describe("WhatsApp account configuration", () => {
  it("keeps legacy behavior when the separate account is unconfigured", () => {
    assert.equal(loadActiveWhatsAppServerConfig(base).twilioAccountSid, legacySid);
    assert.equal(whatsappCutoverAt(base), null);
  });
  it("fails closed for partial or malformed configuration", () => {
    assert.throws(() => loadActiveWhatsAppServerConfig({ ...base, ...v2, TWILIO_WHATSAPP_V2_AUTH_TOKEN: "" }));
    assert.throws(() => loadActiveWhatsAppServerConfig({ ...base, ...v2, TWILIO_WHATSAPP_V2_FROM: "+15550000002" }));
  });
  it("isolates templates and resolves signed callback accounts independently", () => {
    const env = { ...base, ...v2 };
    const active = loadActiveWhatsAppServerConfig(env);
    assert.equal(active.twilioAccountSid, newSid);
    assert.equal(active.twilioTaskAssignmentContentSid, undefined);
    assert.equal(whatsappConfigForAccount(legacySid, env)?.twilioTaskAssignmentContentSid, "legacy-template");
    assert.equal(whatsappConfigForAccount(newSid, env)?.twilioAccountSid, newSid);
    assert.equal(whatsappConfigForAccount("unknown", env), null);
    assert.equal(whatsappCutoverAt(env), Date.parse(v2.TWILIO_WHATSAPP_V2_CUTOVER_AT));
  });
});
