import { NextResponse, type NextRequest } from "next/server";
import { verifySameOriginRequest } from "@/lib/ai/auth";
import {
  consumeApiRateLimit,
  RateLimitStorageError,
} from "@/lib/ai/rate-limit";
import { isMissingRpcError } from "@/lib/store-sync";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  DEMO_SESSION_COOKIE,
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function DELETE(request: NextRequest) {
  const originError = verifySameOriginRequest(request);
  if (originError) {
    return originError;
  }

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Authentication required.",
          },
        },
        { status: 401 }
      );
    }

    let withinLimit: boolean;
    try {
      withinLimit = await consumeApiRateLimit({
        userId: user.id,
        bucket: "delete-account",
        windowSeconds: 300,
        maxRequests: 5,
      });
    } catch (err) {
      if (err instanceof RateLimitStorageError) {
        return NextResponse.json(
          { error: { code: err.code, message: err.message } },
          { status: err.statusCode }
        );
      }
      throw err;
    }
    if (!withinLimit) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMIT_EXCEEDED",
            message: "Too many account deletion attempts. Please wait a few minutes.",
          },
        },
        { status: 429 }
      );
    }

    if (!isServiceRoleConfigured()) {
      return NextResponse.json(
        {
          error: {
            code: "SERVICE_UNAVAILABLE",
            message:
              "Account deletion requires SUPABASE_SERVICE_ROLE_KEY configuration on the server.",
          },
        },
        { status: 503 }
      );
    }

    const admin = createSupabaseAdminClient();

    // Erase all user tables atomically inside Postgres via RPC; fall back to clearing
    // workout_sets (the only ON DELETE RESTRICT blocker) so deleteUser can cascade cleanly.
    const { error: rpcErr } = await admin.rpc("delete_user_account_data", {
      p_user_id: user.id,
    });
    if (rpcErr) {
      if (!isMissingRpcError(rpcErr)) {
        console.error(
          `[account/delete] Failed atomic cleanup for user ${user.id}:`,
          rpcErr.message
        );
        return NextResponse.json(
          {
            error: {
              code: "ACCOUNT_DELETE_FAILED",
              message: "Could not delete all account data. Please try again.",
            },
          },
          { status: 500 }
        );
      }

      const { error: setsErr } = await admin
        .from("workout_sets")
        .delete()
        .eq("user_id", user.id);
      if (setsErr) {
        console.error(
          `[account/delete] Failed deleting workout_sets for user ${user.id}:`,
          setsErr.message
        );
        return NextResponse.json(
          {
            error: {
              code: "ACCOUNT_DELETE_FAILED",
              message: "Could not delete all account data. Please try again.",
            },
          },
          { status: 500 }
        );
      }
    }

    const { error: authErr } = await admin.auth.admin.deleteUser(user.id);
    if (authErr) {
      console.error(
        `[account/delete] Failed deleting auth user ${user.id}:`,
        authErr.message
      );
      return NextResponse.json(
        {
          error: {
            code: "ACCOUNT_DELETE_FAILED",
            message: "Could not remove authentication account. Please try again.",
          },
        },
        { status: 500 }
      );
    }

    await supabase.auth.signOut().catch(() => {});
    const response = NextResponse.json({ deleted: true, mode: "supabase" });
    response.cookies.delete(DEMO_SESSION_COOKIE);
    return response;
  }

  const demoCookie = request.cookies.get(DEMO_SESSION_COOKIE)?.value;
  if (demoCookie !== "authenticated") {
    return NextResponse.json(
      {
        error: {
          code: "UNAUTHORIZED",
          message: "Sign in required.",
        },
      },
      { status: 401 }
    );
  }

  const response = NextResponse.json({ deleted: true, mode: "demo" });
  response.cookies.delete(DEMO_SESSION_COOKIE);
  return response;
}
