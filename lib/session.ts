export const SESSION_COOKIE = "vb_sid";
export const SESSION_HEADER = "x-vibebridge-session";

const SESSION_RE = /^anon_[a-f0-9]{32}$/;

export function isSessionId(value: string | null | undefined): value is string {
  return Boolean(value && SESSION_RE.test(value));
}

export function newSessionId(): string {
  return `anon_${crypto.randomUUID().replace(/-/g, "")}`;
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function sessionCookie(id: string, secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(id)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=2592000",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}
