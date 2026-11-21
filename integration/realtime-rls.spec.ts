import { expect, request as playwrightRequest, test } from "@playwright/test";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";

// Realtime Postgres Changes must obey RLS (ADR-0007): a person who is not in a Session receives none of its events, a Participant receives a signal, and no payload names another Participant or carries their answers.

test.describe.configure({ mode: "serial" });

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
  const payloads: string[] = [];
  const channel: RealtimeChannel = client.channel(`rls:${sessionId}:${Math.random()}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "session_signals", filter: `session_id=eq.${sessionId}` }, (payload) => { events.push("session_signals"); payloads.push(JSON.stringify(payload)); });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("channel never reached SUBSCRIBED")), 15_000);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") { clearTimeout(timer); resolve(); }
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") { clearTimeout(timer); reject(new Error(`channel ${status}`)); }
    });
  });
  return { events, payloads, close: () => client.removeChannel(channel) };
}

async function seedSession(host: { personId: string }, joiner: { personId: string }) {
  const { data: session, error } = await service.from("sessions").insert({
    host_id: host.personId,
    center: "POINT(121.0455 14.5465)",
    area_label: "BGC",
    radius_m: 1500,
    expected_size: 3,
    join_code: `RT${Math.random().toString(36).slice(2, 6).toUpperCase().replace(/[ILOU]/g, "7")}`,
  }).select("id").single();
  expect(error).toBeNull();
  const sessionId = session!.id as string;
  sessionIds.push(sessionId);
  const { error: rowsError } = await service.from("participants").insert([
    { session_id: sessionId, user_id: host.personId, mood: "masarap-lang", cuisines: ["korean"], avoid: ["japanese"], display_name: "Ana", submitted_at: new Date().toISOString() },
    { session_id: sessionId, user_id: joiner.personId, mood: "tipid", cuisines: ["cafe"], avoid: [], display_name: "Ben", submitted_at: new Date().toISOString() },
  ]);
  expect(rowsError).toBeNull();
  return sessionId;
}

test("a Participant receives a Session's changes, an outsider receives none, and no payload carries another Participant's data", async ({ baseURL }) => {
  test.setTimeout(60_000);
  const host = await identify(baseURL);
  const joiner = await identify(baseURL);
  const outsider = await identify(baseURL);
  const sessionId = await seedSession(host, joiner);

  const participant = await listen(joiner.accessToken, sessionId);
  const stranger = await listen(outsider.accessToken, sessionId);
  try {
    // SUBSCRIBED is not proof the server is streaming changes yet: right after a Realtime
    // restart the first writes can be missed. Write throwaway signals until the Participant
    // observes one, then let stragglers land and start the measured window from zero.
    await expect(async () => {
      await service.from("sessions").update({ expected_size: 3 + Math.floor(Math.random() * 2) }).eq("id", sessionId);
      expect(participant.events.length).toBeGreaterThan(0);
    }).toPass({ intervals: [1_000], timeout: 20_000 });
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    participant.events.length = 0;
    stranger.events.length = 0;

    // The measured writes.
    const { error: updateError } = await service.from("sessions").update({ expected_size: 4 }).eq("id", sessionId);
    expect(updateError).toBeNull();
    // The Host edits their own answer: the joiner must still get a signal to refetch.
    const { error: hostEdit } = await service.from("participants").update({ display_name: "Ana B.", mood: "comfort-food" }).eq("session_id", sessionId).eq("user_id", host.personId);
    expect(hostEdit).toBeNull();

    await expect.poll(() => participant.events.length, { timeout: WINDOW_MS }).toBeGreaterThanOrEqual(2);
    expect(participant.events).toContain("session_signals");

    // The Participant's events arrived inside the window, so the outsider had every chance to.
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    expect(stranger.events).toEqual([]);

    const received = participant.payloads.join("\n");
    for (const secret of [host.personId, "masarap-lang", "comfort-food", "korean", "japanese", "Ana"]) {
      expect(received).not.toContain(secret);
    }
  } finally {
    await participant.close();
    await stranger.close();
  }
});

test("a Participant reads their own full row and nothing of another Participant's through a direct select", async ({ baseURL }) => {
  const host = await identify(baseURL);
  const joiner = await identify(baseURL);
  const sessionId = await seedSession(host, joiner);
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${joiner.accessToken}` } },
  });
  const { data: rows, error } = await client.from("participants").select("user_id,mood,cuisines,avoid,display_name").eq("session_id", sessionId);
  expect(error).toBeNull();
  expect(rows).toEqual([{ user_id: joiner.personId, mood: "tipid", cuisines: ["cafe"], avoid: [], display_name: "Ben" }]);
  const { data: hostRows } = await client.from("participants").select("user_id,mood").eq("user_id", host.personId);
  expect(hostRows).toEqual([]);
});
