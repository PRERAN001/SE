import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import LiveContext from "../context/LiveContext.jsx";
import { apiRequest } from "../utils/api.js";
import EventFeed from "./EventFeed.jsx";

vi.mock("../utils/api.js", () => ({ apiRequest: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it.each(["football", "cricket"])("records and edits a named player for the selected %s team", async sport => {
  const view = events => <LiveContext.Provider value={{state: {
    currentMatchId: "demo", filter: "all", events, snapshot: {sport, teams: ["East", "West"]}
  }}}><EventFeed /></LiveContext.Provider>;
  const { rerender } = render(view([]));
  fireEvent.click(screen.getByRole("button", {name: "+ Record"}));
  fireEvent.click(screen.getByRole("radio", {name: "West"}));
  fireEvent.change(screen.getByLabelText(/Player name for West/), {target: {value: "  Sam Lee  "}});
  fireEvent.click(screen.getByRole("button", {name: "Record event"}));
  await waitFor(() => expect(screen.queryByText("Record an event")).toBeNull());
  const saved = JSON.parse(apiRequest.mock.calls[0][1].body);
  expect(saved.payload).toMatchObject({team: "West", player: "Sam Lee"});
  rerender(view([{...saved, eventId: "play", seq: 1}]));
  expect(screen.getByText(/West.*Sam Lee/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", {name: "Edit"}));
  const field = screen.getByLabelText(/Player name for West/);
  expect(field.value).toBe("Sam Lee");
  fireEvent.change(field, {target: {value: "Alex Lee"}});
  fireEvent.click(screen.getByRole("button", {name: "Update event"}));
  await waitFor(() => expect(screen.queryByText("Edit event")).toBeNull());
  expect(JSON.parse(apiRequest.mock.calls[1][1].body).payload.player).toBe("Alex Lee");
});
