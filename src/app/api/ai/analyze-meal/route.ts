import { NextResponse, type NextRequest } from "next/server";
import { getLocalDateString, getSafeTimeZone } from "@/lib/dates";
import { AnalyzeMealRequestSchema } from "@/lib/schemas";
import { analyzeMealPhotoWithAI, AIProviderError } from "@/lib/ai/provider";
import { resolveAuthorizedAiUser } from "@/lib/ai/auth";
import {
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
  const auth = await resolveAuthorizedAiUser(request);
  if (!auth.ok) {
    return auth.response;
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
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
  }

  let body: unknown;
  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_REQUEST_BYTES) {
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
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_BODY",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 }
    );
  }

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

  const timezone = getSafeTimeZone(parsed.data.timezone ?? auth.timezone);
  const scanDate = getLocalDateString(new Date(), timezone);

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
            : `Daily AI scan limit reached (${reservation.limit}/${reservation.limit} used for ${scanDate}). Resets at midnight in ${timezone}.`,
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
      { timeoutMs: 15000 }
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
    let refundedUsed = Math.max(0, reservation.used - 1);
    try {
      refundedUsed = await refundAiScanQuota({
        userId: auth.userId,
        scanDate,
      });
    } catch {
      // Preserve upstream AI error response even if refund write fails
    }
    const remaining = Math.max(0, reservation.limit - refundedUsed);

    if (err instanceof AIProviderError) {
      return NextResponse.json(
        {
          error: {
            code: err.code,
            message: err.message,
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
          message:
            "Failed to analyze meal photo. Your daily scan quota was refunded.",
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
