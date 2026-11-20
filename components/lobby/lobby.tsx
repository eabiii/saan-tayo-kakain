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
  const [share, setShare] = useState<{ code: string; link: string } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function shareSession() {
    setSharing(true);
    try {
      const response = await authenticatedFetch(`/api/sessions/${sessionId}/share`, { method: "POST" });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error?.message ?? "Hindi ma-share ang Session ngayon.");
        return;
      }
      setError(null);
      setShare({ code: body.code, link: `${window.location.origin}${body.path}` });
    } catch {
      setError("Hindi ma-share ang Session ngayon.");
    } finally {
      setSharing(false);
    }
  }

  async function copyLink() {
    if (!share) return;
    try {
      await navigator.clipboard.writeText(share.link);
      setCopied(true);
    } catch {
      setError("Hindi makopya ang link. Piliin at kopyahin mo na lang.");
    }
  }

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
      <section className="mb-8 md:flex md:justify-end" aria-label="Share">
        {share ? (
          <div className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest p-4 md:max-w-sm">
            <p className="text-on-surface-variant">Code ng Session</p>
            <p className="font-display text-headline-xl tracking-widest" data-testid="join-code">{share.code}</p>
            <p className="mt-2 break-all text-on-surface-variant" data-testid="join-link">{share.link}</p>
            <div className="mt-4 flex flex-col gap-3 md:flex-row md:justify-end">
              <button className="min-h-touch-target-min rounded-full bg-primary px-6 font-semibold text-on-primary" onClick={() => void copyLink()} type="button">
                {copied ? "Nakopya na" : "Kopyahin ang link"}
              </button>
              {canNativeShare ? (
                <button className="min-h-touch-target-min rounded-full border border-outline px-6 font-semibold" onClick={() => void navigator.share({ title: "Saan Tayo Kakain", url: share.link }).catch(() => undefined)} type="button">
                  Ipadala
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <button className="min-h-touch-target-min w-full rounded-full bg-primary px-6 font-semibold text-on-primary disabled:opacity-60 md:w-auto" disabled={sharing} onClick={() => void shareSession()} type="button">
            I-share ang Session
          </button>
        )}
      </section>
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
