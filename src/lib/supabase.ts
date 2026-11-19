// Browser Supabase client. Uses only the public URL and anon key; row level security
// in db/schema.sql keeps each user to their own data.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
const anonKey = import.meta.env["VITE_SUPABASE_ANON_KEY"] as string | undefined;

export const supabaseConfigured = Boolean(url && anonKey);

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!url || !anonKey) {
    throw new Error("Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see .env.example).");
  }
  client ??= createClient(url, anonKey);
  return client;
}

export const IMAGE_BUCKET = "companion-images";
