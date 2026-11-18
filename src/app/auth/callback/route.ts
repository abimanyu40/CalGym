import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  isSupabaseConfigured,
  resolveSafeCallbackOrigin,
} from "@/lib/supabase/config";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";
  const safeNext =
    next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")
      ? next
      : "/";

  const redirectOrigin = resolveSafeCallbackOrigin(request);

  if (code && isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      let destination = safeNext;
      if (safeNext === "/" && data?.user?.id) {
        try {
          const { data: profileRow } = await supabase
            .from("profiles")
            .select("onboarding_completed")
            .eq("id", data.user.id)
            .maybeSingle();
          if (!profileRow?.onboarding_completed) {
            destination = "/onboarding";
          }
        } catch {
          // Proceed with safeNext if profile query is unavailable
        }
      }
      return NextResponse.redirect(`${redirectOrigin}${destination}`);
    }
  }

  return NextResponse.redirect(
    `${redirectOrigin}/login?error=auth_callback_failed`
  );
}
