import { NextResponse, type NextRequest } from "next/server";
import { getLocalDateString } from "@/lib/dates";
import { resolveAuthorizedAiUser } from "@/lib/ai/auth";
import {
  getUserDailyQuotaStatus,
  QuotaStorageError,
} from "@/lib/ai/quota-ledger";

export async function GET(request: NextRequest) {
  const tzParam = request.nextUrl.searchParams.get("timezone");
  const auth = await resolveAuthorizedAiUser(request, tzParam);
  if (!auth.ok) {
    return auth.response;
  }

  const scanDate = getLocalDateString(new Date(), auth.timezone);
  try {
    const quota = await getUserDailyQuotaStatus({
      userId: auth.userId,
      scanDate,
    });
    return NextResponse.json(quota);
  } catch (err) {
    if (err instanceof QuotaStorageError) {
      return NextResponse.json(
        { error: { code: err.code, message: err.message } },
        { status: err.statusCode }
      );
    }
    throw err;
  }
}
