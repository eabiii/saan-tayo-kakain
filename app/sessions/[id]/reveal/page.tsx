import { Reveal } from "@/components/reveal/reveal";
import { realtimeEnabled } from "@/lib/realtime/config";

// The kill switch is read per request, on the server, and handed to the client.
export const dynamic = "force-dynamic";

export default async function RevealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Reveal realtimeEnabled={realtimeEnabled()} sessionId={id} />;
}
