import type { IncomingHttpHeaders } from "node:http";
import { loadSmsConfig, smsDatabase } from "./sms-config.js";
import { createSmsSender, handleSmsOperation, SupabaseSmsOperationsStore } from "./sms-operations.js";
interface Request { method?: string; headers: IncomingHttpHeaders; body?: unknown }
interface Response { status(code: number): this; setHeader(name: string, value: string): this; send(body: string): this }
export function smsOperationAdapter(kind: "assignment" | "review" | "retry") {
  return async (request: Request, response: Response) => {
    if (request.method !== "POST") { response.status(405).setHeader("Allow", "POST").send("Method Not Allowed"); return; }
    if (!request.headers.authorization) { response.status(401).send("Authentication required"); return; }
    try {
      const config = loadSmsConfig();
      const result = await handleSmsOperation({ method: request.method, headers: request.headers, body: request.body }, kind, {
        config, store: new SupabaseSmsOperationsStore(smsDatabase(config)),
        sender: createSmsSender(config, process.env.SMS_PUBLIC_BASE_URL || "https://www.poliss.app"),
      });
      for (const [key, value] of Object.entries(result.headers)) response.setHeader(key, value);
      response.status(result.status).send(result.body);
    } catch {
      response.status(503).setHeader("Content-Type", "application/json").send(JSON.stringify({ error: "SMS is not configured or enabled. WhatsApp remains available separately." }));
    }
  };
}
