import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getWhatsAppInboundAt, type InboundMessageReader } from "./whatsapp-inbound-window.js";
import type { WhatsAppServerConfig } from "./supabase-webhook-store.js";

const config: WhatsAppServerConfig = {
  twilioAccountSid: "AC" + "1".repeat(32), twilioAuthToken: "test",
  twilioWhatsAppFrom: "whatsapp:+15550000001", supabaseUrl: "https://example.supabase.co",
  supabaseServiceRoleKey: "test", whatsappMediaMaxBytes: 100,
};
const phone = "+15550000002";
const date = new Date(Date.now() - 60000);
const message = { accountSid: config.twilioAccountSid, from: "whatsapp:" + phone,
  to: config.twilioWhatsAppFrom, direction: "inbound", dateSent: date };
function reader(row = message): InboundMessageReader {
  return { messages: { list: async (options) => {
    assert.deepEqual(options, { from: "whatsapp:" + phone, to: config.twilioWhatsAppFrom, limit: 1 });
    return [row];
  } } };
}
describe("WhatsApp sender-specific inbound window", () => {
  it("uses only verified inbound messages for the configured account and sender", async () => {
    assert.equal(await getWhatsAppInboundAt(config, phone, date.getTime() - 1, reader()), date.toISOString());
    for (const row of [
      { ...message, accountSid: "other" }, { ...message, to: "whatsapp:+15550000003" },
      { ...message, from: "whatsapp:+15550000004" }, { ...message, direction: "outbound-api" },
    ]) assert.equal(await getWhatsAppInboundAt(config, phone, 0, reader(row)), null);
    assert.equal(await getWhatsAppInboundAt(config, phone, date.getTime() + 1, reader()), null);
  });
});
