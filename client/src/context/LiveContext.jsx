// client/src/context/LiveContext.jsx
import React, { createContext, useReducer, useEffect, useCallback, useRef } from "react";
import useLiveSocket from "../hooks/useLiveSocket.js";
import { apiRequest } from "../utils/api.js";

const LiveContext = createContext();

// Initial state
const initialState = {
  matches: [],          // list of matches from /api/matches
  currentMatchId: null, // selected match
  snapshot: null,       // latest full state for selected match
  status: "disconnected", // connection status for UI badge
  latency: null,        // ms
  lastSeq: 0,           // last seq received for reconnection
  filter: "all",       // event feed filter
  paused: false,        // pause live updates
  events: [],
  loadingMatches: true,
  error: null,
};

function reducer(state, action) {
  switch (action.type) {
    case "SET_MATCHES": {
      const currentMatchExists = action.payload.some((match) => match.matchId === state.currentMatchId);
      const currentMatchId = currentMatchExists ? state.currentMatchId : action.payload[0]?.matchId || null;
      const changedMatch = currentMatchId !== state.currentMatchId;
      return {
        ...state,
        matches: action.payload,
        currentMatchId,
        loadingMatches: false,
        paused: changedMatch ? false : state.paused,
        latency: changedMatch ? null : state.latency,
        snapshot: changedMatch ? null : state.snapshot,
        lastSeq: changedMatch ? 0 : state.lastSeq,
        events: changedMatch ? [] : state.events,
      };
    }
    case "SELECT_MATCH":
      if (state.currentMatchId === action.payload) return state;
      return {
        ...state,
        currentMatchId: action.payload,
        paused: false,
        latency: null,
        snapshot: null,
        lastSeq: 0,
        events: [],
        error: null,
      };
    case "SET_SNAPSHOT":
      if (state.paused || action.payload.matchId !== state.currentMatchId) return state;
      return {
        ...state,
        snapshot: action.payload.snapshot,
        lastSeq: action.payload.lastSeq ?? 0,
        status: "live",
        matches: updateMatchSummary(state.matches, action.payload.matchId || state.currentMatchId, action.payload.snapshot),
        events: action.payload.replaceEvents
          ? mergeEvents([], action.payload.events)
          : mergeEvents(state.events, action.payload.events || []),
      };
    case "APPLY_DELTA":
      if (state.paused || action.payload.seq <= state.lastSeq) return state; // ignore while paused
      if (action.payload.matchId && action.payload.matchId !== state.currentMatchId) return state;
      const { matchState, ...delta } = action.payload;
      const event = { ...delta, type: delta.eventType };
      const newSnapshot = matchState || {
        ...state.snapshot,
        ...action.payload.payload,
      };
      return {
        ...state,
        snapshot: newSnapshot,
        lastSeq: action.payload.seq,
        matches: updateMatchSummary(
          state.matches,
          action.payload.matchId || state.currentMatchId,
          newSnapshot,
        ),
        events: mergeEvents(state.events, [event]),
      };
    case "SET_STATUS":
      return { ...state, status: action.payload };
    case "SET_LATENCY":
      return { ...state, latency: action.payload };
    case "SET_FILTER":
      return { ...state, filter: action.payload };
    case "SET_LOADING_MATCHES":
      return { ...state, loadingMatches: action.payload };
    case "SET_ERROR":
      return { ...state, error: action.payload };
    case "TOGGLE_PAUSE":
      return { ...state, paused: !state.paused };
    default:
      return state;
  }
}

function updateMatchSummary(matches, matchId, snapshot) {
  if (!matchId || !snapshot) return matches;
  return matches.map((match) => match.matchId === matchId
    ? {
        ...match,
        score: snapshot.score || match.score,
        clock: snapshot.clock || match.clock,
        period: snapshot.period || match.period,
        status: snapshot.status || match.status,
        teams: snapshot.teams || match.teams,
        sport: snapshot.sport || match.sport,
      }
    : match
  );
}

function mergeEvents(existing, incoming) {
  const eventsById = new Map((existing || []).map((event) => [event.eventId, event]));
  for (const event of incoming) {
    if (event.eventId) eventsById.set(event.eventId, event);
  }
  return [...eventsById.values()].sort((a, b) => (b.seq || 0) - (a.seq || 0));
}

export function LiveProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  const requestId = useRef(0);
  const refreshMatches = useCallback(async (background = false) => {
    const id = ++requestId.current;
    if (!background) dispatch({ type: "SET_LOADING_MATCHES", payload: true });
    try {
      const matches = await apiRequest("/api/matches");
      if (id !== requestId.current) return matches;
      dispatch({ type: "SET_MATCHES", payload: matches });
      return matches;
    } catch (error) {
      if (id !== requestId.current) return;
      dispatch({ type: "SET_LOADING_MATCHES", payload: false });
      dispatch({ type: "SET_ERROR", payload: error.message });
      throw error;
    }
  }, []);

  useEffect(() => {
    const refresh = (background) => refreshMatches(background).catch((error) => console.error("Failed to load matches", error));
    refresh(false);
    const timer = setInterval(() => refresh(true), 15000);
    return () => clearInterval(timer);
  }, [refreshMatches]);

  // Hook that handles the WebSocket connection
  useLiveSocket(state, dispatch);

  return <LiveContext.Provider value={{ state, dispatch, refreshMatches }}>{children}</LiveContext.Provider>;
}

export default LiveContext;
