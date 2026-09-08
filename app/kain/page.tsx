import { KainWizard } from "@/components/kain/kain-wizard";

export default async function KainPage({ searchParams }: { searchParams: Promise<{ retry?: string }> }) {
  const { retry } = await searchParams;
  return <KainWizard retryAfterClosed={retry === "closed"} />;
}
