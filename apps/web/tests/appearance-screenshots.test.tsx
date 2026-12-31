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
 * Screenshot and layout evidence for task #58 (Christmas appearance).
 * Runs assertions headlessly and, with `nsh test --target web --filter
 * christmas-screenshots`, draws real PNGs into the gitignored
 * apps/web/.nsh/web-screenshots directory (390 and 1280 widths).
 */

const ORIGIN = "https://gomate.test";
const FESTIVE_TIME = Date.parse("2026-12-25T04:00:00.000Z"); // Beijing 12:00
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
  options: { now?: number; storage?: Record<string, string> } = {},
): Promise<App> {
  return open("./app-test-entry.tsx", {
    platform: "web",
    width,
    height: width >= 900 ? 900 : 844,
    host: {
      params: {
        api_base: ORIGIN,
        start,
        ...(options.now === undefined ? {} : { now: options.now }),
      },
    },
    network,
    ...(options.storage === undefined ? {} : { storage: options.storage }),
  });
}

test("christmas-screenshots: guest home at 390 and 1280, plus decorations off", async () => {
  for (const width of [390, 1280]) {
    const app = await launch("/", width, guestNetwork(), { now: FESTIVE_TIME });
    await app.waitFor(width < 900 ? "id:guest-login" : "id:guest-home");
    await app.waitFor(width < 900 ? "id:activity-card-act-1" : "id:guest-activity-act-1");
    await app.waitFor("id:appearance-snow");
    expect(app.shows("id:festive-tree")).toBe(true);
    if (width < 900) {
      expect(app.shows("id:festive-snow-cap-topbar-narrow")).toBe(true);
      expect(app.shows("id:festive-snow-drift-bottom-nav")).toBe(true);
      expect(app.shows("id:guest-login")).toBe(true);
    } else {
      expect(app.shows("id:festive-santa")).toBe(true);
      expect(app.shows("id:festive-hat-logo")).toBe(true);
      expect(app.shows("id:festive-snow-cap-topbar-wide")).toBe(true);
      expect(app.shows("id:festive-snow-cap-draw")).toBe(true);
      expect(app.shows("id:festive-snow-cap-tree-0")).toBe(true);
      expect(app.shows("id:festive-snow-cap-hat")).toBe(true);
      expect(app.shows("id:festive-snow-cap-brand")).toBe(true);
      expect(app.shows("id:festive-snow-cap-hero")).toBe(true);
      expect(app.shows("id:festive-snow-cap-city")).toBe(true);
      expect(app.shows("id:festive-snow-cap-deck")).toBe(true);
      expect(app.shows("id:festive-snow-cap-places")).toBe(true);
      expect(app.shows("id:festive-snow-cap-join")).toBe(true);
      expect(app.shows("id:festive-snow-drift-guest")).toBe(true);
      expect(app.shows("id:festive-snow-drift-tree")).toBe(true);
      expect(app.shows("id:festive-snow-cap-santa-line")).toBe(true);
      expect(app.shows("id:festive-snow-drift-santa")).toBe(true);
      expect(app.shows("id:festive-snow-cap-hat-tip")).toBe(true);
    }
    await capture(app, `01-christmas-guest-${width}.png`);
  }

  for (const width of [900, 1280]) {
    const off = await launch("/", width, guestNetwork(), { now: FESTIVE_TIME });
    await off.waitFor(width < 900 ? "id:guest-login" : "id:guest-home");
    await off.waitFor("id:guest-festive-toggle");
    await off.press("id:guest-festive-toggle");
    await off.waitUntil(() => !off.shows("id:appearance-snow"));
    expect(off.shows("id:festive-tree")).toBe(false);
    expect(off.shows("id:festive-snow-cap-topbar-wide")).toBe(false);
    expect(off.shows("id:festive-snow-cap-topbar-narrow")).toBe(false);
    expect(off.shows("id:festive-snow-cap-draw")).toBe(false);
    expect(off.shows("id:festive-snow-cap-tree-0")).toBe(false);
    expect(off.shows("id:festive-snow-cap-hat")).toBe(false);
    expect(off.shows("id:festive-snow-cap-brand")).toBe(false);
    expect(off.shows("id:festive-snow-cap-hero")).toBe(false);
    expect(off.shows("id:festive-snow-cap-city")).toBe(false);
    expect(off.shows("id:festive-snow-cap-deck")).toBe(false);
    expect(off.shows("id:festive-snow-cap-places")).toBe(false);
    expect(off.shows("id:festive-snow-cap-join")).toBe(false);
    expect(off.shows("id:festive-snow-drift-guest")).toBe(false);
    expect(off.texts()).toContain("开启节日装饰");
    await capture(off, `05-christmas-off-guest-${width}.png`);
  }
}, 180_000);

test("christmas-screenshots: signed-in discover, messages, me and appearance page at 390 and 1280", async () => {
  for (const width of [390, 1280]) {
    const holder = { current: profile() };
    const app = await launch("/discover", width, signedInNetwork(holder), {
      now: FESTIVE_TIME,
    });
    await app.waitFor("id:app-shell");
    await app.waitFor("id:activity-card-act-1");
    await app.waitFor("id:appearance-snow");
    expect(app.shows("id:festive-tree")).toBe(true);
    expect(app.shows("id:festive-snow-cap-topbar-wide")).toBe(width >= 900);
    expect(app.shows("id:festive-snow-cap-topbar-narrow")).toBe(width < 900);
    expect(app.shows("id:festive-snow-cap-discover-list")).toBe(width >= 900);
    expect(app.shows("id:festive-snow-cap-discover-detail")).toBe(width >= 900);
    expect(app.shows("id:festive-snow-cap-page-narrow")).toBe(width < 900);
    expect(app.shows("id:festive-snow-drift-bottom-nav")).toBe(width < 900);
    await capture(app, `02-christmas-discover-${width}.png`);

    await app.press("id:nav-messages");
    await app.waitFor(width >= 900 ? "id:messages-list-pane" : "id:messages-scroll");
    expect(app.shows("id:festive-snow-cap-messages-list")).toBe(width >= 900);
    expect(app.shows("id:festive-snow-cap-messages-detail")).toBe(width >= 900);
    await capture(app, `08-christmas-messages-${width}.png`);

    await app.press("id:nav-me");
    await app.waitFor("id:me-account-card");
    await app.waitFor("id:festive-hat-avatar");
    expect(app.shows("id:festive-snow-cap-me-header")).toBe(true);
    await capture(app, `03-christmas-me-${width}.png`);

    await app.press("id:me-settings-row");
    await app.waitFor("id:appearance-page");
    expect(app.texts()).toContain("当前：圣诞节限定 · 至 12-25 23:59");
    expect(app.shows("id:festive-snow-cap-appearance")).toBe(true);
    expect(app.shows("id:festive-snow-drift-appearance")).toBe(true);
    await capture(app, `04-christmas-appearance-${width}.png`);
  }

  for (const width of [390, 1280]) {
    const guest = await launch("/", width, guestNetwork(), { now: FESTIVE_TIME });
    await guest.waitFor(width < 900 ? "id:guest-login" : "id:guest-home");
    await guest.press("id:guest-login");
    await guest.waitFor("id:login-page");
    expect(guest.shows("id:festive-snow-cap-login")).toBe(true);
    await capture(guest, `09-christmas-login-${width}.png`);
  }

  for (const width of [390, 1280]) {
    const holder = { current: profile() };
    const off = await launch("/me/appearance", width, signedInNetwork(holder), {
      now: FESTIVE_TIME,
    });
    await off.waitFor("id:appearance-page");
    await off.waitFor("id:appearance-snow");
    await off.press("id:appearance-festive-toggle");
    await off.waitUntil(() => !off.shows("id:appearance-snow"));
    expect(off.texts()).toContain("已关闭");
    expect(off.shows("id:festive-snow-cap-appearance")).toBe(false);
    expect(off.shows("id:festive-snow-cap-topbar-wide")).toBe(false);
    expect(off.shows("id:festive-snow-cap-topbar-narrow")).toBe(false);
    expect(off.shows("id:festive-snow-cap-page-main")).toBe(false);
    expect(off.shows("id:festive-snow-cap-page-narrow")).toBe(false);
    expect(off.shows("id:festive-snow-drift-bottom-nav")).toBe(false);
    await capture(off, `06-christmas-off-appearance-${width}.png`);

    await off.press("id:nav-discover");
    await off.waitFor("id:app-shell");
    expect(off.shows("id:festive-snow-cap-discover-list")).toBe(false);
    expect(off.shows("id:festive-snow-cap-discover-detail")).toBe(false);
    await capture(off, `10-christmas-off-discover-${width}.png`);
  }
}, 300_000);
