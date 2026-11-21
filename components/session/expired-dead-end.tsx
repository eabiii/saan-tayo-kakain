import { NewSessionLink } from "@/components/join/new-session-link";
import type { Reach, SupportedArea } from "@/lib/domain/types";

/** The dead end of an expired Session, the same on the lobby and the Reveal. */
export function ExpiredDeadEnd({ area, reach }: { area: SupportedArea | null; reach: Reach | null }) {
  return (
    <section aria-label="Tapos na">
      <h2 className="font-display text-headline-lg">Tapos na ang Session na &apos;to</h2>
      <p className="mt-2 text-on-surface-variant">Lumipas na ang oras ng Session. Magsimula ng bago para makapili ulit.</p>
      <NewSessionLink area={area} reach={reach} />
    </section>
  );
}
