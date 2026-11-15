import { NextResponse, type NextRequest } from "next/server";
import { estimateFoodNutritionByText } from "@/lib/ai/provider";
import { resolveAuthorizedAiUser } from "@/lib/ai/auth";

export async function POST(request: NextRequest) {
  const auth = await resolveAuthorizedAiUser(request);
  if (!auth.ok) {
    return auth.response;
  }

  let body: unknown;
  try {
    body = await request.json();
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
