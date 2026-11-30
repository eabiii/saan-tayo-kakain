import Link from "next/link";
import type { Reach, SupportedArea } from "@/lib/domain/types";

/** The way out of an expired Session: start a new one in the same area and Reach. */
export function NewSessionLink({ area, reach }: { area: SupportedArea | null; reach: Reach | null }) {
  const query = new URLSearchParams();
  if (area) {
    query.set("area", area);
    if (reach) query.set("reach", reach);
  }
  const href = query.size ? `/kain?${query}` : "/kain";
  return (
    <div className="mt-8 md:flex md:justify-end">
      <Link className="inline-flex min-h-decider-height w-full items-center justify-center rounded-lg bg-primary px-6 font-semibold text-on-primary md:w-auto" href={href}>Magsimula ng bagong Session</Link>
    </div>
  );
}
