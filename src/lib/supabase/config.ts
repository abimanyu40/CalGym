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

export function getAuthCallbackUrl(nextPath = "/onboarding"): string {
  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(
    /\/+$/,
    ""
  );
  const origin =
    configuredSiteUrl ||
    (typeof window !== "undefined" ? window.location.origin : "");
  return `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
}
