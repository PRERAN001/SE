import { afterEach, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import WebSocket from "ws";
import adapter from "./adapters/realApi.js";
import { addMatchEvent, getSnapshot, initMatch, processCorrection, processEvent, setBroadcast } from "./syncEngine.js";
import { broadcastDelta, broadcastSnapshot, closeAll, initWebSocket } from "./wsHub.js";
import { validateState } from "./statsEngine.js";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("collects changed provider scores once and accepts a downward revision", async () => {
  vi.useFakeTimers();
  vi.stubEnv("SPORT", "football");
  vi.stubEnv("POLL_INTERVAL_MS", "1000");
  const row = { idEvent: "feed-test", strHomeTeam: "East", strAwayTeam: "West", intHomeScore: "2", intAwayScore: "0" };
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ livescore: [row] }) })));
  adapter.setRealApiCallbacks(processEvent, processCorrection, initMatch);
  const stop = adapter.subscribe();
  try {
    await vi.advanceTimersByTimeAsync(1000);
    expect(getSnapshot(row.idEvent).latestSeq).toBe(1);
    row.intHomeScore = "1";
    await vi.advanceTimersByTimeAsync(1000);
    const snapshot = getSnapshot(row.idEvent);
    expect(snapshot.latestSeq).toBe(2);
    expect(snapshot.state.score.East).toBe(1);
    expect(validateState(snapshot.state)).toEqual([]);
  } finally {
    stop();
  }
});

it("streams a goal before its correction and reconnects with the corrected history", async () => {
  const server = createServer();
  initWebSocket(server);
  setBroadcast(broadcastDelta, broadcastSnapshot);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const matchId = "stream-test";
  initMatch({ matchId, teams: ["East", "West"] });
  const url = `ws://127.0.0.1:${server.address().port}/ws`;
  async function subscribe(lastSeq) {
    const socket = new WebSocket(url);
    await once(socket, "open");
    const received = once(socket, "message");
    socket.send(JSON.stringify({ type: "init", matchId, lastSeq }));
    const [frame] = await received;
    return { socket, snapshot: JSON.parse(frame) };
  }
  let socket;
  try {
    ({ socket } = await subscribe(0));
    const frames = [];
    const corrected = new Promise((resolve) => socket.on("message", (frame) => {
      const message = JSON.parse(frame);
      frames.push(message);
      if (message.type === "correction") resolve();
    }));
    const goal = addMatchEvent(matchId, "goal", { team: "East" });
    processCorrection({ matchId, targetEventId: goal.event.eventId, reason: "Offside" });
    await corrected;
    expect(frames.map((frame) => frame.type)).toEqual(["delta", "correction"]);
    expect(frames[0].matchState.score.East).toBe(1);
    expect(frames[0].matchState.events).toBeUndefined();
    socket.terminate();
    const reconnected = await subscribe(1);
    socket = reconnected.socket;
    expect(reconnected.snapshot.snapshot.score.East).toBe(0);
    expect(reconnected.snapshot.events).toEqual([]);
  } finally {
    socket?.terminate();
    closeAll();
    server.close();
    setBroadcast(null, null);
  }
});
