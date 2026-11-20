"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { useIdentity } from "@/components/auth/identity-provider";
import { initialConnection, reduceConnection, type ConnectionState } from "@/lib/domain/lobby-connection";

type LiveTable = "sessions" | "participants";

// One client per page: a second GoTrueClient in the same document warns and is
// pointless, since the identity provider owns the token and Realtime only borrows it.
let sharedClient: SupabaseClient | null = null;
function realtimeClient(url: string, key: string) {
  sharedClient ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return sharedClient;
}

interface Options {
  sessionId: string;
  enabled: boolean;
  tables: LiveTable[];
  /** Rereads the whole state through the normal RLS reads. Events never carry state. */
  refetch: () => Promise<unknown>;
}

/**
 * Subscribes to Postgres Changes for one Session (ADR-0007). A change event only
 * means "something changed": we refetch, we never apply or replay the payload.
 * The in-memory access token is what scopes the events to the caller's Sessions
 * (ADR-0004); persistSession stays false so nothing is written to storage.
 */
export function useLiveSession({ sessionId, enabled, tables, refetch }: Options): ConnectionState {
  const { session } = useIdentity();
  const accessToken = session?.accessToken ?? null;
  const [connection, setConnection] = useState<ConnectionState>(() => initialConnection(Date.now()));
  const refetchRef = useRef(refetch);
  const clientRef = useRef<SupabaseClient | null>(null);
  const tablesKey = tables.join(",");

  useEffect(() => {
    refetchRef.current = refetch;
  }, [refetch]);

  const subscribed = enabled && accessToken !== null;
  const initialToken = useRef(accessToken);
  useEffect(() => {
    initialToken.current = accessToken;
  }, [accessToken]);

  useEffect(() => {
    if (!subscribed) return;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return;
    let active = true;
    const dispatch = (event: Parameters<typeof reduceConnection>[1]) => setConnection((state) => reduceConnection(state, event));
    const refetchAll = () => {
      void refetchRef.current().then(() => { if (active) dispatch({ type: "updated", at: Date.now() }); }).catch(() => undefined);
    };

    const client = realtimeClient(url, key);
    clientRef.current = client;
    if (initialToken.current) void client.realtime.setAuth(initialToken.current);

    let channel: RealtimeChannel = client.channel(`session:${sessionId}`);
    for (const table of tablesKey.split(",") as LiveTable[]) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: table === "sessions" ? `id=eq.${sessionId}` : `session_id=eq.${sessionId}` },
        refetchAll,
      );
    }
    channel.subscribe((status) => {
      if (!active) return;
      if (status === "SUBSCRIBED") {
        dispatch({ type: "connected", at: Date.now() });
        // Anything that happened while we were down is unknowable: reread it all.
        refetchAll();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        dispatch({ type: "dropped", at: Date.now() });
      }
    });

    const timer = window.setInterval(() => dispatch({ type: "tick", at: Date.now() }), 1_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      clientRef.current = null;
      void client.removeChannel(channel);
    };
  }, [subscribed, sessionId, tablesKey]);

  // The identity provider refreshes the access token; keep the socket authorised.
  useEffect(() => {
    if (accessToken) void clientRef.current?.realtime.setAuth(accessToken);
  }, [accessToken]);

  return connection;
}
