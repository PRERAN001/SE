import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import {
  addMatchEvent,
  createMatch,
  deleteMatch,
  getEventsSince,
  getSnapshot,
  processEvent,
  updateMatchEvent,
} from "./syncEngine.js";
import { applyEvent, initialState } from "./statsEngine.js";

function createFootballMatch() {
  const matchId = `test-${randomUUID()}`;
  createMatch({ matchId, sport: "football", teams: ["North", "South"] });
  return matchId;
}

describe("match data and event synchronization", () => {
  it("creates, updates, derives and deletes a match event", async () => {
    const matchId = createFootballMatch();
    const created = addMatchEvent(matchId, "goal", { team: "North" });
    expect(created.accepted).toBe(true);
    expect(getSnapshot(matchId).state.score.North).toBe(1);

    const updated = updateMatchEvent(matchId, created.event.eventId, "card", {
      team: "South",
      color: "yellow",
    });
    expect(updated.accepted).toBe(true);
    expect(getSnapshot(matchId).state.score.North).toBe(0);
    expect(getSnapshot(matchId).state.stats.yellowCards.South).toBe(1);

    await deleteMatch(matchId);
    expect(getSnapshot(matchId)).toBeNull();
  });

  it("assigns monotonic server sequences across independent data sources", () => {
    const matchId = createFootballMatch();
    const first = processEvent({
      matchId, seq: 1, eventId: `source-a-${randomUUID()}`, source: "source-a",
      type: "goal", payload: { team: "North" }, timestamp: new Date().toISOString(),
    });
    const second = processEvent({
      matchId, seq: 1, eventId: `source-b-${randomUUID()}`, source: "source-b",
      type: "shot", payload: { team: "South", onTarget: true }, timestamp: new Date().toISOString(),
    });

    expect(first.accepted).toBe(true);
    expect(second.accepted).toBe(true);
    expect(getSnapshot(matchId).latestSeq).toBe(2);
    expect(getEventsSince(matchId, 1).map((event) => event.seq)).toEqual([2]);
    expect(processEvent({
      matchId, seq: 1, eventId: `source-a-stale-${randomUUID()}`, source: "source-a",
      type: "goal", payload: { team: "South" }, timestamp: new Date().toISOString(),
    })).toEqual({ accepted: false, reason: "stale" });
  });
});

describe("derived statistics", () => {
  it("records zero completed passes as zero percent accuracy", () => {
    const state = applyEvent(initialState({ matchId: "stats-football", teams: ["North", "South"] }), {
      type: "pass", eventId: "pass-zero-completed", timestamp: new Date().toISOString(),
      payload: { team: "North", total: 4, completed: 0 },
    });
    expect(state.stats.passAccuracy.North).toBe(0);
  });

  it("calculates cricket run rate from legal balls, not decimal over notation", () => {
    const state = applyEvent(initialState({ matchId: "stats-cricket", sport: "cricket", teams: ["North", "South"] }), {
      type: "run", eventId: "run-first-ball", timestamp: new Date().toISOString(),
      payload: { runs: 4, over: 0.1 },
    });
    expect(state.stats.overs.North).toBe(0.1);
    expect(state.stats.runRate.North).toBe(24);
  });
});
