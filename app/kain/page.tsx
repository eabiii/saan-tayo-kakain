import { KainWizard } from "@/components/kain/kain-wizard";
import { SUPPORTED_AREAS, type SupportedArea } from "@/lib/domain/types";

export default async function KainPage({ searchParams }: { searchParams: Promise<{ retry?: string; area?: string }> }) {
  const { retry, area } = await searchParams;
  const initialArea = SUPPORTED_AREAS.find((value): value is SupportedArea => value === area) ?? null;
  return <KainWizard initialArea={initialArea} retryAfterClosed={retry === "closed"} />;
}
