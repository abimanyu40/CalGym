import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  DEMO_SESSION_COOKIE,
  getSupabaseAnonKey,
  getSupabaseUrl,
  isSupabaseConfigured,
} from "@/lib/supabase/config";

const PUBLIC_PATHS = ["/login", "/signup", "/auth/callback"];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/icons") ||
    pathname.startsWith("/exercises") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  // API routes perform their own explicit auth + email_confirmed_at check and return JSON 401/403.
  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const isPublicAuthPage = PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  const isVerifyEmailPage = pathname === "/verify-email";

  // Demo cookie mode is strictly restricted to environments without Supabase configured.
  if (!isSupabaseConfigured()) {
    const demoState = request.cookies.get(DEMO_SESSION_COOKIE)?.value;

    if (!demoState) {
      if (isPublicAuthPage || isVerifyEmailPage) {
        return NextResponse.next();
      }
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      return NextResponse.redirect(loginUrl);
    }

    if (demoState === "unverified") {
      if (isVerifyEmailPage || isPublicAuthPage) {
        return NextResponse.next();
      }
      const verifyUrl = request.nextUrl.clone();
      verifyUrl.pathname = "/verify-email";
      return NextResponse.redirect(verifyUrl);
    }

    if (demoState === "authenticated" && (isPublicAuthPage || isVerifyEmailPage)) {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = "/";
      return NextResponse.redirect(homeUrl);
    }

    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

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
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Read session from signed cookie for 0ms route navigation; API routes and RLS enforce getUser() server-side.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user ?? null;

  if (!user) {
    if (isPublicAuthPage || isVerifyEmailPage) {
      return supabaseResponse;
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    return NextResponse.redirect(loginUrl);
  }

  if (!user.email_confirmed_at) {
    if (isVerifyEmailPage || isPublicAuthPage) {
      return supabaseResponse;
    }
    const verifyUrl = request.nextUrl.clone();
    verifyUrl.pathname = "/verify-email";
    return NextResponse.redirect(verifyUrl);
  }

  if (isPublicAuthPage || isVerifyEmailPage) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    return NextResponse.redirect(homeUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
