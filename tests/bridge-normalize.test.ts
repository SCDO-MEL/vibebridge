import { describe, expect, it } from "vitest";
import { fallbackQuote, normalizeDebridgeQuote, normalizeLifiQuote, pickBestQuote } from "@/lib/bridge/normalize";

describe("bridge quote normalization", () => {
  it("normalizes a LI.FI quote into fees, route, and arrival time", () => {
    const quote = normalizeLifiQuote(
      {
        tool: "polymerStandard",
        toolDetails: { name: "Polymer (Standard)" },
        estimate: {
          fromAmount: "100000000",
          toAmount: "99750000",
          toAmountMin: "99750000",
          fromAmountUSD: "99.97",
          toAmountUSD: "99.72",
          executionDuration: 180,
          approvalAddress: "0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE",
          feeCosts: [{ name: "LIFI Fixed Fee", amountUSD: "0.25" }],
          gasCosts: [{ amountUSD: "0.02" }],
        },
        includedSteps: [{ tool: "polymerStandard", toolDetails: { name: "Polymer (Standard)" } }],
        transactionRequest: { to: "0xabc", data: "0xdef", value: "0x0", chainId: 8453 },
      },
      { fromChain: "base", fromToken: "USDC" },
    );

    expect(quote.provider).toBe("lifi");
    expect(quote.live).toBe(true);
    expect(quote.toAmountUsd).toBeCloseTo(99.72);
    expect(quote.bridgeFeeUsd).toBeCloseTo(0.25);
    expect(quote.gasFeeUsd).toBeCloseTo(0.02);
    expect(quote.route).toContain("Polymer (Standard)");
    expect(quote.estimatedArrivalSeconds).toBe(180);
  });

  it("normalizes a deBridge quote and picks the better live route", () => {
    const debridge = normalizeDebridgeQuote(
      {
        estimation: {
          srcChainTokenIn: { amount: "100000000", approximateUsdValue: 100 },
          dstChainTokenOut: { amount: "99596574", recommendedAmount: "99596574", decimals: 6, approximateUsdValue: 99.6 },
          costsDetails: [{ type: "DlnProtocolFee", payload: { feeApproximateUsdValue: "0.04" } }],
        },
        order: { approximateFulfillmentDelay: 2 },
        tx: { to: "0xddd", data: "0xeee", value: "0x1" },
      },
      { fromChain: "base", fromToken: "USDC", fromAmount: "100000000" },
    );
    const fallback = fallbackQuote({
      fromChain: "base",
      fromToken: "USDC",
      amount: 100,
      fromAmount: "100000000",
      reason: "rate limited",
    });

    expect(debridge.provider).toBe("debridge");
    expect(debridge.toAmount).toBe("99596574");
    expect(fallback.fallback).toBe(true);
    expect(fallback.fallbackReason).toBe("rate limited");
    expect(pickBestQuote([debridge, fallback]).provider).toBe("debridge");
  });
});
