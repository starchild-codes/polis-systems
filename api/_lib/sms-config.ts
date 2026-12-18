import { createClient } from "@supabase/supabase-js";

export interface SmsConfig {
  accountSid: string;
  authToken: string;
  from: string;
  mode: "disabled" | "trial" | "production";
  registrationApproved: boolean;
  productionDeployment: boolean;
  testRecipients: Set<string>;
  supabaseUrl: string;
  serviceKey: string;
}

export function loadSmsConfig(env: NodeJS.ProcessEnv = process.env): SmsConfig {
  const accountSid = env.TWILIO_SMS_ACCOUNT_SID || "";
  const authToken = env.TWILIO_SMS_AUTH_TOKEN || "";
  const from = env.TWILIO_SMS_FROM || "";
  if (!/^AC[0-9a-f]{32}$/i.test(accountSid) || !authToken || !/^\+1\d{10}$/.test(from)
      || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("sms_configuration_unavailable");
  }
  return {
    accountSid, authToken, from,
    mode: env.SMS_MODE === "trial" || env.SMS_MODE === "production" ? env.SMS_MODE : "disabled",
    registrationApproved: env.SMS_REGISTRATION_APPROVED === "true",
    productionDeployment: env.VERCEL_ENV === "production",
    testRecipients: new Set((env.SMS_TEST_RECIPIENTS || "").split(",").map(x => x.trim()).filter(x => /^\+1\d{10}$/.test(x))),
    supabaseUrl: env.SUPABASE_URL,
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
  };
}

/** Deployment eligibility is not consent. The database must also authorize consent. */
export function canUseSms(config: SmsConfig, phone: string): boolean {
  if (!/^\+1\d{10}$/.test(phone)) return false;
  if (config.mode === "trial") return !config.productionDeployment && config.testRecipients.has(phone);
  return config.mode === "production" && config.registrationApproved;
}

export function smsDatabase(config: SmsConfig) {
  return createClient(config.supabaseUrl, config.serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
