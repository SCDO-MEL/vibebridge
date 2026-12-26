import { fromBaseUnits } from "../chains";
import type { BridgeChainId, BridgeToken, NormalizedQuote } from "../types";

type LifiFee = { amountUSD?: string; name?: string };
type LifiGas = { amountUSD?: string };

export type LifiQuoteRaw = {
  tool?: string;
  toolDetails?: { name?: string; key?: string };
  estimate?: {
    toAmount?: string;
    toAmountMin?: string;
    fromAmount?: string;
    fromAmountUSD?: string;
    toAmountUSD?: string;
    executionDuration?: number;
    approvalAddress?: string;
    feeCosts?: LifiFee[];
    gasCosts?: LifiGas[];
  };
  includedSteps?: Array<{ tool?: string; type?: string; toolDetails?: { name?: string } }>;
  transactionRequest?: {
    to?: string;
    data?: string;
    value?: string;
    chainId?: number;
    gasLimit?: string;
  };
  action?: {
    fromToken?: { decimals?: number };
    toToken?: { decimals?: number };
  };
};

export type DebridgeQuoteRaw = {
  estimation?: {
    srcChainTokenIn?: {
      amount?: string;
      decimals?: number;
      approximateUsdValue?: number;
    };
    dstChainTokenOut?: {
      amount?: string;
      recommendedAmount?: string;
      decimals?: number;
      approximateUsdValue?: number;
    };
    costsDetails?: Array<{
      type?: string;
      payload?: { feeApproximateUsdValue?: string; feeAmount?: string };
    }>;
  };
  order?: { approximateFulfillmentDelay?: number };
  tx?: { to?: string; data?: string; value?: string };
  fixFee?: string;
  protocolFeeApproximateUsdValue?: number;
  usdPriceImpact?: number;
};

function num(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeLifiQuote(
  raw: LifiQuoteRaw,
  input: { fromChain: BridgeChainId; fromToken: BridgeToken },
): NormalizedQuote {
  const estimate = raw.estimate ?? {};
  const toDecimals = raw.action?.toToken?.decimals ?? 6;
  const toAmount = estimate.toAmount ?? "0";
  const gasFeeUsd = (estimate.gasCosts ?? []).reduce((sum, item) => sum + num(item.amountUSD), 0);
  const bridgeFeeUsd = (estimate.feeCosts ?? []).reduce((sum, item) => sum + num(item.amountUSD), 0);
  const route = (raw.includedSteps ?? [])
    .map((step) => step.toolDetails?.name || step.tool || step.type)
    .filter((item): item is string => Boolean(item));

  return {
    provider: "lifi",
    live: true,
    fallback: false,
    fromChain: input.fromChain,
    fromToken: input.fromToken,
    fromAmount: estimate.fromAmount ?? "0",
    fromAmountUsd: num(estimate.fromAmountUSD),
    toAmount,
    toAmountUsd: num(estimate.toAmountUSD, fromBaseUnits(toAmount, toDecimals)),
    toAmountMin: estimate.toAmountMin ?? toAmount,
    estimatedArrivalSeconds: num(estimate.executionDuration, 180),
    gasFeeUsd,
    bridgeFeeUsd,
    totalFeeUsd: gasFeeUsd + bridgeFeeUsd,
    route: route.length ? route : [raw.toolDetails?.name || raw.tool || "LI.FI"],
    tool: raw.toolDetails?.name || raw.tool || "LI.FI",
    approvalAddress: estimate.approvalAddress,
    transaction: raw.transactionRequest,
  };
}

export function normalizeDebridgeQuote(
  raw: DebridgeQuoteRaw,
  input: { fromChain: BridgeChainId; fromToken: BridgeToken; fromAmount: string },
): NormalizedQuote {
  const src = raw.estimation?.srcChainTokenIn ?? {};
  const dst = raw.estimation?.dstChainTokenOut ?? {};
  const toAmount = dst.recommendedAmount || dst.amount || "0";
  const toDecimals = dst.decimals ?? 6;
  const costs = raw.estimation?.costsDetails ?? [];
  const protocol = costs.find((item) => item.type === "DlnProtocolFee");
  const operating = costs.find((item) => item.type === "EstimatedOperatingExpenses");
  const taker = costs.find((item) => item.type === "TakerMargin");
  const bridgeFeeUsd =
    num(protocol?.payload?.feeApproximateUsdValue) +
    num(operating?.payload?.feeApproximateUsdValue) +
    num(raw.protocolFeeApproximateUsdValue);
  const impliedSpread = Math.max(
    0,
    num(src.approximateUsdValue) - num(dst.approximateUsdValue, fromBaseUnits(toAmount, toDecimals)),
  );
  const gasFeeUsd = 0.15;
  const delay = num(raw.order?.approximateFulfillmentDelay, 2);

  return {
    provider: "debridge",
    live: true,
    fallback: false,
    fromChain: input.fromChain,
    fromToken: input.fromToken,
    fromAmount: src.amount || input.fromAmount,
    fromAmountUsd: num(src.approximateUsdValue),
    toAmount,
    toAmountUsd: num(dst.approximateUsdValue, fromBaseUnits(toAmount, toDecimals)),
    toAmountMin: toAmount,
    estimatedArrivalSeconds: delay > 30 ? delay : Math.max(30, delay * 30),
    gasFeeUsd,
    bridgeFeeUsd: bridgeFeeUsd || impliedSpread,
    totalFeeUsd: (bridgeFeeUsd || impliedSpread) + gasFeeUsd,
    route: ["deBridge DLN", taker ? "Taker fill" : "Solver fill"].filter(Boolean),
    tool: "deBridge DLN",
    transaction: raw.tx
      ? {
          to: raw.tx.to,
          data: raw.tx.data,
          value: raw.tx.value,
        }
      : undefined,
  };
}

export function fallbackQuote(input: {
  fromChain: BridgeChainId;
  fromToken: BridgeToken;
  amount: number;
  fromAmount: string;
  reason: string;
}): NormalizedQuote {
  const fromAmountUsd = input.fromToken === "USDC" ? input.amount : input.amount * 3200;
  const feeRate = input.fromToken === "ETH" ? 0.012 : 0.0045;
  const gasFeeUsd = input.fromChain === "ethereum" ? 4.8 : 0.18;
  const bridgeFeeUsd = fromAmountUsd * feeRate;
  const toAmountUsd = Math.max(0, fromAmountUsd - bridgeFeeUsd);
  const toAmount = Math.round(toAmountUsd * 1_000_000).toString();

  return {
    provider: "fallback",
    live: false,
    fallback: true,
    fallbackReason: input.reason,
    fromChain: input.fromChain,
    fromToken: input.fromToken,
    fromAmount: input.fromAmount,
    fromAmountUsd,
    toAmount,
    toAmountUsd,
    toAmountMin: toAmount,
    estimatedArrivalSeconds: input.fromChain === "ethereum" ? 720 : 180,
    gasFeeUsd,
    bridgeFeeUsd,
    totalFeeUsd: gasFeeUsd + bridgeFeeUsd,
    route: ["Fallback estimate", "Solana USDC"],
    tool: "Fallback quote",
  };
}

export function pickBestQuote(quotes: NormalizedQuote[]): NormalizedQuote {
  const live = quotes.filter((quote) => quote.live && !quote.fallback);
  const pool = live.length ? live : quotes;
  return [...pool].sort((a, b) => b.toAmountUsd - a.toAmountUsd)[0];
}
