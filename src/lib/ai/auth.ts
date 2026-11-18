import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  DEMO_SESSION_COOKIE,
  getTrustedHosts,
  isSupabaseConfigured,
  isValidHostHeader,
} from "@/lib/supabase/config";
import { getSafeTimeZone } from "@/lib/dates";

type AuthorizedAiUserResult =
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

    // Quotas in Supabase mode use UTC server-side, so skip redundant profile lookups.
    return {
      ok: true,
      userId: user.id,
      timezone: "UTC",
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

/**
 * Rejects cross-site POST/DELETE requests when browser Fetch metadata or Origin headers disagree.
 */
export function verifySameOriginRequest(request: NextRequest): NextResponse | null {
  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return NextResponse.json(
      {
        error: {
          code: "FORBIDDEN_ORIGIN",
          message: "Cross-site requests are not allowed.",
        },
      },
      { status: 403 }
    );
  }

  const allowedHosts = new Set<string>([request.nextUrl.host.toLowerCase()]);
  const trustedHosts = getTrustedHosts();
  for (const h of trustedHosts) {
    allowedHosts.add(h);
  }
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (
    process.env.VERCEL === "1" &&
    forwardedHost &&
    isValidHostHeader(forwardedHost) &&
    trustedHosts.has(forwardedHost)
  ) {
    allowedHosts.add(forwardedHost);
  }

  const forbiddenOrigin = () =>
    NextResponse.json(
      {
        error: {
          code: "FORBIDDEN_ORIGIN",
          message: "Invalid request origin.",
        },
      },
      { status: 403 }
    );

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      if (!allowedHosts.has(originHost)) {
        return forbiddenOrigin();
      }
    } catch {
      return forbiddenOrigin();
    }
  } else {
    const refererHeader = request.headers.get("referer");
    if (refererHeader) {
      try {
        const refererHost = new URL(refererHeader).host.toLowerCase();
        if (!allowedHosts.has(refererHost)) {
          return forbiddenOrigin();
        }
      } catch {
        return forbiddenOrigin();
      }
    }
  }

  return null;
}

type BoundedJsonBodyResult =
  | { ok: true; body: unknown }
  | { ok: false; response: NextResponse };

function payloadTooLargeResponse(message: string): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message,
      },
    },
    { status: 413 }
  );
}

export async function readBoundedJsonBody(
  request: NextRequest,
  maxBytes: number,
  tooLargeMessage: string
): Promise<BoundedJsonBodyResult> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        response: payloadTooLargeResponse(tooLargeMessage),
      };
    }
  }

  try {
    let rawText: string;
    if (request.body) {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          return {
            ok: false,
            response: payloadTooLargeResponse(tooLargeMessage),
          };
        }
        chunks.push(value);
      }

      const merged = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      rawText = new TextDecoder().decode(merged);
    } else {
      rawText = await request.text();
      if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
        return {
          ok: false,
          response: payloadTooLargeResponse(tooLargeMessage),
        };
      }
    }
    return { ok: true, body: JSON.parse(rawText) };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            code: "INVALID_BODY",
            message: "Request body must be valid JSON.",
          },
        },
        { status: 400 }
      ),
    };
  }
}
