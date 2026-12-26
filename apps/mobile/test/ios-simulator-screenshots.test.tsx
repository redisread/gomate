import { expect, test } from "nsh/test";
import { openDeterministic as open } from "../test-fixtures";
import type { App, StubRequest, StubResponse } from "nsh/test";
import { isHeadless, pressTab } from "./native-tab-support";

/**
 * Dual-mode screenshot test: the same assertions run headless (`nsh test`) and
 * on a real iOS Simulator (`nsh test --target ios --device <UDID>`). Headless
 * runs draw no pixels, so the first rejected `screenshot()` turns captures off
 * for the rest of the file while every assertion still runs. On the simulator
 * each `capture` writes a real PNG into the gitignored `.nsh/ios-screenshots/`
 * directory (relative to `apps/mobile`, the test's working directory).
 *
 * Everything here is offline: the fixture mounts the shared `GoMateApp` with a
 * fake runtime, and `network` stubs answer every request with fixed data. No
 * preview API, real account, or D1 row is touched.
 */

const FIXTURE = "./fixtures/ios-simulator-showcase.tsx";
const SHOT_DIR = ".nsh/ios-screenshots";
const ACCESS_TOKEN = "fixture-access-token";

const CITY = { id: "city-sz", name: "深圳" };
const TAG_1 = { id: "tag-1", name: "古建" };
const TAG_2 = { id: "tag-2", name: "摄影" };
const TAG_3 = { id: "tag-3", name: "户外" };
const TAG_4 = { id: "tag-4", name: "咖啡" };
const TAGS = [TAG_1, TAG_2, TAG_3, TAG_4];

const ME = {
  user_id: "u-me",
  name: "林默",
  nickname: "林默",
  email: "linmo@example.com",
  email_verified: true,
  avatar_url: null,
  bio: "周末爱逛老城区，喜欢拍照和速写。",
  gender: null,
  role: "user",
  status: "active",
  created_at: "2026-12-19T08:00:00.000Z",
  appearance: { theme: "warm", mode: "system", festive_decorations: true },
};

const CHRISTMAS_TIME = Date.parse("2026-12-25T04:00:00.000Z"); // Beijing 12:00

const LOCATION_1 = {
  id: "loc-1",
  region_id: "region-sz",
  name: "南头古城",
  description: "街巷里是城墙遗迹、老屋和小店。从南门牌坊走到中山公园，一路都能看到旧城的生活痕迹。",
  address: "深圳市南山区南头街道",
  suitable_activity_types: ["citywalk", "food_and_drink"],
  tags: [],
  images: [],
  open_activity_count: 2,
};
const LOCATION_2 = {
  id: "loc-2",
  region_id: "region-sz",
  name: "大鹏所城",
  description: "从城门走进青石小巷，海风会一路跟着你。",
  address: "深圳市大鹏新区大鹏街道",
  suitable_activity_types: ["citywalk", "travel"],
  tags: [],
  images: [],
  open_activity_count: 1,
};
const LOCATION_3 = {
  id: "loc-3",
  region_id: "region-sz",
  name: "深圳湾公园",
  description: "沿海骑行道和日落草坪，适合慢慢走一个下午。",
  address: "深圳市南山区滨海大道",
  suitable_activity_types: ["citywalk"],
  tags: [],
  images: [],
  open_activity_count: 0,
};
const LOCATIONS = [LOCATION_1, LOCATION_2, LOCATION_3];

function activity(overrides: Record<string, unknown> = {}) {
  return {
    id: "act-1",
    title: "南头古城巷弄散步",
    description:
      "从南门牌坊走到中山公园，约 2 公里。沿途看看旧城墙、老骑楼和街角小店，走累了就找家咖啡馆坐坐。",
    type: "citywalk",
    tags: [TAG_1, TAG_2],
    primary_location: {
      id: "loc-1",
      name: "南头古城",
      address: "深圳市南山区南头街道",
      cover_image: null,
    },
    is_multi_stop: false,
    starts_at: "2026-12-26T06:30:00.000Z",
    ends_at: "2026-12-26T08:00:00.000Z",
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

const ACTIVITY_1 = activity();
const ACTIVITY_2 = activity({
  id: "act-2",
  title: "南头古城街角速写",
  description: "带上速写本，在古城街角画下老屋与光影，零基础也欢迎。",
  tags: [TAG_1, TAG_2],
  capacity: 6,
  going_count: 2,
  spots_left: 4,
  host: { nickname: "阿墨", avatar_url: null },
});
const ACTIVITY_3 = activity({
  id: "act-3",
  title: "大鹏所城海边慢走",
  description: "从古城门走到海边栈道，看看旧炮台和海上的日落。",
  type: "travel",
  tags: [TAG_3],
  primary_location: {
    id: "loc-2",
    name: "大鹏所城",
    address: "深圳市大鹏新区大鹏街道",
    cover_image: null,
  },
  capacity: 4,
  going_count: 4,
  spots_left: 0,
  recruitment_open: false,
  host: { nickname: "阿海", avatar_url: null },
});
const ACTIVITIES = [ACTIVITY_1, ACTIVITY_2, ACTIVITY_3];

const VIEWER = {
  role: "none",
  joined: false,
  membership: null,
  conversation_id: null,
  left_reason: null,
  can_join: true,
  can_leave: false,
  can_confirm: false,
  can_edit: false,
  can_cancel: false,
  can_remove_members: false,
  can_read_group: false,
  can_ask_host: false,
  can_view_members: false,
};

function detail(item: typeof ACTIVITY_1) {
  return { ...item, viewer: VIEWER };
}

type Net = Record<string, StubResponse | ((request: StubRequest) => StubResponse)>;

function header(request: StubRequest, name: string): string | null {
  const headers = request.headers ?? {};
  const key = Object.keys(headers).find((entry) => entry.toLowerCase() === name);
  return key ? (headers[key] ?? null) : null;
}

function ok(body: unknown): StubResponse {
  return { status: 200, body };
}

function network(): Net {
  let me: Record<string, unknown> = ME;
  return {
    "GET */v1/me": (request) => {
      if (header(request, "authorization") !== `Bearer ${ACCESS_TOKEN}`) {
        return {
          status: 401,
          body: {
            type: "urn:gomate:problem:unauthenticated",
            title: "unauthenticated",
            status: 401,
            code: "unauthenticated",
          },
        };
      }
      return ok(me);
    },
    "PATCH */v1/me": (request) => {
      if (header(request, "authorization") !== `Bearer ${ACCESS_TOKEN}`) {
        return {
          status: 401,
          body: {
            type: "urn:gomate:problem:unauthenticated",
            title: "unauthenticated",
            status: 401,
            code: "unauthenticated",
          },
        };
      }
      const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
      const appearance = body.appearance;
      if (typeof appearance === "object" && appearance !== null) {
        me = { ...me, appearance };
      }
      return ok(me);
    },
    "GET */v1/cities": ok({ items: [CITY] }),
    "GET */v1/tags": ok({ items: TAGS }),
    "GET */v1/me/unread": ok({ total: 2, direct: 1, activity_group: 1, notices: 0 }),
    "GET */v1/me/activities?*": ok({ items: [], next_cursor: null }),
    "GET */v1/activities?*": (request) => {
      const locationId = new URL(request.url).searchParams.get("location_id");
      if (locationId === "loc-1") return ok({ items: [ACTIVITY_1, ACTIVITY_2], next_cursor: null });
      if (locationId === "loc-2") return ok({ items: [ACTIVITY_3], next_cursor: null });
      return ok({ items: ACTIVITIES, next_cursor: null });
    },
    "GET */v1/activities/act-1": ok(detail(ACTIVITY_1)),
    "GET */v1/activities/act-2": ok(detail(ACTIVITY_2)),
    "GET */v1/activities/act-3": ok(detail(ACTIVITY_3)),
    "GET */v1/locations?*": ok({ items: LOCATIONS, next_cursor: null }),
    "GET */v1/locations/loc-1": ok(LOCATION_1),
    "GET */v1/locations/loc-2": ok(LOCATION_2),
    "GET */v1/locations/loc-3": ok(LOCATION_3),
    "GET */v1/conversations?*": ok({ items: [], next_cursor: null }),
    "GET */v1/notices?*": ok({ items: [], next_cursor: null, unread_count: 0 }),
  };
}

function openShowcase(mode: "guest" | "signedIn", now?: number): Promise<App> {
  return open(FIXTURE, {
    colorScheme: "light",
    host: { params: now === undefined ? { mode } : { mode, now } },
    network: network(),
    storage: {},
  });
}

let canCaptureScreenshots = true;

async function capture(app: App, name: string): Promise<void> {
  if (!canCaptureScreenshots) return;
  try {
    await app.wait(500);
    await app.screenshot(`${SHOT_DIR}/${name}`);
  } catch {
    // Headless runs draw nothing and reject screenshot(): skip later captures,
    // keep running the assertions below.
    canCaptureScreenshots = false;
  }
}

test("guest home: safe areas, public lists, and sign-in entry render", async () => {
  const app = await openShowcase("guest");
  await app.waitFor("id:guest-login");
  await app.waitFor("id:discover-summary");
  await app.waitFor("id:activity-card-act-1");

  expect(app.shows("id:guest-login")).toBe(true);
  expect(app.shows("id:bottom-nav")).toBe(true);
  expect(app.shows("id:app-shell")).toBe(true);
  expect(app.texts()).toContain("南头古城巷弄散步");
  expect(app.texts().some((text) => text.includes("深圳"))).toBe(true);

  await capture(app, "01-guest-home.png");
}, 120_000);

test("in-app login: form, password input and sign-in stay reachable with the keyboard", async () => {
  const app = await openShowcase("guest");
  await app.waitFor("id:guest-login");
  await app.press("id:guest-login");
  await app.waitFor("id:login-page");
  await app.waitFor("id:login-title");

  expect(app.texts()).toContain("登录 GoMate");
  expect(app.shows("id:login-oauth-footer")).toBe(false);
  expect(app.shows("id:native-waiting")).toBe(false);
  expect(app.shows("id:native-cancel")).toBe(false);

  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  expect(app.value("id:email")).toBe("linmo@example.com");
  expect(app.value("id:password")).toBe("secret123");
  expect(app.enabled("id:sign-in")).toBe(true);
  await capture(app, "02-login.png");

  await app.press("id:sign-in");
  await app.waitFor("id:app-shell");
  await app.waitFor("id:discover-summary");
  expect(app.texts()).toContain("深圳 · 3 个活动可加入");
}, 120_000);

test("signed-in flow: discover, activity detail back, place detail back, and me", async () => {
  const app = await openShowcase("signedIn");
  const headless = isHeadless(app);
  await app.waitFor("id:app-shell");
  await app.waitFor("id:discover-summary");
  await app.waitFor("id:activity-card-act-1");
  await app.waitFor("id:filter-tags-open");

  expect(app.texts()).toContain("深圳 · 3 个活动可加入");
  expect(app.shows("id:bottom-nav")).toBe(true);
  expect(app.shows("id:sidebar")).toBe(false);
  expect(app.shows("id:guest-home")).toBe(false);
  await capture(app, "03-discover.png");
  await app.press("id:filter-tags-open");
  await app.waitFor("id:tag-sheet");
  await capture(app, "03b-discover-tag-sheet.png");
  await app.press("id:tag-sheet-close");
  await app.waitUntil(() => !app.shows("id:tag-sheet"));

  // #45: activity detail shows a back entry and returns to discover.
  await app.press("id:activity-card-act-1");
  await app.waitFor("id:activity-back");
  await app.waitFor("id:activity-title");
  await app.waitFor("id:activity-host");
  expect(app.texts()).toContain("南头古城巷弄散步");
  expect(app.texts()).toContain("活动详情 / 城市漫步");
  await capture(app, "04-activity-detail.png");

  await app.press("id:activity-back");
  await app.waitFor("id:discover-summary");
  await app.waitFor("id:activity-card-act-1");
  expect(app.shows("id:activity-back")).toBe(false);

  // #45: place detail shows a back entry and returns to the places list.
  await pressTab(app, "places", headless);
  await app.waitFor("id:location-card-loc-1");
  await app.press("id:location-card-loc-1");
  await app.waitFor("id:place-back");
  await app.waitFor("id:place-name");
  await app.waitFor("id:activity-card-act-1");
  expect(app.texts()).toContain("地点 · 详细介绍");
  expect(app.texts()).toContain("南头古城");
  await capture(app, "05-place-detail.png");

  await app.press("id:place-back");
  await app.waitFor("id:location-card-loc-1");
  expect(app.shows("id:place-back")).toBe(false);

  await pressTab(app, "me", headless);
  await app.waitFor("id:me-content");
  await app.waitFor("id:me-nickname");
  await app.waitFor("id:me-email");
  expect(app.texts()).toContain("林默");
  expect(app.texts()).toContain("linmo@example.com");
  await capture(app, "06-me.png");

  // Sign-out confirmation dialog.
  await app.press("id:sign-out");
  await app.waitFor("id:confirm-dialog");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("退出当前账号？");
  await capture(app, "07-signout-confirm.png");

  await app.press("id:confirm-cancel");
  await app.waitFor("id:me-content");
  expect(app.shows("id:confirm-dialog")).toBe(false);
}, 120_000);

// Task #58: Christmas campaign. The fixture pins the wall clock so the real
// simulator and the headless engine both render the festive skin.
test("christmas guest home: decorations render and snow does not block the sign-in button", async () => {
  const app = await openShowcase("guest", CHRISTMAS_TIME);
  await app.waitFor("id:guest-login");
  await app.waitFor("id:festive-snow-cap-topbar-narrow");
  await app.waitFor("id:appearance-snow");
  expect(app.shows("id:festive-tree")).toBe(true);
  expect(app.shows("id:festive-hat-logo")).toBe(true);
  expect(app.shows("id:guest-footer")).toBe(false);
  await capture(app, "08-christmas-guest.png");

  // Tapping the top-bar button under the full-screen snow layer proves
  // pointer-events: none reaches the native view.
  await app.press("id:guest-login");
  await app.waitFor("id:login-page");
  await app.waitFor("id:festive-tree");
  await capture(app, "09-christmas-login.png");
}, 120_000);

test("christmas signed-in flow: discover, me hat, appearance page toggle and back", async () => {
  const app = await openShowcase("signedIn", CHRISTMAS_TIME);
  const headless = isHeadless(app);
  await app.waitFor("id:app-shell");
  await app.waitFor("id:discover-summary");
  await app.waitFor("id:appearance-snow");
  expect(app.shows("id:festive-tree")).toBe(true);
  expect(app.shows("id:festive-hat-logo")).toBe(true);
  await capture(app, "10-christmas-discover.png");

  // The card sits under the snow overlay; pressing it must reach discover.
  await app.press("id:activity-card-act-1");
  await app.waitFor("id:activity-title");
  await app.press("id:activity-back");
  await app.waitFor("id:discover-summary");

  await pressTab(app, "me", headless);
  await app.waitFor("id:me-account-card");
  await app.waitFor("id:festive-hat-avatar");
  await capture(app, "11-christmas-me.png");

  await app.press("id:me-settings-row");
  await app.waitFor("id:appearance-page");
  expect(app.texts()).toContain("当前：圣诞节限定 · 至 12-25 23:59");
  expect(app.texts()).toContain("已开启");
  await capture(app, "12-christmas-appearance.png");

  await app.press("id:appearance-festive-toggle");
  await app.waitUntil(() => !app.shows("id:appearance-snow"));
  expect(app.texts()).toContain("已关闭");
  await capture(app, "13-christmas-off.png");

  await app.press("id:appearance-back");
  await app.waitFor("id:me-account-card");
  expect(app.shows("id:festive-hat-avatar")).toBe(false);
}, 120_000);
