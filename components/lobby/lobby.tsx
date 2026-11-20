"use client";

import { useEffect, useState } from "react";
import { useIdentity } from "@/components/auth/identity-provider";

interface LobbyView {
  sessionId: string;
  expectedSize: number;
  readyCount: number;
  participants: { displayName: string | null; ready: boolean; isHost: boolean }[];
}

export function Lobby({ sessionId }: { sessionId: string }) {
  const { authenticatedFetch, loading: identityLoading } = useIdentity();
  const [lobby, setLobby] = useState<LobbyView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (identityLoading) return;
    let active = true;
    async function load() {
      const response = await authenticatedFetch(`/api/sessions/${sessionId}/lobby`);
      const body = await response.json();
      if (!active) return;
      if (!response.ok) {
        setError(body.error?.message ?? "Hindi mabasa ang lobby.");
        return;
      }
      setLobby(body);
    }
    void load().catch(() => active && setError("Hindi mabasa ang lobby."));
    return () => { active = false; };
  }, [authenticatedFetch, identityLoading, sessionId]);

  return (
    <main className="mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-3xl px-gutter pb-28 pt-6 md:py-12">
      <header className="mb-8">
        <h1 className="font-display text-headline-xl">Lobby</h1>
        {lobby ? <p className="mt-2 text-on-surface-variant">{lobby.readyCount} of {lobby.expectedSize} ready</p> : null}
      </header>
      {error ? <p className="rounded-lg bg-secondary-fixed p-4 text-on-secondary-fixed" role="status">{error}</p> : null}
      <ul className="space-y-3">
        {lobby?.participants.map((participant, index) => (
          <li className="flex min-h-touch-target-min items-center justify-between rounded-lg border border-outline-variant bg-surface-container-lowest px-4" key={index}>
            <span className="font-semibold">{participant.displayName ?? "Kasama"}</span>
            <span className={participant.ready ? "text-primary" : "text-on-surface-variant"}>{participant.ready ? "Ready" : "Nag-iisip pa"}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
