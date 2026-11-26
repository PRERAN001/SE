import React, { useContext } from "react";
import LiveContext from "../context/LiveContext.jsx";
import { formatLatency } from "../utils/formatters.js";

export default function Footer() {
  const { state } = useContext(LiveContext);
  return (
    <footer className="app-footer">
      <span>SIDELINE / LIVE <span className="footer-muted">· Match operations</span></span>
      <span>Connection <strong>{state.status}</strong><i /> Latency <strong>{formatLatency(state.latency)}</strong></span>
    </footer>
  );
}
