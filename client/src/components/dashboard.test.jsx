import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LiveContext from "../context/LiveContext.jsx";
import MatchList from "./MatchList.jsx";
import StatsTable from "./StatsTable.jsx";

function renderWithContext(component, overrides = {}) {
  const value = {
    state: {
      matches: [],
      currentMatchId: null,
      loadingMatches: false,
      snapshot: null,
      ...overrides,
    },
    dispatch: vi.fn(),
    refreshMatches: vi.fn(),
  };
  return render(<LiveContext.Provider value={value}>{component}</LiveContext.Provider>);
}

describe("dashboard components", () => {
  it("renders nested per-team statistics as numeric values", () => {
    renderWithContext(
      <StatsTable />,
      {
        snapshot: {
          teams: ["Falcons", "Wolves"],
          stats: {
            shots: { Falcons: 6, Wolves: 3 },
            possession: { Falcons: 55, Wolves: 45 },
          },
        },
      },
    );

    expect(screen.getByText("Match statistics")).toBeTruthy();
    expect(screen.getByText("Shots")).toBeTruthy();
    expect(screen.getByText("55%")).toBeTruthy();
    expect(screen.getByText("45%")).toBeTruthy();
  });

  it("opens the create-match form from the fixture list", () => {
    renderWithContext(<MatchList />);
    fireEvent.click(screen.getByRole("button", { name: /new/i }));

    expect(screen.getByText("Create a match")).toBeTruthy();
    expect(screen.getByLabelText("Home team")).toBeTruthy();
    expect(screen.getByLabelText("Away team")).toBeTruthy();
  });
});
