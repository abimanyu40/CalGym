export const DEMO_SESSION_COOKIE = "calgym_demo_session";

export function getSupabaseUrl(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
}

export function getSupabaseAnonKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ""
  );
}

export function isSupabaseConfigured(): boolean {
  const url = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  return Boolean(
    url &&
      anonKey &&
      !url.includes("your-project-id.supabase.co") &&
      anonKey !== "your-supabase-anon-key" &&
      anonKey !== "your-supabase-anon-or-publishable-key"
  );
}

export function isServiceRoleConfigured(): boolean {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return Boolean(
    isSupabaseConfigured() &&
      serviceKey &&
      serviceKey !== "your-supabase-service-role-key"
  );
}

export function normalizeSiteOrigin(rawUrl: string | undefined): string {
  const trimmed = rawUrl?.trim().replace(/\/+$/, "") ?? "";
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function getAuthCallbackUrl(nextPath = "/onboarding"): string {
  const configuredSiteUrl = normalizeSiteOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  const vercelProdUrl = normalizeSiteOrigin(
    process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL
  );
  const origin =
    configuredSiteUrl ||
    vercelProdUrl ||
    (typeof window !== "undefined" ? window.location.origin : "");
  return `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
}

const SAFE_HOST_HEADER_RE = /^[a-z0-9.-]+(?::\d{1,5})?$/i;

export function isProductionServerEnv(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
}

export function isValidHostHeader(host: string): boolean {
  return Boolean(host) && SAFE_HOST_HEADER_RE.test(host);
}

export function getTrustedHosts(): Set<string> {
  const configuredSiteUrl = normalizeSiteOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  const vercelProdUrl = normalizeSiteOrigin(
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
      process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL
  );
  const vercelUrl = normalizeSiteOrigin(process.env.VERCEL_URL);
  const vercelBranchUrl = normalizeSiteOrigin(process.env.VERCEL_BRANCH_URL);

  const trustedHosts = new Set<string>();
  for (const candidate of [
    configuredSiteUrl,
    vercelProdUrl,
    vercelUrl,
    vercelBranchUrl,
  ]) {
    if (!candidate) continue;
    try {
      trustedHosts.add(new URL(candidate).host.toLowerCase());
    } catch {
      // Ignore malformed env origin
    }
  }
  return trustedHosts;
}

export function resolveSafeCallbackOrigin(request: Request): string {
  const requestUrl = new URL(request.url);
  const configuredSiteUrl = normalizeSiteOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  if (configuredSiteUrl) {
    return configuredSiteUrl;
  }

  const vercelProdUrl = normalizeSiteOrigin(
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
      process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL
  );
  const vercelUrl = normalizeSiteOrigin(process.env.VERCEL_URL);
  const trustedHosts = getTrustedHosts();

  if (process.env.VERCEL === "1" && trustedHosts.size > 0) {
    const rawHost =
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ?? "";
    const rawProto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase() ??
      "https";
    const safeProto =
      rawProto === "http" || rawProto === "https" ? rawProto : "https";

    if (isValidHostHeader(rawHost)) {
      const normalizedHost = rawHost.toLowerCase();
      if (trustedHosts.has(normalizedHost)) {
        try {
          return new URL(`${safeProto}://${normalizedHost}`).origin;
        } catch {
          // Fall through to safe fallback
        }
      }
    }
  }

  return vercelProdUrl || vercelUrl || requestUrl.origin;
}
