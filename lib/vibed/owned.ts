import { rememberOwned, viewerOwnsRemembered } from "../owned-ids";
import { notFound, requireViewer, viewerOwns, type Viewer } from "../viewer";
import { vibedGateway } from "./gateway";

type OwnedResource = {
  client_ref?: string | null;
};

export async function requireOwnedCard(
  request: Request,
  id: string,
): Promise<{ viewer: Viewer; card: OwnedResource } | Response> {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const cardRes = await vibedGateway(request, "GET", `/cards/${id}`);
  if (!cardRes.ok) return cardRes;
  const card = (await cardRes.json()) as OwnedResource;
  if (card.client_ref) {
    if (!viewerOwns(card.client_ref, viewer)) return notFound("card");
  } else if (!viewerOwnsRemembered(viewer.sub, "card", id)) {
    return notFound("card");
  }
  rememberOwned(viewer.sub, "card", id);
  return { viewer, card };
}

export async function requireOwnedPayment(
  request: Request,
  id: string,
): Promise<{ viewer: Viewer; payment: OwnedResource } | Response> {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const paymentRes = await vibedGateway(request, "GET", `/payments/${id}`);
  if (!paymentRes.ok) return paymentRes;
  const payment = (await paymentRes.json()) as OwnedResource & { card_id?: string | null };
  if (payment.client_ref) {
    if (!viewerOwns(payment.client_ref, viewer)) return notFound("payment");
  } else if (viewerOwnsRemembered(viewer.sub, "payment", id)) {
    // Live payment reads can omit client_ref; keep the checkout the viewer just created.
  } else if (payment.card_id) {
    const card = await requireOwnedCard(request, payment.card_id);
    if (card instanceof Response) return notFound("payment");
  } else {
    return notFound("payment");
  }
  rememberOwned(viewer.sub, "payment", id);
  if (payment.card_id) rememberOwned(viewer.sub, "card", payment.card_id);
  return { viewer, payment };
}
