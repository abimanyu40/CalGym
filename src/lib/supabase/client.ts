import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/config";

export function createSupabaseBrowserClient() {
  const url = getSupabaseUrl() || "https://placeholder-project.supabase.co";
  const anonKey = getSupabaseAnonKey() || "placeholder-anon-key";

  return createBrowserClient(url, anonKey);
}
