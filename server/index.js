// server/index.js — Main entry point
import express from "express";
import http from "http";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import path from "path";
import { fileURLToPath } from "url";
import { initWebSocket, broadcastDelta, broadcastSnapshot, closeAll } from "./wsHub.js";
import { initRoutes } from "./routes/index.js";
import { processEvent, processCorrection, initMatch, restoreMatches, setBroadcast } from "./syncEngine.js";



dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env") });
dotenv.config(); // also check local .env

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 4000;
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/sports";

function log(msg) {
  console.log(`[server ${new Date().toISOString()}] ${msg}`);
}

// ── MongoDB (optional) ───────────────────────────────────
try {
  await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 3000 });
  log("Connected to MongoDB");
  const restored = await restoreMatches();
  log(`Restored ${restored} matches from MongoDB`);
} catch (err) {
  console.warn(`[server] MongoDB not available (${err.message}). Running with in-memory storage only.`);
}

// ── Express ──────────────────────────────────────────────
const app = express();
app.use(cors());
app.use(express.json());

// API routes
initRoutes(app);

// Serve built React app in production
if (process.env.NODE_ENV === "production") {
  const clientBuildPath = path.resolve(__dirname, "../client/dist");
  app.use(express.static(clientBuildPath));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientBuildPath, "index.html"));
  });
}

// ── HTTP + WebSocket ─────────────────────────────────────
const server = http.createServer(app);
initWebSocket(server);

// Wire syncEngine → wsHub broadcast
setBroadcast(broadcastDelta, broadcastSnapshot);

server.listen(PORT, () => {
  log(`Listening on http://localhost:${PORT}`);
});

// ── Start data source ────────────────────────────────────
if (process.env.API_KEY) {
  const { realApiAdapter } = await import("./adapters/index.js");
  realApiAdapter.setRealApiCallbacks(processEvent, processCorrection, initMatch);
  realApiAdapter.subscribe();
  log("Real API adapter started");
} else {
  const { setSimulatorCallbacks, startSimulator } = await import("./adapters/simulator.js");
  setSimulatorCallbacks(processEvent, processCorrection, initMatch);
  const { loadMockFixtures } = await import("./adapters/mockFixtures.js");
  startSimulator();
  loadMockFixtures();
  log("Simulator started");
}

// ── Graceful shutdown ────────────────────────────────────
function shutdown(signal) {
  log(`${signal} received, shutting down…`);
  closeAll();
  server.close(() => {
    mongoose.connection.close().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 5000);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (err) => {
  console.error("[server] unhandledRejection", err);
});
