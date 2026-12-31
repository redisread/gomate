import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { AccessibilityNode } from "nsh/test";
import type { ActivityDetail, ActivityPublic, LocationPublic } from "@gomate/app/core";
import { guestColorsForTheme } from "@gomate/app/appearance";
import { GUEST_COLORS } from "@gomate/app/guest-home";
import { activityTypeLabel } from "@gomate/app/core";
import {
  OFF_CAMPAIGN_NOW,
  ORIGIN,
  makeActivity,
  makePlace as place,
  trpcCalls,
  type Net,
  type Req,
} from "./test-fixtures";

const CITY_SZ = { id: "city-sz", name: "深圳" };
const CITY_GZ = { id: "city-gz", name: "广州" };

type TestApp = Awaited<ReturnType<typeof open>>;

function activity(id: string, overrides: Partial<ActivityPublic> = {}): ActivityPublic {
  return makeActivity({ id, title: `活动 ${id}`, description: "描述", ...overrides });
}

function szPlaces(): LocationPublic[] {
  return [
    place("loc-1", {
      name: "南头古城",
      description: "街巷里是城墙遗迹、老屋和小店。",
      suitable_activity_types: ["citywalk", "hiking"],
      open_activity_count: 2,
    }),
    place("loc-2", {
      name: "大鹏所城",
      description: "从城门走进青石小巷。",
      suitable_activity_types: ["citywalk", "citywalk"],
      open_activity_count: 0,
    }),
    place("loc-3", {
      name: "深圳湾公园",
      description: "沿着海滨栈道走到红树林。",
      suitable_activity_types: ["hiking"],
      open_activity_count: 1,
    }),
    place("loc-4", {
      name: "华侨城创意园",
      description: "旧厂房里的小店和展览。",
      suitable_activity_types: ["citywalk", "food_and_drink", "hiking"],
      open_activity_count: 0,
    }),
    place("loc-5", {
      name: "蛇口老街",
      description: "海风和老街小吃。",
      suitable_activity_types: ["food_and_drink"],
      open_activity_count: 0,
    }),
  ];
}

function gzPlaces(): LocationPublic[] {
  return [
    place("loc-g1", {
      name: "沙面岛",
      description: "珠江边上的老建筑和树荫。",
      suitable_activity_types: ["citywalk"],
      open_activity_count: 1,
    }),
    place("loc-g2", {
      name: "陈家祠",
      description: "屋脊上的彩绘和砖雕。",
      suitable_activity_types: ["citywalk"],
      open_activity_count: 0,
    }),
  ];
}

/** API order deliberately differs from the hot-activity order. */
function szActivities(): ActivityPublic[] {
  return [
    activity("act-5", {
      title: "最少的一场",
      going_count: 1,
      spots_left: 4,
      starts_at: "2026-12-20T01:00:00.000Z",
      ends_at: "2026-12-20T03:00:00.000Z",
    }),
    activity("act-4", {
      title: "同票同时间乙",
      going_count: 3,
      spots_left: 2,
      starts_at: "2026-12-26T10:00:00.000Z",
    }),
    activity("act-3", {
      title: "同票同时间甲",
      going_count: 3,
      spots_left: 2,
      starts_at: "2026-12-26T10:00:00.000Z",
    }),
    activity("act-2", {
      title: "同票较早",
      going_count: 3,
      spots_left: 2,
      starts_at: "2026-12-26T09:00:00.000Z",
    }),
    activity("act-1", {
      title: "人最多的一场",
      going_count: 5,
      spots_left: 0,
      starts_at: "2026-12-26T08:00:00.000Z",
    }),
  ];
}

function gzActivities(): ActivityPublic[] {
  return [
    activity("gact-1", {
      id: "gact-1",
      title: "珠江边夜跑",
      going_count: 2,
      spots_left: 3,
      starts_at: "2026-12-26T12:00:00.000Z",
    }),
    activity("gact-2", {
      id: "gact-2",
      title: "广州早茶拼桌",
      going_count: 1,
      spots_left: 4,
      starts_at: "2026-12-27T01:00:00.000Z",
    }),
  ];
}

function signedInUser() {
  return {
    id: "u-me",
    email: "linmo@example.com",
    name: "林默",
    nickname: "林默",
  };
}

function baseNetwork(overrides: Record<string, unknown> = {}): Net {
  const network: Record<string, unknown> = {
    "GET */v1/auth/get-session": { status: 200, body: null },
    "GET */v1/cities": { status: 200, body: { items: [CITY_SZ, CITY_GZ] } },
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
    "GET */v1/locations?*": (request: Req) => {
      const city = new URL(request.url).searchParams.get("city_id");
      return {
        status: 200,
        body: { items: city === "city-gz" ? gzPlaces() : szPlaces(), next_cursor: null },
      };
    },
    "GET */v1/activities?*": (request: Req) => {
      const city = new URL(request.url).searchParams.get("city_id");
      return {
        status: 200,
        body: { items: city === "city-gz" ? gzActivities() : szActivities(), next_cursor: null },
      };
    },
  };
  for (const item of [...szPlaces(), ...gzPlaces()]) {
    network[`GET */v1/locations/${item.id}`] = { status: 200, body: item };
  }
  for (const item of [...szActivities(), ...gzActivities()]) {
    const detail: ActivityDetail = { ...item, viewer: null };
    network[`GET */v1/activities/${item.id}`] = { status: 200, body: detail };
  }
  return { ...network, ...overrides } as Net;
}

async function launch(
  start: string,
  network: Net,
  options: {
    width?: number;
    height?: number;
    reducedMotion?: boolean;
    storage?: Record<string, string>;
    colorScheme?: "light" | "dark";
    now?: number;
  } = {},
) {
  return open("./app-test-entry.tsx", {
    platform: "web",
    width: options.width ?? 1280,
    height: options.height ?? 844,
    host: { params: { api_base: ORIGIN, start, now: options.now ?? OFF_CAMPAIGN_NOW } },
    network,
    reducedMotion: options.reducedMotion ?? false,
    colorScheme: options.colorScheme ?? "light",
    ...(options.storage === undefined ? {} : { storage: options.storage }),
  });
}

const RICH_NAME = "梅沙尖";
const RICH_TAGLINE = "360度观景平台";
const RICH_DESC =
  "梅沙尖海拔753米，是深圳第四高峰。山顶视野开阔，可360度俯瞰盐田港、大梅沙、梧桐山、七娘山等美景。山上常年云雾缭绕，如同仙境，是深圳不可多得的观景胜地。";
const RICH_ROUTE = "另有路线：三洲田线（适中/3-4h/6km）";
const RICH_DESCRIPTION = `${RICH_TAGLINE}\n\n${RICH_DESC}\n\n${RICH_ROUTE}`;
const SHORT_DESCRIPTION = "街巷里是城墙遗迹、老屋和小店。";

function richPlace(overrides: Partial<LocationPublic> = {}): LocationPublic {
  return place("loc-rich", {
    name: "梅沙尖",
    description: RICH_DESCRIPTION,
    suitable_activity_types: ["hiking", "citywalk", "food_and_drink"],
    open_activity_count: 2,
    images: [],
    ...overrides,
  });
}

function shortPlace(overrides: Partial<LocationPublic> = {}): LocationPublic {
  return place("loc-short", {
    name: "南头古城",
    description: SHORT_DESCRIPTION,
    suitable_activity_types: ["citywalk"],
    open_activity_count: 0,
    images: [],
    ...overrides,
  });
}

function singlePlaceNetwork(item: LocationPublic): Net {
  return baseNetwork({
    "GET */v1/locations?*": { status: 200, body: { items: [item], next_cursor: null } },
    [`GET */v1/locations/${item.id}`]: { status: 200, body: item },
    "GET */v1/activities?*": { status: 200, body: { items: [], next_cursor: null } },
  });
}

interface TreeNode {
  type?: string | null;
  testID?: string | null;
  children?: TreeNode[] | null;
}

function imageCount(node: TreeNode): number {
  let count = node.type === "image" ? 1 : 0;
  for (const child of node.children ?? []) count += imageCount(child);
  return count;
}

function findNode(nodes: TreeNode[], testID: string): TreeNode | null {
  for (const node of nodes) {
    if (node.testID === testID) return node;
    const found = findNode(node.children ?? [], testID);
    if (found) return found;
  }
  return null;
}

/** Image nodes inside the view with `testID`; `-1` when the view is absent. */
function imagesIn(app: TestApp, testID: string): number {
  const node = findNode(app.layoutTree() as unknown as TreeNode[], testID);
  return node ? imageCount(node) : -1;
}

function lower(value: string | null | undefined): string {
  return (value ?? "").toLowerCase();
}

function colorMatches(actual: string | null | undefined, expected: string): boolean {
  const value = lower(actual);
  const target = expected.toLowerCase();
  return value === target || value === `${target}ff`;
}

function resultName(app: TestApp): string {
  return app.accessibility("id:guest-result-name")?.name ?? "";
}

function walkA11y(
  node: AccessibilityNode | null | undefined,
  visit: (node: AccessibilityNode) => void,
): void {
  if (!node) return;
  visit(node);
  for (const child of node.children ?? []) walkA11y(child, visit);
}

function pos(texts: string[], value: string): number {
  return texts.indexOf(value);
}

test("guest home gating, startup state, session failure and signed-in D01", async () => {
  const guestApp = await launch("/", baseNetwork());
  await guestApp.waitFor("id:guest-home");
  expect(guestApp.shows("id:guest-home-wide")).toBe(true);
  expect(guestApp.shows("id:bottom-nav")).toBe(false);
  expect(guestApp.shows("id:sidebar")).toBe(false);
  expect(guestApp.shows("id:app-shell")).toBe(false);
  expect(guestApp.texts()).toContain("深圳 ⌄");
  expect(guestApp.texts()).toContain("周末号外 · 深圳");
  expect(guestApp.texts()).toContain(
    "把周末交给一点偶然：挑一个地点，看看那里正在发生的活动，再决定要不要一起去。",
  );
  expect(guestApp.texts()).not.toContain("浏览公开地点和活动无需登录");
  expect(guestApp.texts()).toContain("下一站，交给一点偶然");
  expect(guestApp.texts()).toContain("深圳 · 5 个地点");
  expect(guestApp.texts()).toContain("会遇见怎样的风景？");
  expect(guestApp.texts()).toContain("从深圳的 5 个好去处里随机抽一签，不看热度，全凭缘分。");
  expect(guestApp.texts()).toContain("帮我选个地方");
  expect(guestApp.texts()).toContain("每个地方机会均等，不拼热度");
  expect(guestApp.texts()).toContain("准备出门了吗？");
  expect(guestApp.texts()).toContain(
    "登录后就能报名加入、发起自己的活动，并在活动群里和大家对齐安排。",
  );
  expect(guestApp.texts()).not.toContain("先认个门");
  expect(guestApp.texts()).not.toContain("都在那儿等你");
  expect(guestApp.texts()).toContain("发现有趣的地方，找到同行的人。");
  expect(guestApp.texts()).toContain("© 2026 GoMate 版权所有");
  expect(guestApp.texts()).toContain("回到顶部");
  expect(guestApp.texts()).toContain("关于我们");
  expect(guestApp.shows("id:guest-about-link")).toBe(true);
  expect(guestApp.shows("id:guest-back-to-top")).toBe(true);
  expect(guestApp.shows("id:guest-festive-toggle")).toBe(false);
  expect(guestApp.shows("id:guest-hero-draw")).toBe(false);
  expect(guestApp.shows("id:guest-result-card")).toBe(false);
  const hero = guestApp.accessibility("id:guest-hero-title");
  expect(hero?.level).toBe(1);
  expect(hero?.role).toBe("header");
  expect(hero?.name ?? "").toContain("还没想好去哪？");
  expect(hero?.name ?? "").toContain("先挑个地方看看。");
  expect(hero?.name ?? "").not.toContain("先抽一个地方");

  const discoverApp = await launch("/discover", baseNetwork());
  await discoverApp.waitFor("id:guest-home");
  expect(discoverApp.texts()).toContain("深圳 · 5 个地点");
  expect(discoverApp.shows("id:bottom-nav")).toBe(false);

  // While the session check is pending only the quiet startup state shows,
  // and public pools are not requested yet.
  const startupApp = await launch(
    "/",
    baseNetwork({
      "GET */v1/auth/get-session": { status: 200, delay: 500, body: null },
    }),
  );
  expect(startupApp.shows("id:session-startup")).toBe(true);
  expect(startupApp.texts()).toContain("加载中…");
  expect(startupApp.shows("id:guest-home")).toBe(false);
  expect(startupApp.shows("id:bottom-nav")).toBe(false);
  expect(startupApp.shows("id:sidebar")).toBe(false);
  expect(
    startupApp
      .requests()
      .some(
        (request) =>
          request.url.includes("/v1/locations") || request.url.includes("/v1/activities"),
      ),
  ).toBe(false);
  await startupApp.waitFor("id:guest-home");
  await startupApp.waitFor("id:guest-draw-count");

  // A failed session check is treated as a guest.
  const failedSessionApp = await launch(
    "/",
    baseNetwork({ "GET */v1/auth/get-session": { error: "offline" } }),
  );
  await failedSessionApp.waitFor("id:guest-home");
  expect(failedSessionApp.shows("id:session-startup")).toBe(false);

  const memberApp = await launch(
    "/",
    baseNetwork({
      "GET */v1/auth/get-session": { status: 200, body: { user: signedInUser() } },
    }),
  );
  await memberApp.waitFor("id:discover-summary");
  await memberApp.waitFor("id:activity-card-act-1");
  expect(memberApp.shows("id:guest-home")).toBe(false);
  expect(memberApp.shows("id:app-shell")).toBe(true);
});

test("hot activities and places follow the display rules and expand/collapse", async () => {
  const app = await launch("/", baseNetwork());
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-activity-act-1");
  await app.waitFor("id:guest-place-loc-1");

  // Hot activities: going_count desc, starts_at asc, id asc, top 3.
  const hotTexts = app.texts();
  expect(app.shows("id:guest-activity-act-1")).toBe(true);
  expect(app.shows("id:guest-activity-act-2")).toBe(true);
  expect(app.shows("id:guest-activity-act-3")).toBe(true);
  expect(app.shows("id:guest-activity-act-4")).toBe(false);
  expect(app.shows("id:guest-activity-act-5")).toBe(false);
  expect(pos(hotTexts, "人最多的一场")).toBeGreaterThan(-1);
  expect(pos(hotTexts, "同票较早")).toBeGreaterThan(pos(hotTexts, "人最多的一场"));
  expect(pos(hotTexts, "同票同时间甲")).toBeGreaterThan(pos(hotTexts, "同票较早"));
  expect(hotTexts).toContain("南头古城 · 阿晴发起");
  expect(hotTexts).toContain("5/5 · 还空着 0 个位");
  expect(hotTexts).toContain("3/5 · 还空着 2 个位");
  expect(hotTexts).toContain("这几天大家报名最多的几场，都还空着位");
  expect(hotTexts).toContain("全部活动 →");
  expect(hotTexts).not.toContain("同票同时间乙");
  expect(hotTexts).not.toContain("最少的一场");
  expect(app.accessibility("id:guest-activity-act-1")?.role).toBe("button");

  // Hot places: open_activity_count desc, API-order ties, then API-order fill.
  expect(app.shows("id:guest-place-loc-1")).toBe(true);
  expect(app.shows("id:guest-place-loc-3")).toBe(true);
  expect(app.shows("id:guest-place-loc-2")).toBe(true);
  expect(app.shows("id:guest-place-loc-4")).toBe(false);
  expect(app.shows("id:guest-place-loc-5")).toBe(false);
  expect(pos(hotTexts, "南头古城")).toBeGreaterThan(-1);
  expect(pos(hotTexts, "深圳湾公园")).toBeGreaterThan(pos(hotTexts, "南头古城"));
  expect(pos(hotTexts, "大鹏所城")).toBeGreaterThan(pos(hotTexts, "深圳湾公园"));
  expect(hotTexts).toContain("2 个活动可加入");
  expect(hotTexts).toContain("1 个活动可加入");
  expect(hotTexts).toContain("暂无活动，先去踩个点");
  expect(hotTexts).toContain("最近最热闹、活动最多的好去处");
  expect(hotTexts).toContain("全部地点 →");

  // Expand all activities: API order, title and link copy change, subtitle hides.
  await app.press("id:guest-activities-toggle");
  await app.waitUntil(() => app.texts().includes("全部活动") && app.texts().includes("收起"));
  expect(app.shows("id:guest-activity-act-4")).toBe(true);
  expect(app.shows("id:guest-activity-act-5")).toBe(true);
  const allActivities = app.texts();
  expect(pos(allActivities, "最少的一场")).toBeGreaterThan(-1);
  expect(pos(allActivities, "同票同时间乙")).toBeGreaterThan(pos(allActivities, "最少的一场"));
  expect(pos(allActivities, "同票同时间甲")).toBeGreaterThan(pos(allActivities, "同票同时间乙"));
  expect(pos(allActivities, "同票较早")).toBeGreaterThan(pos(allActivities, "同票同时间甲"));
  expect(pos(allActivities, "人最多的一场")).toBeGreaterThan(pos(allActivities, "同票较早"));
  expect(allActivities).not.toContain("这几天大家报名最多的几场，都还空着位");

  await app.press("id:guest-activities-toggle");
  await app.waitUntil(() => app.texts().includes("热门活动") && app.texts().includes("全部活动 →"));
  expect(app.shows("id:guest-activity-act-4")).toBe(false);
  expect(app.texts()).toContain("这几天大家报名最多的几场，都还空着位");

  // Expand all places: API order including the zero-activity places.
  await app.press("id:guest-places-toggle");
  await app.waitUntil(() => app.texts().includes("全部地点") && app.texts().includes("收起"));
  expect(app.shows("id:guest-place-loc-4")).toBe(true);
  expect(app.shows("id:guest-place-loc-5")).toBe(true);
  const allPlaces = app.texts();
  expect(pos(allPlaces, "蛇口老街")).toBeGreaterThan(pos(allPlaces, "华侨城创意园"));
  expect(pos(allPlaces, "华侨城创意园")).toBeGreaterThan(pos(allPlaces, "深圳湾公园"));
  expect(pos(allPlaces, "深圳湾公园")).toBeGreaterThan(pos(allPlaces, "大鹏所城"));
  expect(pos(allPlaces, "大鹏所城")).toBeGreaterThan(pos(allPlaces, "南头古城"));
  expect(allPlaces.filter((text) => text === "暂无活动，先去踩个点").length).toBe(3);

  await app.press("id:guest-places-toggle");
  await app.waitUntil(() => app.texts().includes("热门地点") && app.texts().includes("全部地点 →"));
  expect(app.shows("id:guest-place-loc-4")).toBe(false);
});

test("drawing a place stays on the page, avoids recent places and updates the fair note", async () => {
  const app = await launch("/", baseNetwork());
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-draw-count");
  await app.waitFor("id:guest-draw");
  const requestsBefore = app.requests().length;
  const fairBase = "每个地方机会均等，不拼热度";
  const byName = new Map(szPlaces().map((item) => [item.name, item]));
  const seen: string[] = [];

  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
  expect(app.requests().length).toBe(requestsBefore);
  expect(app.shows("id:guest-home")).toBe(true);
  expect(app.shows("id:place-name")).toBe(false);
  expect(app.shows("id:activity-title")).toBe(false);
  expect(app.shows("id:guest-deck")).toBe(false);
  expect(app.shows("id:guest-hero-draw")).toBe(true);
  expect(app.texts()).toContain("先看看大家在去哪 ↓");
  expect(app.texts()).toContain("查看地点");
  expect(app.texts()).toContain("再抽一个");

  for (let index = 0; index < 5; index++) {
    if (index > 0) {
      const previous = resultName(app);
      await app.press("id:guest-result-again");
      await app.waitUntil(() => resultName(app) !== previous);
    }
    const name = resultName(app);
    expect(seen).not.toContain(name);
    seen.push(name);
    const drawn = byName.get(name);
    expect(drawn).toBeTruthy();
    if (!drawn) continue;
    expect(app.texts()).toContain(drawn.description);
    expect(app.texts()).toContain(
      drawn.open_activity_count > 0
        ? `${drawn.open_activity_count} 个活动可加入`
        : "暂无活动，先去踩个点",
    );
    const labels = Array.from(
      new Set(drawn.suitable_activity_types.map((type) => activityTypeLabel(type))),
    );
    for (const label of labels.slice(0, 2)) {
      expect(app.texts()).toContain(label);
    }
    if (labels.length > 2) {
      expect(app.texts()).not.toContain(labels[2]!);
    }
    const expectedFair = index === 0 ? fairBase : `${fairBase} · 已避开刚抽过的 ${index} 个`;
    expect(app.texts()).toContain(expectedFair);
  }
  expect(seen.length).toBe(5);
  expect(new Set(seen).size).toBe(5);

  // Every place was drawn recently: the next draw falls back to the whole
  // pool and no avoidance note is shown.
  await app.press("id:guest-result-again");
  await app.waitUntil(() => app.texts().includes(fairBase));
  expect(app.texts()).toContain(fairBase);
  expect(app.shows("id:guest-result-card")).toBe(true);
  expect(app.shows("id:guest-home")).toBe(true);

  // The hero link scrolls in page without changing route.
  await app.press("id:guest-hero-hot-link");
  expect(app.shows("id:guest-home")).toBe(true);
});

test("guest result cover follows each drawn place when images change", async () => {
  const places = [
    place("cover-a", { name: "有图甲", images: ["https://example.test/cover-a.jpg"] }),
    place("cover-b", { name: "无图乙", images: [] }),
    place("cover-c", { name: "有图丙", images: ["https://example.test/cover-c.jpg"] }),
  ];
  const network = baseNetwork({
    "GET */v1/locations?*": { status: 200, body: { items: places, next_cursor: null } },
    "GET */v1/activities?*": { status: 200, body: { items: [], next_cursor: null } },
  });
  const app = await launch("/", network);
  await app.waitFor("id:guest-draw-button");
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");

  const byName = new Map(places.map((item) => [item.name, item]));
  for (let index = 0; index < places.length; index++) {
    const current = byName.get(resultName(app));
    if (!current) throw new Error("drawn place was not in the fixture");
    expect(imagesIn(app, "guest-result-cover")).toBe(current.images?.[0] ? 1 : 0);
    if (index < places.length - 1) {
      await app.press("id:guest-result-again");
      await app.waitUntil(() => resultName(app) !== current.name);
    }
  }
});

test("draw result survives a place detail visit and activity rows open public detail", async () => {
  const app = await launch("/", baseNetwork());
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-draw-count");
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
  const drawn = resultName(app);
  const drawnPlace = szPlaces().find((item) => item.name === drawn);
  expect(drawnPlace).toBeTruthy();
  const beforeReturn = trpcCalls(app, "locations.list").length;

  await app.press("id:guest-result-view");
  await app.waitFor("id:place-name");
  expect(app.texts()).toContain(drawn);
  expect(app.shows("id:guest-home")).toBe(false);

  await app.press("id:nav-discover");
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-result-card");
  expect(resultName(app)).toBe(drawn);
  await app.waitUntil(() => trpcCalls(app, "locations.list").length > beforeReturn);

  await app.waitFor("id:guest-activity-act-1");
  await app.press("id:guest-activity-act-1");
  await app.waitFor("id:activity-title");
  expect(app.texts()).toContain("人最多的一场");
  expect(app.shows("id:guest-home")).toBe(false);
});

test("guest cards open detail and the back link returns to the guest home", async () => {
  const app = await launch("/", baseNetwork());
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-activity-act-1");
  await app.press("id:guest-activity-act-1");
  await app.waitFor("id:activity-title");
  expect(app.shows("id:activity-back")).toBe(true);
  await app.press("id:activity-back");
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-place-loc-1");
  await app.press("id:guest-place-loc-1");
  await app.waitFor("id:place-name");
  expect(app.shows("id:place-back")).toBe(true);
  await app.press("id:place-back");
  await app.waitFor("id:guest-home");
  expect(app.shows("id:place-name")).toBe(false);
});

test("city switch reloads lists, clears the draw and expansion, and keeps the recent record", async () => {
  const app = await launch("/", baseNetwork());
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-draw-count");
  const fairBase = "每个地方机会均等，不拼热度";

  // Draw four distinct Shenzhen places.
  const drawn: string[] = [];
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
  drawn.push(resultName(app));
  for (let i = 1; i < 4; i++) {
    const previous = resultName(app);
    await app.press("id:guest-result-again");
    await app.waitUntil(() => resultName(app) !== previous);
    drawn.push(resultName(app));
  }
  expect(new Set(drawn).size).toBe(4);
  const remainingSz = szPlaces()
    .map((item) => item.name)
    .find((name) => !drawn.includes(name));
  expect(remainingSz).toBeTruthy();

  // Expand both lists before switching.
  await app.press("id:guest-activities-toggle");
  await app.press("id:guest-places-toggle");
  await app.waitUntil(
    () =>
      app.texts().includes("全部活动") &&
      app.texts().includes("全部地点") &&
      app.shows("id:guest-activity-act-5") &&
      app.shows("id:guest-place-loc-5"),
  );

  await app.press("id:city-switch");
  await app.waitFor("id:city-dialog-title");
  await app.press("id:city-option-city-gz");
  await app.press("id:city-apply");
  await app.waitUntil(() => !app.shows("id:city-dialog-title"));
  await app.waitUntil(
    () =>
      app.texts().includes("广州 ⌄") &&
      app.texts().includes("广州 · 2 个地点") &&
      app.texts().includes("沙面岛") &&
      app.texts().includes("珠江边夜跑"),
  );
  expect(app.shows("id:guest-result-card")).toBe(false);
  expect(app.shows("id:guest-deck")).toBe(true);
  expect(app.texts()).toContain("热门活动");
  expect(app.texts()).toContain("热门地点");
  expect(app.texts()).not.toContain("蛇口老街");
  // Two activities/places: no expand entry is shown.
  expect(app.shows("id:guest-activities-toggle")).toBe(false);
  expect(app.shows("id:guest-places-toggle")).toBe(false);
  expect(trpcCalls(app, "locations.list").some((call) => call.input.cityId === "city-gz")).toBe(
    true,
  );
  expect(trpcCalls(app, "activities.list").some((call) => call.input.cityId === "city-gz")).toBe(
    true,
  );

  // Draw once in Guangzhou: its recent list has no Guangzhou places yet, so
  // the fair note has no avoidance suffix.
  await app.waitFor("id:guest-draw-button");
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
  expect(app.texts()).toContain(fairBase);

  // Back to Shenzhen: the Guangzhou draw is cleared, the four Shenzhen recent
  // draws remain, so the next draw is the one remaining Shenzhen place.
  await app.press("id:city-switch");
  await app.waitFor("id:city-dialog-title");
  await app.press("id:city-option-city-sz");
  await app.press("id:city-apply");
  await app.waitUntil(
    () =>
      app.texts().includes("深圳 ⌄") &&
      app.texts().includes("深圳 · 5 个地点") &&
      app.shows("id:guest-deck"),
  );
  expect(app.shows("id:guest-result-card")).toBe(false);
  expect(app.texts()).toContain("热门活动");
  expect(app.texts()).toContain("热门地点");
  await app.waitFor("id:guest-draw-button");
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
  expect(resultName(app)).toBe(remainingSz);
  expect(app.texts()).toContain(`${fairBase} · 已避开刚抽过的 4 个`);
});

test("login and register entries keep the guest path and land on D01", async () => {
  const network = baseNetwork({
    "POST */v1/auth/sign-in/email": {
      status: 200,
      body: { token: "test", user: signedInUser() },
    },
    "POST */v1/auth/sign-up/email": {
      status: 200,
      body: {
        token: "test",
        user: { id: "u-new", email: "new@example.com", nickname: "新朋友" },
      },
    },
  });

  const loginApp = await launch("/discover?city_id=city-gz&type=hiking&tag_ids=tag-1", network);
  await loginApp.waitFor("id:guest-home");
  await loginApp.waitFor("id:guest-draw-count");
  expect(loginApp.texts()).toContain("广州 ⌄");
  await loginApp.press("id:guest-login");
  await loginApp.waitFor("id:login-title");
  expect(loginApp.texts()).toContain("登录 GoMate");
  await loginApp.type("id:email", "linmo@example.com");
  await loginApp.type("id:password", "secret123");
  await loginApp.press("id:sign-in");
  await loginApp.waitFor("id:discover-summary");
  expect(loginApp.shows("id:guest-home")).toBe(false);
  expect(loginApp.texts()).toContain("广州 ⌄");
  const d01Calls = trpcCalls(loginApp, "activities.list");
  const d01Input = d01Calls[d01Calls.length - 1]?.input;
  expect(d01Input?.cityId).toBe("city-gz");
  expect(d01Input?.type).toBeUndefined();
  expect(d01Input?.tagIds).toEqual([]);
  expect(loginApp.texts()).toContain("广州 · 2 个活动可加入");

  const registerApp = await launch("/", network, { width: 1280, height: 900 });
  await registerApp.waitFor("id:guest-home-wide");
  await registerApp.press("id:guest-register");
  await registerApp.waitFor("id:login-title");
  expect(registerApp.texts()).toContain("注册 GoMate");
  await registerApp.type("id:email", "new@example.com");
  await registerApp.type("id:password", "secret123");
  await registerApp.press("id:sign-in");
  await registerApp.waitFor("id:discover-split");
  await registerApp.waitFor("id:account-profile");
  expect(registerApp.texts()).toContain("新朋友");
  expect(
    registerApp.requests().some((request) => request.url.includes("/v1/auth/sign-up/email")),
  ).toBe(true);

  const modeApp = await launch("/login?next=%2F&mode=sign-up", network);
  await modeApp.waitFor("id:login-title");
  expect(modeApp.texts()).toContain("注册 GoMate");
});

test("loading states show copy and retries are independent for places and activities", async () => {
  const failure = { status: 500, body: { code: "internal_error", status: 500 }, delay: 120 };
  let placeCalls = 0;
  let activityCalls = 0;
  const app = await launch(
    "/",
    baseNetwork({
      "GET */v1/locations?*": () => {
        placeCalls++;
        return placeCalls === 1
          ? failure
          : { status: 200, body: { items: [place("loc-1")], next_cursor: null } };
      },
      "GET */v1/activities?*": () => {
        activityCalls++;
        return activityCalls === 1
          ? failure
          : { status: 200, body: { items: [makeActivity()], next_cursor: null } };
      },
    }),
  );
  await app.waitFor("id:guest-home");
  expect(app.texts()).toContain("正在加载地点…");
  expect(app.texts()).toContain("加载中…");
  expect(app.accessibility("id:guest-draw-button")?.disabled).toBe(true);
  await app.waitFor("id:guest-places-error");
  await app.waitFor("id:guest-activities-error");
  expect(app.texts()).toContain("服务器刚刚开了个小差，稍后再试试吧");
  expect(app.shows("id:guest-places-retry")).toBe(true);
  expect(app.shows("id:guest-activities-retry")).toBe(true);

  await app.press("id:guest-places-retry");
  await app.waitFor("id:guest-place-loc-1");
  expect(placeCalls).toBe(2);
  expect(activityCalls).toBe(1);
  expect(app.shows("id:guest-activities-error")).toBe(true);

  await app.press("id:guest-activities-retry");
  await app.waitFor("id:guest-activity-act-1");
  expect(activityCalls).toBe(2);
  expect(app.shows("id:guest-places-error")).toBe(false);
  expect(app.shows("id:guest-activities-error")).toBe(false);
});

test("empty cities show the specified copy without expand entries", async () => {
  const app = await launch(
    "/",
    baseNetwork({
      "GET */v1/locations?*": { status: 200, body: { items: [], next_cursor: null } },
      "GET */v1/activities?*": { status: 200, body: { items: [], next_cursor: null } },
    }),
  );
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-places-empty");
  expect(app.texts()).toContain("深圳的新地点还在踩点整理中，过几天再来看看吧。");
  expect(app.texts()).toContain("深圳 · 0 个地点");
  expect(app.shows("id:guest-draw-button")).toBe(false);
  expect(app.shows("id:guest-deck")).toBe(false);
  await app.waitFor("id:guest-hot-places-empty");
  expect(app.texts()).toContain("这里还在等第一个宝藏地点");
  await app.waitFor("id:guest-activities-empty");
  expect(app.texts()).toContain(
    "这几天暂时还没人攒局。先逛逛地点找找灵感，或者登录后你来当第一个发起人？",
  );
  expect(app.shows("id:guest-activities-toggle")).toBe(false);
  expect(app.shows("id:guest-places-toggle")).toBe(false);
});

test("wide guest layout retains draw and expansion and switches to D01 below 900px", async () => {
  const app = await launch("/", baseNetwork());
  await app.waitFor("id:guest-home-wide");
  await app.waitFor("id:guest-draw-count");
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
  const drawn = resultName(app);
  await app.press("id:guest-activities-toggle");
  await app.press("id:guest-places-toggle");
  await app.waitUntil(() => app.texts().includes("全部活动") && app.texts().includes("全部地点"));
  expect(app.shows("id:guest-register")).toBe(true);
  expect(app.shows("id:guest-login")).toBe(true);

  const tree = app.accessibility();
  let h1Count = 0;
  let listCount = 0;
  walkA11y(tree, (node) => {
    if (node.level === 1) h1Count++;
    if (node.role === "list") listCount++;
  });
  expect(h1Count).toBe(1);
  expect(listCount).toBeGreaterThanOrEqual(2);
  expect(app.accessibility("id:guest-activities-title")?.level).toBe(2);
  expect(app.accessibility("id:guest-result-name")?.level).toBe(2);

  await app.setViewport(1280, 900);
  await app.waitFor("id:guest-home-wide");
  await app.waitFor("id:guest-topbar-wide");
  expect(app.shows("id:guest-register")).toBe(true);
  expect(app.shows("id:guest-login")).toBe(true);
  expect(app.shows("id:bottom-nav")).toBe(false);
  expect(app.shows("id:sidebar")).toBe(false);
  expect(resultName(app)).toBe(drawn);
  expect(app.texts()).toContain("全部活动");
  expect(app.texts()).toContain("全部地点");
  expect(app.shows("id:guest-activity-act-5")).toBe(true);
  expect(app.shows("id:guest-place-loc-5")).toBe(true);
  const wideTitle = app.layout("id:guest-hero-title");
  expect(wideTitle?.width ?? 0).toBeGreaterThan(400);

  await app.setViewport(899, 844);
  await app.waitFor("id:activity-card-act-1");
  expect(app.shows("id:guest-home")).toBe(false);
  expect(app.shows("id:bottom-nav")).toBe(true);
  await app.setViewport(900, 844);
  await app.waitFor("id:guest-home-wide");
  expect(resultName(app)).toBe(drawn);
  expect(app.texts()).toContain("全部活动");
  expect(app.texts()).toContain("全部地点");
  expect(app.shows("id:guest-activity-act-5")).toBe(true);
  expect(app.shows("id:guest-register")).toBe(true);
});

test("drawing still shows the result when the user prefers reduced motion", async () => {
  const app = await launch("/", baseNetwork(), { reducedMotion: true });
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-draw-count");
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
  expect(resultName(app).length).toBeGreaterThan(0);
  expect(app.texts()).toContain("每个地方机会均等，不拼热度");
});

type Layout = NonNullable<ReturnType<TestApp["layout"]>>;

function expectInside(inner: Layout | null, outer: Layout | null, label: string): void {
  if (inner === null || outer === null) throw new Error(`${label}: missing layout`);
  expect(inner.x).toBeGreaterThanOrEqual(outer.x);
  expect(inner.y).toBeGreaterThanOrEqual(outer.y);
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
  expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height);
}

function expectOnScreen(rect: Layout | null, viewportWidth: number, label: string): void {
  if (rect === null) throw new Error(`${label}: missing layout`);
  expect(rect.x).toBeGreaterThanOrEqual(0);
  expect(rect.x + rect.width).toBeLessThanOrEqual(viewportWidth);
  expect(rect.clipped).toBe(false);
}

test("wide hero keeps the deck and result card inside the draw panel from 900px up", async () => {
  for (const width of [900, 960, 1024, 1280]) {
    const app = await launch("/", baseNetwork(), { width, height: 900 });
    await app.waitFor("id:guest-home-wide");
    await app.waitFor("id:guest-draw-count");

    const panel = app.layout("id:guest-draw");
    const deck = app.layout("id:guest-deck");
    const title = app.layout("id:guest-hero-title");
    expectInside(deck, panel, `${width}px deck`);
    expectOnScreen(deck, width, `${width}px deck`);
    expectOnScreen(panel, width, `${width}px panel`);
    if (title === null || panel === null) throw new Error(`${width}px: missing hero layout`);
    // The two H1 lines stay on two lines and the copy column never overlaps the panel.
    expect(title.height).toBeGreaterThan(120);
    expect(title.height).toBeLessThan(160);
    expect(title.x + title.width).toBeLessThanOrEqual(panel.x);

    await app.press("id:guest-draw-button");
    await app.waitFor("id:guest-result-card");
    const drawnPanel = app.layout("id:guest-draw");
    const card = app.layout("id:guest-result-card");
    const name = app.layout("id:guest-result-name");
    expectInside(card, drawnPanel, `${width}px result card`);
    expectOnScreen(card, width, `${width}px result card`);
    expectInside(name, card, `${width}px result name`);
    expect(name?.width ?? 0).toBeGreaterThanOrEqual(190);
  }
});

test("resizing within the wide range re-flows the hero columns without losing the draw", async () => {
  const app = await launch("/", baseNetwork(), { width: 900, height: 900 });
  await app.waitFor("id:guest-home-wide");
  await app.waitFor("id:guest-draw-count");
  expectInside(app.layout("id:guest-deck"), app.layout("id:guest-draw"), "900 deck");

  await app.setViewport(1280, 900);
  await app.waitFor("id:guest-home-wide");
  const wideDeck = app.layout("id:guest-deck");
  expectInside(wideDeck, app.layout("id:guest-draw"), "1280 deck");
  expectOnScreen(wideDeck, 1280, "1280 deck");
  expect(wideDeck?.width ?? 0).toBe(330);

  await app.setViewport(900, 900);
  const narrowDeck = app.layout("id:guest-deck");
  expectInside(narrowDeck, app.layout("id:guest-draw"), "900 deck again");
  expectOnScreen(narrowDeck, 900, "900 deck again");
  expect(narrowDeck?.width ?? 0).toBeLessThanOrEqual(300);

  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
  const drawn = resultName(app);
  expectInside(app.layout("id:guest-result-card"), app.layout("id:guest-draw"), "900 card");
  expectOnScreen(app.layout("id:guest-result-card"), 900, "900 card");

  await app.setViewport(1280, 900);
  await app.waitFor("id:guest-home-wide");
  const wideCard = app.layout("id:guest-result-card");
  expectInside(wideCard, app.layout("id:guest-draw"), "1280 card");
  expectOnScreen(wideCard, 1280, "1280 card");
  expect(wideCard?.width ?? 0).toBeGreaterThanOrEqual(440);
  const wideCover = app.layout("id:guest-result-cover");
  expect(wideCover?.height).toBe(Math.round(((wideCard?.width ?? 0) * 9) / 16));

  await app.setViewport(900, 900);
  await app.waitFor("id:guest-home-wide");
  const narrowCard = app.layout("id:guest-result-card");
  expectInside(narrowCard, app.layout("id:guest-draw"), "900 card again");
  expectOnScreen(narrowCard, 900, "900 card again");
  expect(resultName(app)).toBe(drawn);
  const narrowCover = app.layout("id:guest-result-cover");
  expect(narrowCover?.height).toBe(Math.round(((narrowCard?.width ?? 0) * 9) / 16));
  expect(narrowCover?.height ?? 0).toBeLessThan(wideCover?.height ?? 0);
});

test("a non-session start path reaching discover resolves the session instead of staying on startup", async () => {
  const app = await launch("/reset-password", baseNetwork());
  await app.waitFor("id:reset-back-login");
  await app.press("id:reset-back-login");
  await app.waitFor("id:back-to-activity");
  expect(app.requests().some((request) => request.url.includes("/v1/auth/get-session"))).toBe(
    false,
  );
  await app.press("id:back-to-activity");
  await app.waitFor("id:guest-home");
  expect(app.shows("id:session-startup")).toBe(false);
  await app.waitFor("id:guest-draw-count");
  expect(app.texts()).toContain("深圳 · 5 个地点");
  expect(app.shows("id:bottom-nav")).toBe(false);

  const memberApp = await launch(
    "/reset-password",
    baseNetwork({
      "GET */v1/auth/get-session": { status: 200, body: { user: signedInUser() } },
    }),
  );
  await memberApp.waitFor("id:reset-back-login");
  await memberApp.press("id:reset-back-login");
  await memberApp.waitFor("id:back-to-activity");
  await memberApp.press("id:back-to-activity");
  await memberApp.waitFor("id:discover-summary");
  expect(memberApp.shows("id:session-startup")).toBe(false);
  expect(memberApp.shows("id:guest-home")).toBe(false);
});

test("guest result card splits tagline, clamps the description, and drops legacy routes", async () => {
  const app = await launch("/", singlePlaceNetwork(richPlace()));
  await app.waitFor("id:guest-home");
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");

  expect(app.shows("id:guest-result-cover")).toBe(true);
  expect(app.shows("id:guest-result-tagline")).toBe(true);
  expect(app.shows("id:guest-result-route")).toBe(false);
  const texts = app.texts();
  expect(texts).toContain(RICH_TAGLINE);
  expect(texts).toContain(RICH_DESC);
  // The same place is also shown in the popular places list.
  expect(texts).toContain(`${RICH_TAGLINE}\n\n${RICH_DESC}`);
  expect(texts.join("\n")).not.toContain(RICH_ROUTE);
  expect(texts.filter((text) => text === RICH_DESC).length).toBe(1);

  // The narrowed descriptions stay in the description body, never the tagline/route.
  const desc = app.layout("id:guest-result-desc");
  if (desc === null) throw new Error("missing description layout");
  expect(desc.height).toBeGreaterThan(30);
  expect(desc.height).toBeLessThanOrEqual(46);

  const title = app.layout("id:guest-result-name");
  const tagline = app.layout("id:guest-result-tagline");
  if (title === null || tagline === null) throw new Error("missing result layout");
  expect(tagline.y).toBeGreaterThanOrEqual(title.y + title.height);
  expect(desc.y).toBeGreaterThanOrEqual(tagline.y + tagline.height);

  const titleStyle = app.spanStyle(`id:guest-result-name >> text:${RICH_NAME}`);
  expect(titleStyle.fontSize).toBe(28);
  expect(titleStyle.fontWeight).toBe(800);
  expect(titleStyle.lineHeight).toBe(34);
  expect(Math.abs(titleStyle.letterSpacing - -0.42)).toBeLessThan(0.01);

  const taglineStyle = app.spanStyle(`id:guest-result-tagline >> text:${RICH_TAGLINE}`);
  expect(taglineStyle.fontSize).toBe(14);
  expect(taglineStyle.fontWeight).toBe(600);
  expect(taglineStyle.lineHeight).toBe(20);

  const descStyle = app.spanStyle(`id:guest-result-desc >> text:${RICH_DESC}`);
  expect(descStyle.fontSize).toBe(15);
  expect(descStyle.fontWeight).toBe(400);
  expect(descStyle.lineHeight).toBe(23);

  // Chips and the two actions keep their order and styles below the description.
  const count = app.layout("id:guest-result-count");
  const view = app.layout("id:guest-result-view");
  const again = app.layout("id:guest-result-again");
  if (count === null || view === null || again === null) throw new Error("missing action layout");
  expect(count.y).toBeGreaterThanOrEqual(desc.y + desc.height);
  expect(view.y).toBeGreaterThanOrEqual(count.y + count.height);
  expect(Math.abs(view.y - again.y)).toBeLessThan(1);
  expect(view.width).toBeGreaterThan(again.width);
  expect(
    colorMatches(app.viewStyle("id:guest-result-count")?.backgroundColor, GUEST_COLORS.amberSoft),
  ).toBe(true);
});

test("guest result card omits the tagline and route for a short description", async () => {
  const app = await launch("/", singlePlaceNetwork(shortPlace()), { width: 1000, height: 844 });
  await app.waitFor("id:guest-home");
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");

  expect(app.shows("id:guest-result-cover")).toBe(true);
  expect(app.shows("id:guest-result-tagline")).toBe(false);
  expect(app.shows("id:guest-result-route")).toBe(false);
  expect(app.shows("id:guest-result-desc")).toBe(true);
  expect(app.texts()).toContain(SHORT_DESCRIPTION);
  expect(app.texts()).toContain("暂无活动，先去踩个点");
  expect(app.texts()).toContain("城市漫步");
  const desc = app.layout("id:guest-result-desc");
  if (desc === null) throw new Error("missing description layout");
  expect(desc.height).toBeGreaterThan(0);
  expect(desc.height).toBeLessThanOrEqual(46);
  // The gradient placeholder shows the first character and no image node.
  expect(app.texts()).toContain("南");
  expect(imagesIn(app, "guest-result-cover")).toBe(0);
});

test("guest result card stacks a full-width 16:9 cover above the content at wide widths", async () => {
  const cases = [
    { width: 1000, height: 900, cardWidth: 330, coverHeight: 186 },
    { width: 1280, height: 900, cardWidth: 474, coverHeight: 267 },
  ];
  for (const item of cases) {
    const app = await launch("/", singlePlaceNetwork(richPlace()), {
      width: item.width,
      height: item.height,
    });
    await app.waitFor("id:guest-home");
    await app.press("id:guest-draw-button");
    await app.waitFor("id:guest-result-card");

    const card = app.layout("id:guest-result-card");
    const cover = app.layout("id:guest-result-cover");
    const name = app.layout("id:guest-result-name");
    const tagline = app.layout("id:guest-result-tagline");
    const desc = app.layout("id:guest-result-desc");
    const view = app.layout("id:guest-result-view");
    const again = app.layout("id:guest-result-again");
    if (
      card === null ||
      cover === null ||
      name === null ||
      tagline === null ||
      desc === null ||
      view === null ||
      again === null
    ) {
      throw new Error(`${item.width}px: missing result layout`);
    }
    expect(card.width).toBe(item.cardWidth);
    expect(cover.width).toBe(card.width - 2);
    expect(cover.height).toBe(item.coverHeight);
    expect(cover.height).toBe(Math.round((card.width * 9) / 16));
    const ratio = cover.width / cover.height;
    expect(Math.abs(ratio - 16 / 9)).toBeLessThan(0.04);
    // The cover spans the card's content width at the top; the title and all
    // content sit below it in a single column (no side-by-side layout).
    expect(cover.x).toBe(card.x + 1);
    expect(cover.y).toBe(card.y + 1);
    expect(name.x).toBeGreaterThan(cover.x + 10);
    expect(name.y).toBeGreaterThanOrEqual(cover.y + cover.height);
    expect(tagline.y).toBeGreaterThanOrEqual(name.y + name.height);
    expect(desc.y).toBeGreaterThanOrEqual(tagline.y + tagline.height);
    expect(app.shows("id:guest-result-route")).toBe(false);
    expect(view.y).toBeGreaterThanOrEqual(desc.y + desc.height);
    expect(name.width).toBeGreaterThan(card.width * 0.8);
    expect(desc.width).toBeGreaterThan(card.width * 0.8);
    expect(Math.abs(view.y - again.y)).toBeLessThan(1);
    expect(view.x).toBeGreaterThanOrEqual(card.x);
    expect(again.x + again.width).toBeLessThanOrEqual(card.x + card.width);

    // Typography follows the wide scale.
    const titleStyle = app.spanStyle(`id:guest-result-name >> text:${RICH_NAME}`);
    expect(titleStyle.fontSize).toBe(28);
    expect(titleStyle.lineHeight).toBe(34);
    const descStyle = app.spanStyle(`id:guest-result-desc >> text:${RICH_DESC}`);
    expect(descStyle.fontSize).toBe(15);
    expect(descStyle.lineHeight).toBe(23);
    expect(desc.height).toBeLessThanOrEqual(47);
    // The placeholder monogram scales with the cover height.
    expect(app.spanStyle("id:guest-result-cover >> text:梅").fontSize).toBe(
      Math.round(cover.height * 0.5),
    );
  }
});

test("guest result card cover shows the place image and falls back to the placeholder", async () => {
  const coverUrl = "https://cos.gomate.live/locations/hiking/meishajian/cover.jpg";
  const withImage = await launch("/", singlePlaceNetwork(richPlace({ images: [coverUrl] })));
  await withImage.waitFor("id:guest-home");
  await withImage.press("id:guest-draw-button");
  await withImage.waitFor("id:guest-result-card");
  expect(imagesIn(withImage, "guest-result-cover")).toBe(1);
  expect(withImage.texts()).toContain("梅");

  const withoutImage = await launch("/", singlePlaceNetwork(richPlace({ images: [] })));
  await withoutImage.waitFor("id:guest-home");
  await withoutImage.press("id:guest-draw-button");
  await withoutImage.waitFor("id:guest-result-card");
  expect(imagesIn(withoutImage, "guest-result-cover")).toBe(0);
  expect(withoutImage.texts()).toContain("梅");
  expect(lower(withoutImage.viewStyle("id:guest-result-cover")?.backgroundColor)).not.toBe("");
});

test("guest result card tokens follow the active dark theme", async () => {
  const dark = guestColorsForTheme("forest", "dark");
  const app = await launch("/", singlePlaceNetwork(richPlace()), {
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
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");

  expect(app.shows("id:guest-result-route")).toBe(false);
  expect(colorMatches(app.viewStyle("id:guest-result-card")?.backgroundColor, dark.card)).toBe(
    true,
  );
  expect(
    colorMatches(app.viewStyle("id:guest-result-count")?.backgroundColor, dark.amberSoft),
  ).toBe(true);
  expect(colorMatches(app.viewStyle("id:guest-result-view")?.backgroundColor, dark.amber)).toBe(
    true,
  );
  expect(
    colorMatches(app.spanStyle(`id:guest-result-name >> text:${RICH_NAME}`).color, dark.ink),
  ).toBe(true);
  expect(
    colorMatches(app.spanStyle(`id:guest-result-tagline >> text:${RICH_TAGLINE}`).color, dark.ink2),
  ).toBe(true);
  expect(
    colorMatches(app.spanStyle(`id:guest-result-desc >> text:${RICH_DESC}`).color, dark.ink2),
  ).toBe(true);
  expect(
    colorMatches(app.spanStyle("id:guest-result-view >> text:查看地点").color, dark.amberText),
  ).toBe(true);
  const cardStyle = app.viewStyle("id:guest-result-card");
  expect(cardStyle?.borderColors?.some((color) => colorMatches(color, dark.line))).toBe(true);
  expect(
    colorMatches(
      app.spanStyle("id:guest-footer-slogan >> text:发现有趣的地方，找到同行的人。").color,
      dark.ink2,
    ),
  ).toBe(true);
  expect(
    colorMatches(
      app.spanStyle("id:guest-footer-copy >> text:© 2026 GoMate 版权所有").color,
      dark.muted,
    ),
  ).toBe(true);
  const backTopStyle = app.viewStyle("id:guest-back-to-top");
  expect(colorMatches(backTopStyle?.backgroundColor, dark.amberSoft)).toBe(true);
  expect(backTopStyle?.borderColors?.some((color) => colorMatches(color, dark.amberBorder))).toBe(
    true,
  );
  expect(app.shows("id:guest-about-link")).toBe(true);
});

test("guest result card chip and action presses keep their behavior and focus", async () => {
  const app = await launch("/", singlePlaceNetwork(richPlace()), { width: 1000, height: 844 });
  await app.waitFor("id:guest-home");
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
  const drawn = resultName(app);
  expect(drawn).toBe("梅沙尖");
  expect(app.texts()).toContain("2 个活动可加入");
  expect(app.texts()).not.toContain(activityTypeLabel("food_and_drink"));
  expect(app.texts()).toContain(activityTypeLabel("hiking"));
  expect(app.texts()).toContain(activityTypeLabel("citywalk"));

  await app.press("id:guest-result-count");
  await app.waitFor("id:place-name");
  expect(app.texts()).toContain(drawn);
  await app.press("id:nav-discover");
  await app.waitFor("id:guest-result-card");

  // The redraw control still works after the detail visit.
  await app.press("id:guest-result-again");
  await app.waitFor("id:guest-result-card");
  expect(resultName(app)).toBe(drawn);
});

test("guest result card moves focus to 再抽一个 after drawing", async () => {
  const app = await launch("/", baseNetwork());
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-draw-count");
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
  const drawn = resultName(app);
  await app.keyboard.press("Enter");
  await app.waitUntil(() => app.texts().some((text) => text.includes("已避开刚抽过的 1 个")));
  expect(resultName(app)).not.toBe(drawn);
});

test("wide guest footer renders brand, slogan and pills", async () => {
  const wide = await launch("/", baseNetwork(), { width: 1280, height: 900 });
  await wide.waitFor("id:guest-home-wide");
  await wide.waitFor("id:guest-footer");
  const wFooter = wide.layout("id:guest-footer");
  const wSlogan = wide.layout("id:guest-footer-slogan");
  const wBrand = wide.layout("id:guest-footer-brand");
  const wAbout = wide.layout("id:guest-about-link");
  const wTop = wide.layout("id:guest-back-to-top");
  expectInside(wAbout, wFooter, "wide about");
  expectInside(wTop, wFooter, "wide back to top");
  expect(wAbout?.height).toBe(44);
  expect(wTop?.height).toBe(44);
  expect(Math.abs((wAbout?.y ?? 0) - (wTop?.y ?? 0))).toBeLessThan(1);
  expect(wTop!.x - (wAbout!.x + wAbout!.width)).toBeGreaterThan(8);
  expect(wAbout!.x).toBeGreaterThan((wBrand?.x ?? 0) + (wBrand?.width ?? 0));
  expect(
    Math.abs(wAbout!.y + wAbout!.height - ((wSlogan?.y ?? 0) + (wSlogan?.height ?? 0))),
  ).toBeLessThan(2);
  expect(wTop!.x + wTop!.width).toBeLessThanOrEqual(1280);
  expect(
    wide.spanStyle("id:guest-footer-slogan >> text:发现有趣的地方，找到同行的人。").fontSize,
  ).toBe(14.5);
});

test("guest back-to-top scrolls the page back to the top", async () => {
  const app = await launch("/", baseNetwork(), { width: 1000, height: 844 });
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-draw-count");
  await app.press("id:guest-draw-button");
  await app.waitFor("id:guest-result-card");
  const drawn = resultName(app);
  const heroTop = app.layout("id:guest-hero-title");
  if (heroTop === null) throw new Error("hero title missing");
  await app.scroll("id:guest-scroll", 4000);
  await app.waitUntil(() => {
    const hero = app.layout("id:guest-hero-title");
    return hero !== null && hero.y < heroTop.y;
  });
  const backTop = app.layout("id:guest-back-to-top");
  expect(backTop).not.toBeNull();
  expect(backTop?.clipped).toBe(false);
  await app.press("id:guest-back-to-top");
  await app.waitUntil(() => {
    const hero = app.layout("id:guest-hero-title");
    return hero !== null && Math.abs(hero.y - heroTop.y) < 1;
  });
  expect(app.shows("id:guest-home")).toBe(true);
  expect(app.shows("id:guest-result-card")).toBe(true);
  expect(resultName(app)).toBe(drawn);
});

test("guest back-to-top jumps immediately when reduced motion is preferred", async () => {
  const app = await launch("/", baseNetwork(), {
    width: 1000,
    height: 844,
    reducedMotion: true,
  });
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-draw-count");
  const heroTop = app.layout("id:guest-hero-title");
  if (heroTop === null) throw new Error("hero title missing");
  await app.scroll("id:guest-scroll", 4000);
  await app.waitUntil(() => {
    const hero = app.layout("id:guest-hero-title");
    return hero !== null && hero.y < heroTop.y;
  });
  await app.press("id:guest-back-to-top");
  const hero = app.layout("id:guest-hero-title");
  expect(Math.abs((hero?.y ?? -1) - heroTop.y)).toBeLessThan(1);
});

test("guest festive toggle stays in the footer bottom row", async () => {
  const festiveNow = Date.parse("2026-12-25T04:00:00.000Z");
  const app = await launch("/", baseNetwork(), { width: 1000, height: 844, now: festiveNow });
  await app.waitFor("id:guest-home");
  await app.waitFor("id:guest-festive-toggle");
  expect(app.texts()).toContain("关闭节日装饰");
  const footer = app.layout("id:guest-footer");
  const copy = app.layout("id:guest-footer-copy");
  const toggle = app.layout("id:guest-festive-toggle");
  expectInside(toggle, footer, "festive toggle at 1000px");
  expect(toggle!.x).toBeGreaterThan(copy!.x);
  expect(Math.abs(toggle!.y + toggle!.height / 2 - (copy!.y + copy!.height / 2))).toBeLessThan(2);
  expect(toggle!.height).toBeGreaterThanOrEqual(44);

  await app.setViewport(1280, 900);
  await app.waitFor("id:guest-home-wide");
  const wideFooter = app.layout("id:guest-footer");
  const wideCopy = app.layout("id:guest-footer-copy");
  const wideToggle = app.layout("id:guest-festive-toggle");
  expectInside(wideToggle, wideFooter, "festive toggle wide");
  expect(wideToggle!.x).toBeGreaterThan(wideCopy!.x);
  expect(
    Math.abs(wideToggle!.y + wideToggle!.height / 2 - (wideCopy!.y + wideCopy!.height / 2)),
  ).toBeLessThan(2);
});
