import { withLocalSandbox } from "@/lib/sandbox-cookie";
import { requireOwnedCard } from "@/lib/vibed/owned";
import { vibedGateway } from "@/lib/vibed/gateway";

export async function POST(request: Request, ctx: RouteContext<"/api/vibed/cards/[id]/wallet-code">) {
  return withLocalSandbox(request, async () => {
    const { id } = await ctx.params;
    const owned = await requireOwnedCard(request, id);
    if (owned instanceof Response) return owned;
    return vibedGateway(request, "POST", `/cards/${id}/wallet-code`, {});
  });
}
