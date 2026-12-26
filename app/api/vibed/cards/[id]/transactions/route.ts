import { requireOwnedCard } from "@/lib/vibed/owned";
import { vibedGateway } from "@/lib/vibed/gateway";

export async function GET(request: Request, ctx: RouteContext<"/api/vibed/cards/[id]/transactions">) {
  const { id } = await ctx.params;
  const owned = await requireOwnedCard(request, id);
  if (owned instanceof Response) return owned;
  return vibedGateway(request, "GET", `/cards/${id}/transactions`);
}
