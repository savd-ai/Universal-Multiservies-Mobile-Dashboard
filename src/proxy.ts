import { NextResponse, type NextRequest } from "next/server";

// Runs before every page and API request (static assets excluded by the matcher):
// 1. Optional HTTP Basic auth gate when DASHBOARD_BASIC_AUTH=user:password is set (a malformed value fails closed
//    with 503). /api/cron/* authenticates with CRON_SECRET and /api/health stays open for load balancers.
// 2. Sign-in: pages without a session cookie go to /login (an optimistic check — layouts and every API route
//    validate the session itself). Skipped when AUTH_MODE=off.
// 3. Human check (HUMAN_CHECK=on; off by default): a page request without an unexpired pass cookie is rewritten to
//    /human-check — the minigame — before sign-in or anything else renders. This is a quick look at the cookie; its
//    signature is checked by the layouts and by every API route (src/lib/server/human-check).
// 4. Passes the page path on to layouts (x-savd-path) so they can send people back after signing in.

const SESSION_COOKIE = "savd-session";
const PUBLIC_PAGES = /^\/(login|setup|invite)(\/|$)/;
const HUMAN_COOKIE = "savd-human";
const HUMAN_PAGE = "/human-check";

/** Whether the human-check pass cookie is present and unexpired (exp.nonce.signature; the signature is checked later). */
export function humanPassLooksValid(value: string | undefined, nowMs = Date.now()): boolean {
  const m = value?.match(/^(\d{10,15})\.[\w-]{4,64}\.[\w-]{20,128}$/);
  return !!m && Number(m[1]) > nowMs;
}

/** Same reading as humanCheckConfig().enabled (env.bool with default off), so the proxy and the pages agree. */
function humanCheckOn(): boolean {
  const v = process.env.HUMAN_CHECK?.trim().replace(/^["']|["']$/g, "").toLowerCase();
  if (!v) return false;
  return v === "1" || v === "true" || v === "yes" || v === "on";
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function basicAuth(request: NextRequest): NextResponse | null {
  const setting = process.env.DASHBOARD_BASIC_AUTH?.trim();
  if (!setting) return null;
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/cron/") || pathname === "/api/health") return null;
  const sep = setting.indexOf(":");
  if (sep <= 0 || sep === setting.length - 1) {
    return new NextResponse("DASHBOARD_BASIC_AUTH must look like user:password", { status: 503 });
  }
  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    try {
      const decoded = atob(header.slice(6));
      if (timingSafeEqual(decoded, setting)) return null;
    } catch {
      /* fall through to 401 */
    }
  }
  return new NextResponse("Authentication required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="SAVD Ads Intelligence", charset="UTF-8"' } });
}

export function proxy(request: NextRequest) {
  const blocked = basicAuth(request);
  if (blocked) return blocked;
  const { pathname, search } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  if (!isApi && humanCheckOn() && !humanPassLooksValid(request.cookies.get(HUMAN_COOKIE)?.value)) {
    const url = request.nextUrl.clone();
    url.pathname = HUMAN_PAGE;
    url.search = "";
    return NextResponse.rewrite(url);
  }
  const authOff = process.env.AUTH_MODE?.trim().toLowerCase() === "off";
  if (!isApi && !authOff && !PUBLIC_PAGES.test(pathname) && !request.cookies.get(SESSION_COOKIE)?.value) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  if (isApi) return NextResponse.next();
  const headers = new Headers(request.headers);
  headers.set("x-savd-path", pathname + search);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
