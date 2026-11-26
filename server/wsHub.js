// server/wsHub.js — WebSocket hub + SSE fallback
import { WebSocketServer } from "ws";
import { getSnapshot, getEventsSince } from "./syncEngine.js";

let wss;

// matchId → Set<ws>
const rooms = new Map();
// matchId → Set<res>  (SSE connections)
const sseRooms = new Map();

// ── Batching ──────────────────────────────────────────────
// matchId → { timer, messages[] }
const batchQueues = new Map();
const BATCH_WINDOW_MS = 50;

function flushBatch(matchId) {
  const q = batchQueues.get(matchId);
  if (!q || q.messages.length === 0) return;
  const payload = JSON.stringify(
    q.messages.length === 1
      ? q.messages[0]
      : { type: "batch", items: q.messages, serverTimestamp: Date.now() }
  );
  q.messages = [];

  const clients = rooms.get(matchId);
  if (clients) {
    for (const ws of clients) {
      if (ws.readyState === ws.OPEN) ws.send(payload);
    }
  }

  // SSE
  const sseClients = sseRooms.get(matchId);
  if (sseClients) {
    for (const res of sseClients) {
      res.write(`data: ${payload}\n\n`);
    }
  }
}

function enqueue(matchId, msg) {
  if (!batchQueues.has(matchId)) {
    batchQueues.set(matchId, { timer: null, messages: [] });
  }
  const q = batchQueues.get(matchId);
  q.messages.push(msg);
  if (!q.timer) {
    q.timer = setTimeout(() => {
      flushBatch(matchId);
      q.timer = null;
    }, BATCH_WINDOW_MS);
  }
}

// ── Broadcast helpers (called by syncEngine via callbacks) ─
export function broadcastDelta(matchId, delta) {
  enqueue(matchId, delta);
}

export function broadcastSnapshot(matchId, snapshot) {
  // Snapshots bypass batching
  const payload = JSON.stringify(snapshot);
  const clients = rooms.get(matchId);
  if (clients) {
    for (const ws of clients) {
      if (ws.readyState === ws.OPEN) ws.send(payload);
    }
  }
  const sseClients = sseRooms.get(matchId);
  if (sseClients) {
    for (const res of sseClients) {
      res.write(`data: ${payload}\n\n`);
    }
  }
}

// ── WebSocket server ──────────────────────────────────────
export function initWebSocket(httpServer) {
  wss = new WebSocketServer({
    server: httpServer,
    path: "/ws",
    perMessageDeflate: true,
  });

  wss.on("connection", (ws) => {
    ws.isAlive = true;
    ws.subscribedMatch = null;

    ws.on("pong", () => { ws.isAlive = true; });

    ws.on("message", (raw) => {
      try {
        const data = JSON.parse(raw);
        handleClientMessage(ws, data);
      } catch (e) {
        console.error("[ws] parse error", e.message);
      }
    });

    ws.on("close", () => {
      removeFromRoom(ws);
    });

    ws.on("error", (err) => {
      console.error("[ws] error", err.message);
      removeFromRoom(ws);
    });
  });

  // 15-second heartbeat
  const hb = setInterval(() => {
    if (!wss) return;
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 15_000);

  wss.on("close", () => clearInterval(hb));
}

function addToRoom(matchId, ws) {
  removeFromRoom(ws);
  if (!rooms.has(matchId)) rooms.set(matchId, new Set());
  rooms.get(matchId).add(ws);
  ws.subscribedMatch = matchId;
}

function removeFromRoom(ws) {
  if (ws.subscribedMatch && rooms.has(ws.subscribedMatch)) {
    rooms.get(ws.subscribedMatch).delete(ws);
  }
  ws.subscribedMatch = null;
}

function handleClientMessage(ws, data) {
  switch (data.type) {
    case "init": {
      const { matchId, lastSeq = 0 } = data;
      if (!matchId) return;

      addToRoom(matchId, ws);

      const snap = getSnapshot(matchId);
      if (!snap) {
        ws.send(JSON.stringify({ type: "status", status: "no_match", matchId }));
        return;
      }

      const missed = getEventsSince(matchId, lastSeq);
      if (missed === null) {
        // Gap too large → full snapshot
        ws.send(JSON.stringify({
          type: "snapshot",
          matchId,
          snapshot: snap.state,
          events: snap.events,
          latestSeq: snap.latestSeq,
          serverTimestamp: Date.now(),
        }));
      } else {
        // Send snapshot + missed delta events
        ws.send(JSON.stringify({
          type: "snapshot",
          matchId,
          snapshot: snap.state,
          events: missed,
          latestSeq: snap.latestSeq,
          serverTimestamp: Date.now(),
        }));
      }
      break;
    }

    case "pong":
      ws.isAlive = true;
      break;

    default:
      break;
  }
}

// ── SSE handler (Express route) ───────────────────────────
export function sseHandler(req, res) {
  const { matchId } = req.params;
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write(`data: ${JSON.stringify({ type: "connected", matchId })}\n\n`);

  if (!sseRooms.has(matchId)) sseRooms.set(matchId, new Set());
  sseRooms.get(matchId).add(res);

  // Send current snapshot immediately
  const snap = getSnapshot(matchId);
  if (snap) {
    res.write(`data: ${JSON.stringify({ type: "snapshot", matchId, snapshot: snap.state, latestSeq: snap.latestSeq, serverTimestamp: Date.now() })}\n\n`);
  }

  req.on("close", () => {
    sseRooms.get(matchId)?.delete(res);
  });
}

export function closeAll() {
  if (wss) wss.close();
  for (const q of batchQueues.values()) {
    if (q.timer) clearTimeout(q.timer);
  }
}
