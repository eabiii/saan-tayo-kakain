import { Lobby } from "@/components/lobby/lobby";

export default async function LobbyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Lobby sessionId={id} />;
}
