import React, { useContext } from "react";
import { LiveProvider } from "./context/LiveContext.jsx";
import LiveContext from "./context/LiveContext.jsx";
import MatchList from "./components/MatchList.jsx";
import Scoreboard from "./components/Scoreboard.jsx";
import MatchAnalytics from "./components/MatchAnalytics.jsx";
import StatsTable from "./components/StatsTable.jsx";
import EventFeed from "./components/EventFeed.jsx";
import SyncBadge from "./components/SyncBadge.jsx";
import Footer from "./components/Footer.jsx";

function Dashboard() {
  const { state, dispatch } = useContext(LiveContext);

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Sports Analytics Live home">
          <span className="brand-mark">S</span>
          <span>SIDELINE<span className="brand-accent"> / LIVE</span></span>
        </a>
        <div className="topbar-meta">
          <span className="topbar-caption">SPORTS INTELLIGENCE PLATFORM</span>
          <SyncBadge />
        </div>
      </header>

      <main className="dashboard">
        <section className="page-heading">
          <div>
            <p className="eyebrow">MATCH CENTER</p>
            <h1>Live match analysis</h1>
            <p className="page-description">
              Explore scoring trends and compare team performance from each recorded play.
            </p>
          </div>

        </section>

        {state.error && (
          <div className="global-error" role="alert">
            <span>{state.error}</span>
            <button type="button" className="text-button" onClick={() => dispatch({ type: "SET_ERROR", payload: null })}>
              Dismiss
            </button>
          </div>
        )}

        <div className="dashboard-grid">
          <aside className="match-rail">
            <MatchList />
          </aside>
          <section className="match-workspace" aria-label="Selected match dashboard">
            <Scoreboard />
            <MatchAnalytics key={state.currentMatchId} />
            <div className="detail-grid">
              <StatsTable />
              <EventFeed key={state.currentMatchId} />
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <LiveProvider>
      <Dashboard />
    </LiveProvider>
  );
}
