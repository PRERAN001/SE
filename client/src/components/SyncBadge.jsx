import React, { useContext } from "react";
import LiveContext from "../context/LiveContext.jsx";

export default function SyncBadge() {
  const { state } = useContext(LiveContext);
  const status = state.status || "disconnected";
  return (
    <span className={`sync-badge sync-${status}`}>
      <span className="status-dot" />
      {status === "live" ? "Connected" : status}
    </span>
  );
}
