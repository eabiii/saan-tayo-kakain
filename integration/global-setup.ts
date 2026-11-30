import { waitForReady } from "../lib/testing/wait-for-ready";

// Right after `supabase db reset` the gateway answers 502 until PostgREST and Realtime are back.
export default async function globalSetup() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const secret = process.env.SUPABASE_SECRET_KEY!;
  const ok = async (path: string, headers: Record<string, string> = {}) => (await fetch(`${url}${path}`, { headers })).ok;
  await waitForReady([
    { name: "PostgREST", probe: () => ok("/rest/v1/sessions?select=id&limit=1", { apikey: secret, authorization: `Bearer ${secret}` }) },
    { name: "Auth", probe: () => ok("/auth/v1/health") },
    { name: "Realtime", probe: () => ok("/realtime/v1/api/ping", { apikey: secret }) },
  ], { timeoutMs: 60_000, intervalMs: 1_000 });
}
