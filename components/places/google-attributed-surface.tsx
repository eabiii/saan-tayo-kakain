import type { GoogleEnrichment } from "@/lib/places/google/types";

/**
 * The sole rendering boundary for Google-sourced Place content. Keep this
 * surface out of any non-Google map container; Corpus maps render elsewhere.
 */
export function GoogleAttributedSurface({ place }: { place: GoogleEnrichment }) {
  return (
    <section
      aria-label="Live na detalye mula sa Google"
      className="rounded-xl border border-outline-variant bg-surface-container p-4 text-on-surface shadow-card"
      data-google-attributed-surface
    >
      <h2 className="text-xl font-semibold">{place.displayName}</h2>
      {place.formattedAddress ? <p>{place.formattedAddress}</p> : null}
      <div className="mt-3 flex min-h-12 flex-wrap items-center gap-3 text-on-surface-variant">
        {place.rating === null ? null : (
          <span>
            {place.rating.toFixed(1)}
            {place.ratingCount === null ? null : ` (${place.ratingCount})`}
          </span>
        )}
        {place.currentOpeningHours?.openNow === true ? <span>Bukas ngayon</span> : null}
        {place.currentOpeningHours?.openNow === false ? <span>Sarado ngayon</span> : null}
      </div>
      {place.regularOpeningHours?.weekdayDescriptions?.length ? (
        <ul className="mt-3">
          {place.regularOpeningHours.weekdayDescriptions.map((description) => (
            <li key={description}>{description}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-3 text-label-sm">
        <span className="whitespace-nowrap" translate="no">Google Maps</span>
        {place.attributions.map((attribution) => attribution.providerUri ? (
          <a
            className="inline-flex min-h-touch-target-min items-center underline"
            href={attribution.providerUri}
            key={`${attribution.provider ?? "Google Maps"}-${attribution.providerUri}`}
            rel="noreferrer"
            target="_blank"
          >
            {attribution.provider ?? "Data provider"}
          </a>
        ) : null)}
      </div>
    </section>
  );
}
