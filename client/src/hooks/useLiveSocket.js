import { useEffect, useRef } from "react";

export default function useLiveSocket(state, dispatch) {
  const socketRef = useRef(null);
  const backoffRef = useRef(1000);
  const timeoutRef = useRef(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    let active = true;

    const connect = () => {
      if (!active) return;
      const ws = new WebSocket(`${window.location.protocol.replace("http", "ws")}//${window.location.host}/ws`);
      socketRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        backoffRef.current = 1000;
        dispatch({ type: "SET_STATUS", payload: "live" });
        const latestState = stateRef.current;
        if (latestState.currentMatchId) {
          ws.send(JSON.stringify({
            type: "init",
            matchId: latestState.currentMatchId,
            lastSeq: latestState.lastSeq || 0,
          }));
        }
      };

      ws.onmessage = (message) => {
        if (!active) return;
        try {
          const data = JSON.parse(message.data);
          if (data.serverTimestamp) {
            const timestamp = new Date(data.serverTimestamp).getTime();
            if (Number.isFinite(timestamp)) {
              dispatch({ type: "SET_LATENCY", payload: Math.max(0, Date.now() - timestamp) });
            }
          }

          switch (data.type) {
            case "snapshot":
            case "correction":
              dispatch({
                type: "SET_SNAPSHOT",
                payload: {
                  matchId: data.matchId,
                  snapshot: data.snapshot,
                  lastSeq: data.latestSeq ?? data.snapshot?.seq ?? 0,
                  events: data.snapshot?.events || data.events || [],
                  replaceEvents: true,
                },
              });
              break;
            case "delta":
              dispatch({ type: "APPLY_DELTA", payload: data });
              break;
            case "batch":
              if (Array.isArray(data.items)) {
                data.items.forEach((item) => {
                  if (item.type === "delta") dispatch({ type: "APPLY_DELTA", payload: item });
                });
              }
              break;
            case "status":
              dispatch({ type: "SET_STATUS", payload: data.status });
              break;
            default:
              break;
          }
        } catch (error) {
          console.error("WebSocket message error", error);
        }
      };

      ws.onclose = () => {
        if (!active) return;
        dispatch({ type: "SET_STATUS", payload: "reconnecting" });
        const delay = backoffRef.current;
        backoffRef.current = Math.min(backoffRef.current * 2, 30000);
        timeoutRef.current = setTimeout(connect, delay);
      };

      ws.onerror = (error) => {
        console.error("WebSocket error", error);
        ws.close();
      };
    };

    if (!state.currentMatchId) {
      dispatch({ type: "SET_STATUS", payload: "disconnected" });
      return () => { active = false; };
    }

    connect();
    return () => {
      active = false;
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      if (socketRef.current) {
        const socket = socketRef.current;
        socketRef.current = null;
        socket.close();
      }
    };
  }, [state.currentMatchId, dispatch]);

  useEffect(() => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN && state.currentMatchId && !state.paused) {
      socket.send(JSON.stringify({
        type: "init",
        matchId: state.currentMatchId,
        lastSeq: state.lastSeq || 0,
      }));
    }
  }, [state.currentMatchId, state.paused]);
}
