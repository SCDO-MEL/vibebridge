import { jsonError } from "@/lib/http";
import { withLocalSandbox } from "@/lib/sandbox-cookie";
import { requireOwnedCard } from "@/lib/vibed/owned";
import { vibedGateway } from "@/lib/vibed/gateway";

export async function GET(request: Request, ctx: RouteContext<"/api/vibed/cards/[id]">) {
  return withLocalSandbox(request, async () => {
    const { id } = await ctx.params;
    const owned = await requireOwnedCard(request, id);
    if (owned instanceof Response) return owned;

    const url = new URL(request.url);
    if (url.searchParams.get("reveal") === "true") {
      return jsonError(
        403,
        "REVEAL_REQUIRED",
        "Virtual card details are shown only after the cardholder asks to reveal them.",
      );
    }
    return vibedGateway(request, "GET", `/cards/${id}`);
  });
}
