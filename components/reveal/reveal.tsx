"use client";

import { ExternalLink, RotateCcw } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useIdentity } from "@/components/auth/identity-provider";
import { ConnectionBanner } from "@/components/realtime/connection-banner";
import { useLiveSession } from "@/components/realtime/use-live-session";
import { useRefetchOnReturn } from "@/components/realtime/use-refetch-on-return";
import { ExpiredDeadEnd } from "@/components/session/expired-dead-end";
import { GoogleAttributedSurface } from "@/components/places/google-attributed-surface";
import type { PickView, Reach, SupportedArea } from "@/lib/domain/types";
import { corpusMapsUrl, formatDistance } from "@/lib/places/pick-display";
import type { GoogleEnrichment } from "@/lib/places/google/types";

/** What the Pick read adds once a Session has expired: the offer to start a new one. */
type PickRead = PickView & { expired?: boolean; area?: SupportedArea | null; reach?: Reach | null };

export function Reveal({ sessionId, realtimeEnabled }: { sessionId: string; realtimeEnabled: boolean }) {
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const { authenticatedFetch, loading: identityLoading } = useIdentity();
  const [pick, setPick] = useState<PickView | null>(null);
  const [enrichment, setEnrichment] = useState<GoogleEnrichment | null>(null);
  const [enriching, setEnriching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rerolling, setRerolling] = useState(false);
  const [expiry, setExpiry] = useState<{ area: SupportedArea | null; reach: Reach | null } | null>(null);
  const pickRef = useRef<PickView | null>(null);

  useEffect(() => {
    pickRef.current = pick;
  }, [pick]);

  // A Re-roll by the Host changes current_pick_rank. Everyone's Reveal rereads the
  // Pick and follows it; the Google enrichment is never fetched again for it.
  const refreshPick = useCallback(async () => {
    const response = await authenticatedFetch(`/api/sessions/${sessionId}/pick`);
    if (!response.ok) return;
    const body = await response.json() as PickRead;
    if (body.expired) {
      setExpiry({ area: body.area ?? null, reach: body.reach ?? null });
      return;
    }
    const current = pickRef.current;
    if (!current) return;
    if (current.rank === body.rank && current.place.id === body.place.id) return;
    setPick(body);
    setEnrichment(null);
  }, [authenticatedFetch, sessionId]);

  const connection = useLiveSession({ sessionId, enabled: realtimeEnabled && pick !== null, refetch: refreshPick });

  useRefetchOnReturn({ enabled: pick !== null, refetch: refreshPick });

  // A 410 says the Session expired but not where; the Pick read carries the offer.
  const showExpired = useCallback(async () => {
    const response = await authenticatedFetch(`/api/sessions/${sessionId}/pick`);
    const body = response.ok ? await response.json() as PickRead : null;
    setExpiry({ area: body?.area ?? null, reach: body?.reach ?? null });
  }, [authenticatedFetch, sessionId]);

  useEffect(() => {
    if (identityLoading) return;
    let active = true;
    async function restoreAndEnrich() {
      const response = await authenticatedFetch(`/api/sessions/${sessionId}/pick`);
      const body = await response.json();
      if (!active) return;
      if (!response.ok) {
        setError(body.error?.message ?? "Hindi makita ang Pick.");
        return;
      }
      if (body.expired) {
        setExpiry({ area: body.area ?? null, reach: body.reach ?? null });
        setEnriching(false);
        return;
      }
      setPick(body);
      // Google content is never persisted, so only the Host who fetches it can show it.
      if (body.viewerIsHost !== true) {
        setEnriching(false);
        return;
      }
      const enrichmentResponse = await authenticatedFetch(`/api/sessions/${sessionId}/enrichment`, { method: "POST" });
      const enrichedBody = await enrichmentResponse.json();
      if (!active) return;
      if (enrichmentResponse.status === 409) {
        setEnriching(false);
        return;
      }
      if (!enrichmentResponse.ok) {
        if (enrichedBody.error?.code === "session-expired") await showExpired();
        if (enrichedBody.error?.code === "no-candidates") router.replace("/kain?retry=closed");
        setEnriching(false);
        return;
      }
      setPick(enrichedBody.pick);
      setEnrichment(enrichedBody.enrichment);
      setEnriching(false);
    }
    restoreAndEnrich().catch(() => {
      if (active) {
        setError("Hindi makita ang Pick ngayon.");
        setEnriching(false);
      }
    });
    return () => { active = false; };
  }, [authenticatedFetch, identityLoading, router, sessionId, showExpired]);

  async function reroll() {
    setRerolling(true);
    setError(null);
    try {
      const response = await authenticatedFetch(`/api/sessions/${sessionId}/reroll`, { method: "POST" });
      const body = await response.json();
      if (!response.ok) {
        if (body.error?.code === "session-expired") await showExpired();
        throw new Error(body.error?.message ?? "Hindi makapag-Re-roll ngayon.");
      }
      setPick(body);
      setEnrichment(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Hindi makapag-Re-roll ngayon.");
    } finally {
      setRerolling(false);
    }
  }

  if (expiry) {
    return <main className="mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-3xl px-gutter pt-8 md:py-16"><ExpiredDeadEnd area={expiry.area} reach={expiry.reach} /></main>;
  }

  if (!pick) {
    return <main className="grid min-h-dvh place-items-center px-gutter"><p role="status">{error ?? "Inihahanda ang Pick…"}</p></main>;
  }

  const mapsUrl = enrichment?.googleMapsUri ?? corpusMapsUrl(pick);
  return (
    <main className="relative mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-5xl overflow-hidden px-gutter pb-safe-area-bottom pt-8 md:py-16">
      {realtimeEnabled ? <ConnectionBanner connection={connection} /> : null}
      <Celebration reducedMotion={Boolean(reducedMotion)} />
      <MobileReveal
        enrichment={enrichment}
        enriching={enriching}
        error={error}
        mapsUrl={mapsUrl}
        onReroll={reroll}
        pick={pick}
        reducedMotion={Boolean(reducedMotion)}
        rerolling={rerolling}
      />
      <DesktopReveal
        enrichment={enrichment}
        enriching={enriching}
        error={error}
        mapsUrl={mapsUrl}
        onReroll={reroll}
        pick={pick}
        reducedMotion={Boolean(reducedMotion)}
        rerolling={rerolling}
      />
    </main>
  );
}

interface RevealLayoutProps {
  enrichment: GoogleEnrichment | null;
  enriching: boolean;
  error: string | null;
  mapsUrl: string;
  onReroll: () => void;
  pick: PickView;
  reducedMotion: boolean;
  rerolling: boolean;
}

function MobileReveal(props: RevealLayoutProps) {
  return (
    <motion.div
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className="relative z-10 md:hidden"
      initial={props.reducedMotion ? false : { opacity: 0, y: 24, scale: 0.98 }}
      transition={{ duration: props.reducedMotion ? 0 : 0.7, ease: [0.16, 1, 0.3, 1] }}
    >
      <RevealHeading pick={props.pick} />
      <PickCard enrichment={props.enrichment} enriching={props.enriching} pick={props.pick} />
      <RevealStatus error={props.error} />
      <RevealActions {...props} />
    </motion.div>
  );
}

function DesktopReveal(props: RevealLayoutProps) {
  return (
    <div className="relative z-10 hidden min-h-[calc(100dvh-12rem)] grid-cols-[minmax(16rem,0.8fr)_minmax(28rem,1.4fr)] items-center gap-12 md:grid">
      <motion.div
        animate={{ opacity: 1, x: 0 }}
        initial={props.reducedMotion ? false : { opacity: 0, x: -56 }}
        transition={{ duration: props.reducedMotion ? 0 : 0.75, ease: [0.16, 1, 0.3, 1] }}
      >
        <RevealHeading pick={props.pick} />
        <p className="mt-6 max-w-sm text-body text-on-surface-variant">Tapos na ang usapan. Ito ang Kainan para ngayon.</p>
        <RevealStatus error={props.error} />
        <RevealActions {...props} />
      </motion.div>
      <motion.div
        animate={{ opacity: 1, x: 0, rotate: 0 }}
        initial={props.reducedMotion ? false : { opacity: 0, x: 72, rotate: 1.5 }}
        transition={{ delay: props.reducedMotion ? 0 : 0.16, duration: props.reducedMotion ? 0 : 0.85, ease: [0.16, 1, 0.3, 1] }}
      >
        <PickCard enrichment={props.enrichment} enriching={props.enriching} pick={props.pick} />
      </motion.div>
    </div>
  );
}

function RevealHeading({ pick }: { pick: PickView }) {
  return (
    <div>
      <p className="text-label-sm font-semibold uppercase tracking-wide text-primary">Pick #{pick.rank + 1}</p>
      <h1 className="mt-2 font-display text-headline-xl md:text-5xl">Dito na tayo!</h1>
    </div>
  );
}

function PickCard({ enrichment, enriching, pick }: Pick<RevealLayoutProps, "enrichment" | "enriching" | "pick">) {
  return (
    <section className="mt-8 rounded-xl bg-surface-container-lowest p-6 shadow-card md:mt-0 md:p-10">
      <h2 className="font-display text-headline-lg md:text-3xl">{pick.place.name}</h2>
      <p className="mt-2 text-on-surface-variant">{formatDistance(pick.place.distanceM)} away</p>
      {pick.alreadyTriedCount > 0 ? <p className="mt-4 inline-flex rounded-full bg-tried px-3 py-2 text-label-sm text-on-tried">Already Tried: {pick.alreadyTriedCount} of 1</p> : null}
      <div className="mt-6 min-h-80">
        {enrichment ? <GoogleAttributedSurface place={enrichment} /> : (
          <div className="flex min-h-80 items-center rounded-xl border border-outline-variant bg-surface-container-low p-4 text-on-surface-variant">
            {enriching ? "Kinukuha ang live na detalye…" : !pick.viewerIsHost ? "Open in Maps para sa buong detalye ng Kainan." : "Corpus details lang muna—ang Pick ay final pa rin."}
          </div>
        )}
      </div>
    </section>
  );
}

function RevealStatus({ error }: { error: string | null }) {
  return error ? <p className="mt-4 rounded-lg bg-secondary-fixed p-4 text-on-secondary-fixed" role="status">{error}</p> : null;
}

function RevealActions({ enriching, mapsUrl, onReroll, pick, rerolling }: RevealLayoutProps) {
  return (
    <div className="mt-6 flex flex-col gap-3">
      <a className="inline-flex min-h-decider-height items-center justify-center gap-2 rounded-lg bg-primary px-6 font-semibold text-on-primary" href={mapsUrl} rel="noreferrer" target="_blank">
        Open in Maps <ExternalLink aria-hidden size={18} />
      </a>
      <button className="inline-flex min-h-decider-height items-center justify-center gap-2 rounded-lg border-2 border-primary px-6 font-semibold text-primary disabled:opacity-50" disabled={!pick.canReroll || !pick.viewerIsHost || rerolling || enriching} onClick={onReroll} type="button">
        <RotateCcw aria-hidden size={18} /> {rerolling ? "Nag-Re-roll…" : pick.canReroll ? "Re-roll" : "Wala nang Re-roll"}
      </button>
      {!pick.viewerIsHost ? <p className="text-on-surface-variant">Host lang ang puwedeng mag-Re-roll.</p> : null}
    </div>
  );
}

function Celebration({ reducedMotion }: { reducedMotion: boolean }) {
  const pieces = [
    { className: "left-[8%] top-[8%] bg-secondary-container", x: 18, y: 80, rotate: 100 },
    { className: "right-[12%] top-[14%] bg-primary-fixed", x: -22, y: 100, rotate: -120 },
    { className: "left-[25%] top-[2%] bg-tertiary-fixed", x: 8, y: 65, rotate: 75 },
  ];
  if (reducedMotion) return null;
  return <div aria-hidden className="pointer-events-none absolute inset-0">{pieces.map((piece) => (
    <motion.span animate={{ x: piece.x, y: piece.y, rotate: piece.rotate, opacity: [0, 1, 0] }} className={`absolute h-3 w-3 rounded-sm ${piece.className}`} initial={{ opacity: 0, y: 0 }} key={piece.className} transition={{ duration: 1.4, ease: "easeOut" }} />
  ))}</div>;
}
