// server/syncEngine.js — Single source of truth for match state.
import { EventModel, MatchModel, isDbConnected } from "./db.js";
import { initialState, applyEvent, recomputeState } from "./statsEngine.js";
import { v4 as uuidv4 } from "uuid";

// ── In-memory store ───────────────────────────────────────
// matchId → { matchInfo, state, events[], latestSeq, eventIds: Set, syncStatus }
const matches = new Map();

// Lazy reference to broadcast (set via setBroadcast to break circular import)
let _broadcast = null;
let _broadcastSnapshot = null;
export function setBroadcast(bc, bcSnap) {
  _broadcast = bc;
  _broadcastSnapshot = bcSnap;
}

function log(msg, ...args) {
  console.log(`[sync ${new Date().toISOString()}] ${msg}`, ...args);
}

// ── Public API ────────────────────────────────────────────

export function initMatch(matchInfo) {
  const { matchId } = matchInfo;
  if (matches.has(matchId)) return matches.get(matchId);

  const state = { ...initialState(matchInfo), status: matchInfo.status || "live" };
  const entry = {
    matchInfo,
    state,
    events: [],
    latestSeq: 0,
    eventIds: new Set(),
    sourceSequences: new Map(),
    syncStatus: "synced", // "synced" | "reconciling"
    status: matchInfo.status || "live",
    startTime: matchInfo.startTime || new Date(),
  };
  matches.set(matchId, entry);

  // Persist match to DB (fire-and-forget)
  if (isDbConnected()) {
    MatchModel.updateOne(
      { matchId },
      { $setOnInsert: { matchId, sport: matchInfo.sport, teams: matchInfo.teams, startTime: entry.startTime, status: entry.status } },
      { upsert: true }
    ).catch((e) => log("MatchModel upsert error", e.message));
  }

  return entry;
}

export function createMatch(matchInfo) {
  const matchId = matchInfo.matchId || `manual-${uuidv4()}`;
  if (matches.has(matchId)) return null;
  return initMatch({ ...matchInfo, matchId, status: matchInfo.status || "upcoming" });
}

export function updateMatch(matchId, updates) {
  const entry = matches.get(matchId);
  if (!entry) return { error: "Match not found" };

  const changesIdentity = (updates.sport && updates.sport !== entry.matchInfo.sport) ||
    (updates.teams && updates.teams.some((team, index) => team !== entry.matchInfo.teams[index]));
  if (changesIdentity && entry.events.length > 0) {
    return { error: "Sport and teams cannot be changed after events have been recorded" };
  }

  entry.matchInfo = { ...entry.matchInfo, ...updates };
  if (updates.status) entry.status = updates.status;
  if (updates.startTime) entry.startTime = updates.startTime;
  if (changesIdentity) entry.state = initialState(entry.matchInfo);

  entry.state.status = entry.status;
  if (isDbConnected()) {
    MatchModel.updateOne(
      { matchId },
      { $set: { sport: entry.matchInfo.sport, teams: entry.matchInfo.teams, status: entry.status, startTime: entry.startTime } }
    ).catch((e) => log("MatchModel update error", e.message));
  }

  if (_broadcastSnapshot) {
    _broadcastSnapshot(matchId, {
      type: "correction",
      matchId,
      reason: "Match details updated",
      snapshot: entry.state,
      events: entry.events,
      latestSeq: entry.latestSeq,
      serverTimestamp: Date.now(),
    });
  }
  return { match: toMatchSummary(entry) };
}

export async function deleteMatch(matchId) {
  const entry = matches.get(matchId);
  if (!entry) return false;
  matches.delete(matchId);
  if (isDbConnected()) {
    await Promise.all([
      EventModel.deleteMany({ matchId }),
      MatchModel.deleteOne({ matchId }),
    ]);
  }
  return true;
}

export function addMatchEvent(matchId, type, payload) {
  const entry = matches.get(matchId);
  if (!entry) return { accepted: false, reason: "unknown match" };
  const event = {
    matchId,
    seq: entry.latestSeq + 1,
    eventId: uuidv4(),
    type,
    payload,
    timestamp: new Date().toISOString(),
    source: "manual",
  };
  if (entry.status === "upcoming") {
    entry.status = "live";
    if (isDbConnected()) {
      MatchModel.updateOne({ matchId }, { $set: { status: "live" } })
        .catch((e) => log("MatchModel status update error", e.message));
    }
  }
  const result = processEvent(event);
  return result.accepted ? { accepted: true, event } : result;
}

export function updateMatchEvent(matchId, eventId, type, payload) {
  const entry = matches.get(matchId);
  if (!entry) return { accepted: false, reason: "unknown match" };
  const eventIndex = entry.events.findIndex((event) => event.eventId === eventId);
  if (eventIndex === -1) return { accepted: false, reason: "event not found" };

  const updatedEvent = {
    ...entry.events[eventIndex],
    type,
    payload,
    timestamp: new Date().toISOString(),
  };
  entry.events[eventIndex] = updatedEvent;
  entry.state = { ...recomputeState(entry.matchInfo, entry.events), status: entry.status };
  if (isDbConnected()) {
    EventModel.updateOne({ eventId }, { $set: { type, payload, timestamp: updatedEvent.timestamp } })
      .catch((e) => log("EventModel update error", e.message));
  }
  broadcastCorrection(matchId, entry, "Event updated", eventId);
  return { accepted: true, event: updatedEvent };
}

/**
 * Process an incoming event.
 * Returns { accepted: boolean, reason?: string }
 */
export function processEvent(event) {
  const { matchId, eventId } = event;

  // Auto-create match entry if needed
  if (!matches.has(matchId)) {
    if (event.type === "match_start" && event.payload) {
      initMatch(event.payload);
    } else {
      initMatch({ matchId, sport: "football", teams: ["Home", "Away"] });
    }
  }

  const entry = matches.get(matchId);

  // Dedup by eventId (O(1))
  if (entry.eventIds.has(eventId)) {
    return { accepted: false, reason: "duplicate" };
  }

  const source = event.source || "unknown";
  const sourceSeq = event.seq;
  if (!Number.isSafeInteger(sourceSeq) || sourceSeq < 0) {
    return { accepted: false, reason: "invalid sequence" };
  }
  if (sourceSeq <= (entry.sourceSequences.get(source) ?? -1)) {
    return { accepted: false, reason: "stale" };
  }

  const sequencedEvent = { ...event, sourceSeq, seq: entry.latestSeq + 1 };

  // Apply event to state
  entry.state = applyEvent(entry.state, sequencedEvent);
  if (sequencedEvent.type === "fulltime" ||
      (source === "realApi" && ["FT", "AET", "PEN", "Final", "Finished"].includes(event.payload?.period))) {
    entry.status = "finished";
  }
  entry.state.status = entry.status;
  entry.events.push(sequencedEvent);
  entry.eventIds.add(eventId);
  entry.sourceSequences.set(source, sourceSeq);
  entry.latestSeq = sequencedEvent.seq;

  // Persist to DB (async, never crash)
  if (isDbConnected()) {
    EventModel.create(sequencedEvent).catch((e) => log("EventModel save error", e.message));
    MatchModel.updateOne({ matchId }, { $max: { latestSeq: entry.latestSeq }, $set: { status: entry.status } })
      .catch((e) => log("MatchModel sequence update error", e.message));
  }

  // Broadcast delta
  if (_broadcast) {
    const { events, scoreHistory, warnings, ...metrics } = entry.state;
    _broadcast(matchId, {
      type: "delta",
      matchId,
      seq: sequencedEvent.seq,
      eventId,
      eventType: sequencedEvent.type,
      payload: sequencedEvent.payload,
      timestamp: sequencedEvent.timestamp,
      source: sequencedEvent.source,
      warnings: events.at(-1).warnings,
      matchState: metrics,
      serverTimestamp: Date.now(),
    });
  }

  return { accepted: true };
}

/**
 * Correction: remove an event and recompute from scratch.
 */
export function processCorrection(correction) {
  const { matchId, targetEventId, reason } = correction;
  const entry = matches.get(matchId);
  if (!entry) return { accepted: false, reason: "unknown match" };

  const idx = entry.events.findIndex((e) => e.eventId === targetEventId);
  if (idx === -1) return { accepted: false, reason: "event not found" };

  log(`Correction: removing event ${targetEventId} — ${reason}`);

  // Remove event
  entry.events.splice(idx, 1);
  entry.eventIds.delete(targetEventId);

  // Recompute state from scratch
  entry.state = { ...recomputeState(entry.matchInfo, entry.events), status: entry.status };

  // Remove from DB
  if (isDbConnected()) {
    EventModel.deleteOne({ eventId: targetEventId }).catch((e) => log("DB delete error", e.message));
  }

  // Broadcast correction snapshot
  broadcastCorrection(matchId, entry, reason, targetEventId);

  return { accepted: true };
}

export function getSnapshot(matchId) {
  const entry = matches.get(matchId);
  if (!entry) return null;
  return {
    state: entry.state,
    events: entry.events,
    latestSeq: entry.latestSeq,
    syncStatus: entry.syncStatus,
  };
}

export function getAllMatches() {
  return Array.from(matches.values()).map(toMatchSummary);
}

/**
 * Returns events with seq > sinceSeq.
 * Returns null if gap > 100 (caller should send full snapshot).
 */
export function getEventsSince(matchId, sinceSeq) {
  const entry = matches.get(matchId);
  if (!entry) return null;
  const missed = entry.events.filter((e) => e.seq > sinceSeq);
  if (missed.length > 100) return null; // too many, send snapshot
  return missed;
}

export async function restoreMatches() {
  if (!isDbConnected()) return 0;
  const storedMatches = await MatchModel.find({}).lean();
  for (const stored of storedMatches) {
    const matchInfo = {
      matchId: stored.matchId,
      sport: stored.sport,
      teams: stored.teams,
      status: stored.status,
      startTime: stored.startTime,
    };
    const events = await EventModel.find({ matchId: stored.matchId }).sort({ seq: 1 }).lean();
    const latestSeq = Math.max(stored.latestSeq || 0, ...events.map((event) => event.seq || 0));
    const entry = {
      matchInfo,
      state: { ...recomputeState(matchInfo, events), status: stored.status || "live" },
      events,
      latestSeq,
      eventIds: new Set(events.map((event) => event.eventId)),
      sourceSequences: new Map(),
      syncStatus: "synced",
      status: stored.status || "live",
      startTime: stored.startTime || new Date(),
    };
    matches.set(stored.matchId, entry);
  }
  return storedMatches.length;
}

function toMatchSummary(entry) {
  return {
    matchId: entry.matchInfo.matchId,
    sport: entry.matchInfo.sport,
    teams: entry.matchInfo.teams,
    score: entry.state.score,
    clock: entry.state.clock,
    period: entry.state.period,
    status: entry.status,
    startTime: entry.startTime,
  };
}

function broadcastCorrection(matchId, entry, reason, targetEventId) {
  if (!_broadcastSnapshot) return;
  _broadcastSnapshot(matchId, {
    type: "correction",
    matchId,
    reason,
    targetEventId,
    snapshot: entry.state,
    events: entry.events,
    latestSeq: entry.latestSeq,
    serverTimestamp: Date.now(),
  });
}
