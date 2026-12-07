import React, { useContext, useMemo, useState } from "react";
import LiveContext from "../context/LiveContext.jsx";
import { apiRequest } from "../utils/api.js";
import { formatTime } from "../utils/formatters.js";

const EMPTY_FORM = { sport: "football", teams: ["", ""], status: "upcoming" };

export default function MatchList() {
  const { state, dispatch, refreshMatches } = useContext(LiveContext);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const filteredMatches = useMemo(() => state.matches.filter((match) => {
    const text = `${match.teams?.join(" ") || ""} ${match.sport || ""}`.toLowerCase();
    return text.includes(query.toLowerCase()) && (statusFilter === "all" || match.status === statusFilter);
  }), [state.matches, query, statusFilter]);

  const startCreate = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setFormError("");
    setFormOpen(true);
  };

  const startEdit = (match) => {
    setForm({
      sport: match.sport || "football",
      teams: match.teams || ["", ""],
      status: match.status || "upcoming",
    });
    setEditingId(match.matchId);
    setFormError("");
    setFormOpen(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const path = editingId ? `/api/matches/${encodeURIComponent(editingId)}` : "/api/matches";
      const result = await apiRequest(path, {
        method: editingId ? "PUT" : "POST",
        body: JSON.stringify({ ...form, teams: form.teams.map((team) => team.trim()) }),
      });
      const matchId = result.match.matchId;
      await refreshMatches();
      dispatch({ type: "SELECT_MATCH", payload: matchId });
      setFormOpen(false);
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (match) => {
    if (!window.confirm(`Delete ${match.teams.join(" vs ")} and all of its events? This cannot be undone.`)) return;
    try {
      await apiRequest(`/api/matches/${encodeURIComponent(match.matchId)}`, { method: "DELETE" });
      await refreshMatches();
    } catch (error) {
      dispatch({ type: "SET_ERROR", payload: error.message });
    }
  };

  const updateTeam = (index, value) => {
    const teams = [...form.teams];
    teams[index] = value;
    setForm({ ...form, teams });
  };

  return (
    <section className="panel match-panel" aria-labelledby="matches-heading">
      <div className="panel-heading match-panel-heading">
        <div>
          <p className="eyebrow">YOUR FIXTURES</p>
          <h2 id="matches-heading">Matches <span className="count-pill">{state.matches.length}</span></h2>
        </div>
        <button type="button" className="button button-primary button-small" onClick={startCreate}>
          <span aria-hidden="true">+</span> New
        </button>
      </div>

      <label className="search-field">
        <span className="sr-only">Search matches</span>
        <span aria-hidden="true">⌕</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search teams or sport" />
      </label>

      <div className="filter-row" aria-label="Filter matches">
        {["all", "live", "upcoming", "finished"].map((status) => (
          <button
            type="button"
            key={status}
            className={`filter-chip ${statusFilter === status ? "active" : ""}`}
            onClick={() => setStatusFilter(status)}
          >
            {status === "all" ? "All" : status}
          </button>
        ))}
      </div>

      {formOpen && (
        <form className="match-form" onSubmit={handleSave}>
          <div className="form-heading">
            <h3>{editingId ? "Edit match" : "Create a match"}</h3>
            <button type="button" className="icon-button" aria-label="Close form" onClick={() => setFormOpen(false)}>×</button>
          </div>
          <label className="field-label">
            Sport
            <select value={form.sport} onChange={(event) => setForm({ ...form, sport: event.target.value })}>
              <option value="football">Football</option>
              <option value="cricket">Cricket</option>
            </select>
          </label>
          <label className="field-label">
            Home team
            <input required maxLength={50} value={form.teams[0]} onChange={(event) => updateTeam(0, event.target.value)} placeholder="e.g. Arsenal" />
          </label>
          <label className="field-label">
            Away team
            <input required maxLength={50} value={form.teams[1]} onChange={(event) => updateTeam(1, event.target.value)} placeholder="e.g. Chelsea" />
          </label>
          <label className="field-label">
            Match status
            <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
              <option value="upcoming">Upcoming</option>
              <option value="live">Live</option>
              <option value="finished">Finished</option>
            </select>
          </label>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <div className="form-actions">
            <button type="button" className="button button-muted" onClick={() => setFormOpen(false)}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? "Saving…" : "Save match"}</button>
          </div>
        </form>
      )}

      <div className="match-list">
        {state.loadingMatches && <p className="empty-state">Loading matches…</p>}
        {!state.loadingMatches && filteredMatches.length === 0 && (
          <div className="empty-state">
            <span className="empty-icon">◷</span>
            <p>{state.matches.length === 0 ? "No matches yet. Create one to get started." : "No matches match this search."}</p>
          </div>
        )}
        {filteredMatches.map((match) => {
          const selected = match.matchId === state.currentMatchId;
          const [home, away] = match.teams || ["Home", "Away"];
          return (
            <article key={match.matchId} className={`match-card ${selected ? "selected" : ""}`}>
              <button
                type="button"
                className="match-card-select"
                aria-pressed={selected}
                onClick={() => dispatch({ type: "SELECT_MATCH", payload: match.matchId })}
              >
                <span className="match-card-top">
                  <span className={`status-dot status-${match.status || "live"}`} />
                  <span className="match-status">{match.status || "live"}</span>
                  <span className="sport-label">{/^(sim-|demo-)/.test(match.matchId) && "Demo · "}{match.sport || "football"}</span>
                </span>
                <span className="match-teams">
                  <span>{home}</span>
                  <span className="match-card-score">{match.score?.[home] ?? 0}<i>–</i>{match.score?.[away] ?? 0}</span>
                  <span>{away}</span>
                </span>
                <span className="match-card-bottom">
                  <span>{match.clock && match.status === "live" ? match.clock : formatTime(match.startTime)}</span>
                  <span>{match.period || "Scheduled"}</span>
                </span>
              </button>
              <div className="match-card-actions">
                <button type="button" className="text-button" onClick={() => startEdit(match)}>Edit</button>
                <button type="button" className="text-button danger-text" onClick={() => handleDelete(match)}>Delete</button>
              </div>
            </article>
          );
        })}
      </div>
      <div className="panel-footnote">Live score updates sync automatically.</div>
    </section>
  );
}
