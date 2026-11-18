import { NextResponse, type NextRequest } from "next/server";
import { AnalyzeMealRequestSchema } from "@/lib/schemas";
import { analyzeMealPhotoWithAI, AIProviderError } from "@/lib/ai/provider";
import {
  readBoundedJsonBody,
  resolveAuthorizedAiUser,
  verifySameOriginRequest,
} from "@/lib/ai/auth";
import {
  consumeApiRateLimit,
  RateLimitStorageError,
} from "@/lib/ai/rate-limit";
import {
  resolveQuotaScanDate,
  reserveAiScanQuota,
  refundAiScanQuota,
  QuotaStorageError,
  type QuotaReservationResult,
} from "@/lib/ai/quota-ledger";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_REQUEST_BYTES = 3 * 1024 * 1024; // 3 MB raw JSON limit (base64 overhead)

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(",");
  const base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.floor((base64.length * 3) / 4);
}

export async function POST(request: NextRequest) {
  const originError = verifySameOriginRequest(request);
  if (originError) {
    return originError;
  }

  const auth = await resolveAuthorizedAiUser(request);
  if (!auth.ok) {
    return auth.response;
  }

  let withinBurstLimit: boolean;
  try {
    withinBurstLimit = await consumeApiRateLimit({
      userId: auth.userId,
      bucket: "analyze-meal",
      windowSeconds: 60,
      maxRequests: 12,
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
  if (!withinBurstLimit) {
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: "Too many meal scan requests. Please wait a minute and try again.",
        },
      },
      { status: 429 }
    );
  }

  const parsedBody = await readBoundedJsonBody(
    request,
    MAX_REQUEST_BYTES,
    "Meal photo exceeds the 2 MB maximum size limit. Please choose a smaller photo."
  );
  if (!parsedBody.ok) {
    return parsedBody.response;
  }
  const body = parsedBody.body;

  const parsed = AnalyzeMealRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsed.error.issues[0]?.message ?? "Invalid meal photo payload.",
        },
      },
      { status: 422 }
    );
  }

  const byteSize = estimateBase64Bytes(parsed.data.imageBase64);
  if (byteSize > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      {
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message:
            "Meal photo exceeds the 2 MB maximum size limit. Please choose a smaller photo.",
        },
      },
      { status: 413 }
    );
  }

  const { scanDate, resetZoneLabel } = resolveQuotaScanDate(auth.timezone);

  // Step 1: Reserve 1 daily scan atomically before calling the external Vision API
  let reservation: QuotaReservationResult;
  try {
    reservation = await reserveAiScanQuota({
      userId: auth.userId,
      scanDate,
    });
  } catch (err) {
    if (err instanceof QuotaStorageError) {
      return NextResponse.json(
        { error: { code: err.code, message: err.message } },
        { status: err.statusCode }
      );
    }
    throw err;
  }

  if (!reservation.allowed) {
    const isGlobal = reservation.reason === "GLOBAL_LIMIT_REACHED";
    return NextResponse.json(
      {
        error: {
          code: reservation.reason,
          message: isGlobal
            ? "The global daily AI scan limit has been reached. Please log your meal manually today."
            : `Daily AI scan limit reached (${reservation.limit}/${reservation.limit} used for ${scanDate} ${resetZoneLabel}). Resets at midnight ${resetZoneLabel}.`,
        },
        quota: reservation,
      },
      { status: 429 }
    );
  }

  // Step 2: Call OpenAI-compatible Vision API; discard photo immediately; refund quota on failure
  try {
    const estimate = await analyzeMealPhotoWithAI(
      { base64DataUrl: parsed.data.imageBase64 },
      { timeoutMs: 25000 }
    );

    return NextResponse.json({
      estimate,
      quota: {
        limit: reservation.limit,
        used: reservation.used,
        remaining: reservation.remaining,
        scanDate: reservation.scanDate,
      },
    });
  } catch (err) {
    let refundedUsed = reservation.used;
    let refundSucceeded = false;
    try {
      refundedUsed = await refundAiScanQuota({
        userId: auth.userId,
        scanDate,
      });
      refundSucceeded = true;
    } catch (refundErr) {
      console.error(
        "[ai/analyze-meal] Failed to refund quota after AI error:",
        refundErr
      );
    }
    const remaining = Math.max(0, reservation.limit - refundedUsed);

    if (err instanceof AIProviderError) {
      const clientMessage = refundSucceeded
        ? err.message
        : "Failed to analyze meal photo. Automatic quota refund did not complete; check your remaining daily scans.";
      return NextResponse.json(
        {
          error: {
            code: err.code,
            message: clientMessage,
          },
          quota: {
            limit: reservation.limit,
            used: refundedUsed,
            remaining,
            scanDate,
          },
        },
        { status: err.statusCode }
      );
    }

    return NextResponse.json(
      {
        error: {
          code: "UPSTREAM_ERROR",
          message: refundSucceeded
            ? "Failed to analyze meal photo. Your daily scan quota was refunded."
            : "Failed to analyze meal photo. Automatic quota refund did not complete; check your remaining daily scans.",
        },
        quota: {
          limit: reservation.limit,
          used: refundedUsed,
          remaining,
          scanDate,
        },
      },
      { status: 502 }
    );
  }
}
