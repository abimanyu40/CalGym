import { NextResponse, type NextRequest } from "next/server";
import {
  estimateFoodFromLocalDictionary,
  estimateFoodNutritionByText,
  hasLocalDictionaryMatch,
  isAiProviderConfigured,
} from "@/lib/ai/provider";
import {
  readBoundedJsonBody,
  resolveAuthorizedAiUser,
  verifySameOriginRequest,
} from "@/lib/ai/auth";
import {
  QuotaStorageError,
  refundAiScanQuota,
  reserveAiScanQuota,
  resolveQuotaScanDate,
  type QuotaReservationResult,
} from "@/lib/ai/quota-ledger";
import {
  consumeApiRateLimit,
  RateLimitStorageError,
} from "@/lib/ai/rate-limit";

const MAX_BODY_BYTES = 4096;

export async function POST(request: NextRequest) {
  const originError = verifySameOriginRequest(request);
  if (originError) {
    return originError;
  }

  const auth = await resolveAuthorizedAiUser(request);
  if (!auth.ok) {
    return auth.response;
  }

  let withinRateLimit: boolean;
  try {
    withinRateLimit = await consumeApiRateLimit({
      userId: auth.userId,
      bucket: "estimate-food",
      windowSeconds: 60,
      maxRequests: 20,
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

  if (!withinRateLimit) {
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message:
            "Too many calculation requests. Please wait a minute and try again.",
        },
      },
      { status: 429 }
    );
  }

  const parsedBody = await readBoundedJsonBody(
    request,
    MAX_BODY_BYTES,
    "Request payload is too large."
  );
  if (!parsedBody.ok) {
    return parsedBody.response;
  }
  const body = parsedBody.body;

  const foodName =
    typeof body === "object" &&
    body !== null &&
    "foodName" in body &&
    typeof (body as { foodName?: unknown }).foodName === "string"
      ? (body as { foodName: string }).foodName.trim()
      : "";

  if (!foodName || foodName.length < 2) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Please enter a food name first.",
        },
      },
      { status: 422 }
    );
  }

  const clampedName = foodName.slice(0, 120);
  if (hasLocalDictionaryMatch(clampedName) || !isAiProviderConfigured()) {
    return NextResponse.json({
      estimate: estimateFoodFromLocalDictionary(clampedName),
    });
  }

  const { scanDate, resetZoneLabel } = resolveQuotaScanDate(auth.timezone);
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
            ? "The global daily AI scan limit has been reached. Enter nutrition values manually."
            : `Daily AI scan limit reached (${reservation.limit}/${reservation.limit} used for ${scanDate} ${resetZoneLabel}). Resets at midnight ${resetZoneLabel}.`,
        },
        quota: reservation,
      },
      { status: 429 }
    );
  }

  const estimate = await estimateFoodNutritionByText(clampedName);

  if (estimate.source !== "ai") {
    let refundedUsed = reservation.used;
    try {
      refundedUsed = await refundAiScanQuota({ userId: auth.userId, scanDate });
    } catch (refundErr) {
      console.error(
        "[ai/estimate-food] Failed to refund quota after dictionary fallback:",
        refundErr
      );
    }
    return NextResponse.json({
      estimate,
      refundedQuota: {
        limit: reservation.limit,
        used: refundedUsed,
        remaining: Math.max(0, reservation.limit - refundedUsed),
        scanDate: reservation.scanDate,
      },
    });
  }

  return NextResponse.json({
    estimate,
    quota: {
      limit: reservation.limit,
      used: reservation.used,
      remaining: reservation.remaining,
      scanDate: reservation.scanDate,
    },
  });
}
