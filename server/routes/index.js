// server/routes/index.js — Express API routes
import express from "express";
import rateLimit from "express-rate-limit";
import {
  addMatchEvent,
  createMatch,
  deleteMatch,
  getSnapshot,
  getAllMatches,
  getEventsSince,
  processCorrection,
  updateMatch,
  updateMatchEvent,
} from "../syncEngine.js";
import { exportMatchData } from "../utils/export.js";
import { sseHandler } from "../wsHub.js";

const limiter = rateLimit({ windowMs: 60_000, max: 200, message: { error: "Rate limit exceeded" } });
const MATCH_STATUSES = new Set(["upcoming", "live", "finished"]);
const SPORTS = new Set(["football", "cricket"]);

export function initRoutes(app) {
  const router = express.Router();
  router.use(limiter);

  // GET /api/matches
  router.get("/matches", (_req, res) => {
    try {
      res.json(getAllMatches());
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.post("/matches", (req, res) => {
    const { value, error } = validateMatchInput(req.body);
    if (error) return res.status(400).json({ error });
    const match = createMatch(value);
    if (!match) return res.status(409).json({ error: "A match with this ID already exists" });
    res.status(201).json({ match: getAllMatches().find((item) => item.matchId === match.matchInfo.matchId) });
  });

  router.put("/matches/:id", (req, res) => {
    const { value, error } = validateMatchInput(req.body, true);
    if (error) return res.status(400).json({ error });
    const result = updateMatch(req.params.id, value);
    if (result.error === "Match not found") return res.status(404).json({ error: result.error });
    if (result.error) return res.status(409).json({ error: result.error });
    res.json(result);
  });

  router.delete("/matches/:id", async (req, res) => {
    try {
      const deleted = await deleteMatch(req.params.id);
      if (!deleted) return res.status(404).json({ error: "Match not found" });
      res.status(204).end();
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // GET /api/matches/:id
  router.get("/matches/:id", (req, res) => {
    try {
      const snap = getSnapshot(req.params.id);
      if (!snap) return res.status(404).json({ error: "Match not found" });
      res.json({ match: snap.state, latestSeq: snap.latestSeq, syncStatus: snap.syncStatus });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // GET /api/matches/:id/events?since=seq
  router.get("/matches/:id/events", (req, res) => {
    try {
      const since = parseInt(req.query.since) || 0;
      if (since < 0) return res.status(400).json({ error: "since must be >= 0" });
      const events = getEventsSince(req.params.id, since);
      if (events === null) {
        const snap = getSnapshot(req.params.id);
        return res.json({ fullSnapshot: true, events: snap?.events || [] });
      }
      res.json({ events });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.post("/matches/:id/events", (req, res) => {
    const snapshot = getSnapshot(req.params.id);
    if (!snapshot) return res.status(404).json({ error: "Match not found" });
    const { value, error } = validateEventInput(req.body, snapshot.state);
    if (error) return res.status(400).json({ error });
    const result = addMatchEvent(req.params.id, value.type, value.payload);
    if (!result.accepted) return res.status(409).json({ error: result.reason });
    res.status(201).json({ event: result.event });
  });

  router.put("/matches/:id/events/:eventId", (req, res) => {
    const snapshot = getSnapshot(req.params.id);
    if (!snapshot) return res.status(404).json({ error: "Match not found" });
    const { value, error } = validateEventInput(req.body, snapshot.state);
    if (error) return res.status(400).json({ error });
    const result = updateMatchEvent(req.params.id, req.params.eventId, value.type, value.payload);
    if (!result.accepted) return res.status(404).json({ error: result.reason });
    res.json({ event: result.event });
  });

  router.delete("/matches/:id/events/:eventId", (req, res) => {
    const result = processCorrection({
      matchId: req.params.id,
      targetEventId: req.params.eventId,
      reason: "Event deleted",
    });
    if (!result.accepted) {
      return res.status(404).json({ error: result.reason });
    }
    res.status(204).end();
  });

  // GET /api/matches/:id/stats
  router.get("/matches/:id/stats", (req, res) => {
    try {
      const snap = getSnapshot(req.params.id);
      if (!snap) return res.status(404).json({ error: "Match not found" });
      res.json(snap.state);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // GET /api/health
  router.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      uptime: process.uptime(),
      matchCount: getAllMatches().length,
      timestamp: new Date().toISOString(),
    });
  });

  // GET /api/export/:id?format=csv|json
  router.get("/export/:id", (req, res) => {
    try {
      const format = req.query.format === "csv" ? "csv" : "json";
      if (!getSnapshot(req.params.id)) return res.status(404).json({ error: "Match not found" });
      const data = exportMatchData(req.params.id, format);
      if (format === "csv") {
        res.setHeader("Content-Type", "text/csv");
        res.setHeader("Content-Disposition", `attachment; filename="${req.params.id}.csv"`);
      } else {
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Content-Disposition", `attachment; filename="${req.params.id}.json"`);
      }
      res.send(data);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // SSE fallback
  router.get("/sse/:matchId", sseHandler);

  // 404 for unknown /api routes
  router.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use("/api", router);
}

function validateMatchInput(body, partial = false) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Request body must be an object" };
  }
  const value = {};

  if (!partial || Object.prototype.hasOwnProperty.call(body, "sport")) {
    const sport = typeof body.sport === "string" ? body.sport.trim().toLowerCase() : "";
    if (!SPORTS.has(sport)) return { error: "Sport must be football or cricket" };
    value.sport = sport;
  }
  if (!partial || Object.prototype.hasOwnProperty.call(body, "teams")) {
    if (!Array.isArray(body.teams) || body.teams.length !== 2) {
      return { error: "Exactly two team names are required" };
    }
    const teams = body.teams.map((team) => typeof team === "string" ? team.trim() : "");
    if (teams.some((team) => !team || team.length > 50) || teams[0].toLowerCase() === teams[1].toLowerCase()) {
      return { error: "Team names must be distinct and between 1 and 50 characters" };
    }
    value.teams = teams;
  }
  if (!partial || Object.prototype.hasOwnProperty.call(body, "status")) {
    const status = body.status || "upcoming";
    if (!MATCH_STATUSES.has(status)) return { error: "Status must be upcoming, live, or finished" };
    value.status = status;
  }
  if (Object.prototype.hasOwnProperty.call(body, "matchId")) {
    if (typeof body.matchId !== "string" || !body.matchId.trim() || body.matchId.length > 100) {
      return { error: "Match ID must be between 1 and 100 characters" };
    }
    value.matchId = body.matchId.trim();
  }
  if (Object.prototype.hasOwnProperty.call(body, "startTime")) {
    const startTime = new Date(body.startTime);
    if (!body.startTime || Number.isNaN(startTime.getTime())) return { error: "Start time must be a valid date" };
    value.startTime = startTime;
  }
  if (partial && Object.keys(value).length === 0) return { error: "At least one match field must be provided" };
  return { value };
}

function validateEventInput(body, state) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Request body must be an object" };
  }
  const type = typeof body.type === "string" ? body.type.trim().toLowerCase() : "";
  const allowedTypes = state.sport === "cricket"
    ? new Set(["run", "wicket", "period_change", "clock_update", "match_start"])
    : new Set(["goal", "shot", "card", "foul", "possession", "pass", "corner", "period_change", "clock_update", "match_start"]);
  if (!allowedTypes.has(type)) return { error: `Event type is not valid for ${state.sport}` };
  if (!body.payload || typeof body.payload !== "object" || Array.isArray(body.payload)) {
    return { error: "Event payload must be an object" };
  }

  const payload = { ...body.payload };
  if (payload.player != null) {
    if (typeof payload.player !== "string" || payload.player.trim().length > 100) {
      return { error: "Player name must be text of up to 100 characters" };
    }
    payload.player = payload.player.trim();
    if (!payload.player) delete payload.player;
  }
  const teamRequired = ["goal", "shot", "card", "foul", "pass", "corner"].includes(type);
  if ((teamRequired || (["run", "wicket", "possession"].includes(type) && payload.team !== undefined)) && !state.teams.includes(payload.team)) return { error: "Select a valid team for this event" };
  if (type === "card" && !["yellow", "red"].includes(payload.color)) return { error: "Card color must be yellow or red" };
  if (type === "shot" && payload.onTarget != null && typeof payload.onTarget !== "boolean") {
    return { error: "Shot onTarget must be true or false" };
  }
  if (type === "possession") {
    const { home, away } = payload;
    if (![home, away].every((n) => Number.isFinite(n) && n >= 0 && n <= 100) || Math.abs(home + away - 100) > 0.01) {
      return { error: "Possession values must total exactly 100%" };
    }
  }
  if (type === "pass") {
    if (!Number.isInteger(payload.total) || !Number.isInteger(payload.completed) ||
      payload.total < 1 || payload.completed < 0 || payload.completed > payload.total) {
      return { error: "Pass totals must be whole numbers and completed passes cannot exceed total passes" };
    }
  }
  if (type === "run" && (!Number.isInteger(payload.runs) || payload.runs < 0 || payload.runs > 6)) {
    return { error: "Runs must be a whole number from 0 to 6" };
  }
  if (["run", "wicket"].includes(type) && payload.over != null && !isValidCricketOver(payload.over)) {
    return { error: "Over must use cricket notation, for example 12.3" };
  }
  if (type === "period_change" && (typeof payload.period !== "string" || !payload.period.trim())) {
    return { error: "Period is required" };
  }
  if (state.sport === "cricket" && type === "period_change" &&
    payload.innings != null && ![1, 2].includes(payload.innings)) {
    return { error: "Innings must be either 1 or 2" };
  }
  if (payload.clock != null && (typeof payload.clock !== "string" || payload.clock.length > 20)) {
    return { error: "Clock must be a short text value" };
  }
  return { value: { type, payload } };
}

function isValidCricketOver(over) {
  if (!Number.isFinite(over) || over < 0) return false;
  const fractionalBalls = Math.round((over - Math.floor(over)) * 10);
  return Math.abs(over * 10 - Math.round(over * 10)) < 0.001 && fractionalBalls < 6;
}
