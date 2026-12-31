import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { ActivityDetail, ActivityPublic } from "@gomate/app/core";
import {
  SNOW_FLAKE,
  SNOW_FLAKE_BORDER_WIDTH,
  SNOW_FLAKE_SHADOW,
  SNOW_LARGE_MIN_DIAMETER,
  SNOW_MAX_DIAMETER,
  SNOW_MEDIUM_MAX_DIAMETER,
  SNOW_MEDIUM_MIN_DIAMETER,
  SNOW_MIN_DIAMETER,
  SNOW_SMALL_MAX_DIAMETER,
} from "@gomate/app/appearance";
import {
  SNOW_CRYSTAL_KINDS,
  SNOW_HEAVY_COUNT,
  SNOW_LIGHT_COUNT,
  snowKeyframes,
  snowParticlesFor,
} from "@gomate/app/appearance";
import { parseRoute, routeToPath } from "@gomate/app/navigation";
import {
  OFF_CAMPAIGN_NOW as SUMMER_TIME,
  ORIGIN,
  makeActivity,
  makePlace as place,
  type Net,
  type Req,
} from "./test-fixtures";

const CITY_SZ = { id: "city-sz", name: "深圳" };
const FESTIVE_TIME = Date.parse("2026-12-25T04:00:00.000Z"); // Beijing 12:00
const WINDOW_START = Date.parse("2026-12-21T16:00:00.000Z");
const WINDOW_END = Date.parse("2026-12-25T15:59:59.000Z");

function activity(id: string): ActivityPublic {
  return makeActivity({ id, title: `活动 ${id}`, description: "描述" });
}

const SESSION_USER = {
  id: "u-me",
  email: "linmo@example.com",
  name: "林默",
  nickname: "林默",
};

function profile(overrides: Record<string, unknown> = {}) {
  return {
    user_id: "u-me",
    name: "linmo",
    nickname: "林默",
    email: "linmo@example.com",
    email_verified: true,
    avatar_url: null,
    bio: null,
    gender: null,
    role: "member",
    status: "active",
    created_at: "2026-12-19T08:00:00.000Z",
    appearance: { theme: "warm", mode: "system", festive_decorations: true },
    ...overrides,
  };
}

function guestNetwork(): Net {
  const loc = place("loc-1");
  const act = activity("act-1");
  return {
    "GET */v1/auth/get-session": { status: 200, body: null },
    "GET */v1/cities": { status: 200, body: { items: [CITY_SZ] } },
    "GET */v1/tags": { status: 200, body: { items: [] } },
    "GET */v1/locations?*": { status: 200, body: { items: [loc], next_cursor: null } },
    "GET */v1/activities?*": { status: 200, body: { items: [act], next_cursor: null } },
    [`GET */v1/locations/${loc.id}`]: { status: 200, body: loc },
    [`GET */v1/activities/${act.id}`]: {
      status: 200,
      body: { ...act, viewer: null } as ActivityDetail,
    },
  } as Net;
}

function signedInNetwork(options: {
  me: () => unknown;
  onPatch?: (body: Record<string, unknown>) => { status: number; body: unknown };
  onMe?: () => void;
}): Net {
  return {
    "GET */v1/auth/get-session": { status: 200, body: { user: SESSION_USER } },
    "GET */v1/me": () => {
      options.onMe?.();
      return { status: 200, body: options.me() };
    },
    "PATCH */v1/me": (request: Req) => {
      const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
      return options.onPatch?.(body) ?? { status: 200, body: options.me() };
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
    "GET */v1/activities?*": { status: 200, body: { items: [], next_cursor: null } },
  } as Net;
}

function problem(status: number, code: string) {
  return {
    status,
    body: { type: `urn:gomate:problem:${code}`, title: code, status, code },
  };
}

interface LaunchOptions {
  time?: number;
  width?: number;
  height?: number;
  storage?: Record<string, string>;
  reducedMotion?: boolean;
}

async function launch(start: string, network: Net, options: LaunchOptions = {}) {
  return open("./app-test-entry.tsx", {
    platform: "web",
    width: options.width ?? 390,
    height: options.height ?? 844,
    host: { params: { api_base: ORIGIN, start } },
    network,
    clock: { time: options.time ?? FESTIVE_TIME },
    ...(options.storage === undefined ? {} : { storage: options.storage }),
    reducedMotion: options.reducedMotion ?? false,
  });
}

type App = Awaited<ReturnType<typeof launch>>;

function storedAppearance(app: App): Record<string, unknown> | null {
  const raw = app.storage()["gm:appearance"];
  if (raw === undefined) return null;
  return JSON.parse(raw) as Record<string, unknown>;
}

function background(app: App, testID: string): string {
  return (app.viewStyle(`id:${testID}`)?.backgroundColor ?? "").toLowerCase();
}

interface LayoutNode {
  testID?: string | null;
  frame?: { x: number; y: number; width: number; height: number };
  children?: LayoutNode[];
}

function findFrame(
  app: App,
  testID: string,
): { x: number; y: number; width: number; height: number } | null {
  const walk = (
    nodes: LayoutNode[],
  ): { x: number; y: number; width: number; height: number } | null => {
    for (const node of nodes) {
      if (node.testID === testID) return node.frame ?? null;
      const found = walk(node.children ?? []);
      if (found !== null) return found;
    }
    return null;
  };
  return walk(app.layoutTree() as unknown as LayoutNode[]);
}

function expectChristmasDecorations(app: App, visible: boolean): void {
  expect(app.shows("id:appearance-snow")).toBe(visible);
  expect(app.shows("id:festive-tree")).toBe(visible);
  expect(app.shows("id:festive-santa")).toBe(visible);
  expect(app.shows("id:festive-hat-logo")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-topbar-wide")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-draw")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-tree-0")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-tree-2")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-hat")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-hat-tip")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-brand")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-hero")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-city")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-deck")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-places")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-join")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-tree-1")).toBe(visible);
  expect(app.shows("id:festive-snow-drift-tree")).toBe(visible);
  expect(app.shows("id:festive-snow-cap-santa-line")).toBe(visible);
  expect(app.shows("id:festive-snow-drift-santa")).toBe(visible);
  expect(app.shows("id:festive-snow-drift-guest")).toBe(visible);
}

test("guest home in the Christmas window shows snow, tree, Santa and hat; toggle removes them immediately and persists", async () => {
  const app = await launch("/", guestNetwork(), { width: 1280 });
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-festive-toggle");
  expectChristmasDecorations(app, true);
  expect(app.texts()).toContain("关闭节日装饰");
  expect(background(app, "guest-home")).toContain("#f5f9fc");

  await app.press("id:guest-festive-toggle");
  await app.waitUntil(() => !app.shows("id:appearance-snow"));
  expectChristmasDecorations(app, false);
  expect(app.texts()).toContain("开启节日装饰");
  expect(background(app, "guest-home")).toContain("#fbf4e5");
  await app.waitUntil(() => storedAppearance(app)?.festive_decorations === false);
  expect(storedAppearance(app)).toEqual({
    theme: "warm",
    mode: "system",
    festive_decorations: false,
  });

  // Reopening with the cached preference keeps decorations off.
  const reopened = await launch("/", guestNetwork(), { width: 1280, storage: app.storage() });
  await reopened.waitFor("id:guest-home");
  await reopened.waitFor("id:guest-festive-toggle");
  await reopened.waitUntil(() => !reopened.shows("id:appearance-snow"));
  expectChristmasDecorations(reopened, false);
  expect(reopened.texts()).toContain("开启节日装饰");
  await reopened.press("id:guest-festive-toggle");
  await reopened.waitUntil(() => reopened.shows("id:appearance-snow"));
  expectChristmasDecorations(reopened, true);
  expect(storedAppearance(reopened)?.festive_decorations).toBe(true);
});

test("snowflakes are pure-white six-armed crystals and the campaign uses heavy snow", async () => {
  const app = await launch("/", guestNetwork());
  await app.waitFor("id:appearance-snow");
  await app.clock!.runFor(2000);

  type TreeNode = {
    testID?: string | null;
    frame?: { width: number; height: number };
    children?: TreeNode[];
  };
  type SnowStats = {
    flakes: TreeNode[];
    arms: Map<number, number>;
    branches: Map<number, number>;
    rings: number;
    crystalKinds: Set<string>;
  };
  const stats: SnowStats = {
    flakes: [],
    arms: new Map(),
    branches: new Map(),
    rings: 0,
    crystalKinds: new Set(),
  };
  const countByFlake = (map: Map<number, number>, id: number): void => {
    map.set(id, (map.get(id) ?? 0) + 1);
  };
  const walk = (nodes: TreeNode[]): void => {
    for (const node of nodes) {
      const testID = node.testID ?? "";
      if (testID.startsWith("snow-flake-")) {
        stats.flakes.push(node);
      } else if (testID.startsWith("snow-crystal-")) {
        const suffix = testID.slice("snow-crystal-".length).split("-");
        if (suffix[1] !== undefined) stats.crystalKinds.add(suffix[1]);
      } else if (testID.startsWith("snow-arm-")) {
        countByFlake(stats.arms, Number(testID.split("-")[2]));
      } else if (testID.startsWith("snow-branch-")) {
        countByFlake(stats.branches, Number(testID.split("-")[2]));
      } else if (testID.startsWith("snow-ring-")) {
        stats.rings += 1;
      }
      if (Array.isArray(node.children)) walk(node.children);
    }
  };
  walk(app.layoutTree() as unknown as TreeNode[]);
  expect(stats.flakes.length).toBe(SNOW_HEAVY_COUNT);
  for (const flake of stats.flakes) {
    expect(flake.frame?.width ?? 0).toBeGreaterThanOrEqual(SNOW_MIN_DIAMETER);
    expect(flake.frame?.width ?? 0).toBeLessThanOrEqual(SNOW_MAX_DIAMETER);
    expect(flake.frame?.height ?? 0).toBeGreaterThanOrEqual(SNOW_MIN_DIAMETER);
    expect(flake.frame?.height ?? 0).toBeLessThanOrEqual(SNOW_MAX_DIAMETER);
  }
  expect([...stats.crystalKinds].sort()).toEqual([...SNOW_CRYSTAL_KINDS].sort());
  for (let id = 0; id < SNOW_HEAVY_COUNT; id++) {
    expect(stats.arms.get(id)).toBe(6);
    expect(stats.branches.get(id) ?? 0).toBeGreaterThanOrEqual(12);
  }
  const hexCount = snowParticlesFor("heavy").filter(
    (particle) => particle.crystal === "hex",
  ).length;
  expect(stats.rings).toBe(hexCount * 6);

  // Each arm and branch is drawn as a rounded white bar; the flake wrapper itself
  // carries only transform/opacity, so no circular filled-dot view remains.
  expect(SNOW_FLAKE).toBe("#FFFFFF");
  expect(SNOW_FLAKE_BORDER_WIDTH).toBeLessThanOrEqual(0.5);
  expect(SNOW_FLAKE_SHADOW).toContain("drop-shadow(");
  expect(SNOW_FLAKE_SHADOW).toContain("rgba(120, 150, 180, 0.28)");
});

test("heavy and light snow use deterministic particle counts, sizes, crystals and spin", () => {
  const heavy = snowParticlesFor("heavy");
  const light = snowParticlesFor("light");
  expect(heavy.length).toBe(SNOW_HEAVY_COUNT);
  expect(light.length).toBe(SNOW_LIGHT_COUNT);
  expect([SNOW_HEAVY_COUNT, SNOW_LIGHT_COUNT]).toEqual([40, 24]);
  for (const list of [heavy, light]) {
    for (const particle of list) {
      expect(particle.size).toBeGreaterThanOrEqual(SNOW_MIN_DIAMETER);
      expect(particle.size).toBeLessThanOrEqual(SNOW_MAX_DIAMETER);
      expect(particle.opacity).toBeGreaterThanOrEqual(0.85);
      expect(particle.opacity).toBeLessThanOrEqual(1);
      expect(Math.abs(particle.drift)).toBeGreaterThanOrEqual(20);
      expect(Math.abs(particle.drift)).toBeLessThanOrEqual(40);
      expect(particle.duration).toBeGreaterThanOrEqual(6000);
      expect(particle.duration).toBeLessThanOrEqual(10000);
      expect(SNOW_CRYSTAL_KINDS).toContain(particle.crystal);
      // Slow self-rotation: 180–360 degrees over the fall.
      expect(Math.abs(particle.spin)).toBeGreaterThanOrEqual(180);
      expect(Math.abs(particle.spin)).toBeLessThanOrEqual(360);
    }
    const xs = list.map((particle) => particle.x);
    expect(Math.min(...xs)).toBeLessThan(0.1);
    expect(Math.max(...xs)).toBeGreaterThan(0.9);
    const kinds = new Set(list.map((particle) => particle.crystal));
    expect([...kinds].sort()).toEqual([...SNOW_CRYSTAL_KINDS].sort());
  }

  // Three clearly mixed size tiers: large ~10%, medium ~35%, small ~55%.
  expect(heavy.filter((particle) => particle.size >= SNOW_LARGE_MIN_DIAMETER).length).toBe(4);
  expect(
    heavy.filter(
      (particle) =>
        particle.size >= SNOW_MEDIUM_MIN_DIAMETER && particle.size <= SNOW_MEDIUM_MAX_DIAMETER,
    ).length,
  ).toBe(14);
  expect(heavy.filter((particle) => particle.size <= SNOW_SMALL_MAX_DIAMETER).length).toBe(22);
  expect(Math.min(...heavy.map((particle) => particle.size))).toBe(SNOW_MIN_DIAMETER);
  expect(Math.max(...heavy.map((particle) => particle.size))).toBe(SNOW_MAX_DIAMETER);
  expect(light.some((particle) => particle.size >= SNOW_LARGE_MIN_DIAMETER)).toBe(true);
  expect(
    light.some(
      (particle) =>
        particle.size >= SNOW_MEDIUM_MIN_DIAMETER && particle.size <= SNOW_MEDIUM_MAX_DIAMETER,
    ),
  ).toBe(true);
  expect(light.some((particle) => particle.size <= SNOW_SMALL_MAX_DIAMETER)).toBe(true);

  // Crystal kinds and spin directions/speeds vary deterministically across the list.
  for (const kind of SNOW_CRYSTAL_KINDS) {
    expect(heavy.filter((particle) => particle.crystal === kind).length).toBeGreaterThanOrEqual(10);
    expect(light.filter((particle) => particle.crystal === kind).length).toBeGreaterThan(0);
  }
  expect(heavy.some((particle) => particle.spin > 0)).toBe(true);
  expect(heavy.some((particle) => particle.spin < 0)).toBe(true);
  expect(new Set(heavy.map((particle) => Math.abs(particle.spin))).size).toBeGreaterThanOrEqual(3);

  // Each flake's fall animates only transform and opacity, including self-rotation.
  for (const particle of heavy) {
    const frames = snowKeyframes(particle, 800);
    const first = frames[0]!;
    const last = frames[frames.length - 1]!;
    expect(first.opacity).toBe(0);
    expect(last.opacity).toBe(0);
    expect(first.translateY).toBe(0);
    expect(last.translateY).toBe(800);
    expect(first.rotate).toBe(0);
    expect(last.rotate).toBe(particle.spin);
    const xs = frames.map((frame) => frame.translateX);
    expect(Math.max(...xs)).toBeGreaterThan(0);
    expect(Math.min(...xs)).toBeLessThan(0);
    for (const frame of frames) {
      expect(Object.keys(frame).sort()).toEqual([
        "offset",
        "opacity",
        "rotate",
        "translateX",
        "translateY",
      ]);
      expect(frame.opacity).toBeGreaterThanOrEqual(0);
      expect(frame.opacity).toBeLessThanOrEqual(particle.opacity);
    }
  }
});

test("the campaign boundary timer switches decorations on at 16:00:00Z and off at the end + 1ms", async () => {
  const before = await launch("/", guestNetwork(), { width: 1280, time: WINDOW_START - 1000 });
  await before.waitFor("id:guest-home");
  expect(before.shows("id:appearance-snow")).toBe(false);
  expect(before.shows("id:festive-tree")).toBe(false);
  expect(background(before, "guest-home")).toContain("#fbf4e5");

  await before.clock!.runFor(1000);
  await before.waitUntil(() => before.shows("id:appearance-snow"));
  expectChristmasDecorations(before, true);
  expect(background(before, "guest-home")).toContain("#f5f9fc");

  // Start just before the inclusive end (waitFor advances the manual clock a
  // frame or two); the exact endsAt/endsAt+1ms boundary is unit-tested in
  // appearance-campaigns.test.ts.
  const atEnd = await launch("/", guestNetwork(), { width: 1280, time: WINDOW_END - 2000 });
  await atEnd.waitFor("id:guest-home");
  expect(atEnd.shows("id:appearance-snow")).toBe(true);
  expect(atEnd.shows("id:festive-tree")).toBe(true);

  await atEnd.clock!.runFor(2500);
  await atEnd.waitUntil(() => !atEnd.shows("id:appearance-snow"));
  expectChristmasDecorations(atEnd, false);
  expect(background(atEnd, "guest-home")).toContain("#fbf4e5");
});

test("snow layer survives background/foreground and resumes without blocking interactions", async () => {
  const app = await launch("/", guestNetwork(), { width: 1280 });
  await app.waitFor("id:guest-home");
  await app.waitFor("id:appearance-snow");
  await app.setLifecycle("inactive");
  await app.setLifecycle("background");
  expect(app.shows("id:appearance-snow")).toBe(true);
  await app.setLifecycle("active");
  await app.waitFor("id:appearance-snow");
  expectChristmasDecorations(app, true);
  await app.press("id:guest-login");
  await app.waitFor("id:login-page");
});

test("reduced motion hides snow only and keeps static decorations", async () => {
  const app = await launch("/", guestNetwork(), { width: 1280, reducedMotion: true });
  await app.waitFor("id:guest-home");
  expect(app.shows("id:appearance-snow")).toBe(false);
  expect(app.shows("id:festive-tree")).toBe(true);
  expect(app.shows("id:festive-santa")).toBe(true);
  expect(app.shows("id:festive-hat-logo")).toBe(true);
  expect(app.shows("id:festive-snow-cap-topbar-wide")).toBe(true);
  expect(app.shows("id:festive-snow-cap-draw")).toBe(true);
  expect(app.shows("id:festive-snow-cap-tree-0")).toBe(true);
  expect(app.shows("id:festive-snow-cap-hero")).toBe(true);
  expect(app.shows("id:festive-snow-cap-city")).toBe(true);
  expect(app.shows("id:festive-snow-cap-deck")).toBe(true);
  expect(app.shows("id:festive-snow-cap-join")).toBe(true);
  expect(app.shows("id:festive-snow-drift-guest")).toBe(true);
});

test("snow caps sit on the guest home topbar, draw panel and decorations without blocking taps", async () => {
  const narrow = await launch("/", guestNetwork());
  await narrow.waitFor("id:guest-login");
  for (const id of [
    "festive-snow-cap-topbar-narrow",
    "festive-snow-cap-page-narrow",
    "festive-snow-drift-bottom-nav",
    "festive-snow-cap-brand",
    "festive-snow-cap-tree-0",
  ]) {
    const frame = findFrame(narrow, id);
    expect(frame?.height ?? 0).toBeGreaterThan(0);
    expect(frame?.width ?? 0).toBeGreaterThan(0);
  }
  // The topbar eave sits on the nav's bottom edge and drips just below it.
  const navSnow = findFrame(narrow, "festive-snow-cap-topbar-narrow");
  const nav = findFrame(narrow, "topbar-narrow");
  expect(navSnow).not.toBeNull();
  expect(nav).not.toBeNull();
  expect(navSnow!.y).toBeLessThan(nav!.y + nav!.height);
  expect(navSnow!.y + navSnow!.height).toBeGreaterThan(nav!.y + nav!.height);
  // Taps under the non-interactive snow still reach the login button.
  await narrow.press("id:guest-login");
  await narrow.waitFor("id:login-page");

  const wide = await launch("/", guestNetwork(), { width: 1280, height: 900 });
  await wide.waitFor("id:guest-home");
  expect(wide.shows("id:festive-snow-cap-topbar-wide")).toBe(true);
  expect(wide.shows("id:festive-snow-cap-topbar-narrow")).toBe(false);
  expect(wide.shows("id:festive-snow-cap-draw")).toBe(true);
  // The draw-panel snow overhangs the card, starts above its top edge and
  // hangs slightly into the padded header without shifting the card itself.
  const drawSnow = findFrame(wide, "festive-snow-cap-draw");
  const draw = findFrame(wide, "guest-draw");
  expect(drawSnow).not.toBeNull();
  expect(draw).not.toBeNull();
  expect(drawSnow!.width).toBeGreaterThan(draw!.width);
  expect(drawSnow!.y).toBeLessThan(draw!.y);
  expect(drawSnow!.y + drawSnow!.height).toBeGreaterThan(draw!.y + 10);
  expect(wide.shows("id:festive-snow-cap-tree-0")).toBe(true);
  expect(wide.shows("id:festive-snow-cap-brand")).toBe(true);
  const wideSnow = findFrame(wide, "festive-snow-cap-topbar-wide");
  const wideNav = findFrame(wide, "guest-topbar-wide");
  expect(wideSnow).not.toBeNull();
  expect(wideNav).not.toBeNull();
  expect(wideSnow!.width).toBeGreaterThan(wideNav!.width);
  expect(wideSnow!.y + wideSnow!.height).toBeGreaterThan(wideNav!.y + wideNav!.height);
});

test("signed-in account appearance overrides the cached preference and fetches /v1/me once on entry", async () => {
  let meCalls = 0;
  const network = signedInNetwork({
    me: () =>
      profile({
        appearance: { theme: "forest", mode: "system", festive_decorations: false },
      }),
    onMe: () => {
      meCalls += 1;
    },
  });
  const app = await launch("/discover", network, {
    storage: {
      "gm:appearance": JSON.stringify({ theme: "warm", mode: "system", festive_decorations: true }),
    },
  });
  await app.waitFor("id:app-shell");
  await app.waitUntil(() => storedAppearance(app)?.festive_decorations === false);
  expect(storedAppearance(app)).toEqual({
    theme: "forest",
    mode: "system",
    festive_decorations: false,
  });
  expect(app.shows("id:appearance-snow")).toBe(false);
  expect(app.shows("id:festive-hat-logo")).toBe(false);
  expect(meCalls).toBe(1);
});

test("signed-in settings page shows campaign status and PATCHes the whole appearance object", async () => {
  let current = profile();
  const patchBodies: Record<string, unknown>[] = [];
  const network = signedInNetwork({
    me: () => current,
    onPatch: (body) => {
      patchBodies.push(body);
      const appearance = body.appearance as Record<string, unknown> | undefined;
      if (appearance !== undefined) current = profile({ appearance });
      return { status: 200, body: current };
    },
  });
  const app = await launch("/me", network);
  await app.waitFor("id:me-account-card");
  await app.waitFor("id:festive-hat-avatar");
  expect(app.shows("id:appearance-snow")).toBe(true);

  await app.press("id:me-settings-row");
  await app.waitFor("id:appearance-page");
  expect(app.texts()).toContain("设置 › 外观");
  expect(app.texts()).toContain("当前：圣诞节限定 · 至 12-25 23:59");
  expect(app.texts()).toContain("节日装饰");
  expect(app.texts()).toContain("已开启");
  expect(app.accessibility("id:appearance-festive-toggle")?.checked).toBe("true");

  await app.press("id:appearance-festive-toggle");
  await app.waitUntil(() => !app.shows("id:appearance-snow"));
  expect(app.texts()).toContain("已关闭");
  expect(app.accessibility("id:appearance-festive-toggle")?.checked).toBe("false");
  await app.waitUntil(() => patchBodies.length === 1);
  expect(patchBodies[0]).toEqual({
    appearance: { theme: "warm", mode: "system", festive_decorations: false },
  });
  await app.waitUntil(() => storedAppearance(app)?.festive_decorations === false);
  expect(storedAppearance(app)).toEqual({
    theme: "warm",
    mode: "system",
    festive_decorations: false,
  });

  // Back returns to 我的; decorations and festive colours are gone everywhere.
  await app.press("id:appearance-back");
  await app.waitFor("id:me-account-card");
  expect(app.shows("id:festive-hat-avatar")).toBe(false);
  expect(app.shows("id:appearance-snow")).toBe(false);
  expect(app.shows("id:appearance-campaign")).toBe(false);

  // Turn decorations back on: the whole object is sent again.
  await app.press("id:me-settings-row");
  await app.waitFor("id:appearance-page");
  expect(app.shows("id:appearance-snow")).toBe(false);
  await app.press("id:appearance-festive-toggle");
  await app.waitUntil(() => app.shows("id:appearance-snow"));
  await app.waitUntil(() => patchBodies.length === 2);
  expect(patchBodies[1]).toEqual({
    appearance: { theme: "warm", mode: "system", festive_decorations: true },
  });
});

test("a failed PATCH keeps the local change and shows a sync hint", async () => {
  const network = signedInNetwork({
    me: () => profile(),
    onPatch: () => problem(500, "internal_error"),
  });
  const app = await launch("/me/appearance", network);
  await app.waitFor("id:appearance-page");
  await app.waitFor("id:appearance-snow");
  await app.press("id:appearance-festive-toggle");
  await app.waitUntil(() => !app.shows("id:appearance-snow"));
  await app.waitFor("id:appearance-sync-hint");
  expect(app.texts()).toContain("已关闭");
  await app.waitUntil(() => storedAppearance(app)?.festive_decorations === false);
});

test("outside a campaign the settings page shows only the appearance section", async () => {
  const app = await launch("/me/appearance", signedInNetwork({ me: () => profile() }), {
    time: SUMMER_TIME,
  });
  await app.waitFor("id:appearance-page");
  expect(app.shows("id:appearance-campaign")).toBe(false);
  expect(app.shows("id:appearance-festive-toggle")).toBe(true);
  expect(app.texts()).toContain("已开启");
  expect(app.shows("id:appearance-snow")).toBe(false);
});

test("guest home snow also caps the drawn result card and stays off when decorations are off", async () => {
  const app = await launch("/", guestNetwork(), { width: 1280 });
  await app.waitFor("id:guest-home");
  expect(app.shows("id:festive-snow-cap-result")).toBe(false);
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
  expect(app.shows("id:festive-snow-cap-result")).toBe(true);
  const cap = findFrame(app, "festive-snow-cap-result");
  const card = findFrame(app, "guest-result-card");
  expect(cap).not.toBeNull();
  expect(card).not.toBeNull();
  expect(cap!.width).toBeGreaterThan(card!.width);
  expect(cap!.y).toBeLessThan(card!.y);
  expect(cap!.y + cap!.height).toBeGreaterThan(card!.y + 8);

  await app.press("id:guest-festive-toggle");
  await app.waitUntil(() => !app.shows("id:appearance-snow"));
  expect(app.shows("id:festive-snow-cap-result")).toBe(false);
  expect(app.shows("id:festive-snow-cap-hero")).toBe(false);
  expect(app.shows("id:festive-snow-cap-city")).toBe(false);
  expect(app.shows("id:festive-snow-cap-deck")).toBe(false);
  expect(app.shows("id:festive-snow-cap-places")).toBe(false);
  expect(app.shows("id:festive-snow-cap-join")).toBe(false);
  expect(app.shows("id:festive-snow-drift-guest")).toBe(false);
});

test("site-wide snow covers the app shell, split panes, me header, bottom nav, login and dialogs", async () => {
  const wide = await launch("/discover", signedInNetwork({ me: () => profile() }), {
    width: 1280,
    height: 900,
  });
  await wide.waitFor("id:app-shell");
  await wide.waitFor("id:appearance-snow");
  for (const id of [
    "festive-snow-cap-topbar-wide",
    "festive-snow-cap-discover-list",
    "festive-snow-cap-discover-detail",
  ]) {
    expect(wide.shows(`id:${id}`)).toBe(true);
    expect(findFrame(wide, id)?.height ?? 0).toBeGreaterThan(0);
  }
  expect(wide.shows("id:festive-snow-cap-page-main")).toBe(false);
  expect(wide.shows("id:festive-snow-drift-bottom-nav")).toBe(false);

  // Opening the city dialog shows the shared dialog snow cap.
  await wide.press("id:city-switch");
  await wide.waitFor("id:city-dialog");
  expect(wide.shows("id:festive-snow-cap-dialog")).toBe(true);

  // Messages split panes each carry a cap.
  const wideMessages = await launch("/messages", signedInNetwork({ me: () => profile() }), {
    width: 1280,
    height: 900,
  });
  await wideMessages.waitFor("id:app-shell");
  await wideMessages.waitFor("id:messages-list-pane");
  expect(wideMessages.shows("id:festive-snow-cap-messages-list")).toBe(true);
  expect(wideMessages.shows("id:festive-snow-cap-messages-detail")).toBe(true);
  expect(wideMessages.shows("id:festive-snow-cap-messages-list")).toBe(true);

  // Non-split wide pages and the me header card get container snow.
  const wideMe = await launch("/me", signedInNetwork({ me: () => profile() }), {
    width: 1280,
    height: 900,
  });
  await wideMe.waitFor("id:me-identity-card");
  expect(wideMe.shows("id:festive-snow-cap-page-main")).toBe(true);
  expect(wideMe.shows("id:festive-snow-cap-me-header")).toBe(true);
  const meSnow = findFrame(wideMe, "festive-snow-cap-me-header");
  const meCard = findFrame(wideMe, "me-identity-card");
  expect(meSnow).not.toBeNull();
  expect(meCard).not.toBeNull();
  expect(meSnow!.y).toBeLessThan(meCard!.y + 2);
  expect(meSnow!.width).toBeGreaterThan(meCard!.width * 0.8);

  // Narrow shell: topbar eave, page cap, bottom-nav drift and me header cap.
  const narrow = await launch("/discover", signedInNetwork({ me: () => profile() }), {
    width: 390,
    height: 844,
  });
  await narrow.waitFor("id:app-shell");
  await narrow.waitFor("id:appearance-snow");
  expect(narrow.shows("id:festive-snow-cap-topbar-narrow")).toBe(true);
  expect(narrow.shows("id:festive-snow-cap-page-narrow")).toBe(true);
  expect(narrow.shows("id:festive-snow-cap-topbar-wide")).toBe(false);
  expect(narrow.shows("id:festive-snow-drift-bottom-nav")).toBe(true);
  const navDrift = findFrame(narrow, "festive-snow-drift-bottom-nav");
  const bottomNav = findFrame(narrow, "bottom-nav");
  expect(navDrift).not.toBeNull();
  expect(bottomNav).not.toBeNull();
  expect(navDrift!.y).toBeLessThan(bottomNav!.y + bottomNav!.height * 0.5);
  expect(navDrift!.y + navDrift!.height).toBeGreaterThan(bottomNav!.y);
  await narrow.press("id:nav-me");
  await narrow.waitFor("id:me-identity-card");
  expect(narrow.shows("id:festive-snow-cap-me-header")).toBe(true);
  expect(narrow.shows("id:festive-snow-cap-page-main")).toBe(false);

  // Login / register card top snow.
  const login = await launch("/", guestNetwork());
  await login.waitFor("id:guest-login");
  await login.press("id:guest-login");
  await login.waitFor("id:login-page");
  expect(login.shows("id:festive-snow-cap-login")).toBe(true);

  // Turning decorations off removes login snow as well.
  const loginOff = await launch("/", guestNetwork(), {
    storage: {
      "gm:appearance": JSON.stringify({
        theme: "warm",
        mode: "system",
        festive_decorations: false,
      }),
    },
  });
  await loginOff.waitFor("id:guest-login");
  expect(loginOff.shows("id:appearance-snow")).toBe(false);
  await loginOff.press("id:guest-login");
  await loginOff.waitFor("id:login-page");
  expect(loginOff.shows("id:festive-snow-cap-login")).toBe(false);
});

test("appearance theme card snow follows the campaign and festive toggle", async () => {
  let current = profile();
  const network = signedInNetwork({
    me: () => current,
    onPatch: (body) => {
      const appearance = body.appearance as Record<string, unknown> | undefined;
      if (appearance !== undefined) current = profile({ appearance });
      return { status: 200, body: current };
    },
  });
  const app = await launch("/me/appearance", network);
  await app.waitFor("id:appearance-page");
  await app.waitFor("id:appearance-snow");
  expect(app.shows("id:festive-snow-cap-appearance")).toBe(true);
  expect(app.shows("id:festive-snow-drift-appearance")).toBe(true);
  const cap = findFrame(app, "festive-snow-cap-appearance");
  const card = findFrame(app, "appearance-theme-card");
  expect(cap).not.toBeNull();
  expect(card).not.toBeNull();
  expect(cap!.y).toBeLessThan(card!.y + 2);
  await app.press("id:appearance-festive-toggle");
  await app.waitUntil(() => !app.shows("id:appearance-snow"));
  expect(app.shows("id:festive-snow-cap-appearance")).toBe(false);
  expect(app.shows("id:festive-snow-drift-appearance")).toBe(false);

  const summer = await launch("/me/appearance", signedInNetwork({ me: () => profile() }), {
    time: SUMMER_TIME,
  });
  await summer.waitFor("id:appearance-page");
  expect(summer.shows("id:festive-snow-cap-appearance")).toBe(false);
  expect(summer.shows("id:festive-snow-drift-appearance")).toBe(false);
});

test("appearance route resolves and round-trips", () => {
  expect(parseRoute("/me/appearance")).toEqual({ name: "appearance" });
  expect(parseRoute("/me/appearance/")).toEqual({ name: "appearance" });
  expect(routeToPath({ name: "appearance" })).toBe("/me/appearance");
});
