import React, { memo, useContext } from "react";
import LiveContext from "../context/LiveContext.jsx";

function metricLabel(name) {
  return name.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase());
}

function StatsTable() {
  const { state } = useContext(LiveContext);
  const { snapshot } = state;
  const stats = snapshot?.stats || {};
  const teams = snapshot?.teams || [];
  const scoreOnly = state.events?.some((event) => event.type === "score_update") &&
    !state.events.some((event) => ["shot", "goal", "corner", "card", "possession", "foul", "pass", "run", "wicket"].includes(event.type));
  const rows = Object.entries(scoreOnly ? {} : stats).filter(([, values]) =>
    typeof values === "number" || (values && typeof values === "object")
  );

  return (
    <section className="panel stats-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">PERFORMANCE</p>
          <h2>Match statistics</h2>
        </div>
        <span className="panel-icon" aria-hidden="true">▥</span>
      </div>
      {!snapshot && <p className="empty-state compact">Select a match to see its statistics.</p>}
      {snapshot && rows.length === 0 && <p className="empty-state compact">{scoreOnly ? "This feed supplies scores. Record match events to track team statistics." : "Statistics will appear as match events are recorded."}</p>}
      {snapshot && rows.length > 0 && (
        <>
          <div className="stat-team-headings">
            <span>Metric</span>
            <span>{teams[0]}</span>
            <span>{teams[1]}</span>
          </div>
          <div className="stats-list">
            {rows.map(([name, values]) => {
              const teamValues = teams.map((team) => {
                if (typeof values === "number") return values;
                const value = Number(values?.[team]);
                return Number.isFinite(value) ? value : 0;
              });
              const max = /possession|accuracy/i.test(name) ? 100 : Math.max(...teamValues, 1);
              const suffix = /possession|accuracy/i.test(name) ? "%" : "";
              return (
                <div className="stat-row" key={name}>
                  <span className="stat-name">{metricLabel(name)}</span>
                  {teamValues.map((value, index) => (
                    <div className="stat-value" key={`${name}-${teams[index]}`}>
                      <span>{value}{suffix}</span>
                      <div className="stat-track" aria-hidden="true">
                        <span className={index === 0 ? "home-fill" : "away-fill"} style={{ width: `${Math.min(100, Math.max(0, (value / max) * 100))}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </>
      )}
      <div className="stat-footnote"><span className="status-dot status-live" /> Derived from recorded events</div>
    </section>
  );
}

export default memo(StatsTable);
