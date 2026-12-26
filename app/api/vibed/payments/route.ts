import { jsonError } from "@/lib/http";
import { rememberOwned } from "@/lib/owned-ids";
import { limitBillable } from "@/lib/rate-limit";
import { withLocalSandbox } from "@/lib/sandbox-cookie";
import { requireViewer } from "@/lib/viewer";
import { requireOwnedCard } from "@/lib/vibed/owned";
import { readBody, vibedGateway } from "@/lib/vibed/gateway";

export async function GET(request: Request) {
  return withLocalSandbox(request, async () => {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    url.searchParams.set("client_ref", viewer.sub);
    return vibedGateway(request, "GET", `/payments?${url.searchParams.toString()}`);
  });
}

export async function POST(request: Request) {
  return withLocalSandbox(request, async () => {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    const limited = limitBillable(request, viewer.sub, "payment");
    if (limited) return limited;
    const body = await readBody(request);
    if (body === null) return jsonError(400, "BAD_JSON", "Check the request body.");
    const payload = body as Record<string, unknown>;
    if (typeof payload.card_id === "string" && payload.card_id) {
      const owned = await requireOwnedCard(request, payload.card_id);
      if (owned instanceof Response) return owned;
    }
    const response = await vibedGateway(request, "POST", "/payments", { ...payload, client_ref: viewer.sub });
    if (response.ok) {
      const created = (await response.clone().json().catch(() => null)) as { id?: string; card_id?: string | null } | null;
      rememberOwned(viewer.sub, "payment", created?.id);
      rememberOwned(viewer.sub, "card", created?.card_id);
    }
    return response;
  });
}
