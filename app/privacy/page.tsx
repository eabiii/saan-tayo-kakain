import Link from "next/link";

export default function PrivacyPage() {
  return <main className="mx-auto min-h-dvh max-w-3xl px-gutter py-10">
    <h1 className="font-display text-headline-xl">Privacy Policy</h1>
    <div className="mt-6 space-y-5 text-on-surface-variant">
      <p>We use the location you choose to find nearby Corpus Places. Device coordinates are used for the Session; a manual area uses its representative centre.</p>
      <p>Your anonymous identity is kept through a server-set cookie. The short-lived access token stays in memory and is not stored in browser storage. Visits and Dietary settings belong to your Person.</p>
      <p>A Pick may be enriched once with Google Maps content. See the <a href="https://policies.google.com/privacy" rel="noreferrer" target="_blank">Google Privacy Policy</a> for how Google handles information.</p>
      <p className="font-semibold">Draft for product and legal review before public deployment.</p>
    </div>
    <Link className="mt-8 inline-flex min-h-touch-target-min items-center font-semibold text-primary underline" href="/">Bumalik</Link>
  </main>;
}
