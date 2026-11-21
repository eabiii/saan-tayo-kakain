import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function publicEnvironment() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase public environment is not configured");
  return { url, key };
}

/** Where server-side Supabase clients connect. The integration suite points this at a fault-injecting proxy; unset, it is the public URL. */
export function supabaseServerUrl() {
  return process.env.SUPABASE_PROXY_URL ?? publicEnvironment().url;
}

const authOptions = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

export function createAuthClient() {
  const { key } = publicEnvironment();
  return createClient(supabaseServerUrl(), key, authOptions);
}

export function createAuthenticatedClient(accessToken: string) {
  const { key } = publicEnvironment();
  return createClient(supabaseServerUrl(), key, {
    ...authOptions,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

export function createServiceClient() {
  publicEnvironment();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("Supabase server environment is not configured");
  return createClient(supabaseServerUrl(), key, authOptions);
}

export interface RequestIdentity {
  personId: string;
  accessToken: string;
  supabase: SupabaseClient;
}

export async function requestIdentity(request: Request): Promise<RequestIdentity | null> {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  const accessToken = authorization.slice(7).trim();
  if (!accessToken) return null;
  const auth = createAuthClient();
  const { data, error } = await auth.auth.getUser(accessToken);
  if (error || !data.user) return null;
  return {
    personId: data.user.id,
    accessToken,
    supabase: createAuthenticatedClient(accessToken),
  };
}
