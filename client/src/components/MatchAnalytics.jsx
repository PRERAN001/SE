import React, { useContext, useMemo, useState } from "react";
import LiveContext from "../context/LiveContext.jsx";
import { analyzeMatch } from "../utils/analytics.js";
import { eventTypeLabel } from "../utils/formatters.js";

function ScoreTrend({ points, teams, cricket }) {
  const [selected, select] = useState(null);
  const index = selected == null ? points.length - 1 : Math.min(selected, points.length - 1);
  const point = points[index];
  const max = points.reduce((peak, p) => Math.max(peak, ...p.score), 1);
  const left = 32, right = 484, bottom = 108;
  const last = points.at(-1).seq;
  const first = points[0].seq;
  const x = seq => left + (right - left) * (seq - first) / Math.max(1, last - first);
  const y = value => bottom - 88 * value / max;
  return (
    <figure className="trend">
      <figcaption>Score progression <small>{cricket ? "Runs" : "Goals"} by event sequence</small></figcaption>
      <svg viewBox="0 0 504 118" role="img" aria-label={`Score history across ${points.length} records. ${teams[0]} ${points.at(-1).score[0]}, ${teams[1]} ${points.at(-1).score[1]}.`}>
        {[...new Set([0, Math.round(max / 2), max])].map(value => <g key={value}><line x1={left} x2={right} y1={y(value)} y2={y(value)} className="gridline" /><text x="23" y={y(value) + 4} textAnchor="end">{value}</text></g>)}
        {teams.map((team, i) => <path key={team} className={i ? "away-line" : "home-line"} d={points.map((p, n) => n ? `H${x(p.seq)} V${y(p.score[i])}` : `M${left} ${y(p.score[i])}`).join(" ")} />)}
        <line x1={x(point.seq)} x2={x(point.seq)} y1="14" y2={bottom} stroke="#768697" strokeDasharray="3 4" />
        {point.score.map((v,i) => <circle key={i} cx={x(point.seq)} cy={y(v)} r={i ? 3 : 5} fill={i ? "var(--orange)" : "var(--blue)"} />)}
      </svg>
      <input type="range" aria-label="Inspect recorded event" min="0" max={points.length - 1} value={index} disabled={points.length < 2} onChange={e => { const n = Number(e.target.value); select(n === points.length - 1 ? null : n); }} />
      <div className="trend-caption"><span>#{point.seq} · {eventTypeLabel(point.type)}{point.clock ? ` · ${point.clock}` : ""}</span><strong>{point.score.join(" – ")}</strong></div>
      <div className="team-key">{teams.map((team,i) => <span key={team} className={i ? "away-key" : "home-key"}>{team}</span>)}</div>
    </figure>
  );
}

export default function MatchAnalytics() {
  const { state: { snapshot, events } } = useContext(LiveContext);
  const [metricIndex, setMetric] = useState(0);
  const [view, setView] = useState("comparison");
  const teams = snapshot?.teams;
  const sport = snapshot?.sport;
  const analysis = useMemo(() => teams && analyzeMatch(teams, sport, events), [teams, sport, events]);
  if (!analysis) return null;
  const { points, metrics } = analysis;
  const metric = metrics[metricIndex];
  const peak = metric.percent ? 100 : Math.ceil(Math.max(1, ...metric.values) / 2) * 2;
  const [home, away] = metric.values;
  const comparable = home != null && away != null;
  const difference = Math.abs(home - away);
  const insight = comparable && (difference === 0 ? `Both teams are level on ${metric.name.toLowerCase()}.` :
    `${teams[home > away ? 0 : 1]} leads by ${Number(difference.toFixed(2))} ${metric.percent ? "percentage points" : "runs per recorded ball"}.`);
  return (
    <section className="panel analytics-panel" aria-label="Match analytics">
      <div className="panel-heading">
        <h2>Match analytics</h2>
        <span className="count-pill">{points.length} {points.length === 1 ? "record" : "records"}</span>
      </div>
      {!points.length ? <p className="empty-state">Record the first event to start the analysis.</p> : <>
        <div className="analysis-switch" role="group" aria-label="Chart view">
          {[["comparison", "Team comparison"], ["history", "Score history"]].map(([id, label]) =>
            <button type="button" key={id} aria-pressed={id === view} onClick={() => setView(id)}>{label}</button>
          )}
        </div>
        {view === "history" ? <ScoreTrend points={points} teams={teams} cricket={sport === "cricket"} /> :
          <div className="analysis-comparison">
            <div className="metric-heading">
              <h3>{metric.name}</h3>
              <select aria-label="Comparison metric" value={metricIndex} onChange={e => setMetric(Number(e.target.value))}>
                {metrics.map((m, i) => <option key={m.name} value={i}>{m.name}</option>)}
              </select>
            </div>
            <figure className="performance-bars" aria-label={metric.name}>
              <div className="bar-plot">
                {[1, 0.5, 0].map(fraction => <div className="bar-tick" key={fraction} style={{ bottom: `${100 * fraction}%` }}>
                  <span>{peak * fraction}{metric.percent && "%"}</span>
                </div>)}
                <div className="bar-columns">
                  {teams.map((team, i) => <div className="bar-lane" key={team}>
                    <div className={`bar-column side-${i}`} style={{height: `${100 * (metric.values[i] ?? 0) / peak}%`}}>
                      <strong>{metric.values[i] == null ? "N/A" : metric.values[i] + (metric.percent ? "%" : "")}</strong>
                    </div>
                  </div>)}
                </div>
              </div>
              <figcaption className="bar-categories">{teams.map((team, i) =>
                <div key={team}><b>{team}</b><small>{metric.basis[i]}</small></div>
              )}</figcaption>
            </figure>
            <p className="insight">{insight || `Record ${sport === "cricket" ? "deliveries" : "shots"} to compare both teams.`}</p>
          </div>}
      </>}
    </section>
  );
}
