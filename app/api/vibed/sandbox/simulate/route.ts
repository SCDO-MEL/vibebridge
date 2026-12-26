import { jsonError, readJson } from "@/lib/http";
import { isLocalSandbox } from "@/lib/runtime";
import { requireViewer } from "@/lib/viewer";
import { requireOwnedCard } from "@/lib/vibed/owned";
import {
  sandboxActivate,
  sandboxIssueOtp,
  sandboxSimulateTransaction,
} from "@/lib/vibed/sandbox";
import { getWebhookSecret, signVibedPayload } from "@/lib/webhook";
import { rememberWebhook } from "@/lib/webhook-store";
import { newId, nowIso } from "@/lib/http";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  if (!isLocalSandbox()) {
    return jsonError(403, "SANDBOX_ONLY", "The test-event simulator runs in Local Sandbox Mode.");
  }

  const body = await readJson<{
    action?: string;
    card_id?: string;
    amount_usd?: number;
    merchant?: string;
    outcome?: "approved" | "declined";
    type?: string;
  }>(request);

  if (!body?.action) return jsonError(400, "BAD_REQUEST", "action is required.");

  if (body.card_id) {
    const owned = await requireOwnedCard(request, body.card_id);
    if (owned instanceof Response) return owned;
  }

  if (body.action === "activate" && body.card_id) return sandboxActivate(body.card_id);
  if (body.action === "otp" && body.card_id) return sandboxIssueOtp(body.card_id);
  if (body.action === "transaction" && body.card_id) {
    return sandboxSimulateTransaction(body.card_id, {
      amount_usd: body.amount_usd ?? 12.5,
      merchant: body.merchant || "BLUE BOTTLE COFFEE",
      outcome: body.outcome || "approved",
    });
  }

  if (body.action === "webhook") {
    const type = body.type || "test.ping";
    const payload = {
      id: newId("evt"),
      type,
      created_at: nowIso(),
      data: {
        card_id: body.card_id,
        client_ref: viewer.sub,
        message: "Sandbox test event",
      },
    };
    const raw = JSON.stringify(payload);
    const secret = getWebhookSecret();
    if (!secret) {
      return jsonError(503, "WEBHOOK_SECRET_MISSING", "Webhook verification is not configured.");
    }
    const signature = signVibedPayload(raw, secret);
    const origin = new URL(request.url).origin;
    const forwarded = await fetch(`${origin}/api/webhooks/vibed`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Vibed-Signature": signature,
        "X-Vibed-Event": type,
      },
      body: raw,
    });
    if (!forwarded.ok) {
      rememberWebhook({
        id: payload.id,
        type,
        created_at: payload.created_at,
        data: payload.data,
        verified: false,
        source: "simulator",
        received_at: nowIso(),
      });
    }
    return Response.json({ ok: forwarded.ok, event: payload });
  }

  return jsonError(400, "BAD_REQUEST", "Unknown sandbox action.");
}
