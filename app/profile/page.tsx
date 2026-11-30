export default function ProfilePage() {
  return (
    <main className="mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-5xl px-gutter py-8 md:py-16">
      <p className="text-label-sm font-semibold uppercase tracking-wide text-primary">Profile</p>
      <h1 className="mt-2 font-display text-headline-xl">Ikaw ito</h1>
      <div className="mt-8 rounded-xl bg-surface-container-lowest p-6 shadow-card">
        <p className="text-on-surface-variant">Binubuo pa ang Profile. Dito mo maaayos ang pangalan at persistent Dietary restrictions mo.</p>
      </div>
    </main>
  );
}
