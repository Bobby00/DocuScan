import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  // During build, env vars may not be available yet.
  // Return a client that will fail gracefully at runtime if env vars are missing.
  if (!url || !key) {
    // eslint-disable-next-line no-console
    console.warn(
      "Supabase env vars not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
    );
    return createBrowserClient("", "");
  }

  return createBrowserClient(url, key);
}
