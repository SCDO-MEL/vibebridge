import { describe, expect, it, vi } from "vitest";
import { SANDBOX_COOKIE, SANDBOX_COOKIE_MAX_BYTES } from "@/lib/sandbox-cookie";

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return { ...actual, connection: async () => undefined };
});

type CookieJar = Map<string, string>;

function jsonRequest(url: string, method: string, body: unknown, cookie: string) {
  return new Request(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
      cookie,
    },
    body: JSON.stringify(body),
  });
}

function cookieFrom(jar: CookieJar): string {
  return [...jar.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

function absorb(jar: CookieJar, response: Response) {
  const setCookies =
    typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  for (const line of setCookies) {
    const [pair, ...attrs] = line.split(";");
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    jar.set(name, value);
    if (name === SANDBOX_COOKIE) {
      const flags = attrs.map((item) => item.trim().toLowerCase());
      expect(flags).toContain("httponly");
      expect(flags).toContain("samesite=lax");
      expect(flags).toContain("path=/");
      expect(value.length).toBeLessThan(SANDBOX_COOKIE_MAX_BYTES);
    }
  }
}

async function loadInstance() {
  vi.resetModules();
  delete process.env.VIBED_API_KEY;
  const payments = await import("@/app/api/vibed/payments/route");
  const payment = await import("@/app/api/vibed/payments/[id]/route");
  const pay = await import("@/app/api/vibed/sandbox/pay/route");
  const card = await import("@/app/api/vibed/cards/[id]/route");
  const reveal = await import("@/app/api/vibed/cards/[id]/reveal/route");
  const freeze = await import("@/app/api/vibed/cards/[id]/freeze/route");
  const unfreeze = await import("@/app/api/vibed/cards/[id]/unfreeze/route");
  const topup = await import("@/app/api/vibed/cards/[id]/topup/route");
  const transactions = await import("@/app/api/vibed/cards/[id]/transactions/route");
  const codes = await import("@/app/api/vibed/cards/[id]/codes/route");
  const events = await import("@/app/api/vibed/webhooks/events/route");
  const simulate = await import("@/app/api/vibed/sandbox/simulate/route");
  return { payments, payment, pay, card, reveal, freeze, unfreeze, topup, transactions, codes, events, simulate };
}

describe("Local Sandbox cookie across serverless instances", () => {
  it("shares one virtual card lifecycle through the signed cookie with zero 404s", async () => {
    const jar: CookieJar = new Map();

    const instanceA = await loadInstance();
    const created = await instanceA.payments.POST(
      jsonRequest(
        "http://localhost/api/vibed/payments",
        "POST",
        {
          type: "card",
          amount_usd: 25,
          phone: "+14155550123",
          email: "judge@example.com",
          name: "Judge",
        },
        cookieFrom(jar),
      ),
    );
    expect(created.status).toBe(201);
    absorb(jar, created);
    expect(jar.get(SANDBOX_COOKIE)).toBeTruthy();
    const payment = await created.json();

    const instanceB = await loadInstance();
    const missing = await instanceB.payment.GET(new Request(`http://localhost/api/vibed/payments/${payment.id}`), {
      params: Promise.resolve({ id: payment.id }),
    });
    expect(missing.status).toBe(404);

    const paid = await instanceB.pay.POST(
      jsonRequest("http://localhost/api/vibed/sandbox/pay", "POST", { payment_id: payment.id }, cookieFrom(jar)),
    );
    expect(paid.status).toBe(200);
    absorb(jar, paid);

    await new Promise((resolve) => setTimeout(resolve, 2000));

    const instanceC = await loadInstance();
    const settledRes = await instanceC.payment.GET(
      new Request(`http://localhost/api/vibed/payments/${payment.id}`, { headers: { cookie: cookieFrom(jar) } }),
      { params: Promise.resolve({ id: payment.id }) },
    );
    expect(settledRes.status).toBe(200);
    absorb(jar, settledRes);
    const settled = await settledRes.json();
    expect(settled.status).toBe("completed");
    expect(settled.card_id).toBeTruthy();
    const cardId = settled.card_id as string;

    const pendingRes = await instanceC.card.GET(
      new Request(`http://localhost/api/vibed/cards/${cardId}`, { headers: { cookie: cookieFrom(jar) } }),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(pendingRes.status).toBe(200);
    absorb(jar, pendingRes);

    const instanceD = await loadInstance();
    const activated = await instanceD.simulate.POST(
      jsonRequest(
        "http://localhost/api/vibed/sandbox/simulate",
        "POST",
        { action: "activate", card_id: cardId },
        cookieFrom(jar),
      ),
    );
    expect(activated.status).toBe(200);
    absorb(jar, activated);
    const activatedBody = await activated.json();
    expect(activatedBody.activation_pending).toBeFalsy();
    expect(activatedBody.status).toBe("active");
    expect(activatedBody.balance_usd).toBeGreaterThan(0);

    const instanceE = await loadInstance();
    const ready = await instanceE.card.GET(
      new Request(`http://localhost/api/vibed/cards/${cardId}`, { headers: { cookie: cookieFrom(jar) } }),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(ready.status).toBe(200);
    const readyBody = await ready.json();
    expect(readyBody.activation_pending).toBeFalsy();
    expect(readyBody.last4).toBeTruthy();

    const revealed = await instanceE.reveal.POST(
      jsonRequest(`http://localhost/api/vibed/cards/${cardId}/reveal`, "POST", {}, cookieFrom(jar)),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(revealed.status).toBe(200);
    const revealedBody = await revealed.json();
    expect(revealedBody.number).toMatch(/^\d{16}$/);
    expect(revealedBody.cvv).toMatch(/^\d{3}$/);

    const frozen = await instanceE.freeze.POST(
      jsonRequest(`http://localhost/api/vibed/cards/${cardId}/freeze`, "POST", {}, cookieFrom(jar)),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(frozen.status).toBe(200);
    absorb(jar, frozen);

    const instanceF = await loadInstance();
    const frozenCard = await instanceF.card.GET(
      new Request(`http://localhost/api/vibed/cards/${cardId}`, { headers: { cookie: cookieFrom(jar) } }),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(frozenCard.status).toBe(200);
    expect((await frozenCard.json()).frozen).toBe(true);

    const unfrozen = await instanceF.unfreeze.POST(
      jsonRequest(`http://localhost/api/vibed/cards/${cardId}/unfreeze`, "POST", {}, cookieFrom(jar)),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(unfrozen.status).toBe(200);
    absorb(jar, unfrozen);

    const topped = await instanceF.topup.POST(
      jsonRequest(`http://localhost/api/vibed/cards/${cardId}/topup`, "POST", { amount: 10 }, cookieFrom(jar)),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(topped.status).toBe(202);
    absorb(jar, topped);

    const txs = await instanceF.transactions.GET(
      new Request(`http://localhost/api/vibed/cards/${cardId}/transactions`, { headers: { cookie: cookieFrom(jar) } }),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(txs.status).toBe(200);
    const txBody = await txs.json();
    expect(txBody.data.length).toBeGreaterThan(0);
    expect(txBody.data.length).toBeLessThanOrEqual(5);

    const otp = await instanceF.simulate.POST(
      jsonRequest(
        "http://localhost/api/vibed/sandbox/simulate",
        "POST",
        { action: "otp", card_id: cardId },
        cookieFrom(jar),
      ),
    );
    expect(otp.status).toBe(200);
    absorb(jar, otp);

    const codes = await instanceF.codes.GET(
      new Request(`http://localhost/api/vibed/cards/${cardId}/codes`, { headers: { cookie: cookieFrom(jar) } }),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(codes.status).toBe(200);
    expect((await codes.json()).codes.length).toBeGreaterThan(0);

    const webhook = await instanceF.simulate.POST(
      jsonRequest(
        "http://localhost/api/vibed/sandbox/simulate",
        "POST",
        { action: "webhook", card_id: cardId, type: "test.ping" },
        cookieFrom(jar),
      ),
    );
    expect(webhook.status).toBe(200);
    absorb(jar, webhook);

    const instanceG = await loadInstance();
    const feed = await instanceG.events.GET(
      new Request("http://localhost/api/vibed/webhooks/events", { headers: { cookie: cookieFrom(jar) } }),
    );
    expect(feed.status).toBe(200);
    const feedBody = await feed.json();
    expect(feedBody.data.length).toBeGreaterThan(0);
    expect(feedBody.data.length).toBeLessThanOrEqual(5);
    expect(feedBody.data.some((event: { type: string }) => event.type === "test.ping")).toBe(true);

    const tampered = `${jar.get(SANDBOX_COOKIE)}x`;
    const forged = await instanceG.card.GET(
      new Request(`http://localhost/api/vibed/cards/${cardId}`, {
        headers: { cookie: `${SANDBOX_COOKIE}=${tampered}` },
      }),
      { params: Promise.resolve({ id: cardId }) },
    );
    expect(forged.status).toBe(404);
  });
});
