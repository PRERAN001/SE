import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import { once } from "node:events";
import { initRoutes } from "./routes/index.js";
import { randomUUID } from "node:crypto";

let server;
let baseUrl;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  initRoutes(app);
  server = app.listen(0);
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

describe("match CRUD API", () => {
  it("supports match and event create, read, update, and delete", async () => {
    const matchId = `api-test-${randomUUID()}`;
    const createdResponse = await fetch(`${baseUrl}/matches`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ matchId, sport: "football", teams: ["Falcons", "Wolves"] }),
    });
    expect(createdResponse.status).toBe(201);
    expect((await createdResponse.json()).match.status).toBe("upcoming");

    const invalidResponse = await fetch(`${baseUrl}/matches`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sport: "football", teams: ["Falcons", "Falcons"] }),
    });
    expect(invalidResponse.status).toBe(400);

    const eventResponse = await fetch(`${baseUrl}/matches/${matchId}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "goal", payload: { team: "Falcons" } }),
    });
    expect(eventResponse.status).toBe(201);
    const { event } = await eventResponse.json();

    const statsResponse = await fetch(`${baseUrl}/matches/${matchId}/stats`);
    expect((await statsResponse.json()).score.Falcons).toBe(1);

    const eventUpdateResponse = await fetch(`${baseUrl}/matches/${matchId}/events/${event.eventId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "card", payload: { team: "Wolves", color: "yellow" } }),
    });
    expect(eventUpdateResponse.status).toBe(200);
    const updatedStatsResponse = await fetch(`${baseUrl}/matches/${matchId}/stats`);
    const updatedStats = await updatedStatsResponse.json();
    expect(updatedStats.score.Falcons).toBe(0);
    expect(updatedStats.stats.yellowCards.Wolves).toBe(1);

    const matchUpdateResponse = await fetch(`${baseUrl}/matches/${matchId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "finished" }),
    });
    expect((await matchUpdateResponse.json()).match.status).toBe("finished");

    const eventDeleteResponse = await fetch(`${baseUrl}/matches/${matchId}/events/${event.eventId}`, { method: "DELETE" });
    expect(eventDeleteResponse.status).toBe(204);
    const matchDeleteResponse = await fetch(`${baseUrl}/matches/${matchId}`, { method: "DELETE" });
    expect(matchDeleteResponse.status).toBe(204);
  });
});
