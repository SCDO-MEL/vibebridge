import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { isLocalSandbox } from "./runtime";
import { readCookie } from "./session";
import { requireViewer } from "./viewer";
import type { VibedCode, VibedPayment, VibedTransaction, WebhookEventRecord } from "./types";

export const SANDBOX_COOKIE = "vibebridge_sandbox";
export const SANDBOX_COOKIE_MAX_BYTES = 3500;
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;
const LIST_CAP = 5;

export type SandboxCardRecord = {
  id: string;
  status: string;
  type: string;
  wallet_method: string;
  first_topup_min_usd: number;
  client_ref: string | null;
  name: string | null;
  email: string | null;
  created_at: string;
  frozen: boolean;
  activation_pending?: boolean;
  last4: string | null;
  expiry: string | null;
  balance_usd: number | null;
  livemode: false;
  number: string;
  cvv: string;
  phone?: string;
  first_topup_done: boolean;
  activate_at?: number;
  created_ms: number;
};

export type SandboxPaymentRecord = VibedPayment & {
  created_ms: number;
  paid_ms?: number;
  phone?: string;
  email?: string;
  name?: string;
};

export type SandboxStore = {
  sub: string;
  cards: Map<string, SandboxCardRecord>;
  payments: Map<string, SandboxPaymentRecord>;
  transactions: Map<string, VibedTransaction[]>;
  codes: Map<string, VibedCode[]>;
  events: WebhookEventRecord[];
  balance_usd: number;
  dirty: boolean;
};

type CompactCard = {
  id: string;
  st: string;
  cr: string | null;
  nm: string | null;
  em: string | null;
  ph?: string;
  ca: string;
  cm: number;
  fr: 0 | 1;
  ft: 0 | 1;
  ap?: 0 | 1;
  aa?: number;
  n: string;
  cv: string;
  l4: string | null;
  ex: string | null;
  bu: number | null;
};

type CompactPayment = {
  id: string;
  st: string;
  pu: string;
  cid: string | null;
  au: number;
  pr: number;
  pa: number;
  cr: string | null;
  cm: number;
  pm?: number;
  ph?: string;
  em?: string;
  nm?: string;
  ru?: number;
  xa: string;
};

type CompactTx = { i: string; d: string; a: number; s: string; r: string | null; t: string };
type CompactCode = { c: string; k: string; t: string };
type CompactEvent = {
  i: string;
  t: string;
  c: string;
  d: Record<string, unknown>;
  v: 0 | 1;
  s: WebhookEventRecord["source"];
  r: string;
};

type CompactState = {
  v: 1;
  sub: string;
  bal: number;
  card?: CompactCard;
  pay?: CompactPayment;
  txs: CompactTx[];
  codes: CompactCode[];
  evs: CompactEvent[];
};

const sandboxAls = new AsyncLocalStorage<SandboxStore>();

export function getSandboxStore(): SandboxStore {
  const store = sandboxAls.getStore();
  if (!store) {
    throw new Error("Local Sandbox state is only available inside a request.");
  }
  return store;
}

export function markSandboxDirty(): void {
  const store = sandboxAls.getStore();
  if (store) store.dirty = true;
}

export function emptySandboxStore(sub: string): SandboxStore {
  return {
    sub,
    cards: new Map(),
    payments: new Map(),
    transactions: new Map(),
    codes: new Map(),
    events: [],
    balance_usd: 1000,
    dirty: false,
  };
}

function cookieSecret(): string {
  const configured = process.env.VIBED_WEBHOOK_SECRET?.trim();
  if (configured) return configured;
  const appId = process.env.CURSOR_APP_ID?.trim();
  if (appId) return createHmac("sha256", appId).update("vibebridge_sandbox").digest("hex");
  return createHmac("sha256", "vibebridge-local-sandbox").update("cookie-v1").digest("hex");
}

function aesKey(): Buffer {
  return createHmac("sha256", cookieSecret()).update("aes-256-gcm").digest();
}

function macKey(): Buffer {
  return createHmac("sha256", cookieSecret()).update("hmac-sha256").digest();
}

function cap<T>(items: T[]): T[] {
  return items.slice(0, LIST_CAP);
}

function compactEventData(data: Record<string, unknown>): Record<string, unknown> {
  const payment = data.payment && typeof data.payment === "object" ? (data.payment as Record<string, unknown>) : null;
  const compact: Record<string, unknown> = {};
  if (typeof data.card_id === "string") compact.card_id = data.card_id;
  if (typeof data.client_ref === "string") compact.client_ref = data.client_ref;
  if (typeof data.status === "string") compact.status = data.status;
  if (typeof data.amount_usd === "number") compact.amount_usd = data.amount_usd;
  if (typeof data.charged_usd === "number") compact.charged_usd = data.charged_usd;
  if (typeof data.description === "string") compact.description = data.description;
  if (typeof data.kind === "string") compact.kind = data.kind;
  if (typeof data.code === "string") compact.code = data.code;
  if (typeof data.message === "string") compact.message = data.message;
  if (payment) {
    compact.payment = {
      id: payment.id,
      status: payment.status,
      purpose: payment.purpose,
      card_id: payment.card_id,
      client_ref: payment.client_ref,
      amount_usd: payment.amount_usd,
    };
  }
  return compact;
}

export function serializeSandboxStore(store: SandboxStore): CompactState {
  const card = [...store.cards.values()].sort((a, b) => b.created_ms - a.created_ms)[0];
  const pay = [...store.payments.values()].sort((a, b) => b.created_ms - a.created_ms)[0];
  const cardId = card?.id;
  return {
    v: 1,
    sub: store.sub,
    bal: store.balance_usd,
    card: card
      ? {
          id: card.id,
          st: card.status,
          cr: card.client_ref ?? null,
          nm: card.name ?? null,
          em: card.email ?? null,
          ph: card.phone,
          ca: card.created_at,
          cm: card.created_ms,
          fr: card.frozen ? 1 : 0,
          ft: card.first_topup_done ? 1 : 0,
          ap: card.activation_pending ? 1 : 0,
          aa: card.activate_at,
          n: card.number,
          cv: card.cvv,
          l4: card.last4 ?? null,
          ex: card.expiry ?? null,
          bu: card.balance_usd ?? null,
        }
      : undefined,
    pay: pay
      ? {
          id: pay.id,
          st: pay.status,
          pu: pay.purpose || "card",
          cid: pay.card_id ?? null,
          au: pay.amount_usd || 0,
          pr: pay.price_usd || 0,
          pa: pay.pay_amount || 0,
          cr: pay.client_ref ?? null,
          cm: pay.created_ms,
          pm: pay.paid_ms,
          ph: pay.phone,
          em: pay.email,
          nm: pay.name,
          ru: pay.received_usdc,
          xa: pay.expires_at || new Date(pay.created_ms + 86400000).toISOString(),
        }
      : undefined,
    txs: cap(cardId ? store.transactions.get(cardId) || [] : []).map((tx) => ({
      i: tx.id,
      d: tx.description,
      a: tx.amount_usd,
      s: tx.status,
      r: tx.decline_reason,
      t: tx.date,
    })),
    codes: cap(cardId ? store.codes.get(cardId) || [] : []).map((code) => ({
      c: code.code,
      k: code.kind,
      t: code.received_at,
    })),
    evs: cap(store.events).map((event) => ({
      i: event.id,
      t: event.type,
      c: event.created_at,
      d: compactEventData(event.data),
      v: event.verified ? 1 : 0,
      s: event.source,
      r: event.received_at,
    })),
  };
}

function expandPayment(pay: CompactPayment): SandboxPaymentRecord {
  const payAddress = "VbBr1dgeSandbox111111111111111111111111111";
  return {
    id: pay.id,
    object: "payment",
    status: pay.st,
    purpose: pay.pu,
    card_type: pay.pu === "card" ? "standard" : null,
    card_id: pay.cid,
    amount_usd: pay.au,
    price_usd: pay.pr,
    fee_usd: 0,
    pay_amount: pay.pa,
    pay_currency: "USDC",
    pay_network: "solana",
    pay_address: payAddress,
    checkout_url: `https://vibed.cards/pay/${pay.id}`,
    solana_pay_url: `solana:${payAddress}?amount=${pay.pa}&spl-token=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&label=VibeBridge`,
    expires_at: pay.xa,
    received_usdc: pay.ru,
    client_ref: pay.cr,
    created_ms: pay.cm,
    paid_ms: pay.pm,
    phone: pay.ph,
    email: pay.em,
    name: pay.nm,
    livemode: false,
  };
}

export function hydrateSandboxStore(sub: string, compact: CompactState | null): SandboxStore {
  const store = emptySandboxStore(sub);
  if (!compact || compact.v !== 1 || compact.sub !== sub) return store;
  store.balance_usd = typeof compact.bal === "number" ? compact.bal : 1000;
  if (compact.card) {
    const card: SandboxCardRecord = {
      id: compact.card.id,
      status: compact.card.st,
      type: "standard",
      wallet_method: "link",
      first_topup_min_usd: 10,
      client_ref: compact.card.cr,
      name: compact.card.nm,
      email: compact.card.em,
      created_at: compact.card.ca,
      frozen: compact.card.fr === 1,
      activation_pending: compact.card.ap === 1,
      last4: compact.card.l4,
      expiry: compact.card.ex,
      balance_usd: compact.card.bu,
      livemode: false,
      number: compact.card.n,
      cvv: compact.card.cv,
      phone: compact.card.ph,
      first_topup_done: compact.card.ft === 1,
      activate_at: compact.card.aa,
      created_ms: compact.card.cm,
    };
    store.cards.set(card.id, card);
    store.transactions.set(
      card.id,
      (compact.txs || []).map((tx) => ({
        id: tx.i,
        description: tx.d,
        amount_usd: tx.a,
        status: tx.s,
        decline_reason: tx.r,
        date: tx.t,
      })),
    );
    store.codes.set(
      card.id,
      (compact.codes || []).map((code) => ({
        code: code.c,
        kind: code.k,
        received_at: code.t,
      })),
    );
  }
  if (compact.pay) store.payments.set(compact.pay.id, expandPayment(compact.pay));
  store.events = (compact.evs || []).map((event) => ({
    id: event.i,
    type: event.t,
    created_at: event.c,
    data: event.d || {},
    verified: event.v === 1,
    source: event.s,
    received_at: event.r,
  }));
  return store;
}

function signPacked(packed: string): string {
  return createHmac("sha256", macKey()).update(packed).digest("base64url");
}

function macEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function sealSandboxCookie(store: SandboxStore): string {
  let compact = serializeSandboxStore(store);
  let packed = encryptCompact(compact);
  while (Buffer.byteLength(packed, "utf8") > SANDBOX_COOKIE_MAX_BYTES - 80 && compact.evs.length > 0) {
    compact = { ...compact, evs: compact.evs.slice(0, -1) };
    packed = encryptCompact(compact);
  }
  const mac = signPacked(packed);
  return `v1.${packed}.${mac}`;
}

function encryptCompact(compact: CompactState): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", aesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(compact), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function openSandboxCookie(value: string | null | undefined, sub: string): CompactState | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const packed = parts[1];
  const mac = parts[2];
  if (!packed || !mac || !macEqual(signPacked(packed), mac)) return null;
  try {
    const raw = Buffer.from(packed, "base64url");
    if (raw.length < 28) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", aesKey(), iv);
    decipher.setAuthTag(tag);
    const json = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(json) as CompactState;
    if (parsed?.v !== 1 || parsed.sub !== sub) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function sandboxCookieHeader(value: string, request: Request): string {
  const secure =
    new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  const parts = [
    `${SANDBOX_COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${COOKIE_MAX_AGE}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function readSandboxCookieValue(request: Request): string | null {
  return readCookie(request.headers.get("cookie"), SANDBOX_COOKIE);
}

export function attachSandboxCookie(response: Response, request: Request, store: SandboxStore): Response {
  const headers = new Headers(response.headers);
  headers.append("Set-Cookie", sandboxCookieHeader(sealSandboxCookie(store), request));
  headers.set("Cache-Control", "private, no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export async function withLocalSandbox(request: Request, run: () => Promise<Response>): Promise<Response> {
  if (!isLocalSandbox()) return run();
  if (sandboxAls.getStore()) return run();

  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const compact = openSandboxCookie(readSandboxCookieValue(request), viewer.sub);
  const store = hydrateSandboxStore(viewer.sub, compact);
  return sandboxAls.run(store, async () => {
    const response = await run();
    if (store.dirty) return attachSandboxCookie(response, request, store);
    return response;
  });
}

export function rememberSandboxEvent(event: WebhookEventRecord): void {
  const store = sandboxAls.getStore();
  if (!store) return;
  if (store.events.some((item) => item.id === event.id)) return;
  store.events.unshift(event);
  store.events = cap(store.events);
  store.dirty = true;
}

export function listSandboxEvents(): WebhookEventRecord[] {
  return getSandboxStore().events;
}
