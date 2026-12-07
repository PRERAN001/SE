import { createMatch, processEvent } from "../syncEngine.js";

export function loadMockFixtures(now = Date.now()) {
  createMatch({
    matchId: "demo-harbor-rangers", sport: "football",
    teams: ["Harbor City", "Valley Rangers"], status: "upcoming",
    startTime: new Date(now + 2 * 3600000),
  });

  const matchId = "demo-super-over";
  const teams = ["Metro Royals", "Coastal Kings"];
  const startTime = new Date(now - 3600000);
  if (!createMatch({ matchId, sport: "cricket", teams, status: "finished", startTime })) return;

  let seq = 0;
  function record(type, payload) {
    seq++;
    processEvent({
      matchId, seq, eventId: `${matchId}-${seq}`, type, payload,
      timestamp: new Date(startTime.getTime() + seq * 30000).toISOString(),
      source: "simulator",
    });
  }

  record("match_start", { period: "Super over" });
  for (const runs of [1, 4, 0, 2, 1, 4]) record("run", { team: teams[0], runs });
  record("period_change", { period: "Super over chase", innings: 2 });
  for (const runs of [4, 1, 2, 6]) record("run", { team: teams[1], runs });
  record("fulltime", { period: "Finished" });
}
