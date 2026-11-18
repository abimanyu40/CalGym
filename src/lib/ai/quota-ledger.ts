import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getLocalDateString } from "@/lib/dates";
import {
  isProductionServerEnv,
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/config";

export function resolveQuotaScanDate(localTimezone: string): {
  scanDate: string;
  resetZoneLabel: string;
} {
  const quotaZone = isSupabaseConfigured() ? "UTC" : localTimezone;
  return {
    scanDate: getLocalDateString(new Date(), quotaZone),
    resetZoneLabel: quotaZone,
  };
}

const QUOTA_UNAVAILABLE_MESSAGE =
  "AI scan quota service is temporarily unavailable. Please try again shortly.";

// Internal details go to server logs only; the client always gets a generic message.
export class QuotaStorageError extends Error {
  statusCode = 503;
  code = "QUOTA_UNAVAILABLE";

  constructor(internalDetail: string) {
    super(QUOTA_UNAVAILABLE_MESSAGE);
    this.name = "QuotaStorageError";
    console.error(`[quota-ledger] ${internalDetail}`);
  }
}

export interface QuotaReservationResult {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  scanDate: string;
  reason: "OK" | "USER_LIMIT_REACHED" | "GLOBAL_LIMIT_REACHED";
}

// Local development & pre-grant fallback ledger
const demoQuotaStore = new Map<string, number>();

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function shouldFailClosedOnQuotaFallback(): boolean {
  return isSupabaseConfigured() && isProductionServerEnv();
}

function isSchemaOrGrantError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  return (
    code === "42501" ||
    code === "PGRST205" ||
    code === "PGRST202" ||
    code === "42P01" ||
    msg.includes("permission denied") ||
    msg.includes("schema cache")
  );
}

function getDailyLimits(): {
  userLimit: number;
  globalLimit: number | null;
} {
  const rawUser = Number(process.env.AI_DAILY_USER_LIMIT ?? 10);
  const userLimit = Number.isFinite(rawUser) && rawUser > 0 ? rawUser : 10;

  const rawGlobalStr = (process.env.AI_DAILY_GLOBAL_LIMIT ?? "").trim();
  const rawGlobal = rawGlobalStr ? Number(rawGlobalStr) : NaN;
  const globalLimit =
    Number.isFinite(rawGlobal) && rawGlobal > 0 ? rawGlobal : null;

  return { userLimit, globalLimit };
}

export async function getUserDailyQuotaStatus(params: {
  userId: string;
  scanDate: string;
}): Promise<{
  limit: number;
  used: number;
  remaining: number;
  scanDate: string;
  globalLimit: number | null;
}> {
  const { userLimit, globalLimit } = getDailyLimits();

  if (isServiceRoleConfigured() && UUID_REGEX.test(params.userId)) {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("ai_scan_usage")
      .select("scan_count")
      .eq("user_id", params.userId)
      .eq("scan_date", params.scanDate)
      .maybeSingle();

    if (!error) {
      const used = data?.scan_count ?? 0;
      return {
        limit: userLimit,
        used,
        remaining: Math.max(0, userLimit - used),
        scanDate: params.scanDate,
        globalLimit,
      };
    }

    if (!isSchemaOrGrantError(error) || shouldFailClosedOnQuotaFallback()) {
      throw new QuotaStorageError(
        `Failed to query AI scan quota: ${error.message}`
      );
    }
  } else if (shouldFailClosedOnQuotaFallback()) {
    throw new QuotaStorageError(
      "AI scan quota requires SUPABASE_SERVICE_ROLE_KEY in production."
    );
  }

  const key = `${params.userId}:${params.scanDate}`;
  const used = demoQuotaStore.get(key) ?? 0;
  return {
    limit: userLimit,
    used,
    remaining: Math.max(0, userLimit - used),
    scanDate: params.scanDate,
    globalLimit,
  };
}

export async function reserveAiScanQuota(params: {
  userId: string;
  scanDate: string;
  userLimitOverride?: number;
  globalLimitOverride?: number | null;
}): Promise<QuotaReservationResult> {
  const defaults = getDailyLimits();
  const userLimit = params.userLimitOverride ?? defaults.userLimit;
  const globalLimit =
    params.globalLimitOverride !== undefined
      ? params.globalLimitOverride
      : defaults.globalLimit;

  if (isServiceRoleConfigured() && UUID_REGEX.test(params.userId)) {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc(
      "increment_ai_scan_if_under_limit",
      {
        p_user_id: params.userId,
        p_scan_date: params.scanDate,
        p_user_limit: userLimit,
        p_global_limit: globalLimit,
      }
    );

    if (!error && data) {
      const row = Array.isArray(data) ? data[0] : data;
      const allowed = Boolean(row?.allowed);
      const used = Number(row?.new_count ?? 0);
      const reason = (row?.reason ?? "OK") as QuotaReservationResult["reason"];

      // Mirror in demoQuotaStore so if SELECT on ai_scan_usage lacks GRANT, status stays in sync
      demoQuotaStore.set(`${params.userId}:${params.scanDate}`, used);

      return {
        allowed,
        used,
        limit: userLimit,
        remaining: Math.max(0, userLimit - used),
        scanDate: params.scanDate,
        reason,
      };
    }

    if (error && (!isSchemaOrGrantError(error) || shouldFailClosedOnQuotaFallback())) {
      throw new QuotaStorageError(
        `Failed to reserve AI scan quota: ${error.message}`
      );
    }
  } else if (shouldFailClosedOnQuotaFallback()) {
    throw new QuotaStorageError(
      "AI scan quota requires SUPABASE_SERVICE_ROLE_KEY in production."
    );
  }

  // Fallback atomic reservation in local memory for Demo Mode / pre-grant
  if (globalLimit !== null && globalLimit > 0) {
    let globalUsed = 0;
    for (const [k, count] of demoQuotaStore.entries()) {
      if (k.endsWith(`:${params.scanDate}`)) {
        globalUsed += count;
      }
    }
    if (globalUsed >= globalLimit) {
      const currentKey = `${params.userId}:${params.scanDate}`;
      const currentUsed = demoQuotaStore.get(currentKey) ?? 0;
      return {
        allowed: false,
        used: currentUsed,
        limit: userLimit,
        remaining: Math.max(0, userLimit - currentUsed),
        scanDate: params.scanDate,
        reason: "GLOBAL_LIMIT_REACHED",
      };
    }
  }

  const key = `${params.userId}:${params.scanDate}`;
  const current = demoQuotaStore.get(key) ?? 0;
  if (current >= userLimit) {
    return {
      allowed: false,
      used: current,
      limit: userLimit,
      remaining: 0,
      scanDate: params.scanDate,
      reason: "USER_LIMIT_REACHED",
    };
  }

  const next = current + 1;
  demoQuotaStore.set(key, next);
  return {
    allowed: true,
    used: next,
    limit: userLimit,
    remaining: Math.max(0, userLimit - next),
    scanDate: params.scanDate,
    reason: "OK",
  };
}

export async function refundAiScanQuota(params: {
  userId: string;
  scanDate: string;
}): Promise<number> {
  if (isServiceRoleConfigured() && UUID_REGEX.test(params.userId)) {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc("decrement_ai_scan", {
      p_user_id: params.userId,
      p_scan_date: params.scanDate,
    });
    if (!error && data !== null && data !== undefined) {
      const nextCount = Number(data ?? 0);
      demoQuotaStore.set(`${params.userId}:${params.scanDate}`, nextCount);
      return nextCount;
    }
    if (error && (!isSchemaOrGrantError(error) || shouldFailClosedOnQuotaFallback())) {
      throw new QuotaStorageError(
        `Failed to refund AI scan quota: ${error.message}`
      );
    }
  } else if (shouldFailClosedOnQuotaFallback()) {
    throw new QuotaStorageError(
      "AI scan quota requires SUPABASE_SERVICE_ROLE_KEY in production."
    );
  }

  const key = `${params.userId}:${params.scanDate}`;
  const current = demoQuotaStore.get(key) ?? 0;
  const next = Math.max(0, current - 1);
  demoQuotaStore.set(key, next);
  return next;
}

export function resetDemoQuotaStoreForTests() {
  demoQuotaStore.clear();
}
