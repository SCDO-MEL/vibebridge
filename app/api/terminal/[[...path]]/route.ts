import { jsonError, readJson } from "@/lib/http";
import { getTerminalKey, VIBED_TERMINAL_BASE } from "@/lib/runtime";
import {
  demoCandles,
  demoHolders,
  demoQuote,
  demoSearch,
  demoToken,
  demoTrades,
  DEMO_TOKENS,
} from "@/lib/terminal/demo";

async function proxyTerminal(request: Request, path: string) {
  const key = getTerminalKey();
  if (!key) return null;
  const url = new URL(request.url);
  const upstream = await fetch(`${VIBED_TERMINAL_BASE}${path}${url.search}`, {
    method: request.method,
    headers: {
      "x-vibed-key": key,
      Accept: "application/json",
      ...(request.method !== "GET" ? { "Content-Type": "application/json" } : {}),
    },
    body: request.method === "GET" ? undefined : await request.text(),
    cache: "no-store",
  });
  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { "Content-Type": upstream.headers.get("Content-Type") || "application/json" },
  });
}

function demoResponse(path: string, request: Request, body?: Record<string, unknown> | null) {
  const url = new URL(request.url);
  if (path === "/config" || path === "") {
    return Response.json({
      name: "VibeBridge",
      logo_url: null,
      accent_color: "#14F195",
      fee_percent: 0.7,
      show_powered_by: true,
      hosted_url: "https://vibed.cards/t/vibebridge",
      demo: true,
    });
  }
  if (path === "/tokens") {
    return Response.json({ tokens: DEMO_TOKENS, demo: true });
  }
  if (path === "/search") {
    const q = url.searchParams.get("q") || "";
    if (q.length < 2) return jsonError(400, "BAD_REQUEST", "q must be 2 to 64 characters.");
    return Response.json({ tokens: demoSearch(q), demo: true });
  }
  const tokenMatch = path.match(/^\/tokens\/([^/]+)(?:\/(candles|trades|holders))?$/);
  if (tokenMatch) {
    const mint = decodeURIComponent(tokenMatch[1]);
    const extra = tokenMatch[2];
    const token = demoToken(mint);
    if (!extra) {
      if (!token) return jsonError(404, "NOT_FOUND", "Token not found.");
      return Response.json({ ...token, demo: true });
    }
    if (extra === "candles") {
      return Response.json({ candles: demoCandles(mint, url.searchParams.get("tf") || "5m"), demo: true });
    }
    if (extra === "trades") return Response.json({ trades: demoTrades(mint), demo: true });
    if (extra === "holders") return Response.json({ holders: demoHolders(), demo: true });
  }
  if (path === "/quote" && body) {
    return Response.json({
      ...demoQuote({
        side: (body.side as "buy" | "sell") || "buy",
        usd: typeof body.usd === "number" ? body.usd : undefined,
        amount: typeof body.amount === "string" ? body.amount : undefined,
        mint: String(body.mint || ""),
      }),
      demo: true,
    });
  }
  if (path === "/build" && body) {
    const quote = demoQuote({
      side: (body.side as "buy" | "sell") || "buy",
      usd: typeof body.usd === "number" ? body.usd : undefined,
      amount: typeof body.amount === "string" ? body.amount : undefined,
      mint: String(body.mint || ""),
    });
    return Response.json({
      transaction: Buffer.from(`sandbox-trade-${Date.now()}`).toString("base64"),
      fingerprint: `fp_${Date.now()}`,
      quote: quote.quote,
      demo: true,
    });
  }
  if (path === "/submit") {
    return Response.json({
      signature: `Sandbox${Date.now()}Signature111111111111111111111111`,
      recorded: true,
      simulated: Boolean(body?.simulate),
      demo: true,
    });
  }
  return jsonError(404, "NOT_FOUND", "No such terminal endpoint.");
}

export async function GET(request: Request, ctx: RouteContext<"/api/terminal/[[...path]]">) {
  const params = await ctx.params;
  const path = `/${(params.path || []).join("/")}`;
  const live = await proxyTerminal(request, path === "/" ? "/config" : path);
  if (live) {
    if (live.ok) return live;
    return demoResponse(path === "/" ? "/config" : path, request);
  }
  return demoResponse(path === "/" ? "/config" : path, request);
}

export async function POST(request: Request, ctx: RouteContext<"/api/terminal/[[...path]]">) {
  const params = await ctx.params;
  const path = `/${(params.path || []).join("/")}`;
  const body = await readJson<Record<string, unknown>>(request);

  if (path === "/submit" && body?.simulate) {
    const quoteBody = {
      wallet: body.wallet,
      mint: body.mint,
      side: body.side || "buy",
      usd: body.usd,
      amount: body.amount,
    };
    const quoteRequest = new Request(request.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(quoteBody),
    });
    const liveQuote = await proxyTerminal(quoteRequest, "/quote");
    const quotePayload =
      liveQuote && liveQuote.ok
        ? ((await liveQuote.json().catch(() => null)) as Record<string, unknown> | null)
        : null;
    return Response.json({
      signature: `Sandbox${Date.now()}Signature111111111111111111111111`,
      recorded: true,
      simulated: true,
      quote: quotePayload?.quote ?? null,
      live_quote: Boolean(quotePayload?.quote),
    });
  }

  if (getTerminalKey()) {
    const liveRequest = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: body === null ? undefined : JSON.stringify(body ?? {}),
    });
    const live = await proxyTerminal(liveRequest, path);
    if (live && (live.ok || live.status < 500)) return live;
  }
  return demoResponse(path, request, body);
}
