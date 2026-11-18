import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  DEMO_SESSION_COOKIE,
  getSupabaseAnonKey,
  getSupabaseUrl,
  isSupabaseConfigured,
} from "@/lib/supabase/config";

const PUBLIC_PATHS = ["/login", "/signup", "/auth/callback"];

function buildPageCspHeader(nonce: string): string {
  const isDev = process.env.NODE_ENV !== "production";
  const connectSources = ["'self'", "https://*.supabase.co"];

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (supabaseUrl) {
    try {
      connectSources.push(new URL(supabaseUrl).origin);
    } catch {
      // Ignore malformed env URL
    }
  }

  if (isDev) {
    connectSources.push(
      "ws://localhost:*",
      "ws://127.0.0.1:*",
      "wss://localhost:*"
    );
  }

  const scriptSrc = isDev
    ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval'`
    : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`;

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${Array.from(new Set(connectSources)).join(" ")}`,
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}

function withPageSecurityHeaders(
  response: NextResponse,
  cspHeader: string
): NextResponse {
  response.headers.set("Content-Security-Policy", cspHeader);
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/icons") ||
    pathname.startsWith("/sounds") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/sw.js" ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  // API routes perform their own explicit auth + email_confirmed_at check and return JSON 401/403.
  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const nonce = btoa(crypto.randomUUID());
  const cspHeader = buildPageCspHeader(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", cspHeader);

  const forwardRequest = () =>
    NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });

  const isPublicAuthPage = PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  const isAuthCallback =
    pathname === "/auth/callback" || pathname.startsWith("/auth/callback/");
  const isVerifyEmailPage = pathname === "/verify-email";

  // Demo cookie mode is strictly restricted to environments without Supabase configured.
  if (!isSupabaseConfigured()) {
    const demoState = request.cookies.get(DEMO_SESSION_COOKIE)?.value;

    if (!demoState) {
      if (isPublicAuthPage || isVerifyEmailPage) {
        return withPageSecurityHeaders(forwardRequest(), cspHeader);
      }
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      return withPageSecurityHeaders(NextResponse.redirect(loginUrl), cspHeader);
    }

    if (demoState === "unverified") {
      if (isVerifyEmailPage || isPublicAuthPage) {
        return withPageSecurityHeaders(forwardRequest(), cspHeader);
      }
      const verifyUrl = request.nextUrl.clone();
      verifyUrl.pathname = "/verify-email";
      return withPageSecurityHeaders(NextResponse.redirect(verifyUrl), cspHeader);
    }

    if (
      demoState === "authenticated" &&
      (isPublicAuthPage || isVerifyEmailPage)
    ) {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = "/";
      return withPageSecurityHeaders(NextResponse.redirect(homeUrl), cspHeader);
    }

    return withPageSecurityHeaders(forwardRequest(), cspHeader);
  }

  let supabaseResponse = forwardRequest();

  const supabase = createServerClient(getSupabaseUrl(), getSupabaseAnonKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          options?: Record<string, unknown>;
        }>
      ) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = forwardRequest();
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    if (isPublicAuthPage || isVerifyEmailPage) {
      return withPageSecurityHeaders(supabaseResponse, cspHeader);
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    return withPageSecurityHeaders(NextResponse.redirect(loginUrl), cspHeader);
  }

  if (!user.email_confirmed_at) {
    if (isVerifyEmailPage || isPublicAuthPage) {
      return withPageSecurityHeaders(supabaseResponse, cspHeader);
    }
    const verifyUrl = request.nextUrl.clone();
    verifyUrl.pathname = "/verify-email";
    return withPageSecurityHeaders(NextResponse.redirect(verifyUrl), cspHeader);
  }

  if (!isAuthCallback && (isPublicAuthPage || isVerifyEmailPage)) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    return withPageSecurityHeaders(NextResponse.redirect(homeUrl), cspHeader);
  }

  return withPageSecurityHeaders(supabaseResponse, cspHeader);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp3)$).*)",
  ],
};
