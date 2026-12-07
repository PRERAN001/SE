import { randomUUID } from "node:crypto";

let processEvent;
let initMatch;

export function setRealApiCallbacks(onEvent, _onCorrection, onMatch) {
  processEvent = onEvent;
  initMatch = onMatch;
}

async function request(path) {
  const response = await fetch(`https://www.thesportsdb.com/api/v2/json/${path}`, {
    headers: { "X-API-KEY": process.env.API_KEY },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`TheSportsDB returned HTTP ${response.status}`);
  return response.json();
}

function validScore(value) {
  return /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value));
}

async function fetchLiveMatches() {
  const sport = (process.env.SPORT || "football").toLowerCase();
  const data = await request(`livescore/${sport === "football" ? "soccer" : "cricket"}`);
  return (data.livescore || []).flatMap((row) => {
    const { idEvent, strHomeTeam: home, strAwayTeam: away, intHomeScore, intAwayScore } = row;
    if (!idEvent || !home || !away || !validScore(intHomeScore) || !validScore(intAwayScore)) return [];
    return [{
      matchId: String(idEvent), sport, teams: [home, away], startTime: row.strTimestamp,
      score: { [home]: Number(intHomeScore), [away]: Number(intAwayScore) },
      clock: row.strProgress || row.strStatus || "0:00", period: row.strStatus || undefined,
    }];
  });
}

async function fetchMatchEvents(matchId) {
  const data = await request(`lookup/event/${encodeURIComponent(matchId)}`);
  return data.lookup || [];
}

function subscribe() {
  const interval = Math.max(1000, Number(process.env.POLL_INTERVAL_MS) || 5000);
  let timer;
  let stopped = false;
  async function poll() {
    try {
      const matches = await fetchLiveMatches();
      for (const match of matches) {
        if (stopped) break;
        const { score, clock, period, ...info } = match;
        const entry = initMatch(info);
        const previous = entry.events.findLast((event) => event.type === "score_update" && event.source === "realApi");
        if (previous?.payload.clock === clock && previous.payload.period === period &&
          info.teams.every((team) => previous.payload.score?.[team] === score[team])) continue;
        processEvent({
          matchId: info.matchId, seq: entry.latestSeq + 1, eventId: randomUUID(),
          type: "score_update", payload: { score, clock, period },
          timestamp: new Date().toISOString(), source: "realApi",
        });
      }
    } catch (error) {
      console.error("[realApi] Live poll failed:", error.message);
    } finally {
      if (!stopped) timer = setTimeout(poll, interval);
    }
  }
  poll();
  return () => { stopped = true; clearTimeout(timer); };
}

export default { fetchLiveMatches, fetchMatchEvents, subscribe, setRealApiCallbacks };
