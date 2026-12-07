// server/statsEngine.js — Pure functions that derive match state from an event log.
// No side effects, no imports from other server modules.

export function initialState(matchInfo) {
  const base = {
    matchId: matchInfo.matchId,
    sport: matchInfo.sport || "football",
    teams: matchInfo.teams || ["Home", "Away"],
    score: {},
    clock: "0:00",
    clockSeconds: 0,
    period: matchInfo.sport === "cricket" ? "Innings 1" : "1H",
    events: [],
    warnings: [],
    scoreHistory: [],
    stats: {},
  };

  const [home, away] = base.teams;
  base.score = { [home]: 0, [away]: 0 };

  if (base.sport === "football") {
    base.stats = {
      shots:         { [home]: 0, [away]: 0 },
      shotsOnTarget: { [home]: 0, [away]: 0 },
      possession:    { [home]: 50, [away]: 50 },
      passes:        { [home]: 0, [away]: 0 },
      passAccuracy:  { [home]: 100, [away]: 100 },
      fouls:         { [home]: 0, [away]: 0 },
      yellowCards:   { [home]: 0, [away]: 0 },
      redCards:      { [home]: 0, [away]: 0 },
      corners:       { [home]: 0, [away]: 0 },
    };
  } else if (base.sport === "cricket") {
    base.stats = {
      runs:     { [home]: 0, [away]: 0 },
      wickets:  { [home]: 0, [away]: 0 },
      overs:    { [home]: 0, [away]: 0 },
      runRate:  { [home]: 0, [away]: 0 },
      extras:   { [home]: 0, [away]: 0 },
    };
    base.batting = home;
    base.innings = 1;
  }

  base.winProbability = { [home]: 50, [away]: 50 };
  return base;
}

/** Re-derive state from scratch (used after corrections). */
export function recomputeState(matchInfo, events) {
  let state = initialState(matchInfo);
  for (const ev of events) {
    state = applyEvent(state, ev);
  }
  return state;
}

/** Apply one event and return a new state object. */
export function applyEvent(state, event) {
  const { events, scoreHistory, warnings: priorWarnings, ...metrics } = state;
  const s = { ...structuredClone(metrics), events, scoreHistory, warnings: priorWarnings };
  const { type, payload = {} } = event;
  const [home, away] = s.teams;
  const warnings = [];

  // ── Clock ───────────────────────────────────────────────
  if (payload.clock != null) s.clock = payload.clock;
  if (payload.clockSeconds != null) {
    if (
      payload.clockSeconds < s.clockSeconds &&
      type !== "period_change" &&
      type !== "match_start"
    ) {
      warnings.push(`Clock backward: ${s.clockSeconds} → ${payload.clockSeconds}`);
    } else {
      s.clockSeconds = payload.clockSeconds;
    }
  }
  if (payload.period) s.period = payload.period;

  // ── Event log ───────────────────────────────────────────
  s.events = [...s.events, { ...event, warnings }];

  // ── Type-specific logic ─────────────────────────────────
  switch (type) {
    case "match_start":
      break;

    case "goal": {
      const t = payload.team;
      if (!t || !(t in s.score)) { warnings.push(`Bad team for goal: ${t}`); break; }
      s.score[t] += 1;
      if (s.stats.shots)         s.stats.shots[t]         = (s.stats.shots[t] || 0) + 1;
      if (s.stats.shotsOnTarget) s.stats.shotsOnTarget[t]  = (s.stats.shotsOnTarget[t] || 0) + 1;
      s.scoreHistory = [...s.scoreHistory, { time: s.clock, clockSeconds: s.clockSeconds, [home]: s.score[home], [away]: s.score[away] }];
      break;
    }

    case "shot": {
      const t = payload.team;
      if (t && s.stats.shots) {
        s.stats.shots[t] = (s.stats.shots[t] || 0) + 1;
        if (payload.onTarget && s.stats.shotsOnTarget)
          s.stats.shotsOnTarget[t] = (s.stats.shotsOnTarget[t] || 0) + 1;
      }
      break;
    }

    case "card": {
      const t = payload.team;
      if (payload.color === "yellow" && s.stats.yellowCards)
        s.stats.yellowCards[t] = (s.stats.yellowCards[t] || 0) + 1;
      else if (payload.color === "red" && s.stats.redCards)
        s.stats.redCards[t] = (s.stats.redCards[t] || 0) + 1;
      break;
    }

    case "foul": {
      const t = payload.team;
      if (s.stats.fouls) s.stats.fouls[t] = (s.stats.fouls[t] || 0) + 1;
      break;
    }

    case "possession": {
      if (payload.home != null && payload.away != null) {
        const sum = payload.home + payload.away;
        if (Math.abs(sum - 100) > 1) {
          warnings.push(`Possession sum ${sum} ≠ 100`);
        } else {
          s.stats.possession[home] = payload.home;
          s.stats.possession[away] = payload.away;
        }
      }
      break;
    }

    case "pass": {
      const t = payload.team;
      if (s.stats.passes && Number.isInteger(payload.total)) s.stats.passes[t] = payload.total;
      if (Number.isFinite(payload.total) && payload.total > 0 &&
        Number.isFinite(payload.completed) && payload.completed >= 0 && s.stats.passAccuracy)
        s.stats.passAccuracy[t] = Math.round((payload.completed / payload.total) * 100);
      break;
    }

    case "corner": {
      const t = payload.team;
      if (s.stats.corners) s.stats.corners[t] = (s.stats.corners[t] || 0) + 1;
      break;
    }

    // ── Cricket ──
    case "run": {
      const bt = s.teams.includes(payload.team) ? payload.team : s.batting || home;
      const r = payload.runs || 0;
      if (s.stats.runs) {
        s.stats.runs[bt] += r;
        s.score[bt] += r;
      }
      updateCricketOvers(s, bt, payload.over);
      s.scoreHistory = [...s.scoreHistory, { time: s.clock, clockSeconds: s.clockSeconds, [home]: s.score[home], [away]: s.score[away] }];
      break;
    }

    case "wicket": {
      const bt = s.teams.includes(payload.team) ? payload.team : s.batting || home;
      if (s.stats.wickets) {
        s.stats.wickets[bt] += 1;
        if (s.stats.wickets[bt] > 10) {
          warnings.push(`Wickets > 10 for ${bt}`);
          s.stats.wickets[bt] = 10;
        }
      }
      updateCricketOvers(s, bt, payload.over);
      break;
    }

    case "period_change": {
      s.period = payload.period || s.period;
      if (s.sport === "cricket" && payload.innings) {
        s.innings = payload.innings;
        s.batting = payload.innings === 1 ? home : away;
      }
      break;
    }

    case "clock_update":
      break;

    case "score_update": {
      if (event.source === "realApi" && payload.score) {
        for (const t of s.teams) {
          const value = Number(payload.score[t]);
          if (Number.isSafeInteger(value) && value >= 0) s.score[t] = value;
        }
        s.scoreHistory = [...s.scoreHistory, { time: s.clock, clockSeconds: s.clockSeconds, [home]: s.score[home], [away]: s.score[away] }];
      }
      break;
    }

    default:
      break;
  }

  // ── Safety: score must never decrease ───────────────────
  for (const t of s.teams) {
    if (s.score[t] < state.score[t] && !(type === "score_update" && event.source === "realApi")) {
      warnings.push(`Score decreased for ${t}: ${state.score[t]} → ${s.score[t]}`);
      s.score[t] = state.score[t];
    }
  }

  // ── Win probability ─────────────────────────────────────
  s.winProbability = computeWinProbability(s);

  if (warnings.length) {
    s.warnings = [
      ...(s.warnings || []),
      ...warnings.map((w) => ({ warning: w, eventId: event.eventId, timestamp: event.timestamp })),
    ];
  }

  return s;
}

function updateCricketOvers(state, team, suppliedOver) {
  if (!state.stats.overs || !state.stats.runRate) return;
  const currentOver = state.stats.overs[team] || 0;
  let over = suppliedOver;
  if (over == null) {
    const completedOvers = Math.floor(currentOver);
    const balls = Math.round((currentOver - completedOvers) * 10) + 1;
    over = balls >= 6 ? completedOvers + 1 : completedOvers + balls / 10;
  }
  state.stats.overs[team] = over;
  const ballsBowled = Math.floor(over) * 6 + Math.round((over - Math.floor(over)) * 10);
  state.stats.runRate[team] = ballsBowled > 0
    ? Number((state.stats.runs[team] / (ballsBowled / 6)).toFixed(2))
    : 0;
}

function computeWinProbability(state) {
  const [home, away] = state.teams;
  const diff = (state.score[home] || 0) - (state.score[away] || 0);
  const p = Math.max(5, Math.min(95, Math.round(50 + diff * 15)));
  return { [home]: p, [away]: 100 - p };
}

/** Cross-check derived totals against event counts. */
export function validateState(state) {
  const errors = [];
  const [home, away] = state.teams;

  if (state.sport === "football") {
    const expected = { [home]: 0, [away]: 0 };
    for (const event of state.events) {
      if (event.type === "goal" && state.teams.includes(event.payload?.team)) expected[event.payload.team]++;
      if (event.type === "score_update" && event.source === "realApi") {
        for (const team of state.teams) {
          const score = Number(event.payload?.score?.[team]);
          if (Number.isSafeInteger(score) && score >= 0) expected[team] = score;
        }
      }
    }
    const hg = expected[home];
    const ag = expected[away];
    if (state.score[home] !== hg) errors.push(`Home score mismatch: state=${state.score[home]} events=${hg}`);
    if (state.score[away] !== ag) errors.push(`Away score mismatch: state=${state.score[away]} events=${ag}`);

    const p = state.stats.possession;
    if (p && Math.abs(p[home] + p[away] - 100) > 1)
      errors.push(`Possession sum ≠ 100: ${p[home]}+${p[away]}`);
  }

  return errors;
}
