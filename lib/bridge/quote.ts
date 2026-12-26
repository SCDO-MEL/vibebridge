import {
  CHAINS,
  DEBRIDGE_SOLANA_CHAIN_ID,
  PLACEHOLDER_EVM_ADDRESS,
  PLACEHOLDER_SOLANA_ADDRESS,
  SOLANA_USDC_MINT,
  isEvmAddress,
  isSolanaAddress,
  toBaseUnits,
  tokenAddress,
  tokenDecimals,
} from "../chains";
import type { BridgeChainId, BridgeQuoteResponse, BridgeToken, NormalizedQuote } from "../types";
import { fetchVibedPricing } from "../vibed/pricing";
import {
  fallbackQuote,
  normalizeDebridgeQuote,
  normalizeLifiQuote,
  pickBestQuote,
  type DebridgeQuoteRaw,
  type LifiQuoteRaw,
} from "./normalize";

const FETCH_MS = 12_000;

async function fetchJson(url: string): Promise<{ ok: boolean; status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const data = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, data };
  } finally {
    clearTimeout(timer);
  }
}

export type QuoteInput = {
  fromChain: BridgeChainId;
  fromToken: BridgeToken;
  amount: number;
  fromAddress?: string;
  toAddress?: string;
};

export function parseQuoteInput(body: unknown): QuoteInput | { error: string } {
  if (!body || typeof body !== "object") return { error: "JSON body required" };
  const input = body as Record<string, unknown>;
  const fromChain = String(input.fromChain || "") as BridgeChainId;
  const fromToken = String(input.fromToken || "USDC").toUpperCase() as BridgeToken;
  const amount = Number(input.amount);
  if (!CHAINS[fromChain]) return { error: "Unsupported source chain" };
  if (fromToken !== "USDC" && fromToken !== "ETH") return { error: "fromToken must be USDC or ETH" };
  if (fromToken === "ETH" && fromChain === "polygon") {
    return { error: "Polygon native gas token is POL; quote USDC on Polygon" };
  }
  if (!Number.isFinite(amount) || amount <= 0) return { error: "amount must be greater than 0" };
  return {
    fromChain,
    fromToken,
    amount,
    fromAddress: typeof input.fromAddress === "string" ? input.fromAddress : undefined,
    toAddress: typeof input.toAddress === "string" ? input.toAddress : undefined,
  };
}

async function quoteLifi(input: QuoteInput, fromAddress: string, toAddress: string, fromAmount: string) {
  const chain = CHAINS[input.fromChain];
  const params = new URLSearchParams({
    fromChain: String(chain.evmChainId),
    toChain: "SOL",
    fromToken: tokenAddress(input.fromChain, input.fromToken),
    toToken: SOLANA_USDC_MINT,
    fromAmount,
    fromAddress,
    toAddress,
    slippage: "0.005",
    order: "CHEAPEST",
  });
  const result = await fetchJson(`https://li.quest/v1/quote?${params.toString()}`);
  if (!result.ok || !result.data || typeof result.data !== "object") {
    throw new Error(`LI.FI quote failed (${result.status})`);
  }
  return normalizeLifiQuote(result.data as LifiQuoteRaw, input);
}

async function quoteDebridge(input: QuoteInput, fromAddress: string, toAddress: string, fromAmount: string) {
  const chain = CHAINS[input.fromChain];
  const params = new URLSearchParams({
    srcChainId: String(chain.evmChainId),
    srcChainTokenIn: tokenAddress(input.fromChain, input.fromToken),
    srcChainTokenInAmount: fromAmount,
    dstChainId: String(DEBRIDGE_SOLANA_CHAIN_ID),
    dstChainTokenOut: SOLANA_USDC_MINT,
    dstChainTokenOutAmount: "auto",
    dstChainTokenOutRecipient: toAddress,
    srcChainOrderAuthorityAddress: fromAddress,
    dstChainOrderAuthorityAddress: toAddress,
  });
  const result = await fetchJson(`https://dln.debridge.finance/v1.0/dln/order/create-tx?${params.toString()}`);
  if (!result.ok || !result.data || typeof result.data !== "object") {
    throw new Error(`deBridge quote failed (${result.status})`);
  }
  return normalizeDebridgeQuote(result.data as DebridgeQuoteRaw, {
    fromChain: input.fromChain,
    fromToken: input.fromToken,
    fromAmount,
  });
}

export async function getBridgeQuote(input: QuoteInput): Promise<BridgeQuoteResponse> {
  const fromAddress = isEvmAddress(input.fromAddress) ? input.fromAddress : PLACEHOLDER_EVM_ADDRESS;
  const toAddress = isSolanaAddress(input.toAddress) ? input.toAddress : PLACEHOLDER_SOLANA_ADDRESS;
  const fromAmount = toBaseUnits(input.amount, tokenDecimals(input.fromChain, input.fromToken));

  const quotes: NormalizedQuote[] = [];
  const errors: string[] = [];

  const [lifi, debridge, pricing] = await Promise.allSettled([
    quoteLifi(input, fromAddress, toAddress, fromAmount),
    quoteDebridge(input, fromAddress, toAddress, fromAmount),
    fetchVibedPricing(),
  ]);

  if (lifi.status === "fulfilled") quotes.push(lifi.value);
  else errors.push(lifi.reason instanceof Error ? lifi.reason.message : "LI.FI unavailable");

  if (debridge.status === "fulfilled") quotes.push(debridge.value);
  else errors.push(debridge.reason instanceof Error ? debridge.reason.message : "deBridge unavailable");

  if (!quotes.length) {
    quotes.push(
      fallbackQuote({
        fromChain: input.fromChain,
        fromToken: input.fromToken,
        amount: input.amount,
        fromAmount,
        reason: errors.join("; ") || "Live bridge APIs unreachable",
      }),
    );
  }

  const vibedPricing =
    pricing.status === "fulfilled"
      ? pricing.value
      : {
          currency: "USD",
          card_issue_usd: 20.1,
          topup_fee_percent: 3,
          topup_fixed_fee_usd: 0,
          topup_min_usd: 9,
          topup_max_usd: null,
          close_fee_usd: 0,
          first_topup_min_usd: 10,
        };

  const selected = pickBestQuote(quotes);
  const firstLoad = Math.max(10, Math.min(selected.toAmountUsd, 50));
  const firstLoadCost = firstLoad * (1 + vibedPricing.topup_fee_percent / 100) + vibedPricing.topup_fixed_fee_usd;
  return {
    request: {
      fromChain: input.fromChain,
      fromToken: input.fromToken,
      amount: input.amount,
      fromAddress,
      toAddress,
    },
    selected,
    quotes,
    vibedPricing,
    combined: {
      bridgeReceiveUsd: selected.toAmountUsd,
      vibedNewCardUsd: vibedPricing.card_issue_usd,
      vibedFirstLoadUsd: firstLoadCost,
      estimatedCardBalanceUsd: firstLoad,
      totalUsd: selected.fromAmountUsd + selected.gasFeeUsd + vibedPricing.card_issue_usd + firstLoadCost,
    },
  };
}
