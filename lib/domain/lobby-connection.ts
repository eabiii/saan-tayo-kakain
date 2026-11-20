export const STALE_AFTER_MS = 30_000;

export type ConnectionStatus = "connected" | "reconnecting" | "stale";

export interface ConnectionState {
  status: ConnectionStatus;
  /** When the socket went down (or the first attempt began). Null while connected. */
  droppedAt: number | null;
  /** The last moment the lobby was known to be current. */
  lastUpdateAt: number | null;
  /** False until the first subscription succeeds, so a cold load shows no banner. */
  everConnected: boolean;
}

export type ConnectionEvent =
  | { type: "connected"; at: number }
  | { type: "dropped"; at: number }
  | { type: "updated"; at: number }
  | { type: "tick"; at: number };

export function initialConnection(now: number): ConnectionState {
  return { status: "reconnecting", droppedAt: now, lastUpdateAt: null, everConnected: false };
}

export function reduceConnection(state: ConnectionState, event: ConnectionEvent): ConnectionState {
  switch (event.type) {
    case "connected":
      return { status: "connected", droppedAt: null, lastUpdateAt: event.at, everConnected: true };
    case "dropped":
      if (state.status !== "connected") return state;
      return { ...state, status: "reconnecting", droppedAt: event.at };
    case "updated":
      return { ...state, lastUpdateAt: event.at };
    case "tick":
      if (state.status !== "reconnecting" || state.droppedAt === null) return state;
      return event.at - state.droppedAt >= STALE_AFTER_MS ? { ...state, status: "stale" } : state;
  }
}
