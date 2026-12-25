import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { BOOKLET_PATHS, JAWAD_PATH_HEADER, NAHJ_ALI_HIDDEN, OWN_CHROME_HEADER } from "@config/site";
import { REFERRAL, refName } from "@config/referral";
import { can } from "@/lib/access";
import { CDN_CACHE_CONTROL, CDN_KEY_PARAM, cdnCacheable, projectRef } from "@/lib/cdn-cache";
import { clientIp, rulesFor, take } from "@/lib/rate-limit";

// Pages that require a signed-in user
const PROTECTED = ["/new", "/order", "/my-booklets", "/admin", "/film", "/coins"];

/** Refreshes the Supabase session cookie on every request and guards protected pages. */
export async function proxy(request: NextRequest) {
  // too many requests from one address: refused before anything else runs
  const rules = rulesFor(request.nextUrl.pathname, request.method);
  if (rules.length) {
    const wait = take(clientIp(request.headers), rules);
    if (wait) return NextResponse.json({ error: `طلبات كثيرة في وقت قصير. انتظر ${wait} ثانية وجرّب مرة ثانية.` }, { status: 429, headers: { "Retry-After": String(wait) } });
  }
  // If Supabase falls back to the Site URL after sign-in, finish the login on our callback route
  if (request.nextUrl.pathname === "/" && request.nextUrl.searchParams.has("code")) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    return NextResponse.redirect(url);
  }

  // The home page is «الجواد الذكي»: the address itself opens it (the old two-branch home is cancelled for now, see src/app/page.tsx)
  if (request.nextUrl.pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/jawad-ai";
    return NextResponse.redirect(url);
  }

  // «نهج علي» is hidden (config/site.ts): its booklet pages, the old sign-in page and «تحت التطوير» lead to JAWAD AI
  if (NAHJ_ALI_HIDDEN) {
    const p = request.nextUrl.pathname;
    // the booklet lives on as «كتيب الجداول الذكي» in JAWAD AI: its old pages lead there (its API stays open, it is shared)
    if (BOOKLET_PATHS.some((b) => !b.startsWith("/api/") && (p === b || p.startsWith(b + "/")))) {
      const url = request.nextUrl.clone();
      url.pathname = "/jawad-ai/booklet";
      url.search = "";
      return NextResponse.redirect(url);
    }
    if (p === "/login" || p === "/under-development" || p === "/admin/booklet" || p.startsWith("/admin/booklet/")) {
      const url = request.nextUrl.clone();
      url.pathname = p === "/login" ? "/jawad-ai/login" : p.startsWith("/admin/") ? "/admin" : "/jawad-ai";
      if (p !== "/login") url.search = "";
      return NextResponse.redirect(url);
    }
  }

  // «الجواد الذكي!» | JAWAD AI renders none of the main site's chrome, not even on the server (see the root layout).
  // Always overwritten here, so a client can never set it.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(OWN_CHROME_HEADER);
  requestHeaders.delete(JAWAD_PATH_HEADER);
  const jawad = request.nextUrl.pathname === "/jawad-ai" || request.nextUrl.pathname.startsWith("/jawad-ai/");
  if (jawad) {
    requestHeaders.set(OWN_CHROME_HEADER, "jawad-ai");
    requestHeaders.set(JAWAD_PATH_HEADER, request.nextUrl.pathname);
  }
  // a game «صانع الألعاب» built, opened by its link: the game alone, full screen
  if (request.nextUrl.pathname.startsWith("/play/")) requestHeaders.set(OWN_CHROME_HEADER, "play");
  const forward = { request: { headers: requestHeaders } };

  let response = NextResponse.next(forward);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
            requestHeaders.set("cookie", request.cookies.toString());
          });
          response = NextResponse.next(forward);
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;

  // The film maker lives only inside «الجواد الذكي!»: old /film links open the same page there
  if (path === "/film" || path.startsWith("/film/")) {
    const url = request.nextUrl.clone();
    url.pathname = `/jawad-ai${path}`;
    return NextResponse.redirect(url);
  }

  // «كتيب نهج علي»: for those «السماح» (the dashboard's one list) lets in (pages and API)
  if (BOOKLET_PATHS.some((p) => path === p || path.startsWith(p + "/")) && !(await can(user?.email, "booklet"))) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "كتيب نهج علي تحت التطوير حاليًا." }, { status: 503 });
    const url = request.nextUrl.clone();
    url.pathname = "/under-development";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (!user && PROTECTED.some((p) => path === p || path.startsWith(p + "/"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(path)}`;
    return NextResponse.redirect(url);
  }

  // the public pages for a visitor who has not signed in: kept by the CDN for a few seconds (see src/lib/cdn-cache.ts), under
  // their own address so a signed-in request is never served the kept copy
  if (
    !user &&
    cdnCacheable({ method: request.method, path, search: request.nextUrl.search, cookieNames: request.cookies.getAll().map((c) => c.name), ref: projectRef(process.env.NEXT_PUBLIC_SUPABASE_URL), header: (n) => request.headers.get(n) })
  ) {
    const url = request.nextUrl.clone();
    url.searchParams.set(CDN_KEY_PARAM, "1");
    const kept = NextResponse.rewrite(url, forward);
    kept.headers.set("Vercel-CDN-Cache-Control", CDN_CACHE_CONTROL);
    return kept;
  }

  // «ادعُ واربح»: whoever arrives by a person's link (?ref=<username>) keeps it for 30 days (a page with a query is never the CDN's copy)
  const ref = jawad && request.method === "GET" ? refName(request.nextUrl.searchParams.get("ref")) : "";
  if (ref) response.cookies.set(REFERRAL.cookie, ref, { path: "/", maxAge: REFERRAL.cookieDays * 86400, sameSite: "lax", httpOnly: true, secure: request.nextUrl.protocol === "https:" });

  return response;
}

export const config = {
  // Skip static assets and image files
  matcher: ["/((?!_next/static|_next/image|favicon.ico|vendor/|\\.well-known/|mahdi/android/|editor-sw\\.js|.*\\.(?:png|jpg|jpeg|svg|webp|webmanifest)$).*)"],
};
