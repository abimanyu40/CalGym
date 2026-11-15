import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  DEMO_SESSION_COOKIE,
  isSupabaseConfigured,
} from "@/lib/supabase/config";
import { getSafeTimeZone } from "@/lib/dates";

export type AuthorizedAiUserResult =
  | {
      ok: true;
      userId: string;
      timezone: string;
    }
  | {
      ok: false;
      response: NextResponse;
    };

/**
 * Resolves the authenticated, email-confirmed user for AI endpoints.
 * Demo cookie fallback is strictly restricted to local Demo Mode (!isSupabaseConfigured()).
 */
export async function resolveAuthorizedAiUser(
  request: NextRequest,
  tzParam?: string | null
): Promise<AuthorizedAiUserResult> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              code: "UNAUTHORIZED",
              message: "Authentication required.",
            },
          },
          { status: 401 }
        ),
      };
    }

    if (!user.email_confirmed_at) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              code: "EMAIL_NOT_CONFIRMED",
              message: "Please verify your email address before using AI meal scan.",
            },
          },
          { status: 403 }
        ),
      };
    }

    let timezone = getSafeTimeZone(tzParam);
    if (!tzParam) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("timezone")
        .eq("id", user.id)
        .maybeSingle();
      if (profile?.timezone) {
        timezone = getSafeTimeZone(profile.timezone);
      }
    }

    return {
      ok: true,
      userId: user.id,
      timezone,
    };
  }

  const demoCookie = request.cookies.get(DEMO_SESSION_COOKIE)?.value;
  if (demoCookie !== "authenticated") {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Sign in required.",
          },
        },
        { status: 401 }
      ),
    };
  }

  return {
    ok: true,
    userId: "demo-user",
    timezone: getSafeTimeZone(tzParam),
  };
}
