import { describe, expect, it } from "vitest";
import { CONNECT_GRACE_MS, initialConnection, reduceConnection, STALE_AFTER_MS } from "./lobby-connection";

describe("lobby connection state", () => {
  it("is not yet connected before the first subscription succeeds, and shows nothing to the person", () => {
    const state = initialConnection(1_000);
    expect(state.status).toBe("connecting");
    expect(state.everConnected).toBe(false);
  });

  it("is connected once the subscription succeeds, with that moment as the last update", () => {
    const state = reduceConnection(initialConnection(0), { type: "connected", at: 500 });
    expect(state).toMatchObject({ status: "connected", everConnected: true, lastUpdateAt: 500 });
  });

  it("goes to reconnecting the moment the socket drops", () => {
    const connected = reduceConnection(initialConnection(0), { type: "connected", at: 500 });
    const dropped = reduceConnection(connected, { type: "dropped", at: 9_000 });
    expect(dropped).toMatchObject({ status: "reconnecting", droppedAt: 9_000, lastUpdateAt: 500 });
  });

  it("stays reconnecting until 30 s without a reconnect, then is stale and keeps the last update time", () => {
    const connected = reduceConnection(initialConnection(0), { type: "connected", at: 500 });
    const dropped = reduceConnection(connected, { type: "dropped", at: 9_000 });
    const early = reduceConnection(dropped, { type: "tick", at: 9_000 + STALE_AFTER_MS - 1 });
    expect(early.status).toBe("reconnecting");
    const late = reduceConnection(dropped, { type: "tick", at: 9_000 + STALE_AFTER_MS });
    expect(late).toMatchObject({ status: "stale", lastUpdateAt: 500 });
  });

  it("does not restart the stale clock when a drop is reported again while already down", () => {
    const connected = reduceConnection(initialConnection(0), { type: "connected", at: 0 });
    const dropped = reduceConnection(connected, { type: "dropped", at: 1_000 });
    const again = reduceConnection(dropped, { type: "dropped", at: 20_000 });
    expect(again.droppedAt).toBe(1_000);
    expect(reduceConnection(again, { type: "tick", at: 31_000 }).status).toBe("stale");
  });

  it("returns to connected from stale or reconnecting when the socket comes back", () => {
    const connected = reduceConnection(initialConnection(0), { type: "connected", at: 0 });
    const stale = reduceConnection(reduceConnection(connected, { type: "dropped", at: 1_000 }), { type: "tick", at: 40_000 });
    expect(stale.status).toBe("stale");
    expect(reduceConnection(stale, { type: "connected", at: 41_000 })).toMatchObject({ status: "connected", droppedAt: null, lastUpdateAt: 41_000 });
  });

  it("records a successful refetch as the last update without changing the status", () => {
    const dropped = reduceConnection(reduceConnection(initialConnection(0), { type: "connected", at: 0 }), { type: "dropped", at: 1_000 });
    expect(reduceConnection(dropped, { type: "updated", at: 2_000 })).toMatchObject({ status: "reconnecting", lastUpdateAt: 2_000 });
  });

  it("a tick while connected changes nothing", () => {
    const connected = reduceConnection(initialConnection(0), { type: "connected", at: 0 });
    expect(reduceConnection(connected, { type: "tick", at: 999_999 })).toEqual(connected);
  });

  it("goes stale from the first attempt if the socket never connects", () => {
    const state = reduceConnection(initialConnection(0), { type: "tick", at: STALE_AFTER_MS });
    expect(state).toMatchObject({ status: "stale", everConnected: false, lastUpdateAt: null });
  });

  it("stays quiet (connecting) through the grace period of a cold load", () => {
    const state = reduceConnection(initialConnection(0), { type: "tick", at: CONNECT_GRACE_MS - 1 });
    expect(state.status).toBe("connecting");
  });

  it("shows reconnecting once the grace period passes with no connection", () => {
    const state = reduceConnection(initialConnection(0), { type: "tick", at: CONNECT_GRACE_MS });
    expect(state).toMatchObject({ status: "reconnecting", everConnected: false });
  });

  it("goes quietly to connected if the socket opens within the grace period", () => {
    const state = reduceConnection(initialConnection(0), { type: "connected", at: CONNECT_GRACE_MS - 1 });
    expect(state.status).toBe("connected");
  });
});
