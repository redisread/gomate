import "./trpc-fixture";
import { test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { ActivityPublic, LocationPublic } from "@gomate/app/core";
import { CITY_SZ, makeActivity, makePlace, OFF_CAMPAIGN_NOW } from "./test-fixtures";

/**
 * Screenshot evidence for the guest result card redesign (task #90).
 * Run with `nsh test --target web guest-result-screenshots.test.tsx` to draw
 * PNGs into the gitignored apps/web/.nsh/web-screenshots directory.
 */

const ORIGIN = "https://gomate.test";
const SHOT_DIR = ".nsh/web-screenshots";

const COVER_SVG = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#7ba7c9"/>
        <stop offset="0.55" stop-color="#c9d8df"/>
        <stop offset="1" stop-color="#e8dcc7"/>
      </linearGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#sky)"/>
    <circle cx="1280" cy="250" r="90" fill="#fff4d6"/>
    <path d="M0 620 L260 420 L480 560 L760 330 L1040 570 L1280 430 L1600 600 L1600 900 L0 900 Z" fill="#7b94a1" opacity="0.65"/>
    <path d="M0 720 L340 560 L620 700 L900 540 L1220 700 L1600 620 L1600 900 L0 900 Z" fill="#4f6b74"/>
    <path d="M0 820 L400 730 L760 810 L1120 720 L1600 800 L1600 900 L0 900 Z" fill="#344f55"/>
  </svg>`,
);
const COVER_URI = `data:image/svg+xml,${COVER_SVG}`;

const RICH_DESCRIPTION =
  "360度观景平台\n\n梅沙尖海拔753米，是深圳第四高峰。山顶视野开阔，可360度俯瞰盐田港、大梅沙、梧桐山、七娘山等美景。山上常年云雾缭绕，如同仙境，是深圳不可多得的观景胜地。";

function richPlace(overrides: Partial<LocationPublic> = {}): LocationPublic {
  return makePlace("loc-meishajian", {
    name: "梅沙尖",
    description: RICH_DESCRIPTION,
    address: "深圳市盐田区",
    suitable_activity_types: ["hiking", "citywalk"],
    open_activity_count: 2,
    images: [COVER_URI],
    ...overrides,
  });
}

function shortPlace(): LocationPublic {
  return makePlace("loc-nantou", {
    name: "南头古城",
    description: "街巷里是城墙遗迹、老屋和小店。",
    address: "深圳市南山区南头街道",
    suitable_activity_types: ["citywalk"],
    open_activity_count: 0,
    images: [],
  });
}

function activitiesFor(place: LocationPublic): ActivityPublic[] {
  return [
    makeActivity({
      id: "act-1",
      title: "梅沙尖云端徒步",
      type: "hiking",
      primary_location: {
        id: place.id,
        name: place.name,
        address: place.address,
        cover_image: null,
      },
      host: { nickname: "阿晴", avatar_url: null },
    }),
    makeActivity({
      id: "act-2",
      title: "盐田港落日散步",
      primary_location: {
        id: place.id,
        name: place.name,
        address: place.address,
        cover_image: null,
      },
      host: { nickname: "阿墨", avatar_url: null },
    }),
  ];
}

type Net = NonNullable<NonNullable<Parameters<typeof open>[1]>["network"]>;

function networkFor(place: LocationPublic): Net {
  return {
    "GET */v1/auth/get-session": { status: 200, body: null },
    "GET */v1/cities": { status: 200, body: { items: [CITY_SZ] } },
    "GET */v1/tags": { status: 200, body: { items: [] } },
    "GET */v1/locations?*": { status: 200, body: { items: [place], next_cursor: null } },
    [`GET */v1/locations/${place.id}`]: { status: 200, body: place },
    "GET */v1/activities?*": {
      status: 200,
      body: { items: activitiesFor(place), next_cursor: null },
    },
  } as Net;
}

type App = Awaited<ReturnType<typeof open>>;
let canCapture = true;

async function capture(app: App, name: string): Promise<void> {
  if (!canCapture) return;
  try {
    await app.wait(500);
    await app.screenshot(`${SHOT_DIR}/${name}`);
  } catch {
    // Headless runs draw nothing and reject screenshot(): keep asserting.
    canCapture = false;
  }
}

function launch(
  width: number,
  height: number,
  network: Net,
  options: { colorScheme?: "light" | "dark"; storage?: Record<string, string> } = {},
): Promise<App> {
  return open("./app-test-entry.tsx", {
    platform: "web",
    width,
    height,
    host: { params: { api_base: ORIGIN, start: "/", now: OFF_CAMPAIGN_NOW } },
    network,
    colorScheme: options.colorScheme ?? "light",
    ...(options.storage === undefined ? {} : { storage: options.storage }),
  });
}

async function draw(app: App): Promise<void> {
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-draw-button");
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
}

test("guest-result-screenshots: light 900 / 1000 / 1280 and dark 900, plus short no-image", async () => {
  for (const width of [900, 1000, 1280]) {
    const app = await launch(width, 1000, networkFor(richPlace()), {
      colorScheme: "light",
    });
    await draw(app);
    await capture(app, `guest-result-light-${width}.png`);
  }

  const dark = await launch(900, 1100, networkFor(richPlace({ images: [] })), {
    colorScheme: "dark",
    storage: {
      "gm:appearance": JSON.stringify({
        theme: "warm",
        mode: "dark",
        festive_decorations: true,
      }),
    },
  });
  await draw(dark);
  await capture(dark, "guest-result-dark-900.png");

  const short = await launch(900, 1100, networkFor(shortPlace()), { colorScheme: "light" });
  await draw(short);
  await capture(short, "guest-result-short-900.png");
}, 240_000);
