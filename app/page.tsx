import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-5xl flex-col px-gutter pb-safe-area-bottom pt-8 md:justify-center md:py-16">
      <div className="flex flex-1 flex-col justify-center gap-stack-gap md:max-w-2xl">
        <p className="font-display text-label-sm uppercase tracking-wide text-primary">Saan Tayo Kakain</p>
        <h1 className="font-display text-headline-xl text-on-surface md:text-5xl">Gutom ka na? Kami na ang pipili.</h1>
        <p className="max-w-xl text-body text-on-surface-variant">Sabihin mo kung nasaan ka at ano ang Mood mo. Isang Kainan lang ang lalabas—walang mahabang debate.</p>
      </div>
      <div className="mt-8 flex flex-col gap-3 md:ml-auto md:w-72">
        <Link className="inline-flex min-h-decider-height items-center justify-center rounded-lg bg-primary px-6 font-semibold text-on-primary shadow-fab" href="/kain">Solo lang</Link>
        <div className="flex justify-center gap-5 text-label-sm text-on-surface-variant">
          <Link className="inline-flex min-h-touch-target-min items-center underline" href="/terms">Terms</Link>
          <Link className="inline-flex min-h-touch-target-min items-center underline" href="/privacy">Privacy</Link>
        </div>
      </div>
    </main>
  );
}
