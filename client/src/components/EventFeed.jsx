import React, { useContext, useMemo, useState } from "react";
import LiveContext from "../context/LiveContext.jsx";
import { apiRequest } from "../utils/api.js";
import { eventTypeColor, eventTypeLabel, formatTime } from "../utils/formatters.js";

function eventDescription(event, teams) {
  const { type, payload = {} } = event;
  const player = payload.player ? ` · ${payload.player}` : "";
  if (type === "score_update") return Object.entries(payload.score || {}).map(([team, score]) => `${team} ${score}`).join(" · ");
  if (type === "goal") return `${payload.team || "Unknown team"} scored${player}`;
  if (type === "shot") return `${payload.team || "Unknown team"} · ${payload.onTarget ? "On target" : "Shot"}${player}`;
  if (type === "card") return `${payload.color || ""} card · ${payload.team || ""}${player}`;
  if (type === "foul" || type === "corner") return `${payload.team || "Match event"}${player}`;
  if (type === "pass") return `${payload.team || ""} · ${payload.completed}/${payload.total} passes${player}`;
  if (type === "possession") return `${teams[0]} ${payload.home}% · ${teams[1]} ${payload.away}%`;
  if (type === "run") return `${payload.runs ?? 0} ${payload.runs === 1 ? "run" : "runs"} · ${payload.team || "batting side"}${player}`;
  if (type === "wicket") return `Wicket · ${payload.team || "batting side"}${player}`;
  if (type === "period_change") return payload.period || "Period updated";
  if (type === "clock_update") return payload.clock || "Clock updated";
  return payload.team || event.source || "Match data updated";
}

const teamEvents = ["goal", "shot", "card", "foul", "corner", "pass", "run", "wicket", "possession"];

function EventForm({ teams, defaultTeam, sport, event, onCancel, onSave, saving, error }) {
  const [type, setType] = useState(event?.type || (sport === "cricket" ? "run" : "goal"));
  const [team, setTeam] = useState(event?.payload?.team || defaultTeam || teams[0] || "");
  const [player, setPlayer] = useState(event?.payload?.player || "");
  const hasPlayer = teamEvents.includes(type) && type !== "possession";
  const [runs, setRuns] = useState(event?.payload?.runs ?? 1);
  const [over, setOver] = useState(event?.payload?.over ?? "");
  const [color, setColor] = useState(event?.payload?.color || "yellow");
  const [onTarget, setOnTarget] = useState(Boolean(event?.payload?.onTarget));
  const [total, setTotal] = useState(event?.payload?.total ?? 1);
  const [completed, setCompleted] = useState(event?.payload?.completed ?? 1);
  const [period, setPeriod] = useState(event?.payload?.period || "2H");
  const [innings, setInnings] = useState(event?.payload?.innings ?? 2);
  const [clock, setClock] = useState(event?.payload?.clock || "");
  const [homePossession, setHomePossession] = useState(event?.payload?.home ?? 50);

  const types = sport === "cricket"
    ? [["run", "Runs"], ["wicket", "Wicket"], ["period_change", "Innings change"]]
    : [["goal", "Goal"], ["shot", "Shot"], ["card", "Card"], ["foul", "Foul"], ["corner", "Corner"], ["pass", "Pass"], ["possession", "Possession"], ["period_change", "Period change"]];

  const submit = (formEvent) => {
    formEvent.preventDefault();
    const payload = event && event.type === type ? { ...event.payload } : {};
    if (clock.trim()) payload.clock = clock.trim();
    if (teamEvents.includes(type)) payload.team = team;
    if (hasPlayer) {
      if (player.trim()) payload.player = player.trim();
      else delete payload.player;
    }
    if (type === "shot") payload.onTarget = onTarget;
    if (type === "card") payload.color = color;
    if (type === "pass") {
      payload.total = Number(total);
      payload.completed = Number(completed);
    }
    if (type === "possession") {
      payload.home = Number(homePossession);
      payload.away = 100 - payload.home;
    }
    if (type === "run") {
      payload.runs = Number(runs);
      if (over !== "") payload.over = Number(over);
      else delete payload.over;
    }
    if (type === "wicket" && over !== "") payload.over = Number(over);
    if (type === "period_change") {
      payload.period = sport === "cricket" ? `Innings ${innings}` : period.trim();
      if (sport === "cricket") payload.innings = Number(innings);
    }
    if (type === "clock_update" && clock.trim()) payload.clock = clock.trim();
    onSave({ type, payload });
  };

  return (
    <form className="event-form" onSubmit={submit}>
      <div className="form-heading">
        <h3>{event ? "Edit event" : "Record an event"}</h3>
        <button type="button" className="icon-button" aria-label="Close event form" onClick={onCancel}>×</button>
      </div>
      <label className="field-label">
        Event
        <select value={type} onChange={(e) => setType(e.target.value)}>
          {types.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
      </label>
      {teamEvents.includes(type) && (
        <fieldset className="team-picker">
          <legend>{sport === "cricket" ? "Batting team" : "Team"}</legend>
          {teams.map(name => <label key={name}>
            <input type="radio" name="event-team" value={name} checked={team === name} onChange={() => { setTeam(name); setPlayer(""); }} />
            <span>{name}</span>
          </label>)}
        </fieldset>
      )}
      {hasPlayer && (
        <label className="field-label">
          Player name for {team} (optional)
          <input type="text" value={player} onChange={e => setPlayer(e.target.value)} maxLength={100} />
        </label>
      )}
      {type === "shot" && (
        <label className="check-field"><input type="checkbox" checked={onTarget} onChange={(e) => setOnTarget(e.target.checked)} /> On target</label>
      )}
      {type === "card" && (
        <label className="field-label">
          Card
          <select value={color} onChange={(e) => setColor(e.target.value)}>
            <option value="yellow">Yellow</option>
            <option value="red">Red</option>
          </select>
        </label>
      )}
      {type === "pass" && (
        <div className="form-two-columns">
          <label className="field-label">Completed<input type="number" min="0" step="1" required value={completed} onChange={(e) => setCompleted(e.target.value)} /></label>
          <label className="field-label">Total<input type="number" min="1" step="1" required value={total} onChange={(e) => setTotal(e.target.value)} /></label>
        </div>
      )}
      {type === "possession" && (
        <label className="field-label">{team} possession (%)<input type="number" min="0" max="100" step="1" required value={homePossession === "" || team === teams[0] ? homePossession : 100 - homePossession} onChange={(e) => setHomePossession(e.target.value === "" ? "" : team === teams[0] ? Number(e.target.value) : 100 - Number(e.target.value))} /></label>
      )}
      {type === "run" && (
        <div className="form-two-columns">
          <label className="field-label">Runs<input type="number" min="0" max="6" step="1" required value={runs} onChange={(e) => setRuns(e.target.value)} /></label>
          <label className="field-label">Over (e.g. 12.3)<input type="number" min="0" step="0.1" value={over} onChange={(e) => setOver(e.target.value)} /></label>
        </div>
      )}
      {type === "wicket" && (
        <label className="field-label">Over (e.g. 12.3)<input type="number" min="0" step="0.1" value={over} onChange={(e) => setOver(e.target.value)} /></label>
      )}
      {type === "period_change" && (
        sport === "cricket"
          ? <label className="field-label">Innings<select value={innings} onChange={(e) => setInnings(e.target.value)}><option value="1">Innings 1</option><option value="2">Innings 2</option></select></label>
          : <label className="field-label">Period<input required value={period} onChange={(e) => setPeriod(e.target.value)} /></label>
      )}
      {["goal", "shot", "card", "foul", "corner", "run", "wicket", "pass", "possession", "period_change"].includes(type) && (
        <label className="field-label">Match clock <span className="optional-label">Optional</span><input value={clock} onChange={(e) => setClock(e.target.value)} placeholder="e.g. 32:15" /></label>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="button button-muted" onClick={onCancel}>Cancel</button>
        <button type="submit" className="button button-primary" disabled={saving}>{saving ? "Saving…" : event ? "Update event" : "Record event"}</button>
      </div>
    </form>
  );
}

export default function EventFeed() {
  const { state, dispatch } = useContext(LiveContext);
  const { events = [], filter, paused, snapshot, currentMatchId } = state;
  const [formOpen, setFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const filtered = useMemo(() => filter === "all" ? events : events.filter((event) => event.type === filter), [events, filter]);
  const teams = snapshot?.teams || [];
  const sport = snapshot?.sport || "football";

  const saveEvent = async ({ type, payload }) => {
    setSaving(true);
    setFormError("");
    try {
      const base = `/api/matches/${encodeURIComponent(currentMatchId)}/events`;
      await apiRequest(editingEvent ? `${base}/${encodeURIComponent(editingEvent.eventId)}` : base, {
        method: editingEvent ? "PUT" : "POST",
        body: JSON.stringify({ type, payload }),
      });
      setFormOpen(false);
      setEditingEvent(null);
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteEvent = async (event) => {
    if (!window.confirm(`Delete this ${eventTypeLabel(event.type).toLowerCase()} and recalculate the match?`)) return;
    try {
      await apiRequest(`/api/matches/${encodeURIComponent(currentMatchId)}/events/${encodeURIComponent(event.eventId)}`, { method: "DELETE" });
    } catch (error) {
      dispatch({ type: "SET_ERROR", payload: error.message });
    }
  };

  const startEditing = (event) => {
    setEditingEvent(event);
    setFormError("");
    setFormOpen(true);
  };

  const startAdding = () => {
    setEditingEvent(null);
    setFormError("");
    setFormOpen(true);
  };

  return (
    <section className="panel event-panel">
      <div className="panel-heading event-panel-heading">
        <div>
          <p className="eyebrow">LIVE TIMELINE</p>
          <h2>Match events <span className="count-pill">{events.length}</span></h2>
        </div>
        <button type="button" className="button button-primary button-small" disabled={!snapshot} onClick={startAdding}>+ Record</button>
      </div>

      <div className="event-controls">
        <label className="field-label filter-select-label">
          <span className="sr-only">Filter events</span>
          <select value={filter} onChange={(e) => dispatch({ type: "SET_FILTER", payload: e.target.value })} disabled={paused}>
            <option value="all">All events</option>
            {["goal", "shot", "card", "foul", "corner", "pass", "possession", "run", "wicket", "period_change", "score_update"].map((type) =>
              <option value={type} key={type}>{eventTypeLabel(type)}</option>
            )}
          </select>
        </label>
        <button type="button" className={`text-button pause-button ${paused ? "paused" : ""}`} onClick={() => dispatch({ type: "TOGGLE_PAUSE" })}>
          {paused ? "▶ Resume" : "Ⅱ Pause"}
        </button>
        {currentMatchId && (
          <div className="export-actions">
            <a href={`/api/export/${encodeURIComponent(currentMatchId)}?format=csv`} className="text-button">CSV</a>
            <a href={`/api/export/${encodeURIComponent(currentMatchId)}?format=json`} className="text-button">JSON</a>
          </div>
        )}
      </div>

      {formOpen && snapshot && (
        <EventForm
          key={editingEvent?.eventId || "new"}
          teams={teams}
          defaultTeam={editingEvent && sport === "cricket"
            ? teams[(events.find(e => e.seq < editingEvent.seq && e.type === "period_change" && e.payload?.innings)?.payload.innings || 1) - 1]
            : snapshot.batting}
          sport={sport}
          event={editingEvent}
          onCancel={() => { setFormOpen(false); setEditingEvent(null); }}
          onSave={saveEvent}
          saving={saving}
          error={formError}
        />
      )}

      {!snapshot && <p className="empty-state compact">Choose a match before recording or reviewing events.</p>}
      {snapshot && filtered.length === 0 && <p className="empty-state compact">{events.length ? "No events match this filter." : "No events yet. Record one to start the timeline."}</p>}
      {snapshot && filtered.length > 0 && (
        <ol className="event-list">
          {filtered.map((event) => (
            <li className="event-item" key={event.eventId}>
              <span className="event-marker" style={{ "--event-color": eventTypeColor(event.type) }} />
              <div className="event-content">
                <div className="event-title-row">
                  <strong>{eventTypeLabel(event.type)}</strong>
                  <time>{formatTime(event.timestamp)}</time>
                </div>
                <p>{eventDescription(event, teams)}</p>
                {event.warnings?.length > 0 && <span className="event-warning">Check: {event.warnings.join(", ")}</span>}
              </div>
              <div className="event-actions">
                <button type="button" className="text-button" onClick={() => startEditing(event)}>Edit</button>
                <button type="button" className="text-button danger-text" onClick={() => deleteEvent(event)}>Delete</button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="panel-footnote">{paused ? "Updates paused on this view." : "Events are ordered by sequence and derived into the live score."}</div>
    </section>
  );
}
