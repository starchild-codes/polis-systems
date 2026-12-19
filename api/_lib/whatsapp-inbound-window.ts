import twilio from "twilio";
import { normalizeWhatsAppPhone } from "./phone.js";
import type { WhatsAppServerConfig } from "./supabase-webhook-store.js";

export interface InboundMessageReader {
  messages: {
    list(options: { from: string; to: string; limit: number }): Promise<Array<{
      accountSid: string; from: string; to: string; direction: string; dateSent: Date | null;
    }>>;
  };
}

/** Twilio's customer-service window belongs to the sender and recipient pair. */
export async function getWhatsAppInboundAt(config: WhatsAppServerConfig, phone: string,
  cutoff: number, reader?: InboundMessageReader): Promise<string | null> {
  const normalized = normalizeWhatsAppPhone(phone);
  if (!normalized) return null;
  const from = "whatsapp:" + normalized;
  const client = reader || twilio(config.twilioAccountSid, config.twilioAuthToken) as unknown as InboundMessageReader;
  const messages = await client.messages.list({ from, to: config.twilioWhatsAppFrom, limit: 1 });
  const message = messages[0];
  if (!message || message.accountSid !== config.twilioAccountSid || message.direction !== "inbound"
    || message.from !== from || message.to !== config.twilioWhatsAppFrom || !message.dateSent) return null;
  const time = message.dateSent.getTime();
  return Number.isFinite(time) && time >= cutoff && time <= Date.now() + 300000
    ? message.dateSent.toISOString() : null;
}
