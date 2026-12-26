import { beforeEach, describe, expect, it } from "vitest";
import { GET as listCards, POST as createCard } from "@/app/api/vibed/cards/route";
import { GET as getCard } from "@/app/api/vibed/cards/[id]/route";
import { POST as topupCard } from "@/app/api/vibed/cards/[id]/topup/route";
import { POST as freezeCard } from "@/app/api/vibed/cards/[id]/freeze/route";
import { POST as createPayment } from "@/app/api/vibed/payments/route";
import { GET as getPayment } from "@/app/api/vibed/payments/[id]/route";
import { POST as sandboxPay } from "@/app/api/vibed/sandbox/pay/route";
import { resetSandbox } from "@/lib/vibed/sandbox";

function jsonRequest(
  url: string,
  method: string,
  body?: unknown,
  headers?: Record<string, string>,
) {
  return new Request(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function cookieHeader(response: Response, previous = ""): string {
  const next = new Map<string, string>();
  for (const part of previous.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) next.set(trimmed.slice(0, eq), trimmed.slice(eq + 1));
  }
  const setCookies =
    typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  for (const line of setCookies) {
    const pair = line.split(";")[0];
    const eq = pair.indexOf("=");
    if (eq > 0) next.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
  return [...next.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

describe("Cards API server routes", () => {
  beforeEach(() => {
    delete process.env.VIBED_API_KEY;
    resetSandbox();
  });

  it("issues a virtual card, enforces first top-up minimums, and gates reveal", async () => {
    let cookie = "";
    const missingPhone = await createCard(
      jsonRequest("http://localhost/api/vibed/cards", "POST", { name: "Ying", client_ref: "user_1" }),
    );
    expect(missingPhone.status).toBe(400);

    const created = await createCard(
      jsonRequest("http://localhost/api/vibed/cards", "POST", {
        name: "Ying",
        email: "ying@example.com",
        phone: "+14155550123",
        client_ref: "user_1",
      }),
    );
    expect(created.status).toBe(201);
    cookie = cookieHeader(created, cookie);
    expect(cookie).toContain("vibebridge_sandbox=");
    const createdBody = await created.json();
    const cardId = createdBody.card.id as string;

    const listed = await listCards(
      new Request("http://localhost/api/vibed/cards?client_ref=user_1", { headers: { cookie } }),
    );
    const listedBody = await listed.json();
    expect(listed.status).toBe(200);
    expect(listedBody.data).toHaveLength(1);

    const tooSmall = await topupCard(
      jsonRequest(`http://localhost/api/vibed/cards/${cardId}/topup`, "POST", { amount: 5 }, { cookie }),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(tooSmall.status).toBe(400);

    const topup = await topupCard(
      jsonRequest(`http://localhost/api/vibed/cards/${cardId}/topup`, "POST", { amount: 10 }, { cookie }),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(topup.status).toBe(202);
    cookie = cookieHeader(topup, cookie);

    const pending = await getCard(new Request(`http://localhost/api/vibed/cards/${cardId}`, { headers: { cookie } }), {
      params: Promise.resolve({ id: cardId }),
    });
    const pendingBody = await pending.json();
    expect(pendingBody.activation_pending).toBe(true);

    const gated = await getCard(new Request(`http://localhost/api/vibed/cards/${cardId}?reveal=true`, { headers: { cookie } }), {
      params: Promise.resolve({ id: cardId }),
    });
    expect(gated.status).toBe(403);
    const gatedWithHeader = await getCard(
      new Request(`http://localhost/api/vibed/cards/${cardId}?reveal=true`, {
        headers: { "x-cardholder-reveal": "1", cookie },
      }),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(gatedWithHeader.status).toBe(403);

    const frozen = await freezeCard(
      jsonRequest(`http://localhost/api/vibed/cards/${cardId}/freeze`, "POST", {}, { cookie }),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(frozen.status).toBe(200);
  });

  it("creates a Solana Pay checkout and settles it in local sandbox", async () => {
    let cookie = "";
    const created = await createPayment(
      jsonRequest("http://localhost/api/vibed/payments", "POST", {
        type: "card",
        amount_usd: 25,
        phone: "+14155550123",
        client_ref: "user_2",
        email: "judge@example.com",
        name: "Judge",
      }),
    );
    expect(created.status).toBe(201);
    cookie = cookieHeader(created, cookie);
    const payment = await created.json();
    expect(payment.status).toBe("waiting");
    expect(payment.solana_pay_url).toContain("solana:");
    expect(payment.pay_address).toBeTruthy();

    const paid = await sandboxPay(
      jsonRequest("http://localhost/api/vibed/sandbox/pay", "POST", { payment_id: payment.id }, { cookie }),
    );
    expect(paid.status).toBe(200);
    cookie = cookieHeader(paid, cookie);

    await new Promise((resolve) => setTimeout(resolve, 2000));
    const status = await getPayment(
      new Request(`http://localhost/api/vibed/payments/${payment.id}`, { headers: { cookie } }),
      {
        params: Promise.resolve({ id: payment.id }),
      },
    );
    const settled = await status.json();
    expect(["processing", "completed"]).toContain(settled.status);
    expect(settled.card_id).toBeTruthy();
  });
});
