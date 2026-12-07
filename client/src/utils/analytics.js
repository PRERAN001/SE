// Replay the synchronized timeline in sequence order, including provider revisions.
export function analyzeMatch(teams, sport, events) {
  const score = [0, 0];
  const sides = teams.map(() => ({ shots: 0, onTarget: 0, goals: 0, balls: 0, runs: 0, boundaries: 0, dots: 0 }));
  const points = [];
  let batting = 0;
  for (const event of [...events].sort((a, b) => a.seq - b.seq)) {
    const p = event.payload || {};
    const side = teams.indexOf(p.team);
    if (event.type === "period_change" && [1, 2].includes(p.innings)) batting = p.innings - 1;
    if (event.type === "score_update" && event.source === "realApi") {
      teams.forEach((team, i) => {
        const value = Number(p.score?.[team]);
        if (Number.isSafeInteger(value) && value >= 0) score[i] = value;
      });
    } else if (sport === "cricket" && ["run", "wicket"].includes(event.type)) {
      const runs = event.type === "run" ? Number(p.runs || 0) : 0;
      const battingSide = side >= 0 ? side : batting;
      const stats = sides[battingSide];
      stats.balls++;
      stats.runs += runs;
      if (runs === 0) stats.dots++;
      if (runs === 4 || runs === 6) stats.boundaries++;
      score[battingSide] += runs;
    } else if (sport === "football" && side >= 0 && ["goal", "shot"].includes(event.type)) {
      const stats = sides[side];
      stats.shots++;
      if (p.onTarget || event.type === "goal") stats.onTarget++;
      if (event.type === "goal") { stats.goals++; score[side]++; }
    }
    points.push({ seq: event.seq, score: [...score], clock: p.clock, type: event.type });
  }

  const ratio = (n, d) => d ? Math.round(100 * n / d) : null;
  const metrics = sport === "cricket" ? [
    { name: "Runs per recorded ball", values: sides.map(s => s.balls ? +(s.runs / s.balls).toFixed(2) : null), basis: sides.map(s => `${s.runs} runs / ${s.balls} balls`) },
    { name: "Dot-ball rate", percent: true, values: sides.map(s => ratio(s.dots, s.balls)), basis: sides.map(s => `${s.dots} scoreless / ${s.balls} balls`) },
    { name: "Boundary rate", percent: true, values: sides.map(s => ratio(s.boundaries, s.balls)), basis: sides.map(s => `${s.boundaries} boundaries / ${s.balls} balls`) },
  ] : [
    { name: "Shot accuracy", percent: true, values: sides.map(s => ratio(s.onTarget, s.shots)), basis: sides.map(s => `${s.onTarget} on target / ${s.shots} shots`) },
    { name: "Goal conversion", percent: true, values: sides.map(s => ratio(s.goals, s.shots)), basis: sides.map(s => `${s.goals} goals / ${s.shots} shots`) },
    { name: "Share of shots", percent: true, values: sides.map(s => ratio(s.shots, sides[0].shots + sides[1].shots)), basis: sides.map(s => `${s.shots} of ${sides[0].shots + sides[1].shots} recorded shots`) },
  ];
  return { points, metrics };
}
