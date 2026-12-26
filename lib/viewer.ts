import { requireIdentity } from "../cursor/identity";
import { jsonError } from "./http";

export type Viewer = {
  sub: string;
};

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  return { sub: identity.sub };
}

export function viewerOwns(clientRef: string | null | undefined, viewer: Viewer): boolean {
  return Boolean(clientRef) && clientRef === viewer.sub;
}

export function notFound(kind: "card" | "payment"): Response {
  return jsonError(404, kind === "card" ? "CARD_NOT_FOUND" : "PAYMENT_NOT_FOUND", `No such ${kind} on your account.`);
}
