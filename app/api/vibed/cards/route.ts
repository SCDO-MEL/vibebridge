import { jsonError } from "@/lib/http";
import { rememberOwned } from "@/lib/owned-ids";
import { requireViewer } from "@/lib/viewer";
import { readBody, vibedGateway } from "@/lib/vibed/gateway";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const url = new URL(request.url);
  url.searchParams.set("client_ref", viewer.sub);
  return vibedGateway(request, "GET", `/cards?${url.searchParams.toString()}`);
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const body = await readBody(request);
  if (body === null) return jsonError(400, "BAD_JSON", "Check the request body.");
  const response = await vibedGateway(request, "POST", "/cards", {
    ...(body as Record<string, unknown>),
    client_ref: viewer.sub,
  });
  if (response.ok) {
    const payload = (await response.clone().json().catch(() => null)) as { card?: { id?: string }; id?: string } | null;
    rememberOwned(viewer.sub, "card", payload?.card?.id || payload?.id);
  }
  return response;
}
