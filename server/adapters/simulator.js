// server/adapters/simulator.js — Realistic match simulator
import { v4 as uuidv4 } from "uuid";

const SPORT = (process.env.SPORT || "football").toLowerCase();
const POLL_INTERVAL_MS = parseInt(process.env.POLL_INTERVAL_MS) || 2000;

// Callbacks wired from index.js to avoid circular imports
let _processEvent = null;
let _processCorrection = null;
let _initMatch = null;

export function setSimulatorCallbacks(processEvent, processCorrection, initMatch) {
  _processEvent = processEvent;
  _processCorrection = processCorrection;
  _initMatch = initMatch;
}

// ── Match state kept locally ──────────────────────────────
let matchId = null;
let seq = 0;
let clockSeconds = 0;
let running = false;
let interval = null;


// Football teams
const FOOTBALL_MATCHES = [
  ["Arsenal", "Chelsea"],
  ["Barcelona", "Real Madrid"],
  ["Bayern Munich", "Dortmund"],
  ["Liverpool", "Man United"],
];

// Cricket teams
const CRICKET_MATCHES = [
  ["India", "Australia"],
  ["England", "South Africa"],
];

function pickTeams() {
  const list = SPORT === "cricket" ? CRICKET_MATCHES : FOOTBALL_MATCHES;
  return list[Math.floor(Math.random() * list.length)];
}

function emit(type, payload) {
  if (!_processEvent) return;
  seq++;
  const event = {
    matchId,
    seq,
    eventId: uuidv4(),
    type,
    payload: { ...payload, clock: formatClock(clockSeconds), clockSeconds },
    timestamp: new Date().toISOString(),
    source: "simulator",
  };
  _processEvent(event);
  return event;
}

function formatClock(secs) {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

// ── Football simulator ───────────────────────────────────
let possession = [50, 50];
let teams = ["Home", "Away"];
let totalPasses = { home: 0, away: 0, completed: { home: 0, away: 0 } };

function footballTick() {
  clockSeconds += 60; // each tick ≈ 1 minute of match time
  const r = Math.random();
  const team = Math.random() < 0.5 ? teams[0] : teams[1];

  // Always emit clock update
  emit("clock_update", { team });

  // Half-time at 45 min
  if (clockSeconds === 45 * 60) {
    emit("period_change", { period: "HT" });
  }
  // Second half at 46 min
  if (clockSeconds === 46 * 60) {
    emit("period_change", { period: "2H" });
  }

  // Goal ~3%
  if (r < 0.03) {
    const ev = emit("goal", { team, player: `Player ${Math.ceil(Math.random() * 11)}` });


    // VAR correction ~20% chance of correcting a goal (makes it interesting)
    if (Math.random() < 0.2 && ev && _processCorrection) {
      setTimeout(() => {
        _processCorrection({ matchId: ev.matchId, targetEventId: ev.eventId, reason: "VAR: offside" });
      }, POLL_INTERVAL_MS * 3);
    }
    return;
  }

  // Shot ~8%
  if (r < 0.11) {
    const onTarget = Math.random() < 0.4;
    emit("shot", { team, onTarget, player: `Player ${Math.ceil(Math.random() * 11)}` });
    return;
  }

  // Foul ~5%
  if (r < 0.16) {
    emit("foul", { team, player: `Player ${Math.ceil(Math.random() * 11)}` });
    return;
  }

  // Card ~2%
  if (r < 0.18) {
    const color = Math.random() < 0.85 ? "yellow" : "red";
    emit("card", { team, color, player: `Player ${Math.ceil(Math.random() * 11)}` });
    return;
  }

  // Corner ~3%
  if (r < 0.21) {
    emit("corner", { team });
    return;
  }

  // Possession change ~15%
  if (r < 0.36) {
    const shift = Math.floor(Math.random() * 6) - 3;
    possession[0] = Math.max(30, Math.min(70, possession[0] + shift));
    possession[1] = 100 - possession[0];
    emit("possession", { home: possession[0], away: possession[1] });
    return;
  }

  // Pass ~20%
  if (r < 0.56) {
    const side = team === teams[0] ? "home" : "away";
    totalPasses[side]++;
    if (Math.random() < 0.8) totalPasses.completed[side]++;
    emit("pass", {
      team,
      total: totalPasses[side],
      completed: totalPasses.completed[side],
      player: `Player ${Math.ceil(Math.random() * 11)}`,
    });
  }


}

// ── Cricket simulator ────────────────────────────────────
let battingTeam = null;
let overs = 0;
let balls = 0;
let wickets = 0;
let innings = 1;
let totalRuns = 0;
let target = null;

function cricketTick() {
  clockSeconds += 30;
  balls++;
  if (balls >= 6) {
    overs++;
    balls = 0;
  }
  const overDisplay = overs + balls / 10;
  const r = Math.random();

  // Runs ~70%
  if (r < 0.7) {
    const runs = [0, 1, 1, 1, 2, 2, 3, 4, 4, 6][Math.floor(Math.random() * 10)];
    totalRuns += runs;
    emit("run", { runs, total: totalRuns, over: parseFloat(overDisplay.toFixed(1)), team: battingTeam });
    if (overs >= 20 || (target !== null && totalRuns >= target)) switchInnings();
    return;
  }

  // Wicket ~8%
  if (r < 0.78) {
    wickets++;
    emit("wicket", { fallen: wickets, over: parseFloat(overDisplay.toFixed(1)), team: battingTeam, player: `Batsman ${wickets}` });

    // All out or 20 overs → switch innings
    if (wickets >= 10 || overs >= 20) {
      switchInnings();
    }
    return;
  }

  // Dot ball (run = 0)
  emit("run", { runs: 0, total: totalRuns, over: parseFloat(overDisplay.toFixed(1)), team: battingTeam });

  if (overs >= 20) {
    switchInnings();
  }
}

function switchInnings() {
  if (innings >= 2) {
    emit("fulltime", { period: "Finished" });
    // Match over — start new match after delay
    running = false;
    if (interval) clearInterval(interval);
    setTimeout(startNewMatch, 10_000);
    return;
  }
  target = totalRuns + 1;
  innings++;
  overs = 0;
  balls = 0;
  wickets = 0;
  totalRuns = 0;
  battingTeam = battingTeam === teams[0] ? teams[1] : teams[0];
  emit("period_change", { period: `Innings ${innings}`, innings });
}

// ── Start / restart ───────────────────────────────────────
function startNewMatch() {
  teams = pickTeams();
  matchId = `sim-${uuidv4()}`;
  seq = 0;
  clockSeconds = 0;
  possession = [50, 50];
  totalPasses = { home: 0, away: 0, completed: { home: 0, away: 0 } };

  overs = 0;
  balls = 0;
  wickets = 0;
  innings = 1;
  target = null;
  totalRuns = 0;
  battingTeam = teams[0];

  if (_initMatch) {
    _initMatch({ matchId, sport: SPORT, teams: [...teams] });
  }

  emit("match_start", { matchId, sport: SPORT, teams: [...teams] });

  if (SPORT === "cricket") {
    for (const runs of [4, 1, 2]) {
      clockSeconds += 30;
      balls++;
      totalRuns += runs;
      emit("run", { team: battingTeam, runs, over: balls / 10, total: totalRuns });
    }
  } else {
    clockSeconds = 3 * 60;
    emit("shot", { team: teams[1], onTarget: true });
    clockSeconds = 6 * 60;
    possession = [56, 44];
    emit("possession", { home: possession[0], away: possession[1] });
    clockSeconds = 8 * 60;
    emit("goal", { team: teams[0], player: "Player 9" });
  }

  running = true;
  const tick = SPORT === "cricket" ? cricketTick : footballTick;
  interval = setInterval(() => {
    if (!running) return;
    tick();
    // End match at 90 min (football) or handled inline (cricket)
    if (SPORT === "football" && clockSeconds >= 90 * 60) {
      emit("fulltime", { period: "FT" });
      running = false;
      clearInterval(interval);
      setTimeout(startNewMatch, 10_000);
    }
  }, POLL_INTERVAL_MS);
}

export function startSimulator() {
  console.log(`[simulator] Starting ${SPORT} simulator (interval ${POLL_INTERVAL_MS}ms)`);
  startNewMatch();
}

export default { startSimulator, setSimulatorCallbacks };
