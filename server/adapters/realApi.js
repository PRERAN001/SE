// server/adapters/realApi.js — Real API adapter (TheSportsDB / API-Football)
import https from "https";

const API_KEY = process.env.API_KEY || "";
const PROVIDER = process.env.PROVIDER || "thesportsdb";
const POLL_INTERVAL_MS = parseInt(process.env.POLL_INTERVAL_MS) || 5000;
const SPORT = process.env.SPORT || "football";

let _processEvent = null;
let _initMatch = null;
let seq = 0;

export function setRealApiCallbacks(processEvent, _pc, initMatch) {
  _processEvent = processEvent;
  _initMatch = initMatch;
}

function fetchJSON(url, timeout = 4000) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout }, (res) => {
      let body = "";
      res.on("data", (d) => (body += d));
      res.on("end", () => {
        try { resolve(JSON.parse(body)); }
        catch (e) { reject(new Error("JSON parse failed")); }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => { req.destroy(); reject(new Error("timeout")); });
  });
}

async function fetchWithRetry(url, retries = 3, delay = 500) {
  for (let i = 0; i <= retries; i++) {
    try {
      return await fetchJSON(url);
    } catch (e) {
      if (i === retries) {
        console.error("[realApi] fetch failed after retries:", e.message);
        return null;
      }
      await new Promise((r) => setTimeout(r, delay));
      delay *= 2;
    }
  }
}

async function fetchLiveMatches() {
  const sportParam = SPORT === "cricket" ? "Cricket" : "Soccer";
  const url = `https://www.thesportsdb.com/api/v1/json/${API_KEY}/livescore.php?s=${sportParam}`;
  const data = await fetchWithRetry(url);
  if (!data || !data.events) return [];
  return data.events.map((e) => ({
    matchId: e.idEvent,
    sport: SPORT,
    teams: [e.strHomeTeam, e.strAwayTeam],
    startTime: e.dateEvent,
    score: { [e.strHomeTeam]: parseInt(e.intHomeScore) || 0, [e.strAwayTeam]: parseInt(e.intAwayScore) || 0 },
    clock: e.strProgress || "0:00",
    source: "realApi",
  }));
}

async function fetchMatchEvents(matchId) {
  const url = `https://www.thesportsdb.com/api/v1/json/${API_KEY}/lookupevent.php?id=${matchId}`;
  const data = await fetchWithRetry(url);
  if (!data || !data.events) return [];
  return data.events;
}

function subscribe() {
  console.log(`[realApi] Starting live polling (${POLL_INTERVAL_MS}ms) for ${SPORT}`);
  setInterval(async () => {
    try {
      const matches = await fetchLiveMatches();
      for (const m of matches) {
        if (_initMatch) _initMatch({ matchId: m.matchId, sport: m.sport, teams: m.teams });
        if (_processEvent) {
          seq++;
          _processEvent({
            matchId: m.matchId,
            seq,
            eventId: `real-${m.matchId}-${seq}`,
            type: "score_update",
            payload: { clock: m.clock, score: m.score },
            timestamp: new Date().toISOString(),
            source: "realApi",
          });
        }
      }
    } catch (e) {
      console.error("[realApi] poll error:", e.message);
    }
  }, POLL_INTERVAL_MS);
}

export default { fetchLiveMatches, fetchMatchEvents, subscribe, setRealApiCallbacks };
