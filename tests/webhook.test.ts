import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/webhooks/vibed/route";
import { signVibedPayload, verifyVibedSignature } from "@/lib/webhook";
import { clearWebhooks, listWebhooks } from "@/lib/webhook-store";

const SECRET = "test_webhook_secret";

describe("HMAC webhook verification", () => {
  it("accepts a valid hex HMAC-SHA256 signature of the raw body", () => {
    const raw = JSON.stringify({ id: "evt_1", type: "card.issued", data: { card_id: "pp_1" } });
    const signature = signVibedPayload(raw, SECRET);
    expect(verifyVibedSignature(raw, signature, SECRET)).toBe(true);
  });

  it("rejects a tampered body or wrong secret", () => {
    const raw = JSON.stringify({ id: "evt_1", type: "card.issued" });
    const signature = signVibedPayload(raw, SECRET);
    expect(verifyVibedSignature(raw + " ", signature, SECRET)).toBe(false);
    expect(verifyVibedSignature(raw, signature, "other")).toBe(false);
    expect(verifyVibedSignature(raw, "deadbeef", SECRET)).toBe(false);
  });

  it("verifies the webhook route and stores the event", async () => {
    process.env.VIBED_WEBHOOK_SECRET = SECRET;
    clearWebhooks();
    const raw = JSON.stringify({
      id: "evt_route_1",
      type: "topup.completed",
      created_at: "2026-12-26T00:00:00.000Z",
      data: { card_id: "pp_abc", amount_usd: 50 },
    });
    const ok = await POST(
      new Request("http://localhost/api/webhooks/vibed", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Vibed-Signature": signVibedPayload(raw, SECRET),
        },
        body: raw,
      }),
    );
    expect(ok.status).toBe(200);
    expect(listWebhooks()[0]?.type).toBe("topup.completed");

    const bad = await POST(
      new Request("http://localhost/api/webhooks/vibed", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Vibed-Signature": "00".repeat(32),
        },
        body: raw,
      }),
    );
    expect(bad.status).toBe(401);
  });
});
