import { jsonError } from "@/lib/http";
import { getRuntimeMode } from "@/lib/runtime";
import { getWebhookSecret, verifyVibedSignature } from "@/lib/webhook";
import { rememberWebhook } from "@/lib/webhook-store";
import type { WebhookEventRecord } from "@/lib/types";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-vibed-signature");
  const secret = getWebhookSecret();
  if (!secret) {
    return jsonError(503, "WEBHOOK_SECRET_MISSING", "Webhook verification is not configured.");
  }

  if (!verifyVibedSignature(rawBody, signature, secret)) {
    return jsonError(401, "INVALID_SIGNATURE", "X-Vibed-Signature verification failed.");
  }

  let payload: { id?: string; type?: string; created_at?: string; data?: Record<string, unknown> };
  try {
    payload = JSON.parse(rawBody) as typeof payload;
  } catch {
    return jsonError(400, "BAD_JSON", "Webhook body must be JSON.");
  }

  if (!payload.id || !payload.type) {
    return jsonError(400, "BAD_REQUEST", "Webhook event id and type are required.");
  }

  const event: WebhookEventRecord = {
    id: payload.id,
    type: payload.type,
    created_at: payload.created_at || new Date().toISOString(),
    data: payload.data || {},
    verified: true,
    source: getRuntimeMode() === "live" ? "live" : "simulator",
    received_at: new Date().toISOString(),
  };
  rememberWebhook(event);

  return Response.json({ received: true, id: event.id, type: event.type });
}
