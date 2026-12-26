import type { VibedErrorBody } from "./types";

export function jsonError(status: number, code: string, message: string): Response {
  const body: VibedErrorBody = { error: { code, message } };
  return Response.json(body, { status });
}

export function readErrorMessage(payload: unknown, fallback: string): { code: string; message: string } {
  if (payload && typeof payload === "object" && "error" in payload) {
    const error = (payload as VibedErrorBody).error;
    if (error?.message) {
      return { code: error.code || "ERROR", message: error.message };
    }
  }
  return { code: "ERROR", message: fallback };
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export function idempotencyKey(request: Request, fallback: string): string {
  return request.headers.get("idempotency-key")?.trim() || fallback;
}
