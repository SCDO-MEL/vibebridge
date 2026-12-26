import { jsonError } from "./http";
import { isLocalSandbox } from "./runtime";

type Bucket = { count: number; resetAt: number };

const globalStore = globalThis as typeof globalThis & { __vibebridgeRateLimit?: Map<string, Bucket> };

function store(): Map<string, Bucket> {
  if (!globalStore.__vibebridgeRateLimit) globalStore.__vibebridgeRateLimit = new Map();
  return globalStore.__vibebridgeRateLimit;
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "local";
}

export function rateLimit(key: string, limit: number, windowMs: number): Response | null {
  const now = Date.now();
  const current = store().get(key);
  if (!current || current.resetAt <= now) {
    store().set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }
  if (current.count >= limit) {
    return jsonError(429, "RATE_LIMITED", "Too many requests. Wait a moment and try again.");
  }
  current.count += 1;
  return null;
}

export function limitBillable(request: Request, viewerSub: string, action: string): Response | null {
  if (isLocalSandbox()) return null;
  const hour = 60 * 60 * 1000;
  return (
    rateLimit(`${action}:viewer:${viewerSub}`, 8, hour) ||
    rateLimit(`${action}:ip:${clientIp(request)}`, 24, hour)
  );
}
