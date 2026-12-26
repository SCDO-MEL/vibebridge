"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CandleChart } from "@/components/CandleChart";
import { QrBlock } from "@/components/QrBlock";
import { api, ApiError } from "@/lib/client/api";
import {
  approveErc20,
  connectEvm,
  connectSolana,
  sendEvmTransaction,
  signSolanaTransaction,
  switchEvmChain,
} from "@/lib/client/wallets";
import { CHAINS, CHAIN_LIST, tokenAddress, tokenDecimals, toBaseUnits } from "@/lib/chains";
import { classNames, compactUsd, formatDuration, formatPct, groupPan, maskPan, shortAddr, usd } from "@/lib/format";
import type {
  BridgeChainId,
  BridgeQuoteResponse,
  BridgeToken,
  JourneyStep,
  TerminalCandle,
  TerminalHolder,
  TerminalToken,
  TerminalTrade,
  VibedCard,
  VibedCode,
  VibedPayment,
  VibedPricing,
  VibedTransaction,
  WebhookEventRecord,
} from "@/lib/types";

type ModeInfo = {
  mode: "live" | "local_sandbox";
  label: string;
  terminal: "live" | "demo";
  terminalLabel: string;
  hostedTerminalUrl?: string;
};

type Tab = "trending" | "new" | "stocks";

const CLIENT_REF = "vibebridge_demo_user";
const DEMO_PHONE = "+14155550123";
const QUOTE_WALLET = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

export function VibeBridgeApp({
  initialMode,
  initialPricing,
  initialTokens,
}: {
  initialMode: ModeInfo;
  initialPricing: VibedPricing;
  initialTokens: TerminalToken[];
}) {
  const [mode] = useState<ModeInfo | null>(initialMode);
  const [pricing] = useState<VibedPricing | null>(initialPricing);
  const [step, setStep] = useState<JourneyStep>(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sandboxDemo, setSandboxDemo] = useState(false);

  const [fromChain, setFromChain] = useState<BridgeChainId>("base");
  const [fromToken, setFromToken] = useState<BridgeToken>("USDC");
  const [amount, setAmount] = useState(100);
  const [amountInput, setAmountInput] = useState("100");
  const [quote, setQuote] = useState<BridgeQuoteResponse | null>(null);
  const [bridgeTx, setBridgeTx] = useState<string | null>(null);

  const [evmAddress, setEvmAddress] = useState<string | null>(null);
  const [solAddress, setSolAddress] = useState<string | null>(null);
  const [solWallet, setSolWallet] = useState<string | null>(null);

  const [email, setEmail] = useState("judge@vibebridge.app");
  const [phone, setPhone] = useState(DEMO_PHONE);
  const [cardName, setCardName] = useState("Ying");
  const [loadAmount, setLoadAmount] = useState(50);
  const [payment, setPayment] = useState<VibedPayment | null>(null);

  const [card, setCard] = useState<VibedCard | null>(null);
  const [revealed, setRevealed] = useState<VibedCard | null>(null);
  const [transactions, setTransactions] = useState<VibedTransaction[]>([]);
  const [codes, setCodes] = useState<VibedCode[]>([]);
  const [walletLink, setWalletLink] = useState<string | null>(null);

  const [tokens, setTokens] = useState<TerminalToken[]>(initialTokens);
  const [tab, setTab] = useState<Tab>("trending");
  const [search, setSearch] = useState("");
  const [selectedMint, setSelectedMint] = useState<string | null>(initialTokens[0]?.mint ?? null);
  const [candles, setCandles] = useState<TerminalCandle[]>([]);
  const [tf, setTf] = useState("5m");
  const [trades, setTrades] = useState<TerminalTrade[]>([]);
  const [holders, setHolders] = useState<TerminalHolder[]>([]);
  const [tradeSide, setTradeSide] = useState<"buy" | "sell">("buy");
  const [tradeUsd, setTradeUsd] = useState(25);
  const [tradeQuote, setTradeQuote] = useState<string | null>(null);
  const [lastSig, setLastSig] = useState<string | null>(null);
  const [takeProfitUsd, setTakeProfitUsd] = useState(0);

  const [events, setEvents] = useState<WebhookEventRecord[]>([]);

  const selectedToken = tokens.find((token) => token.mint === selectedMint) || null;

  const showError = (err: unknown) => {
    if (err instanceof ApiError) setError(`${err.status} ${err.code}: ${err.message}`);
    else if (err instanceof Error) setError(err.message);
    else setError("Something went wrong.");
  };

  const refreshEvents = useCallback(async () => {
    const payload = await api<{ data: WebhookEventRecord[] }>("/api/vibed/webhooks/events");
    setEvents(payload.data);
  }, []);

  const refreshCard = useCallback(async (cardId: string) => {
    const next = await api<VibedCard>(`/api/vibed/cards/${cardId}`);
    setCard(next);
    const [tx, otp] = await Promise.all([
      api<{ data: VibedTransaction[] }>(`/api/vibed/cards/${cardId}/transactions`),
      api<{ codes: VibedCode[] }>(`/api/vibed/cards/${cardId}/codes`),
    ]);
    setTransactions(tx.data || []);
    setCodes(otp.codes || []);
    return next;
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      refreshEvents().catch(() => undefined);
    }, 2500);
    return () => clearInterval(timer);
  }, [refreshEvents]);

  useEffect(() => {
    if (!payment || ["completed", "failed", "expired", "underpaid"].includes(payment.status)) return;
    const timer = setInterval(async () => {
      try {
        const next = await api<VibedPayment>(`/api/vibed/payments/${payment.id}`);
        setPayment(next);
        if (next.card_id) {
          const nextCard = await refreshCard(next.card_id);
          if (next.status === "completed") {
            setStep(nextCard.activation_pending ? 3 : 3);
          }
        }
      } catch (err) {
        showError(err);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [payment, refreshCard]);

  useEffect(() => {
    if (!card?.id || !card.activation_pending) return;
    const timer = setInterval(() => {
      refreshCard(card.id).catch(showError);
    }, 4000);
    return () => clearInterval(timer);
  }, [card?.id, card?.activation_pending, refreshCard]);

  useEffect(() => {
    api<{ tokens: TerminalToken[] }>("/api/terminal/tokens")
      .then((payload) => {
        if (!payload.tokens?.length) return;
        setTokens((current) =>
          payload.tokens.map((token) => {
            const previous = current.find((item) => item.mint === token.mint);
            if (!previous) return token;
            return {
              ...previous,
              ...token,
              price: token.price ?? previous.price,
              change24h: token.change24h ?? previous.change24h,
              mcap: token.mcap ?? previous.mcap,
              volume24h: token.volume24h ?? previous.volume24h,
            };
          }),
        );
        setSelectedMint((current) => current || payload.tokens[0]?.mint || null);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!selectedMint) return;
    Promise.allSettled([
      api<{ candles: TerminalCandle[] }>(`/api/terminal/tokens/${selectedMint}/candles?tf=${tf}`),
      api<{ trades: TerminalTrade[] }>(`/api/terminal/tokens/${selectedMint}/trades`),
      api<{ holders: TerminalHolder[] }>(`/api/terminal/tokens/${selectedMint}/holders`),
    ]).then(([c, t, h]) => {
      if (c.status === "fulfilled") setCandles(c.value.candles || []);
      if (t.status === "fulfilled") setTrades(t.value.trades || []);
      if (h.status === "fulfilled") setHolders(h.value.holders || []);
      else setHolders([]);
    });
  }, [selectedMint, tf]);

  const visibleTokens = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = tokens;
    if (tab === "trending") list = [...tokens].sort((a, b) => (a.trendingRank || 99) - (b.trendingRank || 99));
    if (tab === "new") list = tokens.filter((token) => token.listedAt);
    if (tab === "stocks") list = tokens.filter((token) => token.stock);
    if (q) {
      list = list.filter(
        (token) =>
          token.symbol.toLowerCase().includes(q) ||
          token.name.toLowerCase().includes(q) ||
          token.mint.toLowerCase().includes(q),
      );
    }
    return list;
  }, [tokens, tab, search]);

  async function fetchQuote() {
    setBusy("quote");
    setError(null);
    try {
      const next = await api<BridgeQuoteResponse>("/api/bridge/quote", {
        method: "POST",
        body: JSON.stringify({
          fromChain,
          fromToken,
          amount,
          fromAddress: evmAddress,
          toAddress: solAddress,
        }),
      });
      setQuote(next);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function executeBridge() {
    if (!quote) return;
    setBusy("bridge");
    setError(null);
    try {
      if (sandboxDemo || !evmAddress) {
        await new Promise((resolve) => setTimeout(resolve, 1600));
        setBridgeTx("sandbox-bridge-" + Date.now());
        setStep(2);
        return;
      }
      await switchEvmChain(CHAINS[fromChain].evmChainId);
      const selected = quote.selected;
      if (fromToken === "USDC" && selected.approvalAddress) {
        await approveErc20({
          from: evmAddress,
          token: tokenAddress(fromChain, fromToken),
          spender: selected.approvalAddress,
          amount: toBaseUnits(amount, tokenDecimals(fromChain, fromToken)),
        });
      }
      if (!selected.transaction?.to || !selected.transaction.data) {
        throw new Error("This quote has no executable transaction. Refresh the quote or use Sandbox Guided Demo.");
      }
      const hash = await sendEvmTransaction({
        from: evmAddress,
        to: selected.transaction.to,
        data: selected.transaction.data,
        value: selected.transaction.value,
      });
      setBridgeTx(hash);
      setStep(2);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function createCheckout(kind: "card" | "topup", topupAmount = loadAmount) {
    setBusy("pay");
    setError(null);
    try {
      const body =
        kind === "card"
          ? {
              type: "card",
              amount_usd: topupAmount,
              client_ref: CLIENT_REF,
              email,
              name: cardName,
              phone,
            }
          : {
              type: "topup",
              card_id: card?.id,
              amount_usd: topupAmount,
              client_ref: CLIENT_REF,
            };
      const created = await api<VibedPayment>("/api/vibed/payments", {
        method: "POST",
        body: JSON.stringify(body),
      });
      setPayment(created);
      setStep(2);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function simulatePay() {
    if (!payment) return;
    setBusy("simulate-pay");
    try {
      const next = await api<VibedPayment>("/api/vibed/sandbox/pay", {
        method: "POST",
        body: JSON.stringify({ payment_id: payment.id }),
      });
      setPayment(next);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function revealCard() {
    if (!card) return;
    setBusy("reveal");
    try {
      const next = await api<VibedCard>(`/api/vibed/cards/${card.id}?reveal=true`, {
        headers: { "x-cardholder-reveal": "1" },
      });
      setRevealed(next);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function toggleFreeze() {
    if (!card) return;
    setBusy("freeze");
    try {
      await api(`/api/vibed/cards/${card.id}/${card.frozen ? "unfreeze" : "freeze"}`, { method: "POST", body: "{}" });
      await refreshCard(card.id);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function prepareWallet() {
    if (!card) return;
    setBusy("wallet");
    setWalletLink(null);
    try {
      const next = await api<{ wallet_link: string }>(`/api/vibed/cards/${card.id}/wallet-code`, {
        method: "POST",
        body: "{}",
      });
      setWalletLink(next.wallet_link);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function quoteTrade() {
    if (!selectedToken) return;
    setBusy("trade-quote");
    try {
      const payload = await api<{ quote: { amountOut: string; feeOut: string; route: string[] } }>("/api/terminal/quote", {
        method: "POST",
        body: JSON.stringify({
          wallet: solAddress || QUOTE_WALLET,
          mint: selectedToken.mint,
          side: tradeSide,
          usd: tradeSide === "buy" ? tradeUsd : undefined,
          amount:
            tradeSide === "sell" && selectedToken.price
              ? Math.round(tradeUsd / selectedToken.price * 10 ** selectedToken.decimals).toString()
              : undefined,
        }),
      });
      const out = Number(payload.quote.amountOut) / (tradeSide === "buy" ? 10 ** selectedToken.decimals : 1_000_000);
      setTradeQuote(
        `${tradeSide === "buy" ? out.toFixed(4) + " " + selectedToken.symbol : usd(out)} via ${payload.quote.route.join(" → ")}`,
      );
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function submitTrade() {
    if (!selectedToken) return;
    setBusy("trade");
    setError(null);
    try {
      const simulate = sandboxDemo || !solAddress || solWallet === "Sandbox";
      const wallet = solAddress || QUOTE_WALLET;
      const body = {
        wallet,
        mint: selectedToken.mint,
        side: tradeSide,
        usd: tradeSide === "buy" ? tradeUsd : undefined,
        amount:
          tradeSide === "sell" && selectedToken.price
            ? Math.round((tradeUsd / selectedToken.price) * 10 ** selectedToken.decimals).toString()
            : undefined,
      };
      const quoted = await api<{ quote: { amountOut: string; feeOut: string; route: string[] } }>("/api/terminal/quote", {
        method: "POST",
        body: JSON.stringify(body),
      });
      const out = Number(quoted.quote.amountOut) / (tradeSide === "buy" ? 10 ** selectedToken.decimals : 1_000_000);
      setTradeQuote(
        `${tradeSide === "buy" ? out.toFixed(4) + " " + selectedToken.symbol : usd(out)} via ${quoted.quote.route.join(" → ")}`,
      );

      if (simulate) {
        const submitted = await api<{ signature: string }>("/api/terminal/submit", {
          method: "POST",
          body: JSON.stringify({ ...body, simulate: true }),
        });
        setLastSig(submitted.signature);
        setTakeProfitUsd(Math.max(tradeUsd, 10));
        setStep(4);
        return;
      }

      const built = await api<{ transaction: string; fingerprint: string }>("/api/terminal/build", {
        method: "POST",
        body: JSON.stringify(body),
      });
      const signed = await signSolanaTransaction(built.transaction);
      const submitted = await api<{ signature: string }>("/api/terminal/submit", {
        method: "POST",
        body: JSON.stringify({
          wallet,
          mint: selectedToken.mint,
          signed_transaction: signed,
          fingerprint: built.fingerprint,
        }),
      });
      setLastSig(submitted.signature);
      if (tradeSide === "sell") setTakeProfitUsd(tradeUsd);
      setStep(4);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function takeProfitTopUp() {
    if (!card) return;
    setBusy("pay");
    setError(null);
    try {
      const topupAmount = Math.max(card.last4 ? 9 : 10, Math.min(takeProfitUsd, 50));
      const created = await api<VibedPayment>("/api/vibed/payments", {
        method: "POST",
        body: JSON.stringify({
          type: "topup",
          card_id: card.id,
          amount_usd: topupAmount,
          client_ref: CLIENT_REF,
        }),
      });
      setPayment(created);
      setStep(2);
      if (mode?.mode === "local_sandbox" || sandboxDemo) {
        const paid = await api<VibedPayment>("/api/vibed/sandbox/pay", {
          method: "POST",
          body: JSON.stringify({ payment_id: created.id }),
        });
        setPayment(paid);
      }
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function runGuidedDemo() {
    setSandboxDemo(true);
    setError(null);
    setEvmAddress("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045");
    setSolAddress("9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM");
    setSolWallet("Sandbox");
    setBusy("demo");
    try {
      const next = await api<BridgeQuoteResponse>("/api/bridge/quote", {
        method: "POST",
        body: JSON.stringify({
          fromChain: "base",
          fromToken: "USDC",
          amount: 100,
          fromAddress: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
          toAddress: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
        }),
      });
      setFromChain("base");
      setFromToken("USDC");
      setAmount(100);
      setAmountInput("100");
      setQuote(next);
      setStep(1);
      await new Promise((resolve) => setTimeout(resolve, 700));
      setBridgeTx("sandbox-bridge-demo");
      setStep(2);
      const created = await api<VibedPayment>("/api/vibed/payments", {
        method: "POST",
        body: JSON.stringify({
          type: "card",
          amount_usd: 50,
          client_ref: CLIENT_REF,
          email,
          name: cardName,
          phone,
        }),
      });
      setPayment(created);
      setLoadAmount(50);
      await api("/api/vibed/sandbox/pay", {
        method: "POST",
        body: JSON.stringify({ payment_id: created.id }),
      });
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  const steps: { id: JourneyStep; label: string }[] = [
    { id: 1, label: "Bridge EVM → Solana" },
    { id: 2, label: "Solana Pay Settlement" },
    { id: 3, label: "Virtual Card Ready" },
    { id: 4, label: "Solana Terminal" },
  ];

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[var(--purple)] to-[var(--green)] text-lg font-semibold">
              VB
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">VibeBridge</h1>
              <p className="text-sm text-[var(--muted)]">EVM liquidity → Solana USDC → Vibed virtual card</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip px-3 py-1 text-xs text-[var(--green)]">{mode?.label || "Loading runtime…"}</span>
          {sandboxDemo && (
            <span className="chip px-3 py-1 text-xs text-[var(--gold)]">Sandbox Guided Demo</span>
          )}
          <button
            className="rounded-full bg-white px-4 py-2 text-sm font-medium text-black"
            onClick={runGuidedDemo}
            disabled={Boolean(busy)}
          >
            Start Sandbox Guided Demo
          </button>
        </div>
      </header>

      <section className="panel grid gap-3 p-4 sm:grid-cols-4">
        {steps.map((item) => (
          <button
            key={item.id}
            onClick={() => setStep(item.id)}
            className={classNames(
              "rounded-2xl border px-3 py-3 text-left text-sm",
              step === item.id ? "border-[var(--green)] bg-[rgba(20,241,149,0.08)]" : "border-white/8 bg-white/3",
            )}
          >
            <div className="text-xs text-[var(--muted)]">Step {item.id}</div>
            <div className="font-medium">{item.label}</div>
          </button>
        ))}
      </section>

      {error && (
        <div className="rounded-2xl border border-[var(--danger)]/40 bg-[rgba(255,107,122,0.1)] px-4 py-3 text-sm text-[#ffd0d6]">
          {error}
        </div>
      )}

      <section className="panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-[var(--muted)]">
          Connect an injected EVM wallet and a Solana wallet, or stay in Sandbox Guided Demo for judges.
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="chip px-3 py-2 text-sm"
            onClick={async () => {
              try {
                const wallet = await connectEvm();
                setEvmAddress(wallet.address);
              } catch (err) {
                showError(err);
              }
            }}
          >
            {evmAddress ? `EVM ${shortAddr(evmAddress)}` : "Connect MetaMask"}
          </button>
          <button
            className="chip px-3 py-2 text-sm"
            onClick={async () => {
              try {
                const wallet = await connectSolana();
                setSolAddress(wallet.address);
                setSolWallet(wallet.wallet);
              } catch (err) {
                showError(err);
              }
            }}
          >
            {solAddress ? `${solWallet} ${shortAddr(solAddress)}` : "Connect Phantom / Solflare / Backpack"}
          </button>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_0.8fr]">
        <div className="flex flex-col gap-6">
          <section className="panel p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">1. Bridge EVM → Solana USDC</h2>
              <span className="text-xs text-[var(--muted)]">Live LI.FI + deBridge quotes</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <label className="text-sm">
                Source chain
                <select
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2"
                  value={fromChain}
                  onChange={(e) => setFromChain(e.target.value as BridgeChainId)}
                >
                  {CHAIN_LIST.map((chain) => (
                    <option key={chain.id} value={chain.id}>
                      {chain.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                Token
                <select
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2"
                  value={fromToken}
                  onChange={(e) => setFromToken(e.target.value as BridgeToken)}
                >
                  <option value="USDC">USDC</option>
                  {fromChain !== "polygon" && <option value="ETH">ETH</option>}
                </select>
              </label>
              <label className="text-sm">
                Amount
                <input
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2"
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => {
                    const next = e.target.value.replace(/[^\d.]/g, "").replace(/^0+(?=\d)/, "");
                    setAmountInput(next);
                    const parsed = Number(next);
                    setAmount(Number.isFinite(parsed) ? parsed : 0);
                  }}
                />
              </label>
              <div className="flex items-end">
                <button
                  className="w-full rounded-xl bg-[var(--green)] px-3 py-2 text-sm font-semibold text-black"
                  onClick={fetchQuote}
                  disabled={busy === "quote"}
                >
                  {busy === "quote" ? "Fetching live quote…" : "Get live quote"}
                </button>
              </div>
            </div>

            {quote && (
              <div className="mt-5 grid gap-3 md:grid-cols-2">
                {quote.quotes.map((item) => (
                  <div
                    key={item.provider}
                    className={classNames(
                      "rounded-2xl border p-4",
                      quote.selected.provider === item.provider ? "border-[var(--green)]" : "border-white/8",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <div className="font-medium">{item.tool}</div>
                      {item.fallback && (
                        <span className="text-xs text-[var(--warn)]">Fallback quote — live APIs unavailable</span>
                      )}
                    </div>
                    <div className="mt-2 text-2xl font-semibold">{usd(item.toAmountUsd)}</div>
                    <div className="text-xs text-[var(--muted)]">Solana USDC received</div>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <dt className="text-[var(--muted)]">Route</dt>
                        <dd>{item.route.join(" → ")}</dd>
                      </div>
                      <div>
                        <dt className="text-[var(--muted)]">Arrival</dt>
                        <dd>{formatDuration(item.estimatedArrivalSeconds)}</dd>
                      </div>
                      <div>
                        <dt className="text-[var(--muted)]">Gas</dt>
                          <dd>{usd(item.gasFeeUsd, item.gasFeeUsd < 0.01 ? 4 : 2)}</dd>
                      </div>
                      <div>
                        <dt className="text-[var(--muted)]">Bridge fees</dt>
                        <dd>{usd(item.bridgeFeeUsd)}</dd>
                      </div>
                    </dl>
                  </div>
                ))}
                <div className="rounded-2xl border border-white/8 p-4 md:col-span-2">
                  <div className="text-sm text-[var(--muted)]">Combined cost with live Vibed pricing</div>
                  <div className="mt-2 grid gap-2 text-sm sm:grid-cols-4">
                    <div>Bridge receive {usd(quote.combined.bridgeReceiveUsd)}</div>
                    <div>New virtual card {usd(quote.vibedPricing.card_issue_usd)}</div>
                    <div>First load fee {pricing ? `${pricing.topup_fee_percent}%` : "3%"}</div>
                    <div>Total in {usd(quote.combined.totalUsd)}</div>
                  </div>
                  {quote.selected.fallbackReason && (
                    <p className="mt-2 text-xs text-[var(--warn)]">{quote.selected.fallbackReason}</p>
                  )}
                  <button
                    className="mt-4 rounded-xl bg-white px-4 py-2 text-sm font-medium text-black"
                    onClick={executeBridge}
                    disabled={busy === "bridge"}
                  >
                    {sandboxDemo || !evmAddress ? "Simulate bridge in sandbox" : "Sign and bridge"}
                  </button>
                  {bridgeTx && <p className="mt-2 text-xs text-[var(--green)]">Bridge submitted: {bridgeTx}</p>}
                </div>
              </div>
            )}
          </section>

          <section className="panel p-5">
            <h2 className="text-lg font-semibold">2. Solana Pay → virtual card</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Bridged Solana USDC settles through Vibed Solana Pay and issues or tops up a virtual card. No KYC.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-sm">
                Name on virtual card
                <input className="mt-1 w-full rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2" value={cardName} onChange={(e) => setCardName(e.target.value)} />
              </label>
              <label className="text-sm">
                Email
                <input className="mt-1 w-full rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label className="text-sm">
                Mobile
                <input className="mt-1 w-full rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </label>
              <label className="text-sm">
                First load USD
                <input
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2"
                  type="number"
                  min={10}
                  value={loadAmount}
                  onChange={(e) => setLoadAmount(Number(e.target.value))}
                />
              </label>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="rounded-xl bg-[var(--green)] px-4 py-2 text-sm font-semibold text-black" onClick={() => createCheckout("card")} disabled={Boolean(busy)}>
                Create Solana Pay checkout
              </button>
              {card && (
                <button className="chip px-4 py-2 text-sm" onClick={() => createCheckout("topup")} disabled={Boolean(busy)}>
                  Top up existing virtual card
                </button>
              )}
            </div>
            {payment && (
              <div className="mt-5 grid gap-4 md:grid-cols-[180px_1fr]">
                <QrBlock value={payment.solana_pay_url || payment.pay_address || payment.id} label="Scan Solana Pay" />
                <div className="space-y-2 text-sm">
                  <div>Status: <span className="font-medium text-[var(--green)]">{payment.status}</span></div>
                  <div>Pay {payment.pay_amount} USDC on Solana</div>
                  <div className="break-all text-[var(--muted)]">{payment.pay_address}</div>
                  <div className="text-xs text-[var(--muted)]">waiting → paid → processing → completed</div>
                  {(mode?.mode === "local_sandbox" || sandboxDemo) && payment.status === "waiting" && (
                    <button className="rounded-xl bg-white px-4 py-2 text-sm font-medium text-black" onClick={simulatePay}>
                      Simulate Solana Pay settlement
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-6">
          <section className="panel p-5">
            <h2 className="mb-4 text-lg font-semibold">3. Virtual card</h2>
            <div className={classNames("virtual-card", card?.frozen && "frozen")}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs uppercase tracking-[0.2em] text-white/70">VibeBridge</div>
                  <div className="mt-1 text-lg font-semibold">{cardName || "Cardholder"}</div>
                </div>
                <div className="text-right text-xs text-white/70">
                  Virtual card
                  <div>{card?.frozen ? "Frozen" : card?.activation_pending ? "Switching on…" : card ? "Ready" : "Not issued"}</div>
                </div>
              </div>
              <div className="mt-10 font-mono text-lg tracking-wider">
                {revealed?.number ? groupPan(revealed.number) : maskPan(card?.last4)}
              </div>
              <div className="mt-6 flex justify-between text-sm">
                <div>
                  <div className="text-white/60">Expiry</div>
                  <div>{revealed?.expiry || card?.expiry || "••/••"}</div>
                </div>
                <div>
                  <div className="text-white/60">CVV</div>
                  <div>{revealed?.cvv || "•••"}</div>
                </div>
                <div>
                  <div className="text-white/60">Balance</div>
                  <div>{usd(card?.balance_usd ?? 0)}</div>
                </div>
              </div>
            </div>
            {card?.activation_pending && (
              <p className="mt-3 text-sm text-[var(--gold)]">Switching on… polling until the virtual card can pay.</p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="chip px-3 py-2 text-sm" onClick={revealCard} disabled={!card || card.activation_pending}>
                Show virtual card details
              </button>
              <button className="chip px-3 py-2 text-sm" onClick={toggleFreeze} disabled={!card}>
                {card?.frozen ? "Unfreeze" : "Freeze"}
              </button>
              <button className="chip px-3 py-2 text-sm" onClick={prepareWallet} disabled={!card || card.activation_pending}>
                Apple Pay / Google Pay
              </button>
            </div>
            {walletLink && (
              <div className="mt-4 flex flex-col items-center gap-3">
                <QrBlock value={walletLink} label="Scan with your phone to add the virtual card" />
                <a className="text-sm text-[var(--green)]" href={walletLink} target="_blank" rel="noreferrer">
                  Open wallet link
                </a>
              </div>
            )}
            <div className="mt-4">
              <div className="text-sm font-medium">3-D Secure codes</div>
              <div className="mt-2 space-y-1 text-sm text-[var(--muted)]">
                {codes.length ? codes.map((code) => <div key={code.received_at + code.code}>{code.kind}: {code.code}</div>) : "No codes in the last 30 minutes."}
              </div>
            </div>
            <div className="mt-4">
              <div className="text-sm font-medium">Transactions</div>
              <div className="mt-2 space-y-1 text-sm">
                {transactions.slice(0, 6).map((tx) => (
                  <div key={tx.id} className="flex justify-between text-[var(--muted)]">
                    <span>{tx.description}</span>
                    <span>{usd(tx.amount_usd)}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </aside>
      </div>

      <section className="panel p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold">4. Vibed white-label trading terminal</h2>
            <p className="text-sm text-[var(--muted)]">{mode?.terminalLabel}</p>
            <a
              className="mt-2 inline-flex text-sm text-[var(--green)] underline-offset-4 hover:underline"
              href={mode?.hostedTerminalUrl || "https://vibed.cards/t/vibebridge"}
              target="_blank"
              rel="noreferrer"
            >
              Open Hosted VibeBridge Terminal
            </a>
          </div>
          <input
            className="rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2 text-sm"
            placeholder="Search symbol, name, or mint"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="mb-4 flex gap-2">
          {(["trending", "new", "stocks"] as Tab[]).map((item) => (
            <button
              key={item}
              className={classNames("chip px-3 py-1 text-sm capitalize", tab === item && "border-[var(--green)] text-[var(--green)]")}
              onClick={() => setTab(item)}
            >
              {item === "stocks" ? "Stocks (RWA)" : item}
            </button>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-[0.9fr_1.3fr]">
          <div className="max-h-[420px] space-y-2 overflow-auto pr-1">
            {visibleTokens.map((token) => (
              <button
                key={token.mint}
                onClick={() => setSelectedMint(token.mint)}
                className={classNames(
                  "flex w-full items-center justify-between rounded-2xl border px-3 py-3 text-left",
                  selectedMint === token.mint ? "border-[var(--green)]" : "border-white/8",
                )}
              >
                <div>
                  <div className="font-medium">{token.symbol}</div>
                  <div className="text-xs text-[var(--muted)]">{token.name}</div>
                </div>
                <div className="text-right">
                  <div>
                    {token.price == null
                      ? "—"
                      : token.price < 1
                        ? token.price.toFixed(6)
                        : usd(token.price)}
                  </div>
                  <div className={(token.change24h ?? 0) >= 0 ? "text-xs text-[var(--green)]" : "text-xs text-[var(--danger)]"}>
                    {formatPct(token.change24h)}
                  </div>
                </div>
              </button>
            ))}
          </div>
          <div>
            {selectedToken && (
              <>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="text-2xl font-semibold">{selectedToken.symbol}</div>
                    <div className="text-sm text-[var(--muted)]">
                      {compactUsd(selectedToken.mcap)} mcap · {compactUsd(selectedToken.volume24h)} vol
                    </div>
                  </div>
                  <div className="flex gap-1">
                    {["1m", "5m", "15m", "1h", "4h", "1D"].map((item) => (
                      <button key={item} className={classNames("chip px-2 py-1 text-xs", tf === item && "border-[var(--green)]")} onClick={() => setTf(item)}>
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
                <CandleChart candles={candles} />
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div className="rounded-2xl border border-white/8 p-3">
                    <div className="mb-2 text-sm font-medium">Buy / Sell USDC</div>
                    <div className="mb-2 flex gap-2">
                      <button className={classNames("chip px-3 py-1 text-sm", tradeSide === "buy" && "border-[var(--green)]")} onClick={() => setTradeSide("buy")}>Buy</button>
                      <button className={classNames("chip px-3 py-1 text-sm", tradeSide === "sell" && "border-[var(--green)]")} onClick={() => setTradeSide("sell")}>Sell</button>
                    </div>
                    <input
                      className="w-full rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2 text-sm"
                      type="number"
                      value={tradeUsd}
                      onChange={(e) => setTradeUsd(Number(e.target.value))}
                    />
                    <div className="mt-2 flex gap-2">
                      <button className="chip px-3 py-2 text-sm" onClick={quoteTrade}>Quote</button>
                      <button className="rounded-xl bg-[var(--green)] px-3 py-2 text-sm font-semibold text-black" onClick={submitTrade}>
                        {sandboxDemo || !solAddress || solWallet === "Sandbox" || mode?.terminal === "demo"
                          ? "Simulate trade"
                          : "Sign and submit"}
                      </button>
                    </div>
                    {tradeQuote && <p className="mt-2 text-xs text-[var(--muted)]">{tradeQuote}</p>}
                    {lastSig && (
                      <a className="mt-2 block text-xs text-[var(--green)]" href={`https://solscan.io/tx/${lastSig}`} target="_blank" rel="noreferrer">
                        View on Solscan
                      </a>
                    )}
                    {takeProfitUsd > 0 && card && (
                      <button
                        className="mt-3 w-full rounded-xl bg-white px-3 py-2 text-sm font-medium text-black"
                        onClick={() => takeProfitTopUp()}
                      >
                        Take Profit → Top Up Virtual Card
                      </button>
                    )}
                  </div>
                  <div className="rounded-2xl border border-white/8 p-3 text-sm">
                    <div className="font-medium">Recent trades</div>
                    <div className="mt-2 space-y-1 text-[var(--muted)]">
                      {trades.slice(0, 5).map((trade) => (
                        <div key={trade.id} className="flex justify-between">
                          <span>{trade.side}</span>
                          <span>{usd(trade.usd)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 font-medium">Top holders</div>
                    <div className="mt-2 space-y-1 text-[var(--muted)]">
                      {holders.slice(0, 4).map((holder) => (
                        <div key={holder.wallet} className="flex justify-between">
                          <span>{shortAddr(holder.wallet)}</span>
                          <span>{holder.pct}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="panel p-5">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold">Live Webhook & Settlement Inspector</h2>
            <p className="text-sm text-[var(--muted)]">Verified `X-Vibed-Signature` events, including sandbox simulation.</p>
          </div>
          {mode?.mode === "local_sandbox" && (
            <button
              className="chip px-3 py-2 text-sm"
              onClick={async () => {
                try {
                  await api("/api/vibed/sandbox/simulate", {
                    method: "POST",
                    body: JSON.stringify({ action: "webhook", type: "test.ping", card_id: card?.id }),
                  });
                  if (card?.id) {
                    await api("/api/vibed/sandbox/simulate", {
                      method: "POST",
                      body: JSON.stringify({ action: "transaction", card_id: card.id, amount_usd: 12.5, merchant: "APPLE.COM" }),
                    });
                    await refreshCard(card.id);
                  }
                  await refreshEvents();
                } catch (err) {
                  showError(err);
                }
              }}
            >
              Simulate test webhook + purchase
            </button>
          )}
        </div>
        <div className="max-h-64 space-y-2 overflow-auto">
          {events.length === 0 && <p className="text-sm text-[var(--muted)]">No verified events yet.</p>}
          {events.map((event) => (
            <div key={event.id} className="rounded-xl border border-white/8 px-3 py-2 text-sm">
              <div className="flex justify-between gap-3">
                <span className="font-medium text-[var(--green)]">{event.type}</span>
                <span className="text-xs text-[var(--muted)]">{event.source} · {event.verified ? "HMAC verified" : "unverified"}</span>
              </div>
              <pre className="mt-1 overflow-auto text-xs text-[var(--muted)]">{JSON.stringify(event.data)}</pre>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
