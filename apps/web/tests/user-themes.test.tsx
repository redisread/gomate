import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import {
  guestColorsForTheme,
  resolveColorScheme,
  syncWebThemeColorMeta,
} from "@gomate/app/appearance";
import { GUEST_COLORS, hexToRgba } from "@gomate/app/guest-home";
import {
  APPEARANCE_THEME_OPTIONS,
  DEFAULT_THEME_ID,
  THEME_TOKENS,
  type AppearanceThemeId,
} from "@gomate/app/appearance";

/**
 * User themes (#60): palette metadata, dark token mapping, Web theme-color
 * meta sync, the full appearance page (four palettes × light/dark) and the
 * guest home / warm-ui pieces following the active theme.
 */

const ORIGIN = "https://gomate.test";
const SUMMER_TIME = Date.parse("2026-06-01T04:00:00.000Z");
const FESTIVE_TIME = Date.parse("2026-12-25T04:00:00.000Z"); // Beijing 12:00

const CITY_SZ = { id: "city-sz", name: "深圳" };
const SESSION_USER = {
  id: "u-me",
  email: "linmo@example.com",
  name: "林默",
  nickname: "林默",
};

type Req = { method: string; url: string; body?: string | null };
type Net = NonNullable<NonNullable<Parameters<typeof open>[1]>["network"]>;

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

function problem(status: number, code: string) {
  return {
    status,
    body: { type: `urn:gomate:problem:${code}`, title: code, status, code },
  };
}

function guestNetwork(): Net {
  return {
    "GET */v1/auth/get-session": { status: 200, body: null },
    "GET */v1/cities": { status: 200, body: { items: [CITY_SZ] } },
    "GET */v1/tags": { status: 200, body: { items: [] } },
    "GET */v1/locations?*": { status: 200, body: { items: [], next_cursor: null } },
    "GET */v1/activities?*": { status: 200, body: { items: [], next_cursor: null } },
  } as Net;
}

function signedInNetwork(options: {
  me: () => unknown;
  onPatch?: (body: Record<string, unknown>) => { status: number; body: unknown };
}): Net {
  return {
    "GET */v1/auth/get-session": { status: 200, body: { user: SESSION_USER } },
    "GET */v1/me": () => ({ status: 200, body: options.me() }),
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

interface LaunchOptions {
  time?: number;
  width?: number;
  height?: number;
  storage?: Record<string, string>;
  colorScheme?: "light" | "dark";
}

async function launch(start: string, network: Net, options: LaunchOptions = {}) {
  return open("./app-test-entry.tsx", {
    platform: "web",
    width: options.width ?? 390,
    height: options.height ?? 844,
    host: { params: { api_base: ORIGIN, start } },
    network,
    clock: { time: options.time ?? SUMMER_TIME },
    colorScheme: options.colorScheme ?? "light",
    ...(options.storage === undefined ? {} : { storage: options.storage }),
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

function border(app: App, testID: string): string {
  return (app.viewStyle(`id:${testID}`)?.borderColors?.[0] ?? "").toLowerCase();
}

// ---- pure helpers ---------------------------------------------------------

test("APPEARANCE_THEME_OPTIONS lists the four pickable palettes in order", () => {
  expect(APPEARANCE_THEME_OPTIONS.map((option) => option.id)).toEqual([
    "warm",
    "forest",
    "sea",
    "sakura",
  ]);
  expect(APPEARANCE_THEME_OPTIONS.map((option) => option.label)).toEqual([
    "暖阳",
    "森林",
    "海盐",
    "樱花",
  ]);
  expect(APPEARANCE_THEME_OPTIONS.map((option) => option.tagline)).toEqual([
    "琥珀金",
    "松绿",
    "青蓝",
    "绯粉",
  ]);
  expect(DEFAULT_THEME_ID).toBe("warm");
});

test("guestColorsForTheme reads the dark table for every palette and keeps light as default", () => {
  expect(guestColorsForTheme("warm")).toEqual(GUEST_COLORS);
  const darkAnchors: Record<AppearanceThemeId, [string, string]> = {
    warm: ["#1A1612", "#241E17"],
    forest: ["#101710", "#162116"],
    sea: ["#0D1719", "#132225"],
    sakura: ["#1A1114", "#251A1E"],
  };
  for (const option of APPEARANCE_THEME_OPTIONS) {
    const dark = guestColorsForTheme(option.id, "dark");
    const table = THEME_TOKENS[option.id].cssVars.dark;
    expect(dark.bg).toBe(table["background"]);
    expect(dark.card).toBe(table["card"]);
    expect(dark.amber).toBe(table["primary"]);
    expect(dark.amberInk).toBe(table["amber-ink"]);
    expect([dark.bg, dark.card]).toEqual(darkAnchors[option.id]);
    const light = guestColorsForTheme(option.id, "light");
    expect(light.bg).toBe(THEME_TOKENS[option.id].cssVars.light["background"]);
    expect(light.amber).toBe(THEME_TOKENS[option.id].cssVars.light["primary"]);
  }
});

test("resolveColorScheme follows the device for system and pins fixed modes", () => {
  expect(resolveColorScheme("system", "dark")).toBe("dark");
  expect(resolveColorScheme("system", "light")).toBe("light");
  expect(resolveColorScheme("light", "dark")).toBe("light");
  expect(resolveColorScheme("dark", "light")).toBe("dark");
});

test("hexToRgba derives translucent colours from palette hexes", () => {
  expect(hexToRgba("#FFC800", 0.25)).toBe("rgba(255, 200, 0, 0.25)");
  expect(hexToRgba("#FFFDF8", 0.92)).toBe("rgba(255, 253, 248, 0.92)");
  expect(hexToRgba("#EAB54B", 2)).toBe("rgba(234, 181, 75, 1)");
  expect(hexToRgba("not-a-color", 0.5)).toBe("not-a-color");
});

test("syncWebThemeColorMeta updates both prefers-color-scheme metas for the active theme", () => {
  let lightContent = "";
  let darkContent = "";
  const meta = (set: (value: string) => void) => ({
    setAttribute(_name: string, value: string) {
      set(value);
    },
  });
  const doc = {
    querySelectorAll(selector: string) {
      if (selector.includes("prefers-color-scheme: light"))
        return [meta((v) => (lightContent = v))];
      if (selector.includes("prefers-color-scheme: dark")) return [meta((v) => (darkContent = v))];
      return [];
    },
  };
  syncWebThemeColorMeta("forest", doc);
  expect(lightContent).toBe("#F3F6EE");
  expect(darkContent).toBe("#101710");
  syncWebThemeColorMeta("warm", doc);
  expect(lightContent).toBe("#FBF4E5");
  expect(darkContent).toBe("#1A1612");
  // No document (headless/native): silently skipped.
  syncWebThemeColorMeta("sea", null);
});

// ---- appearance page ------------------------------------------------------

test("appearance page renders four palettes and three modes; picking applies tokens live and PATCHes /v1/me", async () => {
  let current = profile();
  const patchBodies: Record<string, unknown>[] = [];
  const network = signedInNetwork({
    me: () => current,
    onPatch: (body) => {
      patchBodies.push(body);
      current = profile({ appearance: body.appearance });
      return { status: 200, body: current };
    },
  });
  const app = await launch("/me/appearance", network);
  await app.waitFor("id:appearance-page");
  await app.waitUntil(() => app.accessibility("id:appearance-theme-warm")?.checked === "true");

  for (const label of [
    "主题配色",
    "深浅色",
    "暖阳",
    "琥珀金",
    "森林",
    "松绿",
    "海盐",
    "青蓝",
    "樱花",
    "绯粉",
    "默认",
    "跟随系统",
    "浅色",
    "深色",
    "选「跟随系统」，就会跟着手机或电脑的日夜模式自动切换。",
  ]) {
    expect(app.texts()).toContain(label);
  }
  expect(app.accessibility("id:appearance-theme-group")?.role).toBe("radiogroup");
  expect(app.accessibility("id:appearance-mode-group")?.role).toBe("radiogroup");
  expect(app.accessibility("id:appearance-theme-warm")?.role).toBe("radio");
  expect(app.accessibility("id:appearance-mode-system")?.checked).toBe("true");
  expect(app.accessibility("id:appearance-theme-forest")?.checked).toBe("false");
  // Warm light is the starting palette: the selected card's border is primary.
  expect(border(app, "appearance-theme-warm")).toContain("#eab54b");

  // Pick 森林: applies immediately (token border turns forest primary), cache
  // and account PATCH carry the whole appearance object.
  await app.press("id:appearance-theme-forest");
  await app.waitUntil(() => app.accessibility("id:appearance-theme-forest")?.checked === "true");
  await app.waitUntil(() => patchBodies.length === 1);
  expect(patchBodies[0]).toEqual({
    appearance: { theme: "forest", mode: "system", festive_decorations: true },
  });
  expect(app.accessibility("id:appearance-theme-warm")?.checked).toBe("false");
  expect(storedAppearance(app)).toEqual({
    theme: "forest",
    mode: "system",
    festive_decorations: true,
  });
  await app.waitUntil(() => border(app, "appearance-theme-forest").includes("#2f6b4e"));

  // Pick 深色: forest dark primary drives the tokens; PATCH carries mode dark.
  await app.press("id:appearance-mode-dark");
  await app.waitUntil(() => app.accessibility("id:appearance-mode-dark")?.checked === "true");
  await app.waitUntil(() => patchBodies.length === 2);
  expect(patchBodies[1]).toEqual({
    appearance: { theme: "forest", mode: "dark", festive_decorations: true },
  });
  expect(app.accessibility("id:appearance-mode-system")?.checked).toBe("false");
  await app.waitUntil(() => border(app, "appearance-theme-forest").includes("#7bc69b"));
  expect(background(app, "appearance-mode-dark")).toContain("#7bc69b");
  expect(storedAppearance(app)).toEqual({
    theme: "forest",
    mode: "dark",
    festive_decorations: true,
  });

  // Back to 浅色 + 樱花: light sakura primary again.
  await app.press("id:appearance-mode-light");
  await app.waitUntil(() => patchBodies.length === 3);
  expect(patchBodies[2]).toEqual({
    appearance: { theme: "forest", mode: "light", festive_decorations: true },
  });
  await app.waitUntil(() => border(app, "appearance-theme-forest").includes("#2f6b4e"));
  await app.press("id:appearance-theme-sakura");
  await app.waitUntil(() => patchBodies.length === 4);
  expect(patchBodies[3]).toEqual({
    appearance: { theme: "sakura", mode: "light", festive_decorations: true },
  });
  await app.waitUntil(() => border(app, "appearance-theme-sakura").includes("#b9475f"));
  expect(app.accessibility("id:appearance-theme-sea")?.checked).toBe("false");
});

test("system mode keeps following device scheme switches (setColorScheme receives raw mode)", async () => {
  const current = profile({
    appearance: { theme: "sea", mode: "system", festive_decorations: true },
  });
  const app = await launch("/me/appearance", signedInNetwork({ me: () => current }), {
    colorScheme: "dark",
  });
  await app.waitFor("id:appearance-page");
  await app.waitUntil(() => app.accessibility("id:appearance-theme-sea")?.checked === "true");
  // Device dark + system → sea dark primary.
  await app.waitUntil(() => border(app, "appearance-theme-sea").includes("#5fb8c9"));
  expect(app.accessibility("id:appearance-mode-system")?.checked).toBe("true");

  await app.setColorScheme("light");
  await app.waitUntil(() => border(app, "appearance-theme-sea").includes("#1d7a8c"));
  await app.setColorScheme("dark");
  await app.waitUntil(() => border(app, "appearance-theme-sea").includes("#5fb8c9"));
});

test("during a campaign dark mode uses the christmas dark table; turning decorations off returns to the user theme", async () => {
  let current = profile({
    appearance: { theme: "forest", mode: "dark", festive_decorations: true },
  });
  const network = signedInNetwork({
    me: () => current,
    onPatch: (body) => {
      current = profile({ appearance: body.appearance });
      return { status: 200, body: current };
    },
  });
  const app = await launch("/me/appearance", network, { time: FESTIVE_TIME });
  await app.waitFor("id:appearance-page");
  await app.waitFor("id:appearance-snow");
  await app.waitUntil(() => app.accessibility("id:appearance-theme-forest")?.checked === "true");
  // Christmas dark table is the snowy-night palette (primary #F2796B), not
  // forest dark (#7BC69B): the festive skin wins over the user palette.
  await app.waitUntil(() => border(app, "appearance-theme-forest").includes("#f2796b"));

  await app.press("id:appearance-festive-toggle");
  await app.waitUntil(() => !app.shows("id:appearance-snow"));
  await app.waitUntil(() => border(app, "appearance-theme-forest").includes("#7bc69b"));
  expect(app.accessibility("id:appearance-festive-toggle")?.checked).toBe("false");
});

test("a failed PATCH keeps the picked theme locally and shows the sync hint", async () => {
  const current = profile();
  const network = signedInNetwork({
    me: () => current,
    onPatch: () => problem(500, "internal_error"),
  });
  const app = await launch("/me/appearance", network);
  await app.waitFor("id:appearance-page");
  await app.press("id:appearance-theme-sakura");
  await app.waitFor("id:appearance-sync-hint");
  expect(app.accessibility("id:appearance-theme-sakura")?.checked).toBe("true");
  await app.waitUntil(() => border(app, "appearance-theme-sakura").includes("#b9475f"));
  expect(storedAppearance(app)).toEqual({
    theme: "sakura",
    mode: "system",
    festive_decorations: true,
  });
});

test("wide viewport lays the four palettes out in two columns", async () => {
  const app = await launch("/me/appearance", signedInNetwork({ me: () => profile() }), {
    width: 1280,
    height: 800,
  });
  await app.waitFor("id:appearance-page");
  const warm = app.layout("id:appearance-theme-warm");
  const forest = app.layout("id:appearance-theme-forest");
  const sea = app.layout("id:appearance-theme-sea");
  const sakura = app.layout("id:appearance-theme-sakura");
  expect(warm === null || forest === null || sea === null || sakura === null).toBe(false);
  if (warm !== null && forest !== null && sea !== null && sakura !== null) {
    // Same row for warm/forest and sea/sakura; the second row sits below.
    expect(Math.abs(warm.y - forest.y)).toBeLessThan(2);
    expect(forest.x).toBeGreaterThan(warm.x);
    expect(Math.abs(sea.y - sakura.y)).toBeLessThan(2);
    expect(sea.y).toBeGreaterThan(warm.y);
  }
});

// ---- guest home & warm-ui -------------------------------------------------

test("guest home follows a cached non-warm dark theme on first paint", async () => {
  const app = await launch("/", guestNetwork(), {
    width: 1000,
    colorScheme: "light",
    storage: {
      "gm:appearance": JSON.stringify({
        theme: "forest",
        mode: "dark",
        festive_decorations: true,
      }),
    },
  });
  await app.waitFor("id:guest-home");
  await app.waitUntil(() => background(app, "guest-home").includes("#101710"));
});

test("guest home in system mode follows device scheme changes", async () => {
  const app = await launch("/", guestNetwork(), {
    width: 1000,
    colorScheme: "dark",
    storage: {
      "gm:appearance": JSON.stringify({
        theme: "sea",
        mode: "system",
        festive_decorations: true,
      }),
    },
  });
  await app.waitFor("id:guest-home");
  await app.waitUntil(() => background(app, "guest-home").includes("#0d1719"));
  await app.setColorScheme("light");
  await app.waitUntil(() => background(app, "guest-home").includes("#f1f7f8"));
});

test("BrandMark and primary hover styles read the active theme tokens and follow system scheme", async () => {
  const app = await open("./component-test-entry.tsx", {
    platform: "web",
    width: 390,
    height: 844,
    colorScheme: "dark",
    storage: {},
    host: { params: { component: "theme-probe" } },
    network: {} as Net,
  });
  await app.waitFor("id:probe-brand");
  await app.waitUntil(() => background(app, "probe-brand").includes("#7bc69b"));
  await app.waitUntil(() => background(app, "probe-hover").includes("#7bc69b"));
  const hoverDark = app.viewStyle("id:probe-hover");
  expect(Math.abs((hoverDark?.opacity ?? 0) - 0.92)).toBeLessThan(0.01);

  await app.setColorScheme("light");
  await app.waitUntil(() => background(app, "probe-brand").includes("#2f6b4e"));
  await app.waitUntil(() => background(app, "probe-hover").includes("#2f6b4e"));
});
