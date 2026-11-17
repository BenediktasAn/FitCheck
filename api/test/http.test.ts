import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { signToken } from "../src/middleware/auth.js";
import { settingsSchema } from "../src/modules/settings/routes.js";

const app = createApp();

describe("HTTP layer", () => {
  it("rejects protected routes without a token", async () => {
    const res = await request(app).get("/api/dashboard");
    expect(res.status).toBe(401);
  });

  it("rejects invalid tokens", async () => {
    const res = await request(app).get("/api/moods").set("authorization", "Bearer nope");
    expect(res.status).toBe(401);
  });

  it("validates registration input before touching the database", async () => {
    const res = await request(app).post("/api/auth/register").send({ email: "bad", password: "short", displayName: "" });
    expect(res.status).toBe(400);
    expect(res.body.details.length).toBeGreaterThan(0);
  });

  it("validates mood scores", async () => {
    const token = signToken("00000000-0000-0000-0000-000000000000");
    const res = await request(app).post("/api/moods").set("authorization", `Bearer ${token}`).send({ score: 9 });
    expect(res.status).toBe(400);
  });

  it("validates sensor batches", async () => {
    const token = signToken("00000000-0000-0000-0000-000000000000");
    const res = await request(app)
      .post("/api/sensor/events")
      .set("authorization", `Bearer ${token}`)
      .send({ events: [{ kind: "TELEPORT", occurredAt: "now" }] });
    expect(res.status).toBe(400);
  });

  it("rejects malformed JSON", async () => {
    const res = await request(app).post("/api/auth/login").set("content-type", "application/json").send("{oops");
    expect(res.status).toBe(400);
  });

  it("returns 404 for unknown routes", async () => {
    const res = await request(app).get("/nope");
    expect(res.status).toBe(404);
  });
});

describe("settings validation", () => {
  it("accepts sane values", () => {
    expect(settingsSchema.safeParse({ workMinutes: 50, slouchThresholdCm: 40, presenceMaxCm: 100 }).success).toBe(true);
  });
  it("rejects a slouch duration that would break the 10 second alert target", () => {
    expect(settingsSchema.safeParse({ slouchDurationSec: 30 }).success).toBe(false);
  });
  it("rejects a threshold beyond the presence range", () => {
    expect(settingsSchema.safeParse({ slouchThresholdCm: 80, presenceMaxCm: 70 }).success).toBe(false);
  });
});
