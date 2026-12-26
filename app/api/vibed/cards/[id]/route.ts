import { jsonError } from "@/lib/http";
import { requireOwnedCard } from "@/lib/vibed/owned";
import { vibedGateway } from "@/lib/vibed/gateway";

export async function GET(request: Request, ctx: RouteContext<"/api/vibed/cards/[id]">) {
  const { id } = await ctx.params;
  const owned = await requireOwnedCard(request, id);
  if (owned instanceof Response) return owned;

  const url = new URL(request.url);
  const reveal = url.searchParams.get("reveal") === "true";
  if (reveal && request.headers.get("x-cardholder-reveal") !== "1") {
    return jsonError(
      403,
      "REVEAL_REQUIRED",
      "Virtual card details are shown only after the cardholder asks to reveal them.",
    );
  }
  const query = reveal ? "?reveal=true" : "";
  return vibedGateway(request, "GET", `/cards/${id}${query}`);
}
