import "./trpc-fixture";
import { test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { ActivityDetail } from "@gomate/app/core";
import { ACTIVITIES, CITY_SZ, LOCATIONS, SESSION_USER, appearanceProfile } from "./test-fixtures";

/**
 * Screenshot evidence for the Christmas palette redesign (task #77).
 * Run with `nsh test --target web --filter christmas-palette-screenshots` to
 * draw PNGs into the gitignored apps/web/.nsh/web-screenshots directory.
 */

const ORIGIN = "https://gomate.test";
const FESTIVE_TIME = Date.parse("2026-12-25T04:00:00.000Z"); // Beijing 12:00
const OFF_CAMPAIGN_TIME = Date.parse("2026-06-01T04:00:00.000Z");
const SHOT_DIR = ".nsh/web-screenshots";

function profile(theme: string, mode: "light" | "dark" = "light"): Record<string, unknown> {
  return appearanceProfile({ appearance: { theme, mode, festive_decorations: true } });
}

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
        holder.current = profile("warm");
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
    [`GET */v1/activities/${ACTIVITIES[0]!.id}`]: {
      status: 200,
      body: { ...ACTIVITIES[0], viewer: null } as ActivityDetail,
    },
    [`GET */v1/activities/${ACTIVITIES[0]!.id}/members`]: {
      status: 200,
      body: {
        items: [
          {
            user_id: "u-host",
            nickname: "阿晴",
            avatar_url: null,
            role: "host",
            joined_at: "2026-12-19T08:00:00.000Z",
            left_at: null,
            left_reason: null,
          },
        ],
      },
    },
  } as Net;
}

type App = Awaited<ReturnType<typeof open>>;
let canCapture = true;

async function capture(app: App, name: string, settleMs = 300): Promise<void> {
  if (!canCapture) return;
  try {
    await app.wait(settleMs);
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
  options: {
    now?: number;
    colorScheme?: "light" | "dark";
    storage?: Record<string, string>;
  } = {},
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
    ...(options.colorScheme === undefined ? {} : { colorScheme: options.colorScheme }),
    ...(options.storage === undefined ? {} : { storage: options.storage }),
  });
}

test("christmas-palette-screenshots: light and dark home, discover, detail and login", async () => {
  for (const width of [390, 1280]) {
    for (const scheme of ["light", "dark"] as const) {
      const storage = {
        "gm:appearance": JSON.stringify({
          theme: "warm",
          mode: scheme,
          festive_decorations: true,
        }),
      };
      const guest = await launch("/", width, guestNetwork(), {
        now: FESTIVE_TIME,
        colorScheme: scheme,
        storage,
      });
      await guest.waitFor(width < 900 ? "id:guest-login" : "id:guest-home");
      await guest.waitFor(width < 900 ? "id:activity-card-act-1" : "id:guest-activity-act-1");
      await guest.waitFor("id:appearance-snow");
      await capture(guest, `01-christmas-${scheme}-home-${width}.png`, 600);

      const holder = { current: profile("warm", scheme) };
      const signedIn = await launch("/discover", width, signedInNetwork(holder), {
        now: FESTIVE_TIME,
        colorScheme: scheme,
        storage,
      });
      await signedIn.waitFor("id:app-shell");
      await signedIn.waitFor("id:activity-card-act-1");
      await signedIn.waitFor("id:appearance-snow");
      await capture(signedIn, `02-christmas-${scheme}-discover-${width}.png`, 450);
      await signedIn.press("id:activity-card-act-1");
      await signedIn.waitFor("id:activity-title");
      await capture(signedIn, `03-christmas-${scheme}-detail-${width}.png`, 300);
      const login = await launch("/login", width, guestNetwork(), {
        now: FESTIVE_TIME,
        colorScheme: scheme,
        storage,
      });
      await login.waitFor("id:login-title");
      await capture(login, `04-christmas-${scheme}-login-${width}.png`, 300);
    }
  }
}, 360_000);

test("christmas-palette-screenshots: four existing themes home for shadow regression", async () => {
  for (const width of [1280, 390]) {
    for (const theme of ["warm", "forest", "sea", "sakura"]) {
      const app = await launch("/", width, guestNetwork(), {
        now: OFF_CAMPAIGN_TIME,
        colorScheme: "light",
        storage: {
          "gm:appearance": JSON.stringify({
            theme,
            mode: "light",
            festive_decorations: true,
          }),
        },
      });
      await app.waitFor(width < 900 ? "id:guest-login" : "id:guest-home");
      await app.waitFor(width < 900 ? "id:activity-card-act-1" : "id:guest-activity-act-1");
      await capture(app, `05-theme-${theme}-home-${width}.png`, 300);
    }
  }
}, 240_000);
