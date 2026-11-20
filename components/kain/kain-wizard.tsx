"use client";

import { LocateFixed, Minus, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useIdentity } from "@/components/auth/identity-provider";
import { coordinatesForArea, detectSupportedArea, makeSelectionsDisjoint, MAX_DISPLAY_NAME_LENGTH, MAX_PARTY_SIZE, MIN_PARTY_SIZE, SUPPORTED_AREA_DETAILS } from "@/lib/domain/solo";
import { CUISINES, MOODS, REACH, SUPPORTED_AREAS, type Coordinates, type Cuisine, type Mood, type Reach, type SupportedArea } from "@/lib/domain/types";

const MOOD_LABELS: Record<Mood, { label: string; detail: string }> = {
  tipid: { label: "Tipid Mode", detail: "Budget muna today" },
  "gutom-na-gutom": { label: "Gutom na Gutom", detail: "Full meal, bilisan natin" },
  "masarap-lang": { label: "Masarap Lang", detail: "Quality ang bida" },
  "something-new": { label: "Something New", detail: "Bagong Kainan naman" },
  "mabilis-lang": { label: "Mabilis Lang", detail: "Malapit at mabilis" },
  "comfort-food": { label: "Comfort Food", detail: "Pamilyar at satisfying" },
};
const CUISINE_LABELS: Record<Cuisine, string> = {
  filipino: "Filipino", japanese: "Japanese", korean: "Korean", chinese: "Chinese",
  western: "Western", "fast-food": "Fast Food", cafe: "Cafe", desserts: "Desserts",
};
const REACH_LABELS: Record<Reach, { label: string; detail: string }> = {
  lakad: { label: "Lakad", detail: "500m" },
  malapit: { label: "Malapit", detail: "1.5km" },
  sakay: { label: "Sakay", detail: "5km" },
};

export function KainWizard({ retryAfterClosed = false }: { retryAfterClosed?: boolean }) {
  const router = useRouter();
  const { authenticatedFetch, session, loading: identityLoading, error: identityError } = useIdentity();
  const [step, setStep] = useState<"location" | "mood">("location");
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null);
  const [area, setArea] = useState<SupportedArea | null>(null);
  const [reach, setReach] = useState<Reach>("malapit");
  const [mood, setMood] = useState<Mood | null>(null);
  const [cuisines, setCuisines] = useState<Cuisine[]>([]);
  const [avoid, setAvoid] = useState<Cuisine[]>([]);
  const [guidance, setGuidance] = useState<string | null>(retryAfterClosed ? "Mukhang sarado ang mga Pick doon. Subukan natin ang ibang area o Reach." : null);
  const [partySize, setPartySize] = useState(MIN_PARTY_SIZE);
  const [typedName, setTypedName] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isGroup = partySize >= 2;
  const displayName = typedName ?? session?.displayName ?? "";

  function selectArea(nextArea: SupportedArea) {
    setArea(nextArea);
    setCoordinates(coordinatesForArea(nextArea));
    setGuidance(null);
  }

  function locate() {
    if (!navigator.geolocation) {
      setGuidance("Hindi available ang location dito. Pili ka lang sa tatlong area sa ibaba.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition((position) => {
      const exact = { lat: position.coords.latitude, lng: position.coords.longitude };
      const detected = detectSupportedArea(exact);
      setLocating(false);
      if (!detected) {
        setGuidance("Wala pa tayo sa area na ’yan. Pili ka muna ng BGC, Poblacion, o Kapitolyo.");
        return;
      }
      setCoordinates(exact);
      setArea(detected);
      setGuidance(`Nahanap ka namin sa ${SUPPORTED_AREA_DETAILS[detected].label}.`);
    }, () => {
      setLocating(false);
      setGuidance("Okay lang—pili ka lang ng area sa ibaba.");
    }, { enableHighAccuracy: true, timeout: 8_000, maximumAge: 30_000 });
  }

  function toggleCuisine(value: Cuisine, target: "cuisines" | "avoid") {
    const next = makeSelectionsDisjoint(cuisines, avoid, value, target);
    setCuisines(next.cuisines);
    setAvoid(next.avoid);
  }

  async function decide() {
    if (!coordinates || !area || !mood) return;
    setSubmitting(true);
    setGuidance(null);
    try {
      const createResponse = await authenticatedFetch("/api/sessions/solo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coordinates, area, reach, mood, cuisines, avoid, partySize, displayName: displayName.trim() || undefined }),
      });
      const created = await createResponse.json();
      if (!createResponse.ok) throw new Error(created.error?.message ?? "Hindi masimulan ang Session.");
      if (isGroup) {
        router.push(`/sessions/${created.sessionId}/lobby`);
        return;
      }
      const pickResponse = await authenticatedFetch(`/api/sessions/${created.sessionId}/pick`, { method: "POST" });
      const pick = await pickResponse.json();
      if (!pickResponse.ok) throw new Error(pick.error?.message ?? "Hindi makapag-Pick ngayon.");
      router.push(`/sessions/${created.sessionId}/reveal`);
    } catch (reason) {
      setGuidance(reason instanceof Error ? reason.message : "Hindi makapag-Pick ngayon.");
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-5xl px-gutter pb-28 pt-6 md:py-12">
      <header className="mb-8">
        <p className="text-label-sm text-primary">{step === "location" ? "1 of 2" : "2 of 2"}</p>
        <h1 className="mt-2 font-display text-headline-xl">{step === "location" ? "San ka banda?" : "Anong Mood mo?"}</h1>
      </header>

      {step === "location" ? (
        <div className="grid gap-8 md:grid-cols-[1.2fr_1fr]">
          <section className="flex flex-col gap-5">
            <button className="order-1 flex min-h-decider-height w-full items-center justify-center gap-2 rounded-lg border-2 border-primary bg-surface-container-lowest px-5 font-semibold text-primary md:order-2 md:border-outline-variant md:text-on-surface-variant" disabled={locating} onClick={locate} type="button">
              <LocateFixed aria-hidden size={20} /> {locating ? "Hinahanap ka…" : "Gamitin ang location ko"}
            </button>
            <div className="order-2 md:order-1">
              <p className="mb-3 font-semibold"><span className="md:hidden">O pumili ng area</span><span className="hidden md:inline">Piliin ang area</span></p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {SUPPORTED_AREAS.map((value) => (
                  <button aria-pressed={area === value} className={`min-h-decider-height rounded-lg border px-4 font-semibold ${area === value ? "border-primary bg-primary-fixed text-on-primary-fixed" : "border-outline-variant bg-surface-container-lowest"}`} key={value} onClick={() => selectArea(value)} type="button">
                    {SUPPORTED_AREA_DETAILS[value].label}
                  </button>
                ))}
              </div>
            </div>
          </section>
          <fieldset>
            <legend className="mb-3 font-semibold">Hanggang saan?</legend>
            <div className="space-y-3">
              {(Object.keys(REACH) as Reach[]).map((value) => (
                <label className={`flex min-h-decider-height cursor-pointer items-center justify-between rounded-lg border px-4 ${reach === value ? "border-primary bg-primary-fixed" : "border-outline-variant bg-surface-container-lowest"}`} key={value}>
                  <span><strong>{REACH_LABELS[value].label}</strong> <span className="text-on-surface-variant">· {REACH_LABELS[value].detail}</span></span>
                  <input checked={reach === value} name="reach" onChange={() => setReach(value)} type="radio" value={value} />
                </label>
              ))}
            </div>
          </fieldset>
          <section className="md:col-span-2">
            <h2 className="mb-3 font-semibold">Ilan kayo?</h2>
            <div className="flex items-center gap-4">
              <button aria-label="Bawasan ang Party" className="flex size-touch-target-min items-center justify-center rounded-full border border-outline-variant bg-surface-container-lowest disabled:opacity-50" disabled={partySize <= MIN_PARTY_SIZE} onClick={() => setPartySize(partySize - 1)} type="button"><Minus aria-hidden size={20} /></button>
              <output aria-live="polite" className="min-w-8 text-center font-display text-headline-xl" data-testid="party-size">{partySize}</output>
              <button aria-label="Dagdagan ang Party" className="flex size-touch-target-min items-center justify-center rounded-full border border-outline-variant bg-surface-container-lowest disabled:opacity-50" disabled={partySize >= MAX_PARTY_SIZE} onClick={() => setPartySize(partySize + 1)} type="button"><Plus aria-hidden size={20} /></button>
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-8">
          {isGroup ? (
            <label className="block">
              <span className="mb-3 block font-semibold">Pangalan mo</span>
              <input autoComplete="given-name" className="min-h-decider-height w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-4 md:max-w-sm" maxLength={MAX_DISPLAY_NAME_LENGTH} onChange={(event) => setTypedName(event.target.value)} value={displayName} />
            </label>
          ) : null}
          <fieldset>
            <legend className="sr-only">Mood</legend>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {MOODS.map((value) => (
                <label className={`flex min-h-24 cursor-pointer flex-col justify-center rounded-xl border p-4 ${mood === value ? "border-primary bg-primary-fixed text-on-primary-fixed" : "border-outline-variant bg-surface-container-lowest"}`} key={value}>
                  <input checked={mood === value} className="sr-only" name="mood" onChange={() => setMood(value)} type="radio" value={value} />
                  <strong>{MOOD_LABELS[value].label}</strong>
                  <span className="text-label-sm text-on-surface-variant">{MOOD_LABELS[value].detail}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <PreferenceChips label="May gusto ka?" selected={cuisines} onToggle={(value) => toggleCuisine(value, "cuisines")} />
          <PreferenceChips label="Avoid muna" selected={avoid} onToggle={(value) => toggleCuisine(value, "avoid")} />
        </div>
      )}

      {(guidance || identityError) ? <p className="mt-6 rounded-lg bg-secondary-fixed p-4 text-on-secondary-fixed" role="status">{guidance ?? identityError}</p> : null}
      <div className="fixed inset-x-0 bottom-0 z-20 flex border-t border-outline-variant bg-surface/95 px-gutter pb-[max(env(safe-area-inset-bottom),1rem)] pt-3 backdrop-blur-sm md:static md:mt-8 md:justify-end md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
        {step === "location" ? (
          <button className="min-h-decider-height w-full rounded-lg bg-primary px-6 font-semibold text-on-primary disabled:opacity-50 md:w-auto" disabled={!area || !coordinates} onClick={() => setStep("mood")} type="button">Tuloy</button>
        ) : (
          <button className="min-h-decider-height w-full rounded-lg bg-primary px-6 font-semibold text-on-primary shadow-fab disabled:opacity-50 md:w-auto" disabled={!mood || submitting || identityLoading || Boolean(identityError) || (isGroup && !displayName.trim())} onClick={decide} type="button">{submitting ? (isGroup ? "Binubuksan…" : "Pumipili…") : (isGroup ? "Buksan ang lobby" : "Piliin na!")}</button>
        )}
      </div>
    </main>
  );
}

function PreferenceChips({ label, selected, onToggle }: { label: string; selected: Cuisine[]; onToggle: (value: Cuisine) => void }) {
  return (
    <section>
      <h2 className="mb-3 font-semibold">{label}</h2>
      <div className="flex flex-wrap gap-2">
        {CUISINES.map((value) => (
          <button aria-pressed={selected.includes(value)} className={`min-h-touch-target-min rounded-full border px-4 ${selected.includes(value) ? "border-primary bg-primary-fixed text-on-primary-fixed" : "border-outline-variant bg-surface-container-lowest"}`} key={value} onClick={() => onToggle(value)} type="button">
            {CUISINE_LABELS[value]}
          </button>
        ))}
      </div>
    </section>
  );
}
