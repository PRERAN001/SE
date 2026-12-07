import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MatchAnalytics from "./MatchAnalytics.jsx";
import LiveContext from "../context/LiveContext.jsx";
import { analyzeMatch } from "../utils/analytics.js";

const teams = ["East", "West"];
const play = (seq, type, payload) => ({ seq, type, payload });

describe("match analytics", () => {
  it("updates the comparison and score graph when a goal is corrected", () => {
    const goal = play(2, "goal", { team: "East" });
    const shot = play(1, "shot", { team: "West", onTarget: false });
    const view = events => <LiveContext.Provider value={{state: {snapshot: {teams, sport: "football"}, events}}}><MatchAnalytics /></LiveContext.Provider>;
    const { rerender } = render(view([goal, shot]));
    fireEvent.click(screen.getByRole("button", {name: "Score history"}));
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("East 1, West 0");
    fireEvent.click(screen.getByRole("button", {name: "Team comparison"}));
    fireEvent.change(screen.getByRole("combobox"), {target: {value: "1"}});
    expect(screen.getByText("1 goals / 1 shots")).toBeTruthy();
    rerender(view([shot]));
    fireEvent.click(screen.getByRole("button", {name: "Score history"}));
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("East 0, West 0");
    fireEvent.click(screen.getByRole("button", {name: "Team comparison"}));
    expect(screen.getByText("0 goals / 0 shots")).toBeTruthy();
  });

  it("attributes deliveries to the batting innings and counts scoreless wickets", () => {
    const data = analyzeMatch(teams, "cricket", [
      play(1,"run",{runs:4}), play(2,"wicket",{}),
      play(3,"period_change",{innings:2}), play(4,"run",{runs:6}),
    ]);
    expect(data.points.at(-1).score).toEqual([4,6]);
    expect(data.metrics.map(m=>m.values)).toEqual([[2,6],[50,0],[50,100]]);
  });

  it("plots provider revisions without inventing shot observations", () => {
    const data = analyzeMatch(teams, "football", [2,1].map((n,i) => ({
      ...play(i+1,"score_update",{score:{East:n,West:0}}),source:"realApi"
    })));
    expect(data.points.map(p=>p.score[0])).toEqual([2,1]);
    expect(data.metrics[0].values).toEqual([null,null]);
  });
});
