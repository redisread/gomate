import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { ActivityPublic } from "@gomate/app/core";

const ORIGIN = "https://gomate.test";
const CITY = { id: "city-sz", name: "深圳" };
const TAG_UNKNOWN = { id: "tag-1", name: "古建" };
const TAG_WEEKEND = { id: "tag-weekend", name: "周末" };
const TAG_COFFEE = { id: "tag-coffee", name: "咖啡" };
const TAG_PHOTO = { id: "tag-photography", name: "摄影" };

type Req = { method: string; url: string; body?: string | null };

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

function shell(overrides: Record<string, unknown> = {}) {
  return {
    "GET */v1/auth/get-session": {
      status: 200,
      body: {
        user: {
          id: "u-me",
          email: "linmo@example.com",
          name: "林默",
          nickname: "林默",
        },
      },
    },
    "GET */v1/cities": { status: 200, body: { items: [CITY] } },
    "GET */v1/tags": {
      status: 200,
      body: { items: [TAG_UNKNOWN, TAG_WEEKEND, TAG_COFFEE, TAG_PHOTO] },
    },
    "GET */v1/me/unread": {
      status: 200,
      body: { total: 0, direct: 0, activity_group: 0, notices: 0 },
    },
    "GET */v1/conversations?*": { status: 200, body: { items: [], next_cursor: null } },
    "GET */v1/notices?*": {
      status: 200,
      body: { items: [], next_cursor: null, unread_count: 0 },
    },
    ...overrides,
  };
}

async function launchWithActivityStub() {
  const requests: string[] = [];
  const a1 = activity({ id: "act-1" });
  const a2 = activity({ id: "act-2", title: "深圳湾晨光摄影散步", type: "hiking" });
  const network = shell({
    "GET */v1/activities?*": (request: Req) => {
      requests.push(request.url);
      const query = new URL(request.url).searchParams;
      if (query.get("type") === "travel" && query.get("tag_ids") === "tag-1") {
        return { status: 200, body: { items: [], next_cursor: null } };
      }
      if (query.get("type") !== null || query.get("tag_ids") !== null) {
        return { status: 200, body: { items: [a1], next_cursor: null } };
      }
      return { status: 200, body: { items: [a1, a2], next_cursor: null } };
    },
  });
  const app = await open("./app-test-entry.tsx", {
    platform: "web",
    width: 390,
    height: 844,
    host: { params: { api_base: ORIGIN, start: "/" } },
    network,
  });
  await app.waitFor("id:discover-summary");
  await app.waitFor("id:activity-card-act-2");
  await app.waitFor("id:filter-tags-open");
  return { app, requests };
}

function activityRequests(requests: string[]): string[] {
  return requests.filter((url) => url.includes("/v1/activities?"));
}

function lastQuery(requests: string[]): URLSearchParams {
  const list = activityRequests(requests);
  return new URL(list[list.length - 1] ?? "").searchParams;
}

test("tag sheet: draft changes stay local, close discards, reset clears, confirm sends one request", async () => {
  const { app, requests } = await launchWithActivityStub();

  // Common tags stay inside the sheet so the first screen opens directly to activities.
  expect(app.shows("id:filter-common-tag-tag-weekend")).toBe(false);
  expect(app.shows("id:filter-common-tag-tag-coffee")).toBe(false);
  expect(app.shows("id:filter-common-tag-tag-photography")).toBe(false);
  expect(app.shows("id:filter-common-tag-tag-1")).toBe(false);
  expect(app.shows("id:discover-active-filters")).toBe(false);

  await app.press("id:filter-tags-open");
  await app.waitFor("id:tag-sheet");
  expect(app.texts()).toContain("今天想怎么出门？");
  expect(app.texts()).toContain("🏙 城市慢逛");
  expect(app.texts()).toContain("🎈 轻松相聚");
  expect(app.texts()).toContain("✨ 更多标签");
  expect(app.texts()).not.toContain("🌿 山野户外");
  expect(app.texts()).toContain("看 2 个活动");
  expect(app.shows("id:tag-option-tag-1")).toBe(true);
  expect(app.shows("id:tag-option-tag-weekend")).toBe(true);

  const beforeDraft = requests.length;
  await app.press("id:tag-option-tag-1");
  await app.waitUntil(() => app.accessibility("id:tag-option-tag-1")?.selected === true);
  expect(app.texts()).toContain("用这些标签看看");
  expect(requests.length).toBe(beforeDraft);

  // Closing without confirming discards the draft and sends nothing.
  await app.press("id:tag-sheet-close");
  await app.waitUntil(() => !app.shows("id:tag-sheet"));
  expect(requests.length).toBe(beforeDraft);
  expect(app.shows("id:filter-tag-tag-1")).toBe(false);
  expect(app.shows("id:discover-active-filters")).toBe(false);

  // Reopening starts from the applied filter (none), not the discarded draft.
  await app.press("id:filter-tags-open");
  await app.waitFor("id:tag-sheet");
  expect(app.accessibility("id:tag-option-tag-1")?.selected).toBe(false);
  expect(app.texts()).toContain("看 2 个活动");
  // Backdrop press also cancels without applying.
  await app.press("id:tag-sheet-backdrop");
  await app.waitUntil(() => !app.shows("id:tag-sheet"));
  expect(requests.length).toBe(beforeDraft);
  expect(app.shows("id:filter-tag-tag-1")).toBe(false);

  // Reset clears the draft only; closing keeps the applied filters empty.
  await app.press("id:filter-tags-open");
  await app.waitFor("id:tag-sheet");
  await app.press("id:tag-option-tag-1");
  await app.press("id:tag-option-tag-weekend");
  await app.waitUntil(() => app.accessibility("id:tag-option-tag-weekend")?.selected === true);
  await app.press("id:tag-sheet-reset");
  await app.waitUntil(() => app.accessibility("id:tag-option-tag-1")?.selected === false);
  expect(app.accessibility("id:tag-option-tag-weekend")?.selected).toBe(false);
  await app.press("id:tag-sheet-close");
  await app.waitUntil(() => !app.shows("id:tag-sheet"));
  expect(requests.length).toBe(beforeDraft);
  expect(lastQuery(requests).get("tag_ids")).toBe(null);

  // Confirm applies the whole draft with exactly one request.
  await app.press("id:filter-tags-open");
  await app.waitFor("id:tag-sheet");
  await app.press("id:tag-option-tag-weekend");
  await app.press("id:tag-option-tag-coffee");
  await app.waitUntil(() => app.accessibility("id:tag-option-tag-coffee")?.selected === true);
  expect(app.texts()).toContain("用这些标签看看");
  const beforeConfirm = activityRequests(requests).length;
  await app.press("id:tag-sheet-confirm");
  await app.waitUntil(() => {
    const query = lastQuery(requests);
    return query.get("tag_ids") === "tag-weekend,tag-coffee";
  });
  expect(app.shows("id:tag-sheet")).toBe(false);
  expect(activityRequests(requests).length).toBe(beforeConfirm + 1);
  await app.waitUntil(() => app.texts().includes("深圳 · 1 个活动可加入"));
  expect(app.accessibility("id:filter-tag-tag-weekend")?.selected).toBe(true);
  expect(app.accessibility("id:filter-tag-tag-coffee")?.selected).toBe(true);
  expect(app.shows("id:filter-common-tag-tag-weekend")).toBe(false);
  expect(app.shows("id:filter-common-tag-tag-coffee")).toBe(false);
  expect(app.texts()).toContain("筛选：周末、咖啡");
  expect(app.texts()).toContain("筛选 · 2");

  // Reopening with the applied draft shows the loaded count; changing it drops the number.
  await app.press("id:filter-tags-open");
  await app.waitFor("id:tag-sheet");
  expect(app.texts()).toContain("看 1 个活动");
  await app.press("id:tag-option-tag-photography");
  await app.waitUntil(() => app.accessibility("id:tag-option-tag-photography")?.selected === true);
  expect(app.texts()).toContain("用这些标签看看");
  await app.press("id:tag-sheet-close");
  await app.waitUntil(() => !app.shows("id:tag-sheet"));
});

test("selected tags remove, type filters apply, and clear resets both rows once", async () => {
  const { app, requests } = await launchWithActivityStub();

  expect(app.accessibility("id:filter-type-all")?.selected).toBe(true);
  // Pick a tag via the filter sheet.
  await app.press("id:filter-tags-open");
  await app.waitFor("id:tag-sheet");
  await app.press("id:tag-option-tag-weekend");
  await app.waitUntil(() => app.accessibility("id:tag-option-tag-weekend")?.selected === true);
  await app.press("id:tag-sheet-confirm");
  await app.waitUntil(() => lastQuery(requests).get("tag_ids") === "tag-weekend");
  expect(app.accessibility("id:filter-tag-tag-weekend")?.selected).toBe(true);
  expect(app.texts()).toContain("筛选：周末");

  const beforeRemove = activityRequests(requests).length;
  await app.press("id:filter-tag-tag-weekend");
  await app.waitUntil(() => lastQuery(requests).get("tag_ids") === null);
  expect(activityRequests(requests).length).toBe(beforeRemove + 1);
  expect(app.shows("id:filter-tag-tag-weekend")).toBe(false);
  expect(app.shows("id:discover-active-filters")).toBe(false);

  await app.press("id:filter-type-travel");
  await app.waitUntil(() => lastQuery(requests).get("type") === "travel");
  expect(app.accessibility("id:filter-type-travel")?.selected).toBe(true);
  const beforeRepeatType = activityRequests(requests).length;
  await app.press("id:filter-type-travel");
  await app.wait(50);
  expect(activityRequests(requests).length).toBe(beforeRepeatType);
  expect(app.accessibility("id:filter-type-travel")?.selected).toBe(true);
  expect(app.texts()).not.toContain("✓");
  expect(app.texts()).toContain("筛选：旅行");

  await app.press("id:filter-tags-open");
  await app.waitFor("id:tag-sheet");
  await app.press("id:tag-option-tag-coffee");
  await app.waitUntil(() => app.accessibility("id:tag-option-tag-coffee")?.selected === true);
  await app.press("id:tag-sheet-confirm");
  await app.waitUntil(() => {
    const query = lastQuery(requests);
    return query.get("type") === "travel" && query.get("tag_ids") === "tag-coffee";
  });
  expect(app.texts()).toContain("筛选：旅行 · 咖啡");

  const beforeClear = activityRequests(requests).length;
  await app.press("id:filter-clear");
  await app.waitUntil(() => {
    const query = lastQuery(requests);
    return query.get("type") === null && query.get("tag_ids") === null;
  });
  expect(activityRequests(requests).length).toBe(beforeClear + 1);
  expect(app.accessibility("id:filter-type-travel")?.selected).toBe(false);
  expect(app.shows("id:filter-tag-tag-coffee")).toBe(false);
  expect(app.shows("id:discover-active-filters")).toBe(false);
  expect(app.shows("id:filter-clear")).toBe(false);
});

test("discover random pick button appears with >=2 items and opens an activity", async () => {
  const { app } = await launchWithActivityStub();
  expect(app.shows("id:discover-random-pick")).toBe(true);
  await app.press("id:discover-random-pick");
  await app.waitFor("id:activity-scroll");
});

test("unknown tags remain selectable in 更多标签 and the active filter line updates", async () => {
  const { app, requests } = await launchWithActivityStub();
  await app.press("id:filter-tags-open");
  await app.waitFor("id:tag-sheet");
  expect(app.shows("id:tag-option-tag-1")).toBe(true);
  expect(app.texts()).toContain("# 古建");
  await app.press("id:tag-option-tag-1");
  await app.waitUntil(() => app.accessibility("id:tag-option-tag-1")?.selected === true);
  const beforeConfirm = activityRequests(requests).length;
  await app.press("id:tag-sheet-confirm");
  await app.waitUntil(() => lastQuery(requests).get("tag_ids") === "tag-1");
  expect(activityRequests(requests).length).toBe(beforeConfirm + 1);
  expect(app.accessibility("id:filter-tag-tag-1")?.selected).toBe(true);
  expect(app.texts()).toContain("筛选：古建");

  // An empty result still keeps the empty-state clear action.
  await app.press("id:filter-type-travel");
  await app.waitFor("id:discover-empty");
  expect(app.texts()).toContain("这次没撞上合适的");
  expect(app.texts()).toContain("换个玩法或标签再试试？");
  expect(app.shows("id:discover-clear-filters")).toBe(true);
  await app.press("id:discover-clear-filters");
  await app.waitFor("id:activity-card-act-1");
  expect(app.shows("id:discover-empty")).toBe(false);
  expect(app.shows("id:discover-active-filters")).toBe(false);
});
