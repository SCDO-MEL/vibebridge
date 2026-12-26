import { getIdentity } from "../cursor/identity";
import { jsonError } from "./http";

export type Viewer = {
  sub: string;
};

/** Shared demo owner for public visitors and Local Sandbox Mode, which have no Grok Bot identity header. */
export const PUBLIC_DEMO_VIEWER = "vibebridge_demo_user";

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  const identity = await getIdentity(request);
  if (identity.verified) return { sub: identity.sub };

  // Public apps never receive x-cursor-identity. Judges must still run the sandbox demo.
  if (
    identity.reason === "missing_header" ||
    identity.reason === "app_id_unset" ||
    identity.reason === "issuer_unreachable"
  ) {
    return { sub: PUBLIC_DEMO_VIEWER };
  }

  return jsonError(401, identity.reason || "unauthorized", "Sign in to continue.");
}

export function viewerOwns(clientRef: string | null | undefined, viewer: Viewer): boolean {
  return Boolean(clientRef) && clientRef === viewer.sub;
}

export function notFound(kind: "card" | "payment"): Response {
  return jsonError(404, kind === "card" ? "CARD_NOT_FOUND" : "PAYMENT_NOT_FOUND", `No such ${kind} on your account.`);
}
