// server/db.js — Mongoose models (optional; app works without Mongo)
import mongoose from "mongoose";

const eventSchema = new mongoose.Schema({
  matchId:   { type: String, index: true },
  seq:       { type: Number, index: true },
  sourceSeq: Number,
  eventId:   { type: String, unique: true },
  type:      String,
  payload:   mongoose.Schema.Types.Mixed,
  timestamp: Date,
  source:    String,
  warnings:  [String],
});

export const EventModel = mongoose.model("Event", eventSchema);

const matchSchema = new mongoose.Schema({
  matchId:   { type: String, unique: true },
  sport:     String,
  teams:     [String],
  startTime: Date,
  status:    { type: String, enum: ["live", "finished", "upcoming"], default: "live" },
  latestSeq: { type: Number, default: 0 },
});

export const MatchModel = mongoose.model("Match", matchSchema);

/** True when Mongoose is connected and ready */
export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}
