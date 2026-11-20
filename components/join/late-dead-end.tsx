"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useIdentity } from "@/components/auth/identity-provider";
import { corpusMapsUrl, formatDistance } from "@/components/reveal/reveal";
import type { PickView, Reach, SupportedArea } from "@/lib/domain/types";

type Late =
  | { outcome: "expired"; area: SupportedArea | null; reach: Reach | null }
  | { outcome: "picked"; pick: Pick<PickView, "rank" | "place"> };

/**
 * What a non-Participant sees behind a dead-end link. The Pick is read from our own
 * corpus only: no Google enrichment is requested, so nothing here needs the
 * Google-attributed surface and nothing Google-sourced is rendered or stored.
 */
export function LateDeadEnd({ code }: { code: string }) {
  const { authenticatedFetch, loading } = useIdentity();
  const [late, setLate] = useState<Late | null>(null);

  useEffect(() => {
    if (loading) return;
    let active = true;
    authenticatedFetch(`/api/join/${encodeURIComponent(code)}/late`)
      .then(async (response) => (response.ok ? await response.json() as Late : null))
      .then((body) => { if (active) setLate(body); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [authenticatedFetch, code, loading]);

  if (!late) return null;
  if (late.outcome === "expired") {
    const query = new URLSearchParams();
    if (late.area) {
      query.set("area", late.area);
      if (late.reach) query.set("reach", late.reach);
    }
    const href = query.size ? `/kain?${query}` : "/kain";
    return (
      <div className="mt-8 md:flex md:justify-end">
        <Link className="inline-flex min-h-decider-height w-full items-center justify-center rounded-lg bg-primary px-6 font-semibold text-on-primary md:w-auto" href={href}>Magsimula ng bagong Session</Link>
      </div>
    );
  }
  return (
    <div className="mt-8">
      <p className="text-label-sm font-semibold uppercase tracking-wide text-primary">Pick #{late.pick.rank + 1}</p>
      <h2 className="mt-2 font-display text-headline-xl">Dito na tayo!</h2>
      <p className="mt-2 rounded-lg bg-secondary-fixed p-4 text-on-secondary-fixed" role="status">Nahuli ka sa usapan. Tapos na ang Pick bago ka sumali, kaya hindi nabilang ang Mood mo.</p>
      <section className="mt-6 rounded-xl bg-surface-container-lowest p-6 shadow-card">
        <h3 className="font-display text-headline-lg">{late.pick.place.name}</h3>
        <p className="mt-2 text-on-surface-variant">{formatDistance(late.pick.place.distanceM)} away</p>
      </section>
      <div className="mt-6 md:flex md:justify-end">
        <a className="inline-flex min-h-decider-height w-full items-center justify-center gap-2 rounded-lg bg-primary px-6 font-semibold text-on-primary md:w-auto" href={corpusMapsUrl(late.pick as PickView)} rel="noreferrer" target="_blank">
          Open in Maps <ExternalLink aria-hidden size={18} />
        </a>
      </div>
    </div>
  );
}
