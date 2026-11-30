"use client";

import { CUISINES, MOODS, type Cuisine, type Mood } from "@/lib/domain/types";

export const MOOD_LABELS: Record<Mood, { label: string; detail: string }> = {
  tipid: { label: "Tipid Mode", detail: "Budget muna today" },
  "gutom-na-gutom": { label: "Gutom na Gutom", detail: "Full meal, bilisan natin" },
  "masarap-lang": { label: "Masarap Lang", detail: "Quality ang bida" },
  "something-new": { label: "Something New", detail: "Bagong Kainan naman" },
  "mabilis-lang": { label: "Mabilis Lang", detail: "Malapit at mabilis" },
  "comfort-food": { label: "Comfort Food", detail: "Pamilyar at satisfying" },
};
export const CUISINE_LABELS: Record<Cuisine, string> = {
  filipino: "Filipino", japanese: "Japanese", korean: "Korean", chinese: "Chinese",
  western: "Western", "fast-food": "Fast Food", cafe: "Cafe", desserts: "Desserts",
};

interface PreferenceFieldsProps {
  mood: Mood | null;
  cuisines: Cuisine[];
  avoid: Cuisine[];
  onMood: (mood: Mood) => void;
  onToggle: (value: Cuisine, target: "cuisines" | "avoid") => void;
}

/** Mood (single-select), Cuisines and Avoids: what every Participant answers. */
export function PreferenceFields({ mood, cuisines, avoid, onMood, onToggle }: PreferenceFieldsProps) {
  return (
    <>
      <fieldset>
        <legend className="sr-only">Mood</legend>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {MOODS.map((value) => (
            <label className={`flex min-h-24 cursor-pointer flex-col justify-center rounded-xl border p-4 ${mood === value ? "border-primary bg-primary-fixed text-on-primary-fixed" : "border-outline-variant bg-surface-container-lowest"}`} key={value}>
              <input checked={mood === value} className="sr-only" name="mood" onChange={() => onMood(value)} type="radio" value={value} />
              <strong>{MOOD_LABELS[value].label}</strong>
              <span className="text-label-sm text-on-surface-variant">{MOOD_LABELS[value].detail}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <PreferenceChips label="May gusto ka?" selected={cuisines} onToggle={(value) => onToggle(value, "cuisines")} />
      <PreferenceChips label="Avoid muna" selected={avoid} onToggle={(value) => onToggle(value, "avoid")} />
    </>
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
