import { KainWizard } from "@/components/kain/kain-wizard";
import { REACH, SUPPORTED_AREAS, type Reach, type SupportedArea } from "@/lib/domain/types";

export default async function KainPage({ searchParams }: { searchParams: Promise<{ retry?: string; area?: string; reach?: string }> }) {
  const { retry, area, reach } = await searchParams;
  const initialArea = SUPPORTED_AREAS.find((value): value is SupportedArea => value === area) ?? null;
  const initialReach = (Object.keys(REACH) as Reach[]).find((value) => value === reach) ?? undefined;
  return <KainWizard initialArea={initialArea} initialReach={initialReach} retryAfterClosed={retry === "closed"} />;
}
