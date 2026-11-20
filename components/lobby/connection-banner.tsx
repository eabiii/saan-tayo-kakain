import type { ConnectionState } from "@/lib/domain/lobby-connection";

export function ConnectionBanner({ connection }: { connection: ConnectionState }) {
  if (connection.status === "connected") return null;
  if (connection.status === "reconnecting" && !connection.everConnected) return null;
  const stale = connection.status === "stale";
  const lastUpdate = connection.lastUpdateAt === null ? null : new Date(connection.lastUpdateAt).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  return (
    <p className="mb-4 rounded-lg bg-secondary-fixed p-4 text-on-secondary-fixed" data-testid="connection-state" data-status={connection.status} role="status">
      {stale
        ? `Hindi na updated ang nakikita mo${lastUpdate ? `. Huling update: ${lastUpdate}` : ""}. Subukan mong i-refresh.`
        : "Nagre-reconnect… baka maantala ang mga update."}
    </p>
  );
}
