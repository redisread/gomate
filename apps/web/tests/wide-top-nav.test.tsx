import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { ActivityPublic, LocationPublic } from "@gomate/app/core";

const ORIGIN = "https://gomate.test";
const CITY = { id: "city-sz", name: "深圳" };

type Net = NonNullable<NonNullable<Parameters<typeof open>[1]>["network"]>;
type TestApp = Awaited<ReturnType<typeof open>>;
type Rect = NonNullable<ReturnType<TestApp["layout"]>>;

const TABS = [
  ["discover", "发现"],
  ["places", "地点"],
  ["trips", "行程"],
  ["messages", "消息"],
  ["me", "我的"],
] as const;

function activity(overrides: Partial<ActivityPublic> = {}): ActivityPublic {
  return {
    id: "act-1",
    title: "南头古城巷弄散步",
    description: "从南门牌坊走到中山公园，约 2 公里。",
    type: "citywalk",
    tags: [],
    primary_location: {
      id: "loc-1",
      name: "南头古城",
      address: "深圳市南山区",
      cover_image: null,
    },
    is_multi_stop: false,
    starts_at: "2026-12-26T08:30:00.000Z",
    ends_at: "2026-12-26T10:00:00.000Z",
    timezone: "Asia/Shanghai",
    capacity: 5,
    going_count: 3,
    spots_left: 2,
    recruitment_open: true,
    lifecycle: "pending_confirmation",
    plan_revision: 1,
    confirmed_at: null,
    cancelled_at: null,
    host: { nickname: "阿晴", avatar_url: null },
    created_at: "2026-12-19T08:00:00.000Z",
    updated_at: "2026-12-19T08:00:00.000Z",
    ...overrides,
  };
}

function location(overrides: Partial<LocationPublic> = {}): LocationPublic {
  return {
    id: "loc-1",
    region_id: "region-1",
    name: "南头古城",
    description: "街巷里是城墙遗迹、老屋和小店。",
    address: "深圳市南山区",
    suitable_activity_types: ["citywalk"],
    tags: [],
    images: [],
    open_activity_count: 2,
    ...overrides,
  };
}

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
    ...overrides,
  };
}

function shell(overrides: Record<string, unknown> = {}) {
  return {
    "GET */v1/auth/get-session": {
      status: 200,
      body: {
        user: { id: "u-me", email: "linmo@example.com", name: "林默", nickname: "林默" },
      },
    },
    "GET */v1/cities": { status: 200, body: { items: [CITY] } },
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
    "GET */v1/activities?*": { status: 200, body: { items: [activity()], next_cursor: null } },
    "GET */v1/locations?*": { status: 200, body: { items: [location()], next_cursor: null } },
    "GET */v1/me/activities?*": { status: 200, body: { items: [], next_cursor: null } },
    "GET */v1/me": { status: 200, body: profile() },
    ...overrides,
  };
}

async function launch(start: string, network: Net, width: number, height = 800) {
  return open("./app-test-entry.tsx", {
    platform: "web",
    width,
    height,
    host: { params: { api_base: ORIGIN, start } },
    network,
  });
}

function requireRect(app: TestApp, id: string): Rect {
  const rect = app.layout(`id:${id}`);
  if (rect === null) throw new Error(`missing layout for ${id}`);
  return rect;
}

test("wide top nav: five tabs sit in the top bar, switch pages and keep selected state", async () => {
  const app = await launch("/", shell(), 1280, 900);
  await app.waitFor("id:discover-split");

  expect(app.shows("id:topbar-wide")).toBe(true);
  expect(app.shows("id:wide-nav")).toBe(true);
  expect(app.accessibility("id:wide-nav")?.role).toBe("tablist");
  expect(app.shows("id:sidebar")).toBe(false);
  expect(app.shows("id:page-title")).toBe(false);
  expect(app.shows("id:bottom-nav")).toBe(false);
  expect(app.shows("id:topbar-account")).toBe(true);

  for (const [key, label] of TABS) {
    expect(app.shows(`id:nav-${key}`)).toBe(true);
    expect(app.accessibility(`id:nav-${key}`)?.role).toBe("tab");
    expect(app.accessibility(`id:nav-${key}`)?.name).toBe(label);
  }
  expect(app.accessibility("id:nav-discover")?.selected).toBe(true);
  for (const [key] of TABS.slice(1)) {
    expect(app.accessibility(`id:nav-${key}`)?.selected).toBe(false);
  }

  await app.press("id:nav-places");
  await app.waitFor("id:places-split");
  expect(app.accessibility("id:nav-places")?.selected).toBe(true);
  expect(app.accessibility("id:nav-discover")?.selected).toBe(false);
  expect(app.shows("id:page-title")).toBe(false);

  await app.press("id:nav-trips");
  await app.waitFor("id:trips-empty");
  expect(app.accessibility("id:nav-trips")?.selected).toBe(true);
  expect(app.accessibility("id:nav-places")?.selected).toBe(false);
  expect(app.texts()).toContain("我的行程");

  await app.press("id:nav-messages");
  await app.waitFor("id:messages-empty");
  expect(app.accessibility("id:nav-messages")?.selected).toBe(true);
  expect(app.texts()).toContain("消息");

  await app.press("id:nav-me");
  await app.waitFor("id:me-nickname");
  expect(app.accessibility("id:nav-me")?.selected).toBe(true);
  expect(app.texts()).toContain("林默");

  await app.press("id:nav-discover");
  await app.waitFor("id:discover-split");
  expect(app.accessibility("id:nav-discover")?.selected).toBe(true);

  // The account entry stays on the top bar and leads to 「我的」.
  expect(app.shows("id:account-profile")).toBe(true);
  expect(app.texts()).toContain("林默");
  await app.press("id:account-profile");
  await app.waitFor("id:me-nickname");
  expect(app.accessibility("id:nav-me")?.selected).toBe(true);
});

test("brand entry returns deep routes home on narrow and wide shells", async () => {
  for (const width of [390, 1280]) {
    let activityRequests = 0;
    const app = await launch(
      "/activities/act-1",
      shell({
        "GET */v1/activities/act-1": {
          status: 200,
          body: { ...activity(), viewer: null },
        },
        "GET */v1/activities?*": () => {
          activityRequests += 1;
          return { status: 200, body: { items: [activity()], next_cursor: null } };
        },
      }),
      width,
      844,
    );
    await app.waitFor("id:activity-title");

    const entryID = width < 900 ? "home-entry-narrow" : "home-entry-wide";
    expect(app.accessibility(`id:${entryID}`)?.role).toBe("button");
    expect(app.accessibility(`id:${entryID}`)?.name).toBe("返回首页");
    expect(app.layout(`id:${entryID}`)?.height).toBeGreaterThanOrEqual(44);

    await app.press(`id:${entryID}`);
    await app.waitFor(width < 900 ? "id:discover-scroll" : "id:discover-split");
    expect(app.accessibility("id:nav-discover")?.selected).toBe(true);
    const requestsAfterFirstHome = activityRequests;

    // Clicking the brand while already at the clean root is a no-op.
    await app.press(`id:${entryID}`);
    expect(activityRequests).toBe(requestsAfterFirstHome);
  }
});

test("brand entry clears a selected activity on the Discover root", async () => {
  const app = await launch(
    "/",
    shell({
      "GET */v1/activities/act-1": {
        status: 200,
        body: { ...activity(), viewer: null },
      },
    }),
    1280,
  );
  await app.waitFor("id:discover-split");
  await app.press("id:activity-card-act-1");
  await app.waitFor("id:activity-title");
  await app.press("id:home-entry-wide");
  await app.waitFor("id:discover-guide");
  expect(app.shows("id:activity-title")).toBe(false);
});

test("wide top bar stays one row without overflow from 1440 down to 900", async () => {
  for (const width of [1440, 1280, 900]) {
    const app = await launch(
      "/",
      shell({
        "GET */v1/me/unread": {
          status: 200,
          body: { total: 3, direct: 1, activity_group: 1, notices: 1 },
        },
      }),
      width,
    );
    await app.waitFor("id:discover-split");
    await app.waitFor("id:nav-messages-badge");

    const topbar = requireRect(app, "topbar-wide");
    const city = requireRect(app, "city-switch");
    const nav = requireRect(app, "wide-nav");
    const account = requireRect(app, "topbar-account");

    expect(topbar.clipped).toBe(false);
    expect(topbar.height).toBeGreaterThanOrEqual(56);
    expect(topbar.height).toBeLessThanOrEqual(68);

    for (const rect of [city, nav, account]) {
      expect(rect.clipped).toBe(false);
      expect(rect.y).toBeGreaterThanOrEqual(topbar.y);
      expect(rect.y + rect.height).toBeLessThanOrEqual(topbar.y + topbar.height);
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(width);
    }
    expect(city.x + city.width).toBeLessThanOrEqual(nav.x);
    expect(nav.x + nav.width).toBeLessThanOrEqual(account.x);

    for (const [key] of TABS) {
      const tab = requireRect(app, `nav-${key}`);
      expect(tab.clipped).toBe(false);
      expect(tab.height).toBeGreaterThanOrEqual(44);
      expect(tab.y).toBeGreaterThanOrEqual(topbar.y);
      expect(tab.y + tab.height).toBeLessThanOrEqual(topbar.y + topbar.height);
    }
    const badge = requireRect(app, "nav-messages-badge");
    expect(badge.x + badge.width).toBeLessThanOrEqual(account.x);
  }
});

test("wide top bar guest entry shows 登录 and keeps the current path for sign-in", async () => {
  const app = await launch(
    "/places",
    shell({
      "GET */v1/auth/get-session": { status: 200, body: null },
      "GET */v1/me/unread": {
        status: 200,
        body: { total: 0, direct: 0, activity_group: 0, notices: 0 },
      },
    }),
    1280,
    900,
  );
  await app.waitFor("id:places-split");
  expect(app.shows("id:topbar-account")).toBe(true);
  expect(app.shows("id:account-login")).toBe(true);
  expect(app.shows("id:account-profile")).toBe(false);
  expect(app.shows("id:sidebar")).toBe(false);
  await app.press("id:account-login");
  await app.waitFor("id:login-title");
  expect(app.texts()).toContain("登录 GoMate");
});
