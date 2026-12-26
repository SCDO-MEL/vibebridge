import { withLocalSandbox } from "@/lib/sandbox-cookie";
import { requireOwnedPayment } from "@/lib/vibed/owned";
import { vibedGateway } from "@/lib/vibed/gateway";

export async function GET(request: Request, ctx: RouteContext<"/api/vibed/payments/[id]">) {
  return withLocalSandbox(request, async () => {
    const { id } = await ctx.params;
    const owned = await requireOwnedPayment(request, id);
    if (owned instanceof Response) return owned;
    return vibedGateway(request, "GET", `/payments/${id}`);
  });
}
