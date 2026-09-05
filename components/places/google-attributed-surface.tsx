import type { GoogleEnrichment } from "@/lib/places/google/types";

/**
 * The sole rendering boundary for Google-sourced Place content. Keep this
 * surface out of any non-Google map container; Corpus maps render elsewhere.
 */
export function GoogleAttributedSurface({ place }: { place: GoogleEnrichment }) {
  return (
    <section
      aria-label="Live na detalye mula sa Google"
      className="rounded-3xl bg-[var(--surface-container)] p-4 text-[var(--on-surface)]"
      data-google-attributed-surface
    >
      <h2 className="text-xl font-semibold">{place.displayName}</h2>
      {place.formattedAddress ? <p>{place.formattedAddress}</p> : null}
      <div className="mt-3 flex min-h-12 flex-wrap items-center gap-3">
        {place.rating === null ? null : (
          <span>
            {place.rating.toFixed(1)}
            {place.ratingCount === null ? null : ` (${place.ratingCount})`}
          </span>
        )}
        {place.businessStatus ? <span>{place.businessStatus}</span> : null}
      </div>
      {place.regularOpeningHours?.weekdayDescriptions?.length ? (
        <ul className="mt-3">
          {place.regularOpeningHours.weekdayDescriptions.map((description) => (
            <li key={description}>{description}</li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-sm">Google</p>
      {place.attributions.map((attribution) => attribution.providerUri ? (
        <a
          className="inline-flex min-h-12 items-center underline"
          href={attribution.providerUri}
          key={`${attribution.provider ?? "Google"}-${attribution.providerUri}`}
          rel="noreferrer"
          target="_blank"
        >
          {attribution.provider ?? "Source"}
        </a>
      ) : null)}
    </section>
  );
}
