import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isSessionId, newSessionId, SESSION_COOKIE, SESSION_HEADER, sessionCookie } from "@/lib/session";

export function proxy(request: NextRequest) {
  const existing = request.cookies.get(SESSION_COOKIE)?.value;
  const sessionId = isSessionId(existing) ? existing : newSessionId();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(SESSION_HEADER);
  requestHeaders.set(SESSION_HEADER, sessionId);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  if (!isSessionId(existing)) {
    const secure = request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
    response.headers.append("Set-Cookie", sessionCookie(sessionId, secure));
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
