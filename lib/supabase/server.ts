import "server-only";

import { createClient, isAuthApiError, isAuthSessionMissingError, type SupabaseClient } from "@supabase/supabase-js";

function publicEnvironment() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase public environment is not configured");
  return { url, key };
}

/**
 * Where server-side Supabase clients connect: the public URL, unless the integration suite has
 * pointed `SUPABASE_PROXY_URL` at its fault-injecting proxy. That override is test-only and is
 * refused in production, where it would route service-role traffic to another host.
 */
export function supabaseServerUrl() {
  const proxy = process.env.SUPABASE_PROXY_URL?.trim();
  if (!proxy) return publicEnvironment().url;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SUPABASE_PROXY_URL is test-only and must not be set in production");
  }
  return proxy;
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

/**
 * Whether Auth actually refused a token, as opposed to being unreachable. Only a refusal may
 * cost a Person their identity: a 4xx answer from Auth (a 429 is Auth being busy, not a verdict),
 * or a session Auth no longer has. A gateway error, timeout or unparseable reply is transient.
 */
export function authRejected(error: unknown): boolean {
  if (isAuthSessionMissingError(error)) return true;
  return isAuthApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 429;
}

/** `unavailable` means Auth could not be asked, so the caller should retry, not re-identify. */
export async function requestIdentity(request: Request): Promise<RequestIdentity | "unauthenticated" | "unavailable"> {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return "unauthenticated";
  const accessToken = authorization.slice(7).trim();
  if (!accessToken) return "unauthenticated";
  const auth = createAuthClient();
  const { data, error } = await auth.auth.getUser(accessToken);
  if (error) return authRejected(error) ? "unauthenticated" : "unavailable";
  if (!data.user) return "unauthenticated";
  return {
    personId: data.user.id,
    accessToken,
    supabase: createAuthenticatedClient(accessToken),
  };
}
