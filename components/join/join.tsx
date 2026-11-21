"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useIdentity } from "@/components/auth/identity-provider";
import { LateDeadEnd } from "@/components/join/late-dead-end";
import { PreferenceFields } from "@/components/kain/preference-fields";
import { makeSelectionsDisjoint, MAX_DISPLAY_NAME_LENGTH } from "@/lib/domain/session";
import type { Cuisine, Mood } from "@/lib/domain/types";

type Phase =
  | { kind: "name" }
  | { kind: "joining" }
  | { kind: "preferences"; sessionId: string }
  | { kind: "dead-end"; code: string; message: string };

export function Join({ code }: { code: string }) {
  const router = useRouter();
  const { authenticatedFetch, loading: identityLoading, session } = useIdentity();
  const [phase, setPhase] = useState<Phase>({ kind: "name" });
  const [name, setName] = useState("");
  const [mood, setMood] = useState<Mood | null>(null);
  const [cuisines, setCuisines] = useState<Cuisine[]>([]);
  const [avoid, setAvoid] = useState<Cuisine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typedCode, setTypedCode] = useState("");
  const autoJoined = useRef(false);

  async function join(displayName?: string) {
    setPhase({ kind: "joining" });
    setError(null);
    try {
      const response = await authenticatedFetch(`/api/join/${encodeURIComponent(code)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ displayName }),
      });
      const body = await response.json();
      if (response.ok) {
        if (body.returning) {
          // Already in: never show a form whose submit can't succeed.
          if (body.state === "picked") { router.replace(`/sessions/${body.sessionId}/reveal`); return; }
          if (body.state === "open") { router.replace(`/sessions/${body.sessionId}/lobby`); return; }
          setPhase({ kind: "dead-end", code: "session-expired", message: "Tapos na ang session na 'to." });
          return;
        }
        setPhase({ kind: "preferences", sessionId: body.sessionId });
        return;
      }
      const reason = body.error?.code as string | undefined;
      if (reason === "display-name-required") {
        setPhase({ kind: "name" });
        setError(body.error.message);
      } else if (reason === "unknown-code" || reason === "session-full" || reason === "session-expired" || reason === "session-picked") {
        setPhase({ kind: "dead-end", code: reason, message: body.error.message });
      } else {
        setPhase({ kind: "name" });
        setError(body.error?.message ?? "Hindi ka maisama sa Session ngayon.");
      }
    } catch {
      setPhase({ kind: "name" });
      setError("Hindi ka maisama sa Session ngayon.");
    }
  }

  // A Person who already gave a name once is not asked again.
  useEffect(() => {
    if (identityLoading || autoJoined.current || !session?.displayName) return;
    autoJoined.current = true;
    void join();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identityLoading, session?.displayName]);

  function toggleCuisine(value: Cuisine, target: "cuisines" | "avoid") {
    const next = makeSelectionsDisjoint(cuisines, avoid, value, target);
    setCuisines(next.cuisines);
    setAvoid(next.avoid);
  }

  async function submit(sessionId: string) {
    if (!mood) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await authenticatedFetch(`/api/sessions/${sessionId}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mood, cuisines, avoid }),
      });
      if (response.ok) {
        router.push(`/sessions/${sessionId}/lobby`);
        return;
      }
      const body = await response.json();
      setError(body.error?.message ?? "Hindi ma-save ang sagot mo ngayon.");
    } catch {
      setError("Hindi ma-save ang sagot mo ngayon.");
    }
    setSubmitting(false);
  }

  return (
    <main className="mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-3xl px-gutter pb-28 pt-6 md:py-12">
      {phase.kind === "dead-end" ? (
        <section>
          <h1 className="font-display text-headline-xl">
            {phase.code === "session-full" ? "Puno na!" : phase.code === "session-expired" ? "Tapos na ang session na 'to" : phase.code === "session-picked" ? "Napili na ang Kainan" : "Hindi namin mahanap"}
          </h1>
          <p className="mt-2 text-on-surface-variant">{phase.message}</p>
          {phase.code === "session-expired" || phase.code === "session-picked" ? <LateDeadEnd code={code} /> : null}
          {phase.code === "unknown-code" ? (
            <form className="mt-6 flex flex-col gap-3 md:flex-row md:justify-end" onSubmit={(event) => { event.preventDefault(); if (typedCode.trim()) router.push(`/join/${encodeURIComponent(typedCode.trim())}`); }}>
              <label className="block flex-1">
                <span className="mb-2 block font-semibold">Join Code</span>
                <input autoCapitalize="characters" className="min-h-touch-target-min w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-4 uppercase tracking-widest" onChange={(event) => setTypedCode(event.target.value)} value={typedCode} />
              </label>
              <button className="min-h-touch-target-min rounded-full bg-primary px-6 font-semibold text-on-primary md:self-end" type="submit">Subukan ulit</button>
            </form>
          ) : null}
        </section>
      ) : phase.kind === "preferences" ? (
        <>
          <header className="mb-8">
            <h1 className="font-display text-headline-xl">Anong Mood mo?</h1>
            <p className="mt-2 text-on-surface-variant">Nasa Session ka na. Sagutin mo lang ang tungkol sa iyo.</p>
          </header>
          <div className="space-y-8">
            <PreferenceFields avoid={avoid} cuisines={cuisines} mood={mood} onMood={setMood} onToggle={toggleCuisine} />
          </div>
          {error ? <p className="mt-6 rounded-lg bg-secondary-fixed p-4 text-on-secondary-fixed" role="status">{error}</p> : null}
          <div className="mt-8 md:flex md:justify-end">
            <button className="min-h-decider-height w-full rounded-lg bg-primary px-6 font-semibold text-on-primary disabled:opacity-50 md:w-auto" disabled={!mood || submitting} onClick={() => void submit(phase.sessionId)} type="button">
              {submitting ? "Sini-save…" : "Ready na ako"}
            </button>
          </div>
        </>
      ) : (
        <>
          <header className="mb-8">
            <h1 className="font-display text-headline-xl">Sasama ka?</h1>
            <p className="mt-2 text-on-surface-variant">Ano ang pangalan mo? Para makilala ka ng mga kasama mo sa Session.</p>
          </header>
          <label className="block">
            <span className="mb-2 block font-semibold">Pangalan mo</span>
            <input className="min-h-touch-target-min w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-4" maxLength={MAX_DISPLAY_NAME_LENGTH} onChange={(event) => setName(event.target.value)} value={name} />
          </label>
          {error ? <p className="mt-6 rounded-lg bg-secondary-fixed p-4 text-on-secondary-fixed" role="status">{error}</p> : null}
          <div className="mt-8 md:flex md:justify-end">
            <button className="min-h-decider-height w-full rounded-lg bg-primary px-6 font-semibold text-on-primary disabled:opacity-50 md:w-auto" disabled={!name.trim() || phase.kind === "joining" || identityLoading} onClick={() => void join(name.trim())} type="button">Tuloy</button>
          </div>
        </>
      )}
    </main>
  );
}
