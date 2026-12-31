import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { ActivityDetail } from "@gomate/app/core";
import {
  ACTIVITIES,
  CITY_SZ,
  LOCATIONS,
  SESSION_USER,
  appearanceProfile as profile,
} from "./test-fixtures";

/**
 * Screenshot and layout evidence for task #60 (user themes).
 * Run with `nsh test --target web --filter user-themes-screenshots` to draw
 * real PNGs into the gitignored apps/web/.nsh/web-screenshots directory
 * (390 and 1280 widths).
 */

const ORIGIN = "https://gomate.test";
const SUMMER_TIME = Date.parse("2026-06-01T04:00:00.000Z");
const SHOT_DIR = ".nsh/web-screenshots";

type Req = { method: string; url: string; body?: string | null };
type Net = NonNullable<NonNullable<Parameters<typeof open>[1]>["network"]>;

function guestNetwork(): Net {
  return {
    "GET */v1/auth/get-session": { status: 200, body: null },
    "GET */v1/cities": { status: 200, body: { items: [CITY_SZ] } },
    "GET */v1/tags": { status: 200, body: { items: [] } },
    "GET */v1/locations?*": { status: 200, body: { items: LOCATIONS, next_cursor: null } },
    "GET */v1/activities?*": { status: 200, body: { items: ACTIVITIES, next_cursor: null } },
    [`GET */v1/locations/${LOCATIONS[0]!.id}`]: { status: 200, body: LOCATIONS[0] },
    [`GET */v1/activities/${ACTIVITIES[0]!.id}`]: {
      status: 200,
      body: { ...ACTIVITIES[0], viewer: null } as ActivityDetail,
    },
  } as Net;
}

function signedInNetwork(holder: { current: Record<string, unknown> }): Net {
  return {
    "GET */v1/auth/get-session": { status: 200, body: { user: SESSION_USER } },
    "GET */v1/me": () => ({ status: 200, body: holder.current }),
    "PATCH */v1/me": (request: Req) => {
      const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
      if (typeof body.appearance === "object" && body.appearance !== null) {
        holder.current = profile({ appearance: body.appearance });
      }
      return { status: 200, body: holder.current };
    },
    "GET */v1/cities": { status: 200, body: { items: [CITY_SZ] } },
    "GET */v1/tags": { status: 200, body: { items: [] } },
    "GET */v1/me/unread": {
      status: 200,
      body: { total: 0, direct: 0, activity_group: 0, notices: 0 },
    },
    "GET */v1/conversations?*": { status: 200, body: { items: [], next_cursor: null } },
    "GET */v1/notices?*": {
      status: 200,
      body: { items: [], next_cursor: null, unread_count: 0 },
    },
    "GET */v1/activities?*": { status: 200, body: { items: ACTIVITIES, next_cursor: null } },
    "GET */v1/activities/act-1": {
      status: 200,
      body: { ...ACTIVITIES[0], viewer: null } as ActivityDetail,
    },
    "GET */v1/locations?*": { status: 200, body: { items: LOCATIONS, next_cursor: null } },
  } as Net;
}

type App = Awaited<ReturnType<typeof open>>;
let canCapture = true;

async function capture(app: App, name: string): Promise<void> {
  if (!canCapture) return;
  try {
    await app.wait(300);
    await app.screenshot(`${SHOT_DIR}/${name}`);
  } catch {
    // Headless runs draw nothing and reject screenshot(): keep asserting.
    canCapture = false;
  }
}

function launch(
  start: string,
  width: number,
  network: Net,
  options: { storage?: Record<string, string> } = {},
): Promise<App> {
  return open("./app-test-entry.tsx", {
    platform: "web",
    width,
    height: width >= 900 ? 900 : 844,
    host: { params: { api_base: ORIGIN, start } },
    network,
    clock: { time: SUMMER_TIME },
    colorScheme: "light",
    ...(options.storage === undefined ? {} : { storage: options.storage }),
  });
}

test("user-themes-screenshots: appearance page four light palettes plus warm and forest dark", async () => {
  const states: { theme: string; mode: "light" | "dark"; name: string }[] = [
    { theme: "warm", mode: "light", name: "warm-light" },
    { theme: "forest", mode: "light", name: "forest-light" },
    { theme: "sea", mode: "light", name: "sea-light" },
    { theme: "sakura", mode: "light", name: "sakura-light" },
    { theme: "warm", mode: "dark", name: "warm-dark" },
    { theme: "forest", mode: "dark", name: "forest-dark" },
  ];
  for (const width of [390, 1280]) {
    for (const state of states) {
      const holder = {
        current: profile({
          appearance: {
            theme: state.theme,
            mode: state.mode,
            festive_decorations: true,
          },
        }),
      };
      const app = await launch("/me/appearance", width, signedInNetwork(holder));
      await app.waitFor("id:appearance-page");
      await app.waitFor("id:appearance-theme-warm");
      expect(app.shows(`id:appearance-theme-${state.theme}`)).toBe(true);
      expect(app.shows(`id:appearance-mode-${state.mode}`)).toBe(true);
      await capture(app, `10-appearance-${state.name}-${width}.png`);
    }
  }
}, 300_000);

test("user-themes-screenshots: signed-in discover and me across chosen palettes", async () => {
  const states: { theme: string; mode: "light" | "dark"; name: string }[] = [
    { theme: "warm", mode: "light", name: "warm-light" },
    { theme: "forest", mode: "dark", name: "forest-dark" },
    { theme: "sakura", mode: "light", name: "sakura-light" },
  ];
  for (const width of [390, 1280]) {
    for (const state of states) {
      const holder = {
        current: profile({
          appearance: {
            theme: state.theme,
            mode: state.mode,
            festive_decorations: true,
          },
        }),
      };
      const app = await launch("/discover", width, signedInNetwork(holder));
      await app.waitFor("id:app-shell");
      await app.waitFor("id:activity-card-act-1");
      await capture(app, `11-discover-${state.name}-${width}.png`);
      await app.press("id:nav-me");
      await app.waitFor("id:me-account-card");
      await capture(app, `12-me-${state.name}-${width}.png`);
    }
  }
}, 300_000);

test("user-themes-screenshots: guest home across palettes and schemes", async () => {
  const states: { theme: string; mode: "light" | "dark"; name: string }[] = [
    { theme: "warm", mode: "light", name: "warm-light" },
    { theme: "warm", mode: "dark", name: "warm-dark" },
    { theme: "forest", mode: "dark", name: "forest-dark" },
    { theme: "sakura", mode: "light", name: "sakura-light" },
  ];
  for (const width of [390, 1280]) {
    for (const state of states) {
      const app = await launch("/", width, guestNetwork(), {
        storage: {
          "gm:appearance": JSON.stringify({
            theme: state.theme,
            mode: state.mode,
            festive_decorations: true,
          }),
        },
      });
      await app.waitFor(width < 900 ? "id:guest-login" : "id:guest-home");
      await app.waitFor(width < 900 ? "id:activity-card-act-1" : "id:guest-activity-act-1");
      await capture(app, `13-guest-${state.name}-${width}.png`);
    }
  }
}, 300_000);
