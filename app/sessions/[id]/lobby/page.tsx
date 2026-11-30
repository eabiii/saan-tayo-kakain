import { Lobby } from "@/components/lobby/lobby";
import { realtimeEnabled } from "@/lib/realtime/config";

// The kill switch is read per request, on the server, and handed to the client.
export const dynamic = "force-dynamic";

export default async function LobbyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Lobby realtimeEnabled={realtimeEnabled()} sessionId={id} />;
}
