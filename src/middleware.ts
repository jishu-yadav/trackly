import { NextRequest, NextResponse } from "next/server";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Defense-in-depth CSRF protection: for cookie-authenticated state-changing API requests,
 * verify that the browser's Origin header (when present) matches the request Host.
 * Bearer-token API / MCP clients are exempt since cookies are not used.
 */
export function middleware(req: NextRequest) {
  if (!MUTATING_METHODS.has(req.method)) {
    return NextResponse.next();
  }

  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return NextResponse.next();
  }

  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    try {
      const originHost = new URL(origin).host;
      if (host && originHost !== host) {
        return NextResponse.json(
          { error: "Cross-origin request rejected." },
          { status: 403 }
        );
      }
    } catch {
      return NextResponse.json({ error: "Invalid Origin header." }, { status: 403 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
