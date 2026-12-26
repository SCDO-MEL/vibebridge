import { jsonError } from "@/lib/http";
import { limitBillable } from "@/lib/rate-limit";
import { withLocalSandbox } from "@/lib/sandbox-cookie";
import { fetchVibedPricing } from "@/lib/vibed/pricing";
import { requireOwnedCard } from "@/lib/vibed/owned";
import { readBody, vibedGateway } from "@/lib/vibed/gateway";

export async function POST(request: Request, ctx: RouteContext<"/api/vibed/cards/[id]/topup">) {
  return withLocalSandbox(request, async () => {
    const { id } = await ctx.params;
    const owned = await requireOwnedCard(request, id);
    if (owned instanceof Response) return owned;
    const limited = limitBillable(request, owned.viewer.sub, "topup");
    if (limited) return limited;

    const body = (await readBody(request)) as { amount?: number } | null;
    if (body === null) return jsonError(400, "BAD_JSON", "Check the request body.");
    const amount = Number(body?.amount);
    if (!Number.isFinite(amount)) return jsonError(400, "BAD_AMOUNT", "amount is required.");

    const card = owned.card as {
      first_topup_min_usd?: number;
      last4?: string | null;
      activation_pending?: boolean;
    };
    const pricing = await fetchVibedPricing();
    const firstTopup = !card.last4 && !card.activation_pending;
    const min = firstTopup ? card.first_topup_min_usd || 10 : pricing.topup_min_usd || 9;
    if (amount < min) {
      return jsonError(400, "BAD_AMOUNT", `Top-up must be at least ${min} USD.`);
    }

    return vibedGateway(request, "POST", `/cards/${id}/topup`, { amount });
  });
}
