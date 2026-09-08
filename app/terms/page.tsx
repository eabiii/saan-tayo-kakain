import Link from "next/link";

export default function TermsPage() {
  return <LegalPage title="Terms of Use">
    <p>Saan Tayo Kakain decides on one nearby Kainan from the location and preferences you submit. Place details can be incomplete or out of date; confirm important details before going.</p>
    <p>When Google Maps content appears, your use is also subject to the <a href="https://maps.google.com/help/terms_maps/" rel="noreferrer" target="_blank">Google Maps/Google Earth Additional Terms of Service</a>.</p>
    <p className="font-semibold">Draft for product and legal review before public deployment.</p>
  </LegalPage>;
}

function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return <main className="mx-auto min-h-dvh max-w-3xl px-gutter py-10"><h1 className="font-display text-headline-xl">{title}</h1><div className="mt-6 space-y-5 text-on-surface-variant">{children}</div><Link className="mt-8 inline-flex min-h-touch-target-min items-center font-semibold text-primary underline" href="/">Bumalik</Link></main>;
}
