import { isLocalSandbox } from "../runtime";
import { withLocalSandbox } from "../sandbox-cookie";
import { requireViewer } from "../viewer";
import { proxyVibed } from "./client";
import { sandboxDispatch } from "./sandbox";

export async function vibedGateway(
  request: Request,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  return withLocalSandbox(request, async () => {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;

    let response: Response;
    if (isLocalSandbox()) {
      const sandboxRequest = new Request(new URL(path, request.url), {
        method,
        headers: request.headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      response = await sandboxDispatch(method, path, sandboxRequest);
    } else {
      const init: RequestInit & { idempotencyKey?: string } = { method };
      if (body !== undefined) init.body = JSON.stringify(body);
      const idem = request.headers.get("idempotency-key");
      if (idem) init.idempotencyKey = idem;
      else if (method !== "GET") init.idempotencyKey = crypto.randomUUID();
      response = await proxyVibed(path, init);
    }

    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store");
    return new Response(response.body, { status: response.status, headers });
  });
}

export async function readBody(request: Request): Promise<unknown> {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  const text = await request.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
