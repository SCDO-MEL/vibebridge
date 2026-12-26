export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (init.method && init.method !== "GET" && !headers.has("Idempotency-Key")) {
    headers.set("Idempotency-Key", crypto.randomUUID());
  }
  const response = await fetch(path, { ...init, headers });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const code = payload?.error?.code || "ERROR";
    const message = payload?.error?.message || `Request failed (${response.status})`;
    throw new ApiError(response.status, code, friendlyError(response.status, code, message));
  }
  return payload as T;
}

export function friendlyError(status: number, code: string, message: string): string {
  if (status === 402 || code === "INSUFFICIENT_BALANCE") {
    return "Vibed API balance is too low. Add funds on vibed.cards/developers, then retry.";
  }
  if (status === 409 && (code === "CARD_NOT_ACTIVE" || code === "CARD_NOT_READY")) {
    return "This virtual card is still switching on. Wait a moment and try again.";
  }
  if (status === 400) return message;
  return message;
}
