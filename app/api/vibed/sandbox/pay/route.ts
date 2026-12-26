import { jsonError, readJson } from "@/lib/http";
import { isLocalSandbox } from "@/lib/runtime";
import { withLocalSandbox } from "@/lib/sandbox-cookie";
import { requireOwnedPayment } from "@/lib/vibed/owned";
import { sandboxPay } from "@/lib/vibed/sandbox";
import { getVibedApiKey, VIBED_API_BASE } from "@/lib/runtime";

export async function POST(request: Request) {
  return withLocalSandbox(request, async () => {
    const body = await readJson<{ payment_id?: string }>(request);
    if (!body?.payment_id) return jsonError(400, "BAD_REQUEST", "payment_id is required.");
    const owned = await requireOwnedPayment(request, body.payment_id);
    if (owned instanceof Response) return owned;

    if (isLocalSandbox()) {
      return sandboxPay(body.payment_id);
    }

    const key = getVibedApiKey();
    if (!key?.startsWith("vbd_test_")) {
      return jsonError(403, "SANDBOX_ONLY", "Sandbox pay is available with a Vibed test key or Local Sandbox Mode.");
    }

    const upstream = await fetch(`${VIBED_API_BASE}/sandbox/payments/${body.payment_id}/pay`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Idempotency-Key": request.headers.get("idempotency-key") || crypto.randomUUID(),
        Accept: "application/json",
      },
    });
    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: { "Content-Type": "application/json" },
    });
  });
}
