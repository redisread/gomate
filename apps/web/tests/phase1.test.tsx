// Frozen regression baseline (task #84): add new coverage to focused domain
// test files rather than growing this phase suite.
import { expect, test } from "nsh/test";
import type { ActivityDetail, ActivityMember } from "@gomate/app/core";
import {
  OFF_CAMPAIGN_NOW,
  ORIGIN,
  TAG_1,
  baseShell,
  makeActivity as activity,
  makeLocation as location,
  makeViewer as viewer,
  openTestApp,
  problem,
  trpcCalls,
  type Net,
  type Req,
} from "./test-fixtures";

const CITY = { id: "city-sz", name: "深圳" };

function detail(overrides: Partial<ActivityDetail> = {}): ActivityDetail {
  return { ...activity(), viewer: null, ...overrides };
}

function member(overrides: Partial<ActivityMember> = {}): ActivityMember {
  return {
    user_id: "u-host",
    nickname: "阿晴",
    avatar_url: null,
    role: "host",
    joined_at: "2026-12-19T08:00:00.000Z",
    left_at: null,
    left_reason: null,
    ...overrides,
  };
}

function shell(overrides: Record<string, unknown> = {}) {
  return baseShell(overrides, { cities: [CITY] });
}

/** Shell fixtures with a signed-in member session (D01 / protected pages). */
function signedIn(overrides: Record<string, unknown> = {}) {
  return baseShell(overrides, {
    cities: [CITY],
    session: {
      user: { id: "u-me", email: "linmo@example.com", name: "林默", nickname: "林默" },
    },
  });
}

function launch(start: string, network: Net, options: { width?: number; height?: number } = {}) {
  return openTestApp(start, network, { now: OFF_CAMPAIGN_NOW }, options);
}

test("D01 narrow discover: cards, statuses, cursor pagination, filters, empty state and D05 city dialog", async () => {
  const a1 = activity({ id: "act-1", tags: [TAG_1] });
  const a2 = activity({
    id: "act-2",
    title: "深圳湾晨光摄影散步",
    type: "hiking",
    going_count: 5,
    spots_left: 0,
    primary_location: {
      id: "loc-2",
      name: "深圳湾公园",
      address: "深圳市南山区",
      cover_image: null,
    },
    host: { nickname: "林默", avatar_url: null },
    starts_at: "2026-12-27T01:00:00.000Z",
    ends_at: "2026-12-27T03:00:00.000Z",
  });
  const a3 = activity({
    id: "act-3",
    title: "南头古城街角速写",
    going_count: 4,
    spots_left: 1,
    recruitment_open: false,
    lifecycle: "confirmed",
  });
  const a4 = activity({
    id: "act-4",
    title: "周日早茶",
    type: "food_and_drink",
    starts_at: "2026-12-27T02:00:00.000Z",
    ends_at: "2026-12-27T03:30:00.000Z",
  });
  const listRequests: string[] = [];

  const network = signedIn({
    "GET */v1/activities?*": (request: Req) => {
      listRequests.push(request.url);
      const query = new URL(request.url).searchParams;
      if (query.get("cursor") === "cur-2") {
        return { status: 200, body: { items: [a4], next_cursor: null } };
      }
      if (query.get("type") === "hiking") {
        return { status: 200, body: { items: [], next_cursor: null } };
      }
      if (query.get("type") === "citywalk") {
        return { status: 200, body: { items: [a1], next_cursor: null } };
      }
      if (query.get("tag_ids") === "tag-1") {
        return { status: 200, body: { items: [a1], next_cursor: null } };
      }
      return { status: 200, body: { items: [a1, a2, a3], next_cursor: "cur-2" } };
    },
  });

  const app = await launch("/", network);

  await app.waitFor("id:activity-card-act-1");
  expect(app.texts()).toContain("GoMate");
  expect(app.texts()).toContain("深圳 ⌄");
  expect(app.texts()).toContain("发现 · 近期可加入");
  expect(app.texts()).toContain("想出门，和谁一起去？");
  expect(app.texts()).toContain("深圳 · 3 个活动可加入");
  for (const tab of ["discover", "places", "trips", "messages", "me"]) {
    expect(app.shows(`id:nav-${tab}`)).toBe(true);
  }
  expect(app.texts()).toContain("南头古城巷弄散步");
  expect(app.texts()).toContain("周六 16:30");
  expect(app.texts()).toContain("南头古城 · 阿晴发起");
  expect(app.texts()).toContain("3/5 · 还空着 2 个位");
  expect(app.texts()).toContain("已满员 · 5/5 人");
  expect(app.texts()).toContain("已成行 · 4/5 人");
  expect(app.texts()).toContain("周日 09:00");

  const firstQuery = new URL(listRequests[0] ?? "").searchParams;
  expect(firstQuery.get("city_id")).toBe("city-sz");
  expect(firstQuery.get("limit")).toBe("20");
  expect(firstQuery.get("cursor")).toBe(null);
  expect(firstQuery.get("type")).toBe(null);
  expect(firstQuery.get("tag_ids")).toBe(null);
  const firstTrpcInput = trpcCalls(app, "activities.list")[0]?.input;
  expect(firstTrpcInput).toMatchObject({
    cityId: "city-sz",
    tagIds: [],
    cursor: null,
    limit: 20,
  });

  await app.waitFor("id:discover-load-more");
  await app.press("id:discover-load-more");
  await app.waitFor("id:activity-card-act-4");
  expect(app.texts()).toContain("深圳 · 4 个活动可加入");
  expect(new URL(listRequests[1] ?? "").searchParams.get("cursor")).toBe("cur-2");
  expect(trpcCalls(app, "activities.list").some((call) => call.input.cursor === "cur-2")).toBe(
    true,
  );
  expect(app.shows("id:discover-load-more")).toBe(false);
  expect(app.shows("id:discover-end")).toBe(true);

  // Type filter.
  await app.waitFor("id:filter-tags-open");
  await app.press("id:filter-type-citywalk");
  await app.waitUntil(
    () =>
      app.shows("id:activity-card-act-1") &&
      !app.shows("id:activity-card-act-2") &&
      app.shows("id:discover-summary") &&
      app.texts().includes("深圳 · 1 个活动可加入"),
  );
  const typeQuery = new URL(listRequests[listRequests.length - 1] ?? "").searchParams;
  expect(typeQuery.get("type")).toBe("citywalk");
  expect(typeQuery.get("city_id")).toBe("city-sz");
  expect(app.texts()).toContain("筛选：城市漫步");
  expect(trpcCalls(app, "activities.list").at(-1)?.input).toMatchObject({
    cityId: "city-sz",
    type: "citywalk",
    tagIds: [],
  });

  // Return to the all-types tab, then apply a tag filter through the tag sheet.
  await app.press("id:filter-type-all");
  await app.waitFor("id:activity-card-act-3");
  const tagRequestsBeforeDraft = listRequests.length;
  await app.press("id:filter-tags-open");
  await app.waitFor("id:tag-sheet");
  expect(app.texts()).toContain("今天想怎么出门？");
  expect(app.shows("id:tag-option-tag-1")).toBe(true);
  expect(app.shows("id:tag-option-tag-2")).toBe(true);
  await app.press("id:tag-option-tag-1");
  expect(listRequests.length).toBe(tagRequestsBeforeDraft);
  await app.press("id:tag-sheet-confirm");
  await app.waitUntil(() => {
    const query = new URL(listRequests[listRequests.length - 1] ?? "").searchParams;
    return query.get("tag_ids") === "tag-1" && app.texts().includes("深圳 · 1 个活动可加入");
  });
  expect(app.shows("id:tag-sheet")).toBe(false);
  expect(app.accessibility("id:filter-tag-tag-1")?.selected).toBe(true);
  expect(app.shows("id:filter-common-tag-tag-1")).toBe(false);
  expect(trpcCalls(app, "activities.list").at(-1)?.input).toMatchObject({
    cityId: "city-sz",
    tagIds: ["tag-1"],
  });

  // Type + tag with no matches shows the empty state and clears filters.
  await app.press("id:filter-type-hiking");
  await app.waitFor("id:discover-empty");
  expect(app.texts()).toContain("这次没撞上合适的");
  expect(app.texts()).toContain("换个玩法或标签再试试？");
  expect(app.texts()).toContain("筛选：徒步 · 古建");
  await app.press("id:discover-clear-filters");
  await app.waitFor("id:activity-card-act-2");
  expect(app.shows("id:discover-empty")).toBe(false);

  // D05 city dialog.
  await app.press("id:city-switch");
  await app.waitFor("id:city-dialog-title");
  expect(app.texts()).toContain("切换城市");
  expect(app.texts()).toContain("只列出已开放的城市，发现与地点一起切换。");
  expect(app.texts()).toContain("深圳");
  expect(app.texts()).toContain("当前城市 ✓");
  expect(app.texts()).toContain("目前先在深圳营业，更多城市正在路上。");
  expect(app.texts()).toContain("切换过去");
  await app.press("id:city-option-city-sz");
  await app.press("id:city-apply");
  await app.waitUntil(
    () => !app.shows("id:city-dialog-title") && app.shows("id:activity-card-act-1"),
  );
  const lastQuery = new URL(listRequests[listRequests.length - 1] ?? "").searchParams;
  expect(lastQuery.get("city_id")).toBe("city-sz");
  expect(trpcCalls(app, "activities.list").at(-1)?.input.cityId).toBe("city-sz");
});

test("D01W wide discover: top nav + split panes, guide while unselected, selection loads detail, resize keeps row", async () => {
  const a1 = activity({ id: "act-1" });
  const a2 = activity({
    id: "act-2",
    title: "深圳湾晨光摄影散步",
    description: "沿着海滨栈道走到红树林。",
    type: "hiking",
  });
  const network = signedIn({
    "GET */v1/activities?*": { status: 200, body: { items: [a1, a2], next_cursor: null } },
    "GET */v1/activities/act-1": { status: 200, body: detail({ id: "act-1", viewer: null }) },
    "GET */v1/activities/act-2": {
      status: 200,
      body: detail({
        id: "act-2",
        title: "深圳湾晨光摄影散步",
        description: "沿着海滨栈道走到红树林。",
        type: "hiking",
        viewer: null,
      }),
    },
  });

  const app = await launch("/", network, { width: 1280, height: 900 });
  await app.waitFor("id:discover-split");
  expect(app.texts()).toContain("发现");
  expect(app.shows("id:topbar-wide")).toBe(true);
  expect(app.shows("id:wide-nav")).toBe(true);
  expect(app.accessibility("id:wide-nav")?.role).toBe("tablist");
  expect(app.accessibility("id:nav-discover")?.role).toBe("tab");
  expect(app.accessibility("id:nav-discover")?.selected).toBe(true);
  expect(app.shows("id:sidebar")).toBe(false);
  expect(app.shows("id:page-title")).toBe(false);
  expect(app.shows("id:bottom-nav")).toBe(false);
  expect(app.shows("id:topbar-account")).toBe(true);
  expect(app.shows("id:discover-guide")).toBe(true);
  expect(app.texts()).toContain("在左侧选一场活动");
  expect(app.texts()).toContain("查看时间、主地点和还空着几个位，再决定要不要加入。");
  expect(app.shows("id:account-profile")).toBe(true);
  expect(app.shows("id:account-login")).toBe(false);
  expect(app.texts()).toContain("林默");
  expect(app.shows("id:activity-title")).toBe(false);

  await app.press("id:activity-card-act-1");
  await app.waitFor("id:activity-title");
  expect(app.shows("id:activity-back")).toBe(false);
  expect(app.texts()).toContain("南头古城巷弄散步");
  expect(app.texts()).toContain("活动详情 / 城市漫步");
  expect(app.texts()).toContain("待确认");
  expect(app.texts()).toContain("3 / 5 人同行");
  expect(app.texts()).toContain("12月26日 周六");
  expect(app.texts()).toContain("16:30 – 18:00");
  expect(app.texts()).toContain("1小时30分");
  expect(app.texts()).toContain("从南门牌坊走到中山公园，约 2 公里。");
  expect(app.texts()).toContain("发起人\u3000阿晴");
  expect(app.texts()).toContain("分享活动 ↗");
  expect(app.shows("id:discover-guide")).toBe(false);
  expect(app.shows("id:login-to-join")).toBe(true);
  expect(app.accessibility("id:activity-card-act-1")?.selected).toBe(true);

  await app.press("id:activity-card-act-2");
  await app.waitUntil(
    () => app.shows("id:activity-title") && app.texts().includes("深圳湾晨光摄影散步"),
  );
  expect(app.accessibility("id:activity-card-act-2")?.selected).toBe(true);

  // Narrowing changes only the shell; the selected row stays selected.
  await app.setViewport(899, 900);
  await app.waitFor("id:bottom-nav");
  expect(app.shows("id:topbar-wide")).toBe(false);
  expect(app.shows("id:wide-nav")).toBe(false);
  expect(app.accessibility("id:activity-card-act-2")?.selected).toBe(true);
  // 900px is the wide breakpoint.
  await app.setViewport(900, 900);
  await app.waitFor("id:topbar-wide");
  expect(app.shows("id:wide-nav")).toBe(true);
  expect(app.texts()).toContain("深圳湾晨光摄影散步");
  expect(app.shows("id:bottom-nav")).toBe(false);
});

test("A02 wide activity location row: switches covers and returns to the selected activity", async () => {
  const first = activity({
    id: "act-1",
    primary_location: {
      id: "loc-1",
      name: "南头古城",
      address: "深圳市南山区",
      cover_image: "https://images.unsplash.com/loc-1.jpg",
    },
  });
  const second = activity({
    id: "act-2",
    title: "深圳湾晨光摄影散步",
    primary_location: {
      id: "loc-2",
      name: "深圳湾公园",
      address: "",
      cover_image: null,
    },
  });
  const loc1 = location({ id: "loc-1", name: "南头古城" });
  const loc2 = location({ id: "loc-2", name: "深圳湾公园", address: "" });
  const network = signedIn({
    "GET */v1/activities?*": (request: Req) => {
      const query = new URL(request.url).searchParams;
      return {
        status: 200,
        body: {
          items: query.get("location_id") === "loc-2" ? [second] : [first, second],
          next_cursor: null,
        },
      };
    },
    "GET */v1/activities/act-1": { status: 200, body: detail({ ...first, viewer: null }) },
    "GET */v1/activities/act-2": { status: 200, body: detail({ ...second, viewer: null }) },
    "GET */v1/locations/loc-1": { status: 200, body: loc1 },
    "GET */v1/locations/loc-2": { status: 200, body: loc2 },
    "GET */v1/locations?*": { status: 200, body: { items: [loc1, loc2], next_cursor: null } },
  });

  const app = await launch("/", network, { width: 1280, height: 900 });
  await app.waitFor("id:discover-split");
  await app.press("id:activity-card-act-1");
  await app.waitFor("id:activity-location-cover");
  await app.press("id:activity-card-act-2");
  await app.waitUntil(() => app.texts("id:activity-location")[0] === "深圳湾公园");
  expect(app.texts("id:activity-location-cover")).toContain("深");
  expect(app.texts("id:activity-location-cover")).not.toContain("南");
  expect(app.shows("id:activity-address")).toBe(false);
  await app.press("id:activity-location-link");
  await app.waitFor("id:place-name");
  expect(app.texts()).toContain("深圳湾公园");
  await app.press("id:place-back");
  await app.waitFor("id:discover-split");
  await app.waitFor("id:activity-location-link");
  expect(app.texts("id:activity-location")).toEqual(["深圳湾公园"]);
  expect(app.accessibility("id:activity-card-act-2")?.selected).toBe(true);
});

test("P01/P02/P08 narrow places: list, detail with its activities, empty state and its two exits", async () => {
  const loc1 = location({ id: "loc-1", open_activity_count: 2 });
  const loc2 = location({
    id: "loc-2",
    name: "大鹏所城",
    description: "从城门走进青石小巷。",
    open_activity_count: 0,
  });
  const a1 = activity({ id: "act-1" });
  const a2 = activity({ id: "act-2", title: "南头古城街角速写" });
  const network = shell({
    "GET */v1/locations?*": (request: Req) => {
      const query = new URL(request.url).searchParams;
      return {
        status: 200,
        body: {
          items: query.get("city_id") === "city-sz" ? [loc1, loc2] : [],
          next_cursor: null,
        },
      };
    },
    "GET */v1/locations/loc-1": { status: 200, body: loc1 },
    "GET */v1/locations/loc-2": { status: 200, body: loc2 },
    "GET */v1/activities?*": (request: Req) => {
      const query = new URL(request.url).searchParams;
      if (query.get("location_id") === "loc-1") {
        return { status: 200, body: { items: [a1, a2], next_cursor: null } };
      }
      if (query.get("location_id") === "loc-2") {
        return { status: 200, body: { items: [], next_cursor: null } };
      }
      return { status: 200, body: { items: [a1], next_cursor: null } };
    },
    "GET */v1/activities/act-1": { status: 200, body: detail({ id: "act-1", viewer: null }) },
  });

  const app = await launch("/places", network);
  await app.waitFor("id:location-card-loc-1");
  expect(app.texts()).toContain("地点 · 城市好去处");
  expect(app.texts()).toContain("逛深圳的地点");
  expect(app.texts()).toContain("南头古城");
  expect(app.texts()).toContain("街巷里是城墙遗迹、老屋和小店。");
  expect(app.texts()).toContain("2 个活动可加入");
  expect(app.texts()).toContain("暂无活动");
  expect(app.shows("id:map-toggle")).toBe(false);
  expect(app.shows("id:places-search")).toBe(true);

  await app.press("id:location-card-loc-1");
  await app.waitFor("id:place-name");
  expect(app.texts()).toContain("南头古城");
  expect(app.texts()).toContain("地点 · 详细介绍");
  expect(app.texts()).toContain("这里的活动");
  expect(app.texts()).toContain("2 个活动");
  await app.waitFor("id:activity-card-act-2");
  expect(trpcCalls(app, "activities.list").some((call) => call.input.locationId === "loc-1")).toBe(
    true,
  );

  await app.press("id:activity-card-act-1");
  await app.waitFor("id:activity-title");
  expect(app.accessibility("id:nav-discover")?.selected).toBe(true);

  // P08 empty place: both exits from the empty state.
  const emptyApp = await launch("/places/loc-2", network);
  await emptyApp.waitFor("id:place-empty");
  expect(emptyApp.texts()).toContain("大鹏所城");
  expect(emptyApp.texts()).toContain("暂无可加入的活动");
  expect(emptyApp.texts()).toContain("想找人同行，可以看看全城的其他活动。");
  expect(emptyApp.texts()).toContain("看深圳其他地点");
  expect(emptyApp.texts()).toContain("看全城活动");
  await emptyApp.press("id:place-see-places");
  await emptyApp.waitFor("id:location-card-loc-2");
  expect(emptyApp.accessibility("id:nav-places")?.selected).toBe(true);
  await emptyApp.press("id:location-card-loc-2");
  await emptyApp.waitFor("id:place-empty");
  await emptyApp.press("id:place-see-all");
  await emptyApp.waitFor("id:activity-card-act-1");
  expect(
    trpcCalls(emptyApp, "activities.list").some(
      (call) => call.input.cityId === "city-sz" && call.input.locationId === undefined,
    ),
  ).toBe(true);
});

test("P01W wide places: list + detail pane auto-selects the first place", async () => {
  const loc1 = location({ id: "loc-1" });
  const second = location({ id: "loc-2", name: "深圳湾公园" });
  const network = signedIn({
    "GET */v1/locations?*": { status: 200, body: { items: [loc1, second], next_cursor: null } },
    "GET */v1/locations/loc-2": { status: 200, body: second },
    "GET */v1/locations/loc-1": { status: 200, body: loc1 },
    "GET */v1/activities?*": {
      status: 200,
      body: { items: [activity()], next_cursor: null },
    },
    "GET */v1/activities/act-1": { status: 200, body: detail({ id: "act-1", viewer: null }) },
  });
  const app = await launch("/places", network, { width: 1280, height: 900 });
  await app.waitFor("id:places-split");
  expect(app.texts()).toContain("地点");
  // Wide places selects the first result on entry; the guide card is for an empty list.
  await app.waitFor("id:place-name");
  expect(app.texts()).toContain("南头古城");
  expect(app.shows("id:places-guide")).toBe(false);
  expect(app.accessibility("id:location-card-loc-1")?.selected).toBe(true);
  expect(app.shows("id:place-back")).toBe(false);
  expect(app.texts()).toContain("这里的活动");
  await app.press("id:location-card-loc-2");
  await app.waitUntil(() => app.texts("id:place-name")[0] === second.name);
  await app.waitFor("id:activity-card-act-1");

  // Standalone activity from the detail pane shows back and restores the split.
  await app.press("id:activity-card-act-1");
  await app.waitFor("id:activity-title");
  expect(app.shows("id:activity-back")).toBe(true);
  await app.press("id:activity-back");
  await app.waitFor("id:places-split");
  await app.waitFor("id:place-name");
  expect(app.shows("id:activity-title")).toBe(false);
  expect(app.shows("id:places-guide")).toBe(false);
  expect(app.texts("id:place-name")).toEqual([second.name]);
  expect(app.accessibility("id:location-card-loc-2")?.selected).toBe(true);
});

test("mobile back: discover keeps filters, places chain walks back, deep links fall back", async () => {
  const a1 = activity({ id: "act-1", tags: [TAG_1] });
  const loc1 = location({ id: "loc-1", open_activity_count: 1 });
  const network = signedIn({
    "GET */v1/activities?*": (request: Req) => {
      const query = new URL(request.url).searchParams;
      if (query.get("location_id") === "loc-1") {
        return { status: 200, body: { items: [a1], next_cursor: null } };
      }
      return { status: 200, body: { items: [a1], next_cursor: null } };
    },
    "GET */v1/activities/act-1": { status: 200, body: detail({ id: "act-1", viewer: null }) },
    "GET */v1/locations?*": { status: 200, body: { items: [loc1], next_cursor: null } },
    "GET */v1/locations/loc-1": { status: 200, body: loc1 },
  });

  // Discover with a filter → activity detail → back keeps the filter.
  const discover = await launch("/", network);
  await discover.waitFor("id:activity-card-act-1");
  expect(discover.shows("id:activity-back")).toBe(false);
  expect(discover.shows("id:place-back")).toBe(false);
  await discover.press("id:filter-type-citywalk");
  await discover.waitUntil(
    () => discover.accessibility("id:filter-type-citywalk")?.selected === true,
  );
  await discover.press("id:activity-card-act-1");
  await discover.waitFor("id:activity-title");
  expect(discover.shows("id:activity-back")).toBe(true);
  expect(discover.texts()).toContain("‹ 返回");
  await discover.press("id:activity-back");
  await discover.waitFor("id:discover-scroll");
  await discover.waitFor("id:activity-card-act-1");
  expect(discover.shows("id:activity-title")).toBe(false);
  expect(discover.accessibility("id:filter-type-citywalk")?.selected).toBe(true);

  // Places list → place → activity → place → places list.
  const places = await launch("/places", network);
  await places.waitFor("id:location-card-loc-1");
  expect(places.shows("id:place-back")).toBe(false);
  await places.press("id:location-card-loc-1");
  await places.waitFor("id:place-name");
  expect(places.shows("id:place-back")).toBe(true);
  await places.waitFor("id:activity-card-act-1");
  await places.press("id:activity-card-act-1");
  await places.waitFor("id:activity-title");
  await places.press("id:activity-back");
  await places.waitFor("id:place-name");
  expect(places.shows("id:activity-title")).toBe(false);
  await places.press("id:place-back");
  await places.waitFor("id:location-card-loc-1");
  expect(places.shows("id:place-name")).toBe(false);

  // Deep links have no back entry and fall back to the tab roots.
  const deepActivity = await launch("/activities/act-1", network);
  await deepActivity.waitFor("id:activity-title");
  await deepActivity.press("id:activity-back");
  await deepActivity.waitFor("id:discover-scroll");
  const deepPlace = await launch("/places/loc-1", network);
  await deepPlace.waitFor("id:place-name");
  await deepPlace.press("id:place-back");
  await deepPlace.waitFor("id:location-card-loc-1");
});

test("A02 location row: opens the public place from guest activity detail and returns to the activity", async () => {
  const place = location({ id: "loc-1", address: "" });
  const activityDetail = detail({
    viewer: null,
    primary_location: {
      id: place.id,
      name: place.name,
      address: place.address,
      cover_image: "https://images.unsplash.com/place-cover.jpg",
    },
  });
  const network = shell({
    "GET */v1/activities/act-1": { status: 200, body: activityDetail },
    "GET */v1/locations/loc-1": { status: 200, body: place },
    "GET */v1/activities?*": { status: 200, body: { items: [], next_cursor: null } },
  });

  const app = await launch("/activities/act-1", network);
  await app.waitFor("id:activity-location-link");
  expect(app.accessibility("id:activity-location-link")).toMatchObject({
    role: "button",
    label: "查看地点：南头古城",
  });
  expect(app.shows("id:activity-location-cover")).toBe(true);
  expect(app.shows("id:activity-address")).toBe(false);
  expect(app.texts()).toContain("查看 ›");

  await app.press("id:activity-location-link");
  await app.waitFor("id:place-name");
  expect(app.texts()).toContain("南头古城");
  await app.press("id:place-back");
  await app.waitFor("id:activity-location-link");
  expect(app.shows("id:activity-title")).toBe(true);
});

test("A02 member view: join carries plan_revision, leave confirms first, and the group entry reaches messages", async () => {
  let joined = false;
  let left = false;
  let joinBodies: unknown[] = [];
  let leaveBodies: unknown[] = [];
  const joinedViewer = viewer({
    role: "member",
    joined: true,
    membership: { joined_at: "2026-12-19T09:00:00.000Z", join_no: 1 },
    conversation_id: "conv-1",
    can_join: false,
    can_leave: true,
    can_read_group: true,
    can_ask_host: true,
    can_view_members: true,
  });
  const formerViewer = viewer({
    role: "former_member",
    joined: false,
    left_reason: "withdrawn",
    can_join: true,
  });
  const currentDetail = () =>
    detail({
      going_count: joined ? 4 : 3,
      spots_left: joined ? 1 : 2,
      viewer: left && !joined ? formerViewer : joined ? joinedViewer : viewer(),
    });
  const network = shell({
    "GET */v1/auth/get-session": {
      status: 200,
      body: { user: { id: "u-1", email: "linmo@example.com", nickname: "林默" } },
    },
    "GET */v1/activities/act-1": () => ({ status: 200, body: currentDetail() }),
    "GET */v1/conversations/conv-1": {
      status: 200,
      body: {
        id: "conv-1",
        kind: "activity_group",
        activity_id: "act-1",
        activity: {
          id: "act-1",
          title: "南头古城巷弄散步",
          lifecycle: "pending_confirmation",
          starts_at: "2026-12-26T08:30:00.000Z",
          timezone: "Asia/Shanghai",
        },
        announcement: null,
        membership: { join_no: 1, role: "member" },
        unread_count: 0,
        last_read_message_id: null,
        first_unread_message_id: null,
        can_send: true,
        read_only: false,
        can_change_announcement: false,
        last_message: null,
        peer: null,
        blocked_by_me: false,
        blocked_me: false,
        created_at: "2026-12-19T09:00:00.000Z",
        updated_at: "2026-12-19T09:00:00.000Z",
      },
    },
    "GET */v1/conversations/conv-1/messages?*": {
      status: 200,
      body: { items: [], next_cursor: null },
    },
    "GET */v1/activities/act-1/members": {
      status: 200,
      body: {
        items: [
          member(),
          member({
            user_id: "u-1",
            nickname: "林默",
            role: "member",
            joined_at: "2026-12-19T09:00:00.000Z",
          }),
        ],
      },
    },
    "POST */v1/activities/act-1/join": (request: Req) => {
      joinBodies = [...joinBodies, JSON.parse(request.body ?? "{}")];
      joined = true;
      left = false;
      return { status: 201, body: currentDetail() };
    },
    "POST */v1/activities/act-1/leave": (request: Req) => {
      leaveBodies = [...leaveBodies, JSON.parse(request.body ?? "{}")];
      joined = false;
      left = true;
      return { status: 200, body: currentDetail() };
    },
  });

  const app = await launch("/activities/act-1", network);
  await app.waitFor("id:activity-title");
  expect(app.texts()).toContain("回来啦，还空着 2 个位——等你点一下才算报名。");
  expect(app.shows("id:join")).toBe(true);
  expect(app.shows("id:joined-status")).toBe(false);

  await app.press("id:join");
  await app.waitFor("id:joined-status");
  expect(joinBodies).toEqual([{ plan_revision: 1 }]);
  expect(app.texts()).toContain("已加入，等发起人确认成行");
  expect(app.texts()).toContain("已占好位，等发起人确认成行；随时可以点下方进群打个招呼。");
  expect(app.shows("id:enter-group")).toBe(true);
  expect(app.shows("id:leave")).toBe(true);
  expect(app.texts()).toContain("4 / 5 人同行");
  expect(app.texts()).toContain("4/5 · 还空着 1 个位");
  await app.waitFor("id:member-u-1");
  // Members are an avatar row: names appear in the hover tooltip only.
  await app.hover("id:member-u-host");
  await app.waitFor("id:member-tip-u-host");
  expect(app.texts()).toContain("阿晴 · 发起人");
  await app.hover("id:member-u-1");
  await app.waitFor("id:member-tip-u-1");
  expect(app.texts()).toContain("林默");
  expect(app.shows("id:remove-member-u-1")).toBe(false);
  expect(app.accessibility("id:member-u-1")?.role).not.toBe("button");
  expect(app.accessibility("id:member-u-host")?.role).not.toBe("button");

  // A04: leaving asks first; cancelling the dialog sends nothing.
  await app.press("id:leave");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("确定要退出这场活动吗？");
  expect(app.texts()).toContain(
    "退出后空位会留给其他想来的人，活动群也会随之关闭；和发起人的私聊不受影响。",
  );
  expect(app.texts()).toContain("确定退出");
  expect(app.texts()).toContain("先留着");
  await app.press("id:confirm-cancel");
  await app.waitUntil(() => !app.shows("id:confirm-title"));
  expect(leaveBodies.length).toBe(0);

  await app.press("id:leave");
  await app.waitFor("id:confirm-action");
  await app.press("id:confirm-action");
  await app.waitFor("id:notice");
  expect(leaveBodies).toEqual([{}]);
  expect(app.texts()).toContain("已退出活动");
  await app.waitFor("id:join");
  expect(app.shows("id:joined-status")).toBe(false);
  expect(app.shows("id:leave")).toBe(false);

  // Re-join, then enter the activity group (messages placeholder).
  await app.press("id:join");
  await app.waitFor("id:enter-group");
  expect(joinBodies).toEqual([{ plan_revision: 1 }, { plan_revision: 1 }]);
  await app.press("id:enter-group");
  await app.waitFor("id:conversation-title");
  expect(app.texts()).toContain("南头古城巷弄散步 · 活动群");
  expect(app.shows("id:conversation-empty")).toBe(true);
  expect(app.accessibility("id:nav-messages")?.selected).toBe(true);
});

test("host view: confirm (plan_changed refreshes and retries), cancel, and member removal with an error", async () => {
  let confirmed = false;
  let cancelled = false;
  let planRevision = 1;
  let memberList = [
    member(),
    member({
      user_id: "m-2",
      nickname: "阿禾",
      role: "member",
      joined_at: "2026-12-19T08:30:00.000Z",
    }),
    member({
      user_id: "m-3",
      nickname: "小松",
      role: "member",
      joined_at: "2026-12-19T08:40:00.000Z",
    }),
  ];
  const confirmBodies: unknown[] = [];
  const cancelBodies: unknown[] = [];
  const removeCalls: string[] = [];
  let removeError = false;

  const hostDetail = () => {
    const going = memberList.length;
    return detail({
      going_count: going,
      spots_left: 5 - going,
      lifecycle: cancelled ? "cancelled" : confirmed ? "confirmed" : "pending_confirmation",
      recruitment_open: !(confirmed || cancelled),
      plan_revision: planRevision,
      confirmed_at: confirmed ? "2026-12-19T10:00:00.000Z" : null,
      cancelled_at: cancelled ? "2026-12-19T10:05:00.000Z" : null,
      viewer: viewer({
        role: "host",
        joined: true,
        membership: { joined_at: "2026-12-19T08:00:00.000Z", join_no: 1 },
        conversation_id: "conv-host",
        can_confirm: !confirmed && !cancelled,
        can_edit: !confirmed && !cancelled,
        can_cancel: !cancelled,
        can_remove_members: !cancelled,
        can_view_members: true,
        can_read_group: true,
      }),
    });
  };

  const network = shell({
    "GET */v1/auth/get-session": {
      status: 200,
      body: { user: { id: "u-host", email: "qing@example.com", nickname: "阿晴" } },
    },
    "GET */v1/activities/act-1": () => ({ status: 200, body: hostDetail() }),
    "GET */v1/activities/act-1/members": () => ({
      status: 200,
      body: { items: memberList },
    }),
    "POST */v1/activities/act-1/confirm": (request: Req) => {
      const body = JSON.parse(request.body ?? "{}") as { plan_revision?: number };
      confirmBodies.push(body);
      if (body.plan_revision !== 2) {
        planRevision = 2;
        return problem(409, "plan_changed", { current_plan_revision: 2, request_id: "req-plan" });
      }
      confirmed = true;
      return { status: 200, body: hostDetail() };
    },
    "POST */v1/activities/act-1/cancel": (request: Req) => {
      cancelBodies.push(JSON.parse(request.body ?? "{}"));
      cancelled = true;
      confirmed = true;
      return { status: 200, body: hostDetail() };
    },
    "POST */v1/activities/act-1/members/m-2/remove": (request: Req) => {
      removeCalls.push(`m-2 ${request.body ?? ""}`);
      memberList = memberList.filter((item) => item.user_id !== "m-2");
      return { status: 200, body: { removed: true, user_id: "m-2" } };
    },
    "POST */v1/activities/act-1/members/m-3/remove": (request: Req) => {
      removeCalls.push(`m-3 ${request.body ?? ""}`);
      removeError = true;
      return problem(409, "member_not_active");
    },
  });

  const app = await launch("/activities/act-1", network);
  await app.waitFor("id:activity-title");
  await app.waitFor("id:member-m-2");
  expect(app.texts()).toContain("你是发起人");
  expect(app.texts()).toContain("活动管理");
  expect(app.texts()).toContain("3 / 5 人 · 仅发起人可管理");
  expect(app.shows("id:confirm")).toBe(true);
  expect(app.shows("id:cancel-activity")).toBe(true);
  expect(app.shows("id:remove-member-m-2")).toBe(false);
  expect(app.accessibility("id:member-m-2")?.role).toBe("button");
  expect(app.accessibility("id:member-u-host")?.role).not.toBe("button");
  // The host's own avatar is not removable: pressing it never opens the confirm dialog.
  await app.press("id:member-u-host");
  expect(app.shows("id:confirm-title")).toBe(false);

  // H06 confirm: cancel first, then conflict -> refresh -> retry with the new revision.
  await app.press("id:confirm");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("确定就这么出发啦？");
  expect(app.texts()).toContain(
    "确认后会立刻停止招募（就算后续有人退出也不会再开放），同时会给每位同行者发一条正式成行通知。",
  );
  expect(app.texts()).toContain("确认成行并停止招募");
  expect(app.texts()).toContain("再等等");
  await app.press("id:confirm-cancel");
  await app.waitUntil(() => !app.shows("id:confirm-title"));
  expect(confirmBodies.length).toBe(0);

  await app.press("id:confirm");
  await app.waitFor("id:confirm-action");
  await app.press("id:confirm-action");
  await app.waitFor("id:action-error");
  expect(app.texts()).toContain("活动信息刚刚有变化，已刷新最新信息，请确认后再加入");
  expect(confirmBodies).toEqual([{ plan_revision: 1 }]);

  await app.press("id:confirm");
  await app.waitFor("id:confirm-action");
  await app.press("id:confirm-action");
  await app.waitFor("id:notice");
  expect(confirmBodies).toEqual([{ plan_revision: 1 }, { plan_revision: 2 }]);
  expect(app.texts()).toContain("已确认成行，停止招募");
  expect(app.shows("id:confirm")).toBe(false);
  expect(app.shows("id:cancel-activity")).toBe(true);
  await app.waitUntil(() => app.texts().includes("已成行"));

  // H08 remove a member: pressing the avatar opens confirm first, then succeeds.
  await app.press("id:member-m-2");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("要把 阿禾 移出这场活动吗？");
  expect(app.texts()).toContain("移出后会通知对方，对方将无法再看活动群，也不能自行重新加入。");
  expect(app.texts()).toContain("移除成员");
  expect(app.texts()).toContain("保留成员");
  await app.press("id:confirm-cancel");
  await app.waitUntil(() => !app.shows("id:confirm-title"));
  expect(removeCalls.length).toBe(0);

  await app.press("id:member-m-2");
  await app.waitFor("id:confirm-action");
  await app.press("id:confirm-action");
  await app.waitFor("id:notice");
  expect(app.texts()).toContain("已将阿禾移出活动");
  expect(removeCalls).toEqual(["m-2 {}"]);
  await app.waitUntil(() => !app.shows("id:member-m-2") && app.shows("id:member-m-3"));
  expect(app.texts()).toContain("2/5 · 还空着 3 个位");

  // A failed removal (member_not_active) shows the copy and refreshes the detail.
  await app.press("id:member-m-3");
  await app.waitFor("id:confirm-action");
  await app.press("id:confirm-action");
  await app.waitFor("id:action-error");
  expect(removeError).toBe(true);
  expect(app.texts()).toContain("对方已经不在这场活动里了");
  expect(app.shows("id:member-m-3")).toBe(true);

  // H07 cancel: confirm and send.
  await app.press("id:cancel-activity");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("确定取消这场活动吗？");
  expect(app.texts()).toContain(
    "大家会第一时间收到取消通知。原报名记录会留作纪念；如果改期重发，需要大家重新报名。",
  );
  expect(app.texts()).toContain("确定取消活动");
  expect(app.texts()).toContain("保留活动");
  await app.press("id:confirm-action");
  await app.waitUntil(() => app.texts().includes("活动已取消"));
  expect(cancelBodies).toEqual([{}]);
  expect(app.shows("id:cancel-activity")).toBe(false);
  await app.waitUntil(() => app.texts().includes("发起人已取消这场活动，不用去集合啦。"));
});

test("anonymous full activity shows the blocked state and leads to other activities", async () => {
  const full = detail({
    going_count: 5,
    spots_left: 0,
    viewer: null,
  });
  const network = shell({
    "GET */v1/activities/act-1": { status: 200, body: full },
    "GET */v1/activities?*": {
      status: 200,
      body: { items: [activity({ id: "act-9", title: "别的活动" })], next_cursor: null },
    },
  });
  const app = await launch("/activities/act-1", network);
  await app.waitFor("id:activity-state");
  expect(app.shows("id:activity-full-badge")).toBe(true);
  expect(app.texts()).toContain("已满员 · 5/5 人");
  expect(app.texts()).toContain("这场已满员，去看看别的场次吧。");
  expect(app.shows("id:login-to-join")).toBe(false);
  await app.press("id:see-other-activities");
  await app.waitFor("id:activity-card-act-9");
  expect(app.shows("id:discover-summary")).toBe(true);
  expect(app.texts()).toContain("别的活动");
});

test("join error activity_full maps the copy, refreshes the detail and hides the join button", async () => {
  let full = false;
  const network = shell({
    "GET */v1/auth/get-session": {
      status: 200,
      body: { user: { id: "u-1", email: "linmo@example.com" } },
    },
    "GET */v1/activities/act-1": () => ({
      status: 200,
      body: detail({
        going_count: full ? 5 : 4,
        spots_left: full ? 0 : 1,
        viewer: viewer({ can_join: !full }),
      }),
    }),
    "POST */v1/activities/act-1/join": () => {
      full = true;
      return problem(409, "activity_full", { capacity: 5, going_count: 5 });
    },
  });
  const app = await launch("/activities/act-1", network);
  await app.waitFor("id:join");
  await app.press("id:join");
  await app.waitFor("id:action-error");
  expect(app.texts()).toContain("这场已满，未能加入");
  await app.waitFor("id:cannot-join");
  expect(app.shows("id:join")).toBe(false);
  expect(app.texts()).toContain("已满员 · 5/5 人");
  expect(trpcCalls(app, "activities.get").length).toBe(2);
});

test("join maps removed_cannot_rejoin and recruitment_closed, refreshing the detail each time", async () => {
  let mode: "removed" | "closed" = "removed";
  let joinCalls = 0;
  const network = shell({
    "GET */v1/auth/get-session": {
      status: 200,
      body: { user: { id: "u-1", email: "linmo@example.com" } },
    },
    "GET */v1/activities/act-1": () => {
      if (mode === "removed") {
        return {
          status: 200,
          body: detail({
            viewer:
              joinCalls === 0
                ? viewer({ can_join: true })
                : viewer({ role: "former_member", left_reason: "removed", can_join: false }),
          }),
        };
      }
      return {
        status: 200,
        body: detail({
          going_count: 4,
          spots_left: 1,
          recruitment_open: false,
          lifecycle: "confirmed",
          viewer: joinCalls < 2 ? viewer({ can_join: true }) : viewer({ can_join: false }),
        }),
      };
    },
    "POST */v1/activities/act-1/join": () => {
      joinCalls += 1;
      if (joinCalls === 1) return problem(403, "removed_cannot_rejoin");
      return problem(409, "recruitment_closed");
    },
  });
  const app = await launch("/activities/act-1", network);
  await app.waitFor("id:join");
  await app.press("id:join");
  await app.waitFor("id:action-error");
  expect(app.texts()).toContain("你已被移除，无法再次加入");
  await app.waitFor("id:cannot-join");
  expect(app.texts()).toContain("你已被移除，无法再次加入");

  // A second activity whose join attempt races into recruitment_closed.
  let raced = false;
  const freshNetwork = shell({
    "GET */v1/auth/get-session": {
      status: 200,
      body: { user: { id: "u-1", email: "linmo@example.com" } },
    },
    "GET */v1/activities/act-1": () => ({
      status: 200,
      body: detail({
        going_count: 4,
        spots_left: 1,
        recruitment_open: !raced,
        lifecycle: raced ? "confirmed" : "pending_confirmation",
        viewer: viewer({ can_join: !raced }),
      }),
    }),
    "POST */v1/activities/act-1/join": () => {
      raced = true;
      return problem(409, "recruitment_closed");
    },
  });
  const raceApp = await launch("/activities/act-1", freshNetwork);
  await raceApp.waitFor("id:join");
  await raceApp.press("id:join");
  await raceApp.waitFor("id:action-error");
  expect(raceApp.texts()).toContain("招募已关闭，无法加入");
  expect(raceApp.shows("id:join")).toBe(false);
  expect(raceApp.shows("id:cannot-join")).toBe(true);
});

test("busy join disables the button and a second press sends no second request", async () => {
  const network = shell({
    "GET */v1/auth/get-session": {
      status: 200,
      body: { user: { id: "u-1", email: "linmo@example.com" } },
    },
    "GET */v1/activities/act-1": {
      status: 200,
      body: detail({ viewer: viewer({ can_join: true }) }),
    },
    "POST */v1/activities/act-1/join": {
      status: 201,
      delay: 250,
      body: detail({
        going_count: 4,
        spots_left: 1,
        viewer: viewer({
          role: "member",
          joined: true,
          membership: { joined_at: "2026-12-19T09:00:00.000Z", join_no: 1 },
          conversation_id: "conv-1",
          can_join: false,
          can_leave: true,
          can_read_group: true,
          can_view_members: true,
        }),
      }),
    },
    "GET */v1/activities/act-1/members": {
      status: 200,
      body: { items: [member()] },
    },
  });
  const app = await launch("/activities/act-1", network);
  await app.waitFor("id:join");
  await app.press("id:join");
  await app.waitUntil(() => app.requests().some((request) => request.url.endsWith("/join")));
  expect(app.enabled("id:join")).toBe(false);
  await expect(app.press("id:join")).rejects.toMatchObject({ code: "ERR_NSH_TEST_DISABLED" });
  await app.waitFor("id:joined-status");
  const joins = app.requests().filter((request) => request.url.endsWith("/join"));
  expect(joins.length).toBe(1);
});

test("A03 share dialog copies the public activity link and shows the notice", async () => {
  const network = signedIn({
    "GET */v1/activities/act-1": { status: 200, body: detail({ viewer: null }) },
  });
  const app = await launch("/activities/act-1", network);
  await app.waitFor("id:activity-title");
  await app.press("id:share-activity");
  await app.waitFor("id:share-title");
  expect(app.texts()).toContain("叫上朋友一起去");
  expect(app.texts()).toContain("分享的是公开活动页，放心，不会露出群聊和成员名单。");
  expect(app.texts()).toContain(`${ORIGIN}/activities/act-1`);
  expect(app.texts()).toContain("复制活动链接");
  expect(app.texts()).toContain("取消");
  await app.press("id:share-copy");
  await app.waitFor("id:notice");
  expect(app.clipboard()).toBe(`${ORIGIN}/activities/act-1`);
  expect(app.texts()).toContain("活动链接已复制");
  await app.waitUntil(() => !app.shows("id:share-title"));
});

test("S01/S02: shared activity link signs in and returns to the same activity without auto-joining", async () => {
  let signedIn = false;
  const network = shell({
    "GET */v1/activities/act-1": () => ({
      status: 200,
      body: detail({
        going_count: signedIn ? 3 : 3,
        spots_left: 2,
        viewer: signedIn ? viewer({ can_join: true }) : null,
      }),
    }),
    "POST */v1/auth/sign-in/email": () => {
      signedIn = true;
      return {
        status: 200,
        body: { token: "test", user: { id: "u-1", email: "linmo@example.com" } },
      };
    },
    "POST */v1/activities/act-1/join": {
      status: 201,
      body: detail({
        going_count: 4,
        spots_left: 1,
        viewer: viewer({
          role: "member",
          joined: true,
          membership: { joined_at: "2026-12-19T09:00:00.000Z", join_no: 1 },
          conversation_id: "conv-1",
          can_join: false,
          can_leave: true,
          can_read_group: true,
          can_view_members: true,
        }),
      }),
    },
    "GET */v1/activities/act-1/members": { status: 200, body: { items: [member()] } },
  });

  const app = await launch("/activities/act-1", network);
  await app.waitFor("id:activity-title");
  await app.press("id:login-to-join");
  await app.waitFor("id:login-title");
  expect(app.texts()).toContain("登录后直接回到刚才那场活动");
  expect(app.texts()).toContain("登录后，回到这场活动");
  expect(app.texts()).toContain("南头古城巷弄散步");
  expect(app.texts()).toContain("周六 16:30 · 深圳");
  expect(app.texts()).toContain("登录不会自动替你报名，回来后想不想去你说了算。");
  expect(app.texts()).toContain("继续登录");
  expect(app.texts()).toContain("取消，回公开详情");

  // Switching to registration keeps the same return target and summary.
  await app.press("id:toggle-auth-mode");
  await app.waitUntil(() => app.texts().includes("注册后，回到这场活动"));
  expect(app.texts()).toContain("南头古城巷弄散步");
  expect(app.texts()).toContain("登录不会自动替你报名，回来后想不想去你说了算。");
  expect(app.texts()).toContain("取消，回公开详情");
  await app.press("id:toggle-auth-mode");
  await app.waitUntil(() => app.texts().includes("登录后，回到这场活动"));

  await app.press("id:back-to-activity");
  await app.waitFor("id:activity-title");
  expect(app.shows("id:login-to-join")).toBe(true);
  expect(app.requests().some((request) => request.url.includes("/auth/sign-in/email"))).toBe(false);

  await app.press("id:login-to-join");
  await app.waitFor("id:login-title");
  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");
  await app.waitFor("id:join");
  expect(app.texts()).toContain("回来啦，还空着 2 个位——等你点一下才算报名。");
  expect(app.requests().some((request) => request.url.endsWith("/join"))).toBe(false);

  await app.press("id:join");
  await app.waitFor("id:joined-status");
  expect(app.requests().filter((request) => request.url.endsWith("/join")).length).toBe(1);
});

test("registering from the shared activity link returns to that activity without joining", async () => {
  let signedIn = false;
  const network = shell({
    "GET */v1/activities/act-1": () => ({
      status: 200,
      body: detail({ viewer: signedIn ? viewer({ can_join: true }) : null }),
    }),
    "POST */v1/auth/sign-up/email": () => {
      signedIn = true;
      return {
        status: 200,
        body: { token: "test", user: { id: "u-2", email: "new@example.com" } },
      };
    },
  });
  const app = await launch("/activities/act-1", network);
  await app.waitFor("id:login-to-join");
  await app.press("id:login-to-join");
  await app.waitFor("id:login-title");
  await app.press("id:toggle-auth-mode");
  await app.waitUntil(() => app.texts().includes("注册后，回到这场活动"));
  await app.type("id:email", "new@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");
  await app.waitFor("id:join");
  expect(app.texts()).toContain("回来啦，还空着 2 个位——等你点一下才算报名。");
  expect(app.requests().filter((request) => request.url.endsWith("/join")).length).toBe(0);
  expect(
    app.requests().filter((request) => request.url.endsWith("/auth/sign-up/email")).length,
  ).toBe(1);
});

test("login next stays on site and guest tabs prompt for sign-in first", async () => {
  const network = shell({
    "GET */v1/activities?*": {
      status: 200,
      body: { items: [activity({ id: "act-1" })], next_cursor: null },
    },
    "GET */v1/locations?*": { status: 200, body: { items: [], next_cursor: null } },
    "GET */v1/me/activities?*": { status: 200, body: { items: [], next_cursor: null } },
    "GET */v1/me": {
      status: 200,
      body: {
        user_id: "u-1",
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
      },
    },
    "POST */v1/auth/sign-in/email": {
      status: 200,
      body: {
        token: "test",
        user: { id: "u-1", email: "linmo@example.com", nickname: "林默" },
      },
    },
  });
  const app = await launch("/login?next=https%3A%2F%2Fevil.example", network);
  await app.waitFor("id:login-title");
  expect(app.texts()).toContain("登录 GoMate");
  expect(app.texts()).toContain("输入邮箱和密码，继续你的周末计划。");
  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");
  await app.waitFor("id:discover-summary");
  expect(app.openedUrls()).toEqual([]);
  expect(app.requests().some((request) => request.url.includes("evil.example"))).toBe(false);

  // Guests browse public activities in the narrow shell.
  const guestNetwork = shell({
    "GET */v1/activities?*": {
      status: 200,
      body: { items: [activity({ id: "act-1" })], next_cursor: null },
    },
    "GET */v1/locations?*": { status: 200, body: { items: [], next_cursor: null } },
    "GET */v1/me/activities?*": { status: 200, body: { items: [], next_cursor: null } },
    "GET */v1/me": {
      status: 200,
      body: {
        user_id: "u-1",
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
      },
    },
    "POST */v1/auth/sign-in/email": {
      status: 200,
      body: {
        token: "test",
        user: { id: "u-1", email: "linmo@example.com", nickname: "林默" },
      },
    },
  });
  const guestApp = await launch("/", guestNetwork);
  await guestApp.waitFor("id:activity-card-act-1");
  expect(guestApp.shows("id:bottom-nav")).toBe(true);
  expect(guestApp.shows("id:discover-summary")).toBe(true);
  await guestApp.press("id:guest-login");
  await guestApp.waitFor("id:login-title");
  await guestApp.type("id:email", "linmo@example.com");
  await guestApp.type("id:password", "secret123");
  await guestApp.press("id:sign-in");
  await guestApp.waitFor("id:discover-summary");
  await guestApp.press("id:nav-trips");
  await guestApp.waitFor("id:trips-empty");
  expect(guestApp.accessibility("id:nav-trips")?.selected).toBe(true);
  await guestApp.press("id:nav-messages");
  await guestApp.waitFor("id:messages-empty");
  await guestApp.press("id:nav-me");
  await guestApp.waitFor("id:me-nickname");
  expect(guestApp.texts()).toContain("林默");
  expect(guestApp.shows("id:me-account-card")).toBe(true);
  expect(guestApp.texts()).toContain("编辑资料");
  expect(guestApp.texts()).toContain("当前城市");

  // Protected pages still gate guests behind sign-in.
  const tripsApp = await launch("/trips", shell({}));
  await tripsApp.waitFor("id:require-login");
});

test("wide top bar account: guest sees 登录, signs in, and returns with the account shown", async () => {
  const network = shell({
    "GET */v1/activities?*": {
      status: 200,
      body: { items: [activity({ id: "act-1" })], next_cursor: null },
    },
    "POST */v1/auth/sign-in/email": {
      status: 200,
      body: {
        token: "test",
        user: { id: "u-1", email: "linmo@example.com", nickname: "林默" },
      },
    },
  });
  const app = await launch("/", network, { width: 1280, height: 900 });
  await app.waitFor("id:guest-home-wide");
  expect(app.shows("id:account-login")).toBe(false);
  expect(app.shows("id:guest-register")).toBe(true);
  await app.press("id:guest-login");
  await app.waitFor("id:login-title");
  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");
  await app.waitFor("id:discover-split");
  await app.waitFor("id:account-profile");
  expect(app.shows("id:account-login")).toBe(false);
  expect(app.shows("id:topbar-account")).toBe(true);
  expect(app.shows("id:account-status")).toBe(false);
  expect(app.texts()).toContain("林默");
  expect(app.texts()).not.toContain("已登录 · 深圳");
});
