import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  isProductionServerEnv,
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/config";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const userRequestTimestamps = new Map<string, number[]>();

const RATE_LIMIT_UNAVAILABLE_MESSAGE =
  "Rate limiting service is temporarily unavailable. Please try again shortly.";

export class RateLimitStorageError extends Error {
  statusCode = 503;
  code = "RATE_LIMIT_UNAVAILABLE";

  constructor(internalDetail: string) {
    super(RATE_LIMIT_UNAVAILABLE_MESSAGE);
    this.name = "RateLimitStorageError";
    console.error(`[rate-limit] ${internalDetail}`);
  }
}

export function resetEstimateFoodRateLimiter() {
  userRequestTimestamps.clear();
}

function consumeInMemoryRateLimit(params: {
  key: string;
  windowMs: number;
  maxRequests: number;
  now?: number;
}): boolean {
  const now = params.now ?? Date.now();
  const cutoff = now - params.windowMs;
  const recent = (userRequestTimestamps.get(params.key) ?? []).filter(
    (ts) => ts > cutoff
  );
  if (recent.length >= params.maxRequests) {
    userRequestTimestamps.set(params.key, recent);
    return false;
  }
  recent.push(now);
  userRequestTimestamps.set(params.key, recent);

  if (userRequestTimestamps.size > 1000) {
    for (const [k, timestamps] of userRequestTimestamps.entries()) {
      const valid = timestamps.filter((ts) => ts > cutoff);
      if (valid.length === 0) {
        userRequestTimestamps.delete(k);
      } else {
        userRequestTimestamps.set(k, valid);
      }
    }
  }
  while (userRequestTimestamps.size > 5000) {
    const oldestKey = userRequestTimestamps.keys().next().value;
    if (oldestKey === undefined) break;
    userRequestTimestamps.delete(oldestKey);
  }
  return true;
}

function shouldFailClosedOnRateLimit(): boolean {
  return isSupabaseConfigured() && isProductionServerEnv();
}

/**
 * Enforces per-user burst rate limits backed by Postgres across multi-instance serverless
 * deployments, failing closed in production when shared Postgres throttling is unavailable.
 */
export async function consumeApiRateLimit(params: {
  userId: string;
  bucket: string;
  windowSeconds: number;
  maxRequests: number;
}): Promise<boolean> {
  if (isServiceRoleConfigured() && UUID_REGEX.test(params.userId)) {
    try {
      const admin = createSupabaseAdminClient();
      const { data, error } = await admin.rpc("consume_api_rate_limit", {
        p_user_id: params.userId,
        p_bucket: params.bucket,
        p_window_seconds: params.windowSeconds,
        p_max_requests: params.maxRequests,
      });
      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data;
        if (typeof row?.allowed === "boolean") {
          return row.allowed;
        }
      }
      if (shouldFailClosedOnRateLimit()) {
        throw new RateLimitStorageError(
          error
            ? `Failed to enforce rate limit (${params.bucket}): ${error.message}`
            : `Unexpected rate limit RPC response (${params.bucket})`
        );
      }
    } catch (err) {
      if (err instanceof RateLimitStorageError) {
        throw err;
      }
      if (shouldFailClosedOnRateLimit()) {
        throw new RateLimitStorageError(
          `Rate limit RPC threw (${params.bucket}): ${
            err instanceof Error ? err.message : "unknown error"
          }`
        );
      }
    }
  } else if (shouldFailClosedOnRateLimit()) {
    throw new RateLimitStorageError(
      "Shared API rate limiting requires SUPABASE_SERVICE_ROLE_KEY in production."
    );
  }

  return consumeInMemoryRateLimit({
    key: `${params.bucket}:${params.userId}`,
    windowMs: params.windowSeconds * 1000,
    maxRequests: params.maxRequests,
  });
}
