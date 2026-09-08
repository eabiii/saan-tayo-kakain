import { Reveal } from "@/components/reveal/reveal";

export default async function RevealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Reveal sessionId={id} />;
}
