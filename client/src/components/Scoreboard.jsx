import React, { useContext } from "react";
import { formatTime } from "../utils/formatters.js";
import LiveContext from "../context/LiveContext.jsx";

export default function Scoreboard() {
  const { state } = useContext(LiveContext);
  const { snapshot, status, currentMatchId, matches, latency } = state;
  const selectedMatch = matches.find((match) => match.matchId === currentMatchId);

  if (!snapshot) {
    return (
      <section className="panel scoreboard scoreboard-empty">
        <div className="empty-score-mark">VS</div>
        <div>
          <p className="eyebrow">MATCH OVERVIEW</p>
          <h2>{selectedMatch ? "Waiting for live data" : "Choose a match to begin"}</h2>
          <p>{selectedMatch ? "The latest score and events will appear here as soon as they sync." : "Create a match or select one from your fixtures."}</p>
        </div>
      </section>
    );
  }

  const { teams = [], score = {}, clock = "0:00", period } = snapshot;
  const [home = "Home", away = "Away"] = teams;
  const statusLabel = selectedMatch?.status || status;

  const latest = state.events?.[0];
  const source = { simulator: "Simulator", manual: "Manual entry", realApi: "TheSportsDB" }[latest?.source];
  const syncLabel = state.paused ? "Paused" : status === "live" ? "Synced" : status;
  return (
    <section className="panel scoreboard" aria-live="polite">
      <div className="scoreboard-topline">
        <div>
          <p className="eyebrow">{snapshot.sport || selectedMatch?.sport || "LIVE MATCH"} · {period || "MATCH"}</p>
          <h2>{home} <span>vs</span> {away}</h2>
        </div>
        <div className={`score-status ${statusLabel === "live" ? "is-live" : ""}`}>
          <span className="status-dot" /> {statusLabel}
        </div>
      </div>
      <div className="scoreboard-main">
        <div className="team-score">
          <span className="team-initial">{home.slice(0, 1).toUpperCase()}</span>
          <span className="team-name">{home}</span>
          <strong>{score[home] ?? 0}</strong>
        </div>
        <span className="score-divider">:</span>
        <div className="team-score away-team">
          <span className="team-initial">{away.slice(0, 1).toUpperCase()}</span>
          <span className="team-name">{away}</span>
          <strong>{score[away] ?? 0}</strong>
        </div>
      </div>
      <div className="scoreboard-bottomline">
        <span className="match-clock"><span aria-hidden="true">◷</span> {clock}</span>
        <span className="sync-meta"><span className={`status-dot ${syncLabel === "Synced" ? "status-live" : ""}`} /> {syncLabel} {latency == null || syncLabel !== "Synced" ? "" : `· ${Math.max(0, Math.round(latency))} ms`}</span>
      </div>
      <dl className="feed-details">
        <div><dt>Latest source</dt><dd>{source || latest?.source || "Awaiting event"}</dd></div>
        <div><dt>Sequence</dt><dd>{state.lastSeq ?? 0}</dd></div>
        <div><dt>Last event</dt><dd>{formatTime(latest?.timestamp)}</dd></div>
      </dl>
    </section>
  );
}
