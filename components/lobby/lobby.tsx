"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useIdentity } from "@/components/auth/identity-provider";
import { NewSessionLink } from "@/components/join/new-session-link";
import { PreferenceFields } from "@/components/kain/preference-fields";
import { ConnectionBanner } from "@/components/realtime/connection-banner";
import { useLiveSession } from "@/components/realtime/use-live-session";
import { useRefetchOnReturn } from "@/components/realtime/use-refetch-on-return";
import { makeSelectionsDisjoint } from "@/lib/domain/session";
import type { Avatar } from "@/lib/domain/avatar";
import type { Cuisine, Mood, Reach, SessionStatus, SupportedArea } from "@/lib/domain/types";

interface LobbyView {
  sessionId: string;
  status: SessionStatus;
  expired: boolean;
  area: SupportedArea | null;
  reach: Reach | null;
  expectedSize: number;
  readyCount: number;
  viewerIsHost: boolean;
  joinCode: string | null;
  me: { displayName: string | null; ready: boolean; mood: Mood | null; cuisines: Cuisine[]; avoid: Cuisine[] } | null;
  participants: { key: string; displayName: string | null; ready: boolean; isHost: boolean; avatar: Avatar }[];
}

// One pair of layer-1 token roles per colour index (see AVATAR_COLOUR_COUNT).
const AVATAR_STYLES = [
  "bg-primary-container text-on-primary-container",
  "bg-secondary-container text-on-secondary-container",
  "bg-tertiary-container text-on-tertiary-container",
  "bg-primary-fixed text-on-primary-fixed",
  "bg-secondary-fixed text-on-secondary-fixed",
  "bg-tertiary-fixed text-on-tertiary-fixed",
];

export function Lobby({ sessionId, realtimeEnabled }: { sessionId: string; realtimeEnabled: boolean }) {
  const router = useRouter();
  const { authenticatedFetch, loading: identityLoading } = useIdentity();
  const [confirmingPick, setConfirmingPick] = useState(false);
  const [picking, setPicking] = useState(false);
  const [lobby, setLobby] = useState<LobbyView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState<{ code: string; link: string } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ mood: Mood | null; cuisines: Cuisine[]; avoid: Cuisine[] }>({ mood: null, cuisines: [], avoid: [] });
  const [saving, setSaving] = useState(false);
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

  const shown = share ?? (lobby?.joinCode ? { code: lobby.joinCode, link: `${typeof window === "undefined" ? "" : window.location.origin}/join/${lobby.joinCode}` } : null);

  async function copyLink() {
    if (!shown) return;
    try {
      await navigator.clipboard.writeText(shown.link);
      setCopied(true);
    } catch {
      setError("Hindi makopya ang link. Piliin at kopyahin mo na lang.");
    }
  }

  const load = useCallback(async () => {
    const response = await authenticatedFetch(`/api/sessions/${sessionId}/lobby`);
    const body = await response.json();
    if (!response.ok) {
      setError(body.error?.message ?? "Hindi mabasa ang lobby.");
      return;
    }
    setError(null);
    setLobby(body);
  }, [authenticatedFetch, sessionId]);

  const connection = useLiveSession({ sessionId, enabled: realtimeEnabled && !identityLoading, refetch: load });

  // Without Realtime (and as the fallback for it), the lobby is made current by
  // refetching whenever the person comes back to it.
  const loadOrWarn = useCallback(() => load().catch(() => setError("Hindi mabasa ang lobby.")), [load]);
  useRefetchOnReturn({ enabled: !identityLoading, refetch: loadOrWarn, immediately: true });

  // The Pick moves everyone to the Reveal. Realtime can call the same transition.
  useEffect(() => {
    if (lobby?.status === "picked" && !lobby.expired) router.replace(`/sessions/${sessionId}/reveal`);
  }, [lobby?.status, lobby?.expired, router, sessionId]);

  const decidingCount = lobby ? lobby.participants.filter((participant) => !participant.ready).length : 0;

  async function pick() {
    setPicking(true);
    try {
      const response = await authenticatedFetch(`/api/sessions/${sessionId}/pick`, { method: "POST" });
      if (!response.ok) {
        const body = await response.json();
        setError(body.error?.message ?? "Hindi makapag-Pick ngayon.");
        setConfirmingPick(false);
        return;
      }
      router.push(`/sessions/${sessionId}/reveal`);
    } catch {
      setError("Hindi makapag-Pick ngayon.");
      setConfirmingPick(false);
    } finally {
      setPicking(false);
    }
  }

  function startEditing() {
    setDraft({ mood: lobby?.me?.mood ?? null, cuisines: lobby?.me?.cuisines ?? [], avoid: lobby?.me?.avoid ?? [] });
    setEditing(true);
  }

  async function saveSubmission() {
    if (!draft.mood) return;
    setSaving(true);
    try {
      const response = await authenticatedFetch(`/api/sessions/${sessionId}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (!response.ok) {
        const body = await response.json();
        setError(body.error?.message ?? "Hindi ma-save ang sagot mo ngayon.");
        return;
      }
      setEditing(false);
      await load();
    } catch {
      setError("Hindi ma-save ang sagot mo ngayon.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-3xl px-gutter pb-44 pt-6 md:py-12">
      <header className="mb-8">
        <h1 className="font-display text-headline-xl">Lobby</h1>
        {lobby && !lobby.expired ? <p className="mt-2 text-on-surface-variant">{lobby.readyCount} of {lobby.expectedSize} ready</p> : null}
      </header>
      {lobby?.expired ? (
        <section aria-label="Tapos na">
          <h2 className="font-display text-headline-lg">Tapos na ang session na &apos;to</h2>
          <p className="mt-2 text-on-surface-variant">Lumipas na ang oras ng Session. Magsimula ng bago para makapili ulit.</p>
          <NewSessionLink area={lobby.area} reach={lobby.reach} />
        </section>
      ) : null}
      {lobby?.expired ? null : <>
      {realtimeEnabled ? <ConnectionBanner connection={connection} /> : null}
      {error ? <p className="rounded-lg bg-secondary-fixed p-4 text-on-secondary-fixed" role="status">{error}</p> : null}
      {lobby?.viewerIsHost && shown ? <section className="mb-8 md:flex md:justify-end" aria-label="Share">
        {shown ? (
          <div className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest p-4 md:max-w-sm">
            <p className="text-on-surface-variant">Join Code</p>
            <p className="font-display text-headline-xl tracking-widest" data-testid="join-code">{shown.code}</p>
            <p className="mt-2 break-all text-on-surface-variant" data-testid="join-link">{shown.link}</p>
            <div className="mt-4 flex flex-col gap-3 md:flex-row md:justify-end">
              <button className="min-h-touch-target-min rounded-full bg-primary px-6 font-semibold text-on-primary" onClick={() => void copyLink()} type="button">
                {copied ? "Nakopya na" : "Kopyahin ang link"}
              </button>
              {canNativeShare ? (
                <button className="min-h-touch-target-min rounded-full border border-outline px-6 font-semibold" onClick={() => void navigator.share({ title: "Saan Tayo Kakain", url: shown.link }).catch(() => undefined)} type="button">
                  Ipadala
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </section> : null}
      {lobby?.me && (!lobby.me.ready || editing) ? (
        <section className="mb-8 space-y-8" aria-label="Sagot mo">
          <PreferenceFields avoid={draft.avoid} cuisines={draft.cuisines} mood={draft.mood} onMood={(mood) => setDraft({ ...draft, mood })} onToggle={(value, target) => setDraft({ ...draft, ...makeSelectionsDisjoint(draft.cuisines, draft.avoid, value, target) })} />
        </section>
      ) : lobby?.me && lobby.viewerIsHost ? (
        <div className="mb-8 md:flex md:justify-end">
          <button className="min-h-touch-target-min w-full rounded-full border border-outline px-6 font-semibold md:w-auto" onClick={startEditing} type="button">Baguhin ang sagot ko</button>
        </div>
      ) : null}
      {lobby?.me ? <div aria-label="Pangunahing aksyon" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-outline-variant bg-surface/95 px-gutter pb-[max(env(safe-area-inset-bottom),1rem)] pt-3 backdrop-blur-sm md:static md:mt-8 md:justify-end md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none" role="group">
        {!lobby.me.ready || editing ? (
          <button className="min-h-decider-height w-full rounded-full bg-primary px-6 font-semibold text-on-primary disabled:opacity-50 md:w-auto" disabled={!draft.mood || saving} onClick={() => void saveSubmission()} type="button">Ready na ako</button>
        ) : lobby.viewerIsHost && !shown ? (
          <button className="min-h-decider-height w-full rounded-full bg-primary px-6 font-semibold text-on-primary disabled:opacity-60 md:w-auto" disabled={sharing} onClick={() => void shareSession()} type="button">I-share ang Session</button>
        ) : lobby.viewerIsHost ? (
          confirmingPick && decidingCount > 0 ? (
            <div className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest p-4 md:max-w-sm">
              <p className="font-semibold">{decidingCount} pa ang nag-iisip. Pick na?</p>
              <div className="mt-4 flex flex-col gap-3 md:flex-row md:justify-end">
                <button className="min-h-touch-target-min rounded-full border border-outline px-6 font-semibold" onClick={() => setConfirmingPick(false)} type="button">Hintay muna</button>
                <button className="min-h-touch-target-min rounded-full bg-primary px-6 font-semibold text-on-primary disabled:opacity-50" disabled={picking} onClick={() => void pick()} type="button">Pick na</button>
              </div>
            </div>
          ) : (
            <button className="min-h-decider-height w-full rounded-full bg-primary px-6 font-semibold text-on-primary disabled:opacity-50 md:w-auto" disabled={lobby.readyCount < 1 || picking} onClick={() => (decidingCount > 0 ? setConfirmingPick(true) : void pick())} type="button">Pick</button>
          )
        ) : (
          <button className="min-h-decider-height w-full rounded-full border border-outline bg-surface px-6 font-semibold md:w-auto" onClick={startEditing} type="button">Baguhin ang sagot ko</button>
        )}
      </div> : null}
      <ul className="mt-8 space-y-3">
        {lobby?.participants.map((participant) => (
          <li className="flex min-h-touch-target-min items-center justify-between rounded-lg border border-outline-variant bg-surface-container-lowest px-4" key={participant.key}>
            <span className="flex items-center gap-3">
              <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-full text-label-sm font-semibold ${AVATAR_STYLES[participant.avatar.colour % AVATAR_STYLES.length]}`} data-testid="avatar">{participant.avatar.initials}</span>
              <span className="font-semibold">{participant.displayName ?? "Kasama"}</span>
            </span>
            <span className={participant.ready ? "text-primary" : "text-on-surface-variant"}>{participant.ready ? "Ready" : "Nag-iisip pa"}</span>
          </li>
        ))}
      </ul>
      </>}
    </main>
  );
}
