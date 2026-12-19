import type { IncomingHttpHeaders } from "node:http";
import twilio from "twilio";
import {
  createWebhookSupabaseClient,
  loadActiveWhatsAppServerConfig,
  whatsappCutoverAt,
  SupabaseWhatsAppWebhookStore,
} from "../_lib/supabase-webhook-store.js";
import {
  handleWhatsAppWebhook,
  type SafeWebhookLog,
} from "../_lib/whatsapp-webhook.js";
import { SupabaseTwilioProofMediaService } from "../_lib/whatsapp-proof-media.js";
import { createMessagingTwiml, GENERIC_ERROR_MESSAGE } from "../_lib/twiml.js";

interface VercelRequestLike {
  method?: string;
  url?: string;
  headers: IncomingHttpHeaders;
  body?: unknown;
}

interface VercelResponseLike {
  status(code: number): this;
  setHeader(name: string, value: string): this;
  send(body: string): this;
}

function writeSafeLog(entry: SafeWebhookLog): void {
  console.info("twilio_whatsapp_webhook", entry);
}

export default async function handler(
  request: VercelRequestLike,
  response: VercelResponseLike,
): Promise<void> {
  if ((request.method || "").toUpperCase() !== "POST") {
    response
      .status(405)
      .setHeader("Allow", "POST")
      .setHeader("Content-Type", "text/plain; charset=utf-8")
      .send("Method Not Allowed");
    return;
  }

  if (!request.headers["x-twilio-signature"]) {
    writeSafeLog({ status: "rejected", errorCode: "missing_signature" });
    response.status(403).setHeader("Content-Type", "text/plain; charset=utf-8").send("Forbidden");
    return;
  }

  try {
    const config = loadActiveWhatsAppServerConfig();
    const supabase = createWebhookSupabaseClient(config);
    const store = new SupabaseWhatsAppWebhookStore(supabase);
    const proofMediaService = new SupabaseTwilioProofMediaService(supabase, {
      accountSid: config.twilioAccountSid,
      authToken: config.twilioAuthToken,
      maximumBytes: config.whatsappMediaMaxBytes,
      diagnosticLog: (entry) => console.info("twilio_whatsapp_media", entry),
    });
    const result = await handleWhatsAppWebhook(
      {
        method: request.method,
        url: request.url,
        headers: request.headers,
        body: request.body,
      },
      {
        authToken: config.twilioAuthToken,
        store,
        expectedAccount: config.twilioAccountSid,
        expectedSender: config.twilioWhatsAppFrom,
        proofMediaService,
        validateSignature: twilio.validateRequest,
        ...(whatsappCutoverAt() != null ? { verifySessionAccount: async (collector: { id: string; organizationId: string }) => {
          const { data, error } = await supabase.from("whatsapp_sessions")
            .select("last_outbound_message_sid")
            .eq("collector_id", collector.id).eq("organization_id", collector.organizationId)
            .in("conversation_state", ["awaiting_acceptance", "awaiting_before_photo", "awaiting_after_photo", "awaiting_details"])
            .maybeSingle();
          if (error) return false;
          if (!data) return true;
          if (!data.last_outbound_message_sid) return false;
          try {
            const message = await twilio(config.twilioAccountSid, config.twilioAuthToken)
              .messages(data.last_outbound_message_sid as string).fetch();
            return message.accountSid === config.twilioAccountSid && message.from === config.twilioWhatsAppFrom;
          } catch { return false; }
        } } : {}),
        log: writeSafeLog,
      },
    );

    for (const [name, value] of Object.entries(result.headers)) {
      response.setHeader(name, value);
    }
    response.status(result.status).send(result.body);
  } catch {
    writeSafeLog({ status: "error", errorCode: "server_configuration_error" });
    response
      .status(500)
      .setHeader("Content-Type", "application/xml; charset=utf-8")
      .send(createMessagingTwiml(GENERIC_ERROR_MESSAGE));
  }
}
