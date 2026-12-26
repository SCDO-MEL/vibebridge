import { VIBED_API_BASE } from "../runtime";
import type { VibedPricing } from "../types";

export const DEFAULT_PRICING: VibedPricing = {
  currency: "USD",
  card_issue_usd: 20.1,
  topup_fee_percent: 3,
  topup_fixed_fee_usd: 0,
  topup_min_usd: 9,
  topup_max_usd: null,
  close_fee_usd: 0,
  first_topup_min_usd: 10,
  examples: [
    { amount_usd: 10, you_pay_usd: 10.3 },
    { amount_usd: 50, you_pay_usd: 51.5 },
    { amount_usd: 100, you_pay_usd: 103 },
    { amount_usd: 500, you_pay_usd: 515 },
  ],
  online_card: {
    card_issue_usd: 10.05,
    topup_fee_percent: 3.8,
    topup_fixed_fee_usd: 0.1,
    topup_min_usd: 5,
  },
};

export async function fetchVibedPricing(): Promise<VibedPricing> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${VIBED_API_BASE}/pricing`, {
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return DEFAULT_PRICING;
    const data = (await response.json()) as VibedPricing;
    return {
      ...DEFAULT_PRICING,
      ...data,
      first_topup_min_usd: data.first_topup_min_usd ?? 10,
    };
  } catch {
    return DEFAULT_PRICING;
  } finally {
    clearTimeout(timer);
  }
}

export function topupCharge(amount: number, pricing: VibedPricing): number {
  return Number((amount + amount * (pricing.topup_fee_percent / 100) + pricing.topup_fixed_fee_usd).toFixed(2));
}

export function newCardCharge(amount: number, pricing: VibedPricing): number {
  return Number((pricing.card_issue_usd + topupCharge(amount, pricing)).toFixed(2));
}
