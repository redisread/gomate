import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";

const ORIGIN = "https://gomate.test";
const OFF_CAMPAIGN = Date.parse("2026-06-01T04:00:00.000Z");

type Net = NonNullable<NonNullable<Parameters<typeof open>[1]>["network"]>;

function guestNetwork(): Net {
  return {
    "GET */v1/auth/get-session": { status: 200, body: null },
    "GET */v1/cities": { status: 200, body: { items: [{ id: "city-sz", name: "深圳" }] } },
    "GET */v1/tags": { status: 200, body: { items: [] } },
    "GET */v1/locations?*": { status: 200, body: { items: [], next_cursor: null } },
    "GET */v1/activities?*": { status: 200, body: { items: [], next_cursor: null } },
  } as Net;
}

test("campaign boundary timer settles with an advancing wall clock", async () => {
  const app = await open("./app-test-entry.tsx", {
    platform: "web",
    width: 1000,
    height: 844,
    host: {
      params: { api_base: ORIGIN, start: "/", advance: 200, base: OFF_CAMPAIGN },
    },
    network: guestNetwork(),
    clock: { time: OFF_CAMPAIGN },
    reducedMotion: true,
  });
  await app.waitFor("id:guest-home");
  const launched = app.workCounts();
  // Baseline re-ran the effect on every timer tick while the clock advanced
  // (~6k ops, ~1.2k mount items through the 200-tick cap); a single launch is
  // well under 1k ops and does not keep working as the clock advances.
  expect(launched.ops).toBeLessThan(1500);
  await app.clock!.runFor(1000);
  const after = app.workCounts();
  expect(after.ops - launched.ops).toBe(0);
  expect(after.commits - launched.commits).toBe(0);
});
