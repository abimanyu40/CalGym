import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  isSupabaseConfigured,
  normalizeSiteOrigin,
} from "@/lib/supabase/config";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";
  const safeNext =
    next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")
      ? next
      : "/";

  const configuredSiteUrl = normalizeSiteOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  const vercelProdUrl = normalizeSiteOrigin(
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
      process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL
  );
  const forwardedHost =
    process.env.VERCEL === "1" ? request.headers.get("x-forwarded-host") : null;
  const forwardedProto = request.headers.get("x-forwarded-proto") ?? "https";
  const redirectOrigin =
    configuredSiteUrl ||
    (forwardedHost ? `${forwardedProto}://${forwardedHost}` : "") ||
    vercelProdUrl ||
    origin;

  if (code && isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${redirectOrigin}${safeNext}`);
    }
  }

  return NextResponse.redirect(
    `${redirectOrigin}/login?error=auth_callback_failed`
  );
}
