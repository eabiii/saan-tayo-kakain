import { expect, request as playwrightRequest, test } from "@playwright/test";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";

// Realtime Postgres Changes must obey RLS (ADR-0007): a person who is not in a Session
// receives none of its events, while a Participant receives them.

const WINDOW_MS = 8_000;
let service: SupabaseClient;
const personIds: string[] = [];
const sessionIds: string[] = [];

test.beforeAll(() => {
  service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
});

test.afterAll(async () => {
  if (sessionIds.length) await service.from("sessions").delete().in("id", sessionIds);
  for (const personId of personIds) await service.auth.admin.deleteUser(personId);
});

async function identify(baseURL: string | undefined) {
  const context = await playwrightRequest.newContext({ baseURL });
  const response = await context.post("/api/auth/session");
  expect(response.status()).toBe(200);
  const identity = await response.json() as { accessToken: string; personId: string };
  personIds.push(identity.personId);
  await context.dispose();
  return identity;
}

async function listen(accessToken: string, sessionId: string) {
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  await client.realtime.setAuth(accessToken);
  const events: string[] = [];
  const channel: RealtimeChannel = client.channel(`rls:${sessionId}:${Math.random()}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "sessions", filter: `id=eq.${sessionId}` }, () => events.push("sessions"))
    .on("postgres_changes", { event: "*", schema: "public", table: "participants", filter: `session_id=eq.${sessionId}` }, () => events.push("participants"));
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("channel never reached SUBSCRIBED")), 15_000);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") { clearTimeout(timer); resolve(); }
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") { clearTimeout(timer); reject(new Error(`channel ${status}`)); }
    });
  });
  return { events, close: () => client.removeChannel(channel) };
}

test("a Participant receives a Session's changes and an outsider receives none", async ({ baseURL }) => {
  test.setTimeout(60_000);
  const host = await identify(baseURL);
  const outsider = await identify(baseURL);

  const { data: session, error } = await service.from("sessions").insert({
    host_id: host.personId,
    center: "POINT(121.0455 14.5465)",
    area_label: "BGC",
    radius_m: 1500,
    expected_size: 3,
  }).select("id").single();
  expect(error).toBeNull();
  const sessionId = session!.id as string;
  sessionIds.push(sessionId);
  const { error: hostRowError } = await service.from("participants").insert({ session_id: sessionId, user_id: host.personId, mood: "masarap-lang", display_name: "Ana" });
  expect(hostRowError).toBeNull();

  const participant = await listen(host.accessToken, sessionId);
  const stranger = await listen(outsider.accessToken, sessionId);
  try {
    // Both channels are SUBSCRIBED before anything is written.
    const { error: updateError } = await service.from("sessions").update({ expected_size: 4 }).eq("id", sessionId);
    expect(updateError).toBeNull();
    const { error: sessionJoinError } = await service.from("participants").update({ display_name: "Ana B." }).eq("session_id", sessionId);
    expect(sessionJoinError).toBeNull();

    await expect.poll(() => participant.events.length, { timeout: WINDOW_MS }).toBeGreaterThanOrEqual(2);
    expect(participant.events).toEqual(expect.arrayContaining(["sessions", "participants"]));

    // The Participant's events arrived inside the window, so the outsider had every chance to.
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    expect(stranger.events).toEqual([]);
  } finally {
    await participant.close();
    await stranger.close();
  }
});
