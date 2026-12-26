import { getVibedApiKey, VIBED_API_BASE } from "../runtime";

export async function vibedRequest(
  path: string,
  init: RequestInit & { idempotencyKey?: string } = {},
): Promise<Response> {
  const key = getVibedApiKey();
  if (!key) {
    throw new Error("VIBED_API_KEY is not configured");
  }

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${key}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (init.method && init.method !== "GET" && init.method !== "HEAD") {
    headers.set("Idempotency-Key", init.idempotencyKey || crypto.randomUUID());
  }

  return fetch(`${VIBED_API_BASE}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });
}

export async function proxyVibed(
  path: string,
  init: RequestInit & { idempotencyKey?: string } = {},
): Promise<Response> {
  const upstream = await vibedRequest(path, init);
  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("Content-Type") || "application/json",
    },
  });
}
