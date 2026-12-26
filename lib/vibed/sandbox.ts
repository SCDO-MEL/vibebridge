import { newId, nowIso } from "../http";
import { rememberWebhook } from "../webhook-store";
import { DEFAULT_PRICING, newCardCharge, topupCharge } from "./pricing";
import type {
  VibedCard,
  VibedCode,
  VibedPayment,
  VibedTransaction,
  WebhookEventRecord,
} from "../types";

const ACTIVATION_MS = 12_000;
const PAYMENT_STEP_MS = 900;
const SANDBOX_BALANCE_START = 1000;

type SandboxCard = VibedCard & {
  number: string;
  cvv: string;
  phone?: string;
  first_topup_done: boolean;
  activate_at?: number;
  created_ms: number;
};

type SandboxPayment = VibedPayment & {
  created_ms: number;
  paid_ms?: number;
  phone?: string;
  email?: string;
  name?: string;
};

type Idempotent = { status: number; body: unknown };

type Store = {
  cards: Map<string, SandboxCard>;
  payments: Map<string, SandboxPayment>;
  transactions: Map<string, VibedTransaction[]>;
  codes: Map<string, VibedCode[]>;
  idempotency: Map<string, Idempotent>;
  balance_usd: number;
};

const globalStore = globalThis as typeof globalThis & { __vibebridgeSandbox?: Store };

function store(): Store {
  if (!globalStore.__vibebridgeSandbox) {
    globalStore.__vibebridgeSandbox = {
      cards: new Map(),
      payments: new Map(),
      transactions: new Map(),
      codes: new Map(),
      idempotency: new Map(),
      balance_usd: SANDBOX_BALANCE_START,
    };
  }
  return globalStore.__vibebridgeSandbox;
}

export function resetSandbox(): void {
  globalStore.__vibebridgeSandbox = undefined;
  store();
}

export function sandboxClientRefForCard(id: string): string | null {
  return store().cards.get(id)?.client_ref ?? null;
}

export function sandboxClientRefForPayment(id: string): string | null {
  return store().payments.get(id)?.client_ref ?? null;
}

function error(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } }, { status });
}

function emit(type: string, data: Record<string, unknown>, source: WebhookEventRecord["source"] = "sandbox") {
  const event: WebhookEventRecord = {
    id: newId("evt"),
    type,
    created_at: nowIso(),
    data,
    verified: true,
    source,
    received_at: nowIso(),
  };
  rememberWebhook(event);
  return event;
}

function randomDigits(length: number): string {
  let out = "";
  for (let i = 0; i < length; i += 1) out += Math.floor(Math.random() * 10).toString();
  return out;
}

function luhnPan(): string {
  const body = `4${randomDigits(14)}`;
  let sum = 0;
  let alt = true;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    let n = Number(body[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${body}${check}`;
}

function publicCard(card: SandboxCard, reveal = false): VibedCard {
  tickCard(card);
  const pending = Boolean(card.activation_pending);
  const base: VibedCard = {
    id: card.id,
    status: card.status,
    type: card.type,
    wallet_method: card.wallet_method,
    first_topup_min_usd: card.first_topup_min_usd,
    client_ref: card.client_ref,
    name: card.name,
    email: card.email,
    created_at: card.created_at,
    frozen: card.frozen,
    activation_pending: pending || undefined,
    livemode: false,
  };
  if (!pending && card.status !== "failed") {
    base.last4 = card.last4;
    base.expiry = card.expiry;
    base.balance_usd = card.balance_usd;
  }
  if (reveal && !pending) {
    base.number = card.number;
    base.cvv = card.cvv;
    base.expiry = card.expiry;
  }
  return base;
}

function tickCard(card: SandboxCard) {
  if (card.activation_pending && card.activate_at && Date.now() >= card.activate_at) {
    card.activation_pending = false;
    card.last4 = card.number.slice(-4);
    card.expiry = card.expiry || "12/29";
    card.balance_usd = card.balance_usd ?? 0;
  }
}

function tickPayment(payment: SandboxPayment) {
  if (!payment.paid_ms) return;
  const elapsed = Date.now() - payment.paid_ms;
  if (payment.status === "paid" && elapsed >= PAYMENT_STEP_MS) {
    payment.status = "processing";
  }
  if ((payment.status === "processing" || payment.status === "paid") && elapsed >= PAYMENT_STEP_MS * 2) {
    settlePayment(payment);
  }
}

function settlePayment(payment: SandboxPayment) {
  if (payment.status === "completed") return;
  const db = store();
  payment.status = "processing";

  if (payment.purpose === "card") {
    const card = createCardRecord({
      client_ref: payment.client_ref || undefined,
      email: payment.email,
      name: payment.name,
      phone: payment.phone,
    });
    payment.card_id = card.id;
    applyTopup(card, payment.amount_usd || 10, false);
    emit("card.issued", { card_id: card.id, client_ref: card.client_ref, status: "active" });
  } else if (payment.card_id) {
    const card = db.cards.get(payment.card_id);
    if (card) applyTopup(card, payment.amount_usd || 0, false);
  }

  payment.status = "completed";
  payment.received_usdc = payment.pay_amount;
  emit("payment.completed", {
    payment: {
      id: payment.id,
      status: payment.status,
      purpose: payment.purpose,
      card_id: payment.card_id,
      client_ref: payment.client_ref,
      amount_usd: payment.amount_usd,
    },
  });
}

function createCardRecord(input: {
  client_ref?: string;
  email?: string;
  name?: string;
  phone?: string;
}): SandboxCard {
  const db = store();
  const number = luhnPan();
  const card: SandboxCard = {
    id: newId("pp"),
    status: "active",
    type: "standard",
    wallet_method: "link",
    first_topup_min_usd: 10,
    client_ref: input.client_ref ?? null,
    name: input.name ?? "VibeBridge",
    email: input.email ?? null,
    created_at: nowIso(),
    frozen: false,
    first_topup_done: false,
    number,
    cvv: randomDigits(3),
    last4: null,
    expiry: "12/29",
    balance_usd: 0,
    phone: input.phone,
    created_ms: Date.now(),
    livemode: false,
  };
  db.cards.set(card.id, card);
  db.transactions.set(card.id, []);
  db.codes.set(card.id, []);
  return card;
}

function applyTopup(card: SandboxCard, amount: number, chargeBalance: boolean) {
  const db = store();
  const first = !card.first_topup_done;
  card.first_topup_done = true;
  card.balance_usd = Number(((card.balance_usd || 0) + amount).toFixed(2));
  if (first) {
    card.activation_pending = true;
    card.activate_at = Date.now() + ACTIVATION_MS;
  }
  const charged = topupCharge(amount, DEFAULT_PRICING);
  if (chargeBalance) db.balance_usd = Number((db.balance_usd - charged).toFixed(2));
  const txs = db.transactions.get(card.id) || [];
  txs.unshift({
    id: newId("tx"),
    description: "TOP UP",
    amount_usd: amount,
    status: "success",
    decline_reason: null,
    date: nowIso(),
  });
  db.transactions.set(card.id, txs);
  emit("topup.completed", {
    card_id: card.id,
    client_ref: card.client_ref,
    amount_usd: amount,
    charged_usd: charged,
  });
}

function validPhone(phone: string | undefined): boolean {
  return Boolean(phone && /^\+[1-9]\d{7,14}$/.test(phone));
}

async function cacheIdempotency(key: string | undefined, response: Response): Promise<Response> {
  if (!key) return response;
  const body = await response.clone().json().catch(() => null);
  store().idempotency.set(key, { status: response.status, body });
  return response;
}

export async function sandboxHandle(
  method: string,
  path: string,
  request: Request,
): Promise<Response> {
  // POST /cards, /payments, and /cards/:id/topup are handled in sandboxDispatch
  // so request bodies can be parsed asynchronously.
  const db = store();
  const url = new URL(request.url);
  const pathname = path.split("?")[0];
  path = pathname;
  const idem = request.headers.get("idempotency-key") || undefined;

  if (method === "GET" && path === "/pricing") {
    return Response.json({ ...DEFAULT_PRICING, livemode: false });
  }

  if (method === "GET" && path === "/balance") {
    return Response.json({ balance_usd: db.balance_usd, livemode: false });
  }

  if (method === "GET" && path === "/cards") {
    const clientRef = url.searchParams.get("client_ref");
    const data = [...db.cards.values()]
      .filter((card) => Boolean(clientRef) && card.client_ref === clientRef)
      .sort((a, b) => b.created_ms - a.created_ms)
      .map((card) => publicCard(card));
    return Response.json({ data, livemode: false });
  }

  const cardMatch = path.match(/^\/cards\/([^/]+)(?:\/(topup|freeze|unfreeze|transactions|codes|wallet-code))?$/);
  if (cardMatch) {
    const card = db.cards.get(cardMatch[1]);
    const action = cardMatch[2];
    if (!card) return error(404, "CARD_NOT_FOUND", "No such card on your account.");
    tickCard(card);

    if (method === "GET" && !action) {
      const reveal = url.searchParams.get("reveal") === "true";
      if (reveal && card.activation_pending) {
        return error(409, "CARD_NOT_ACTIVE", "The virtual card is still switching on.");
      }
      return Response.json(publicCard(card, reveal));
    }

    if (method === "GET" && action === "transactions") {
      return Response.json({ data: db.transactions.get(card.id) || [], livemode: false });
    }

    if (method === "GET" && action === "codes") {
      const cutoff = Date.now() - 30 * 60 * 1000;
      const codes = (db.codes.get(card.id) || []).filter((item) => Date.parse(item.received_at) >= cutoff);
      return Response.json({ codes, wallet_code_status: "none", livemode: false });
    }

    if (method === "POST" && action === "freeze") {
      card.frozen = true;
      card.status = "frozen";
      return cacheIdempotency(idem, Response.json({ id: card.id, status: "frozen", livemode: false }));
    }

    if (method === "POST" && action === "unfreeze") {
      card.frozen = false;
      card.status = "active";
      return cacheIdempotency(idem, Response.json({ id: card.id, status: "active", livemode: false }));
    }

    if (method === "POST" && action === "wallet-code") {
      if (card.activation_pending) {
        return error(409, "CARD_NOT_ACTIVE", "The virtual card is still switching on.");
      }
      const wallet_link = `https://vibed.cards/wallet/sandbox/${card.id}?fresh=${Date.now()}`;
      return cacheIdempotency(
        idem,
        Response.json({ id: card.id, status: "link", wallet_link, livemode: false }),
      );
    }
  }

  if (method === "GET" && path === "/payments") {
    const clientRef = url.searchParams.get("client_ref");
    const data = [...db.payments.values()]
      .filter((payment) => Boolean(clientRef) && payment.client_ref === clientRef)
      .sort((a, b) => b.created_ms - a.created_ms);
    data.forEach(tickPayment);
    return Response.json({ data, livemode: false });
  }

  const payMatch = path.match(/^\/payments\/([^/]+)$/);
  if (method === "GET" && payMatch) {
    const payment = db.payments.get(payMatch[1]);
    if (!payment) return error(404, "PAYMENT_NOT_FOUND", "No such payment on your account.");
    tickPayment(payment);
    return Response.json({ ...payment, livemode: false });
  }

  return error(404, "NOT_FOUND", "No such endpoint.");
}

export async function sandboxDispatch(method: string, path: string, request: Request): Promise<Response> {
  path = path.split("?")[0];
  if (method === "POST" && path === "/cards") {
    const idem = request.headers.get("idempotency-key") || undefined;
    if (idem && store().idempotency.has(idem)) {
      const cached = store().idempotency.get(idem)!;
      return Response.json(cached.body, { status: cached.status });
    }
    const response = await issueCard(request);
    return cacheIdempotency(idem, response);
  }

  const topupMatch = path.match(/^\/cards\/([^/]+)\/topup$/);
  if (method === "POST" && topupMatch) {
    const idem = request.headers.get("idempotency-key") || undefined;
    if (idem && store().idempotency.has(idem)) {
      const cached = store().idempotency.get(idem)!;
      return Response.json(cached.body, { status: cached.status });
    }
    const card = store().cards.get(topupMatch[1]);
    if (!card) return error(404, "CARD_NOT_FOUND", "No such card on your account.");
    const response = await topupCard(card, request);
    return cacheIdempotency(idem, response);
  }

  if (method === "POST" && path === "/payments") {
    const idem = request.headers.get("idempotency-key") || undefined;
    if (idem && store().idempotency.has(idem)) {
      const cached = store().idempotency.get(idem)!;
      return Response.json(cached.body, { status: cached.status });
    }
    const response = await createPayment(request);
    return cacheIdempotency(idem, response);
  }

  const freezeMatch = path.match(/^\/cards\/([^/]+)\/(freeze|unfreeze|wallet-code)$/);
  if (method === "POST" && freezeMatch) {
    const idem = request.headers.get("idempotency-key") || undefined;
    if (idem && store().idempotency.has(idem)) {
      const cached = store().idempotency.get(idem)!;
      return Response.json(cached.body, { status: cached.status });
    }
    const response = await sandboxHandle(method, path, request);
    return cacheIdempotency(idem, response);
  }

  return sandboxHandle(method, path, request);
}

async function issueCard(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return error(400, "BAD_JSON", "Check the request body.");
  const type = (body.type as string) || "standard";
  if (type !== "standard" && type !== "online") {
    return error(400, "BAD_REQUEST", "type must be standard or online.");
  }
  if (type !== "online") {
    if (!body.phone && !body.cardholder) {
      return error(400, "PHONE_REQUIRED", "New cards need the customer's mobile number in phone.");
    }
    if (body.phone && !validPhone(String(body.phone))) {
      return error(400, "BAD_PHONE", "phone must be an international mobile number, e.g. +14155550123.");
    }
  }
  const price = DEFAULT_PRICING.card_issue_usd;
  if (store().balance_usd < price) {
    return error(402, "INSUFFICIENT_BALANCE", "Your API balance is too low. Add funds.");
  }
  const card = createCardRecord({
    client_ref: typeof body.client_ref === "string" ? body.client_ref : undefined,
    email: typeof body.email === "string" ? body.email : undefined,
    name: typeof body.name === "string" ? body.name : undefined,
    phone: typeof body.phone === "string" ? body.phone : undefined,
  });
  store().balance_usd = Number((store().balance_usd - price).toFixed(2));
  emit("card.issued", { card_id: card.id, client_ref: card.client_ref, status: "active" });
  return Response.json(
    {
      card: publicCard(card),
      charged_usd: price,
      balance_usd: store().balance_usd,
      livemode: false,
    },
    { status: 201 },
  );
}

async function topupCard(card: SandboxCard, request: Request): Promise<Response> {
  tickCard(card);
  const body = (await request.json().catch(() => null)) as { amount?: number } | null;
  if (!body || typeof body.amount !== "number") {
    return error(400, "BAD_JSON", "Check the request body.");
  }
  const min = card.first_topup_done ? DEFAULT_PRICING.topup_min_usd : card.first_topup_min_usd || 10;
  if (body.amount < min) {
    return error(400, "BAD_AMOUNT", `Top-up must be at least ${min} USD.`);
  }
  const charged = topupCharge(body.amount, DEFAULT_PRICING);
  if (store().balance_usd < charged) {
    return error(402, "INSUFFICIENT_BALANCE", "Your API balance is too low. Add funds.");
  }
  applyTopup(card, body.amount, true);
  return Response.json(
    {
      card_id: card.id,
      amount_usd: body.amount,
      charged_usd: charged,
      status: "processing",
      balance_usd: store().balance_usd,
      livemode: false,
    },
    { status: 202 },
  );
}

async function createPayment(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return error(400, "BAD_JSON", "Check the request body.");
  const amount = Number(body.amount_usd);
  const cardId = typeof body.card_id === "string" ? body.card_id : undefined;
  const type = (body.type as string) || (cardId ? "topup" : "card");
  if (!Number.isFinite(amount)) return error(400, "BAD_AMOUNT", "amount_usd is required.");

  if (type === "card") {
    if (amount < 10) return error(400, "BAD_AMOUNT", "A new virtual card needs a first load of at least 10 USD.");
    if (!body.phone && !body.cardholder) {
      return error(400, "PHONE_REQUIRED", "New cards need the customer's mobile number in phone.");
    }
    if (body.phone && !validPhone(String(body.phone))) {
      return error(400, "BAD_PHONE", "phone must be an international mobile number, e.g. +14155550123.");
    }
  } else {
    if (!cardId) return error(400, "BAD_REQUEST", "card_id is required for a top-up payment.");
    const card = store().cards.get(cardId);
    if (!card) return error(404, "CARD_NOT_FOUND", "No such card on your account.");
    const min = card.first_topup_done ? 9 : 10;
    if (amount < min) return error(400, "BAD_AMOUNT", `Top-up must be at least ${min} USD.`);
  }

  const price = type === "card" ? newCardCharge(amount, DEFAULT_PRICING) : topupCharge(amount, DEFAULT_PRICING);
  const fee = 0;
  const payAmount = Number((price + fee).toFixed(2));
  const id = newId("pay");
  const payAddress = "VbBr1dgeSandbox111111111111111111111111111";
  const payment: SandboxPayment = {
    id,
    object: "payment",
    status: "waiting",
    purpose: type === "card" ? "card" : "topup",
    card_type: type === "card" ? "standard" : null,
    card_id: cardId ?? null,
    amount_usd: amount,
    price_usd: price,
    fee_usd: fee,
    pay_amount: payAmount,
    pay_currency: "USDC",
    pay_network: "solana",
    pay_address: payAddress,
    checkout_url: `https://vibed.cards/pay/${id}`,
    solana_pay_url: `solana:${payAddress}?amount=${payAmount}&spl-token=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&label=VibeBridge`,
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    client_ref: typeof body.client_ref === "string" ? body.client_ref : null,
    created_ms: Date.now(),
    phone: typeof body.phone === "string" ? body.phone : undefined,
    email: typeof body.email === "string" ? body.email : undefined,
    name: typeof body.name === "string" ? body.name : undefined,
    livemode: false,
  };
  store().payments.set(id, payment);
  emit("payment.created", {
    payment: {
      id,
      status: "waiting",
      purpose: payment.purpose,
      amount_usd: amount,
      client_ref: payment.client_ref,
    },
  });
  return Response.json(payment, { status: 201 });
}

export function sandboxPay(paymentId: string): Response {
  const payment = store().payments.get(paymentId);
  if (!payment) return error(404, "PAYMENT_NOT_FOUND", "No such payment on your account.");
  if (payment.status !== "waiting") {
    return Response.json({ ...payment, livemode: false });
  }
  payment.status = "paid";
  payment.paid_ms = Date.now();
  payment.received_usdc = payment.pay_amount;
  emit("payment.paid", {
    payment: { id: payment.id, status: "paid", card_id: payment.card_id, client_ref: payment.client_ref },
  });
  return Response.json({ ...payment, livemode: false });
}

export function sandboxActivate(cardId: string): Response {
  const card = store().cards.get(cardId);
  if (!card) return error(404, "CARD_NOT_FOUND", "No such card on your account.");
  card.activate_at = Date.now();
  tickCard(card);
  return Response.json(publicCard(card));
}

export function sandboxSimulateTransaction(
  cardId: string,
  input: { amount_usd: number; merchant: string; outcome: "approved" | "declined" },
): Response {
  const card = store().cards.get(cardId);
  if (!card) return error(404, "CARD_NOT_FOUND", "No such card on your account.");
  tickCard(card);
  if (card.activation_pending) {
    return error(409, "CARD_NOT_ACTIVE", "The virtual card is still switching on.");
  }
  if (card.frozen) {
    input.outcome = "declined";
  }
  const approved = input.outcome === "approved";
  if (approved) {
    card.balance_usd = Number(((card.balance_usd || 0) - Math.abs(input.amount_usd)).toFixed(2));
  }
  const tx: VibedTransaction = {
    id: newId("tx"),
    description: input.merchant,
    amount_usd: approved ? -Math.abs(input.amount_usd) : 0,
    status: approved ? "success" : "declined",
    decline_reason: approved ? null : card.frozen ? "CARD_FROZEN" : "DECLINED",
    date: nowIso(),
  };
  const txs = store().transactions.get(card.id) || [];
  txs.unshift(tx);
  store().transactions.set(card.id, txs);
  emit("card.transaction", {
    card_id: card.id,
    client_ref: card.client_ref,
    amount_usd: tx.amount_usd,
    description: tx.description,
    status: tx.status,
  });
  if (approved) {
    const code: VibedCode = { code: randomDigits(6), kind: "payment_3ds", received_at: nowIso() };
    const codes = store().codes.get(card.id) || [];
    codes.unshift(code);
    store().codes.set(card.id, codes);
    emit("card.otp", { card_id: card.id, client_ref: card.client_ref, code: code.code, kind: code.kind });
  }
  return Response.json({ transaction: tx, card: publicCard(card), livemode: false });
}

export function sandboxIssueOtp(cardId: string): Response {
  const card = store().cards.get(cardId);
  if (!card) return error(404, "CARD_NOT_FOUND", "No such card on your account.");
  const code: VibedCode = { code: randomDigits(6), kind: "payment_3ds", received_at: nowIso() };
  const codes = store().codes.get(card.id) || [];
  codes.unshift(code);
  store().codes.set(card.id, codes);
  emit("card.otp", { card_id: card.id, client_ref: card.client_ref, code: code.code, kind: code.kind });
  return Response.json({ codes: [code], livemode: false });
}
