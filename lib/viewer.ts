import { getIdentity } from "../cursor/identity";
import { jsonError } from "./http";
import { isSessionId, newSessionId, readCookie, SESSION_COOKIE, SESSION_HEADER } from "./session";

export type Viewer = {
  sub: string;
};

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  const identity = await getIdentity(request);
  if (identity.verified) return { sub: identity.sub };

  if (
    identity.reason === "missing_header" ||
    identity.reason === "app_id_unset" ||
    identity.reason === "issuer_unreachable"
  ) {
    const fromProxy = request.headers.get(SESSION_HEADER);
    if (isSessionId(fromProxy)) return { sub: fromProxy };
    const fromCookie = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
    if (isSessionId(fromCookie)) return { sub: fromCookie };
    return { sub: newSessionId() };
  }

  return jsonError(401, identity.reason || "unauthorized", "Sign in to continue.");
}

export function viewerOwns(clientRef: string | null | undefined, viewer: Viewer): boolean {
  return Boolean(clientRef) && clientRef === viewer.sub;
}

export function notFound(kind: "card" | "payment"): Response {
  return jsonError(404, kind === "card" ? "CARD_NOT_FOUND" : "PAYMENT_NOT_FOUND", `No such ${kind} on your account.`);
}
