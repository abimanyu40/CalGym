import { NextResponse, type NextRequest } from "next/server";
import { estimateFoodNutritionByText } from "@/lib/ai/provider";
import { resolveAuthorizedAiUser } from "@/lib/ai/auth";
import { consumeEstimateFoodRateLimit } from "@/lib/ai/rate-limit";

const MAX_BODY_BYTES = 4096;

export async function POST(request: NextRequest) {
  const auth = await resolveAuthorizedAiUser(request);
  if (!auth.ok) {
    return auth.response;
  }

  if (!consumeEstimateFoodRateLimit(auth.userId)) {
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: "Too many calculation requests. Please wait a minute and try again.",
        },
      },
      { status: 429 }
    );
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return NextResponse.json(
        {
          error: {
            code: "PAYLOAD_TOO_LARGE",
            message: "Request payload is too large.",
          },
        },
        { status: 413 }
      );
    }
  }

  let body: unknown;
  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json(
        {
          error: {
            code: "PAYLOAD_TOO_LARGE",
            message: "Request payload is too large.",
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

  const estimate = await estimateFoodNutritionByText(foodName.slice(0, 120));
  return NextResponse.json({ estimate });
}
