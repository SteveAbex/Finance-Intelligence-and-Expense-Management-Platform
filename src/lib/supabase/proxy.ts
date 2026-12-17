import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";

const PUBLIC_PATHS = ["/", "/offline", "/sign-in", "/sign-up", "/forgot-password", "/check-email", "/auth/confirm", "/privacy", "/terms"];

function isPublic(pathname: string) {
  // Scheduled jobs authenticate with their own secret; the service worker must load signed out.
  return PUBLIC_PATHS.includes(pathname) || pathname.startsWith("/api/cron/") || pathname === "/sw.js";
}

/**
 * Refreshes the Supabase session on every request and enforces the coarse routing rules:
 * signed-out users only reach public pages; users with MFA enrolled must complete it first.
 * Fine-grained authorisation happens again on the server (DAL) and in the database (RLS).
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const env = publicEnv();

  const supabase = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });

  // Validates the JWT signature and refreshes the session if needed. Do not run code between
  // client creation and this call.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const { pathname } = request.nextUrl;

  const redirectTo = (path: string, keepNext = false) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    if (keepNext && pathname !== "/") url.searchParams.set("next", pathname);
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  };

  if (!claims) {
    if (isPublic(pathname) || pathname === "/reset-password") return response;
    return redirectTo("/sign-in", true);
  }

  // MFA step-up: a user with a verified factor whose session is still aal1 must verify first.
  if (pathname !== "/mfa" && pathname !== "/auth/sign-out" && pathname !== "/offline") {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      return redirectTo("/mfa", true);
    }
  }

  if (pathname === "/sign-in" || pathname === "/sign-up") {
    return redirectTo("/home");
  }

  return response;
}
