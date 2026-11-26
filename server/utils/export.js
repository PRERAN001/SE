// server/utils/export.js — CSV / JSON export
import { getSnapshot } from "../syncEngine.js";

export function exportMatchData(matchId, format) {
  const snap = getSnapshot(matchId);
  if (!snap) return format === "csv" ? "No data" : JSON.stringify({ error: "No data" });

  const events = snap.events || [];

  if (format === "csv") {
    const header = "seq,eventId,type,team,timestamp,source,payload";
    const rows = events.map((e) => {
      const team = e.payload?.team || "";
      const ts = e.timestamp || "";
      const src = e.source || "";
      const pl = JSON.stringify(e.payload || {}).replace(/"/g, '""');
      return `${e.seq},"${e.eventId}","${e.type}","${team}","${ts}","${src}","${pl}"`;
    });
    return [header, ...rows].join("\n");
  }

  return JSON.stringify({ match: snap.state, events }, null, 2);
}
