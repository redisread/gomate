import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { LocationPublic, Tag } from "@gomate/app/core";
import { PLACE_COPY } from "@gomate/app/core";
import { OFF_CAMPAIGN_NOW, ORIGIN, makePlace } from "./test-fixtures";

/**
 * Task #65: places tab keyword search + type/tags/has-open filters, URL
 * round-trip, empty states, and suitable types / tags on place cards and
 * detail.
 */

const CITY_SZ = { id: "city-sz", name: "深圳" };
const CITY_GZ = { id: "city-gz", name: "广州" };
const TAG_1: Tag = { id: "tag-1", name: "古建" };
const TAG_WEEKEND: Tag = { id: "tag-weekend", name: "周末" };
const TAG_COFFEE: Tag = { id: "tag-coffee", name: "咖啡" };
const TAG_PHOTO: Tag = { id: "tag-photography", name: "摄影" };

type Req = { method: string; url: string; body?: string | null };

function place(overrides: Partial<LocationPublic> & { id: string }): LocationPublic {
  return makePlace(overrides.id, { region_id: "region-sz", ...overrides });
}

function generatedPlaces(): LocationPublic[] {
  return Array.from({ length: 22 }, (_, index) => {
    const n = String(index + 1).padStart(2, "0");
    return place({
      id: `pl-${n}`,
      name: `列表公园 ${n}`,
      description: `第 ${n} 个公园`,
      address: `深圳市南山区公园路 ${n} 号`,
      suitable_activity_types: ["travel"],
      tags: [TAG_PHOTO],
    });
  });
}

function szPlaces(): LocationPublic[] {
  return [
    place({
      id: "loc-0",
      name: "无类型小站",
      description: "没有适合类型也没有标签。",
      suitable_activity_types: [],
    }),
    place({
      id: "loc-1",
      name: "南头古城",
      description: "街巷里是城墙遗迹、老屋和小店。",
      address: "深圳市南山区南头街道",
      suitable_activity_types: ["citywalk", "hiking"],
      tags: [TAG_WEEKEND, TAG_COFFEE, TAG_PHOTO, TAG_1],
      open_activity_count: 2,
    }),
    place({
      id: "loc-2",
      name: "深圳湾公园",
      description: "沿着海滨栈道走到红树林。",
      address: "深圳市南山区滨海大道",
      suitable_activity_types: ["hiking"],
      tags: [TAG_WEEKEND],
    }),
    place({
      id: "loc-3",
      name: "蛇口老街",
      description: "海风和老街小吃。",
      address: "深圳市南山区蛇口",
      suitable_activity_types: ["food_and_drink"],
    }),
    place({
      id: "loc-4",
      name: "华侨城创意园",
      description: "旧厂房里的小店和展览。",
      address: "深圳市南山区侨城东路",
      suitable_activity_types: ["citywalk", "food_and_drink"],
      tags: [TAG_COFFEE],
    }),
    ...generatedPlaces(),
  ];
}

function gzPlaces(): LocationPublic[] {
  return [
    place({
      id: "gz-1",
      region_id: "region-gz",
      name: "沙面岛",
      description: "珠江边上的老建筑和树荫。",
      address: "广州市荔湾区沙面",
      suitable_activity_types: ["citywalk", "food_and_drink"],
      tags: [TAG_WEEKEND],
      open_activity_count: 1,
    }),
  ];
}

function matchesFilters(items: LocationPublic[], query: URLSearchParams): LocationPublic[] {
  let result = items;
  const q = (query.get("q") ?? "").trim();
  if (q.length > 0) {
    const terms = q.split(/\s+/).filter((term) => term.length > 0);
    result = result.filter((item) =>
      terms.every((term) =>
        [item.name, item.description, item.address ?? ""].some((field) =>
          field.toLowerCase().includes(term.toLowerCase()),
        ),
      ),
    );
  }
  const type = query.get("type");
  if (type !== null && type.length > 0) {
    result = result.filter((item) =>
      (item.suitable_activity_types as readonly string[]).includes(type),
    );
  }
  const tagIds = (query.get("tag_ids") ?? "").split(",").filter((id) => id.length > 0);
  if (tagIds.length > 0) {
    result = result.filter((item) => tagIds.every((id) => item.tags.some((tag) => tag.id === id)));
  }
  if (query.get("has_open") === "1") {
    result = result.filter((item) => item.open_activity_count > 0);
  }
  return result;
}

function listResponse(url: string): { status: number; body: unknown } {
  const query = new URL(url).searchParams;
  const cityId = query.get("city_id");
  const all = cityId === "city-gz" ? gzPlaces() : szPlaces();
  const filtered = matchesFilters(all, query);
  const cursor = query.get("cursor");
  let start = 0;
  if (cursor !== null) {
    const index = filtered.findIndex((item) => item.id === cursor);
    start = index >= 0 ? index + 1 : filtered.length;
  }
  const limit = Number(query.get("limit") ?? "20");
  const page = filtered.slice(start, start + limit);
  const hasMore = start + limit < filtered.length;
  return {
    status: 200,
    body: {
      items: page,
      next_cursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    },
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
    "GET */v1/cities": { status: 200, body: { items: [CITY_SZ, CITY_GZ] } },
    "GET */v1/tags": {
      status: 200,
      body: { items: [TAG_1, TAG_WEEKEND, TAG_COFFEE, TAG_PHOTO] },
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
    "GET */v1/activities?*": { status: 200, body: { items: [], next_cursor: null } },
    ...overrides,
  };
}

type App = Awaited<ReturnType<typeof open>>;

async function launch(start: string, width = 390) {
  const listRequests: string[] = [];
  const network = shell({
    "GET */v1/locations?*": (request: Req) => {
      listRequests.push(request.url);
      return listResponse(request.url);
    },
    "GET */v1/locations/*": (request: Req) => {
      const id = request.url.split("/v1/locations/")[1]?.split("?")[0] ?? "";
      const item = [...szPlaces(), ...gzPlaces()].find((entry) => entry.id === id);
      return item === undefined
        ? { status: 404, body: { code: "not_found", status: 404 } }
        : { status: 200, body: item };
    },
  });
  const app = await open("./app-test-entry.tsx", {
    platform: "web",
    width,
    height: width >= 900 ? 900 : 844,
    host: { params: { api_base: ORIGIN, start, now: OFF_CAMPAIGN_NOW } },
    network,
  });
  return { app, listRequests };
}

function listQueries(listRequests: string[]): URLSearchParams[] {
  return listRequests.map((url) => new URL(url).searchParams);
}

function lastListQuery(listRequests: string[]): URLSearchParams {
  const queries = listQueries(listRequests);
  return queries[queries.length - 1] ?? new URLSearchParams();
}

function waitForListQuery(
  app: App,
  listRequests: string[],
  check: (query: URLSearchParams) => boolean,
): Promise<void> {
  return app.waitUntil(() => listRequests.length > 0 && check(lastListQuery(listRequests)));
}

test("search: 300ms debounce sends one request with trimmed q, Enter sends at once, clear resets", async () => {
  const { app, listRequests } = await launch("/places?city_id=city-sz");
  await app.waitFor("id:location-card-loc-1");
  await app.waitFor("id:places-tags-open");
  expect(listRequests.length).toBe(1);
  expect(lastListQuery(listRequests).get("city_id")).toBe("city-sz");
  expect(lastListQuery(listRequests).get("q")).toBe(null);
  expect(app.value("id:places-search")).toBe("");
  expect(app.shows("id:places-search-clear")).toBe(false);
  expect(app.shows("id:places-clear")).toBe(false);

  // Typing within the debounce window sends nothing yet; the second key resets the timer.
  await app.type("id:places-search", "南");
  await app.wait(120);
  expect(listRequests.length).toBe(1);
  await app.type("id:places-search", "头");
  await app.wait(200);
  expect(listRequests.length).toBe(1);
  expect(app.shows("id:places-search-clear")).toBe(true);
  await app.wait(140);
  await waitForListQuery(app, listRequests, (query) => query.get("q") === "南头");
  expect(listRequests.length).toBe(2);
  const q2 = lastListQuery(listRequests);
  expect(q2.get("city_id")).toBe("city-sz");
  expect(q2.get("q")).toBe("南头");
  await app.waitFor("id:location-card-loc-1");
  expect(app.shows("id:location-card-loc-2")).toBe(false);
  expect(app.value("id:places-search")).toBe("南头");

  // Waiting longer does not send the debounced request again.
  await app.wait(400);
  expect(listRequests.length).toBe(2);

  // Clear × resets the route query and brings the unfiltered list back.
  await app.press("id:places-search-clear");
  await waitForListQuery(app, listRequests, (query) => query.get("q") === null);
  expect(app.value("id:places-search")).toBe("");
  expect(app.shows("id:places-search-clear")).toBe(false);
  await app.waitFor("id:location-card-loc-2");
  expect(listRequests.length).toBe(3);

  // Enter submits the pending debounce immediately (only one request).
  const beforeEnter = listRequests.length;
  await app.type("id:places-search", "南");
  await app.wait(80);
  await app.type("id:places-search", "头  ");
  expect(listRequests.length).toBe(beforeEnter);
  await app.submit("id:places-search");
  await waitForListQuery(app, listRequests, (query) => query.get("q") === "南头");
  expect(listRequests.length).toBe(beforeEnter + 1);
  expect(app.value("id:places-search")).toBe("南头");
  await app.wait(400);
  expect(listRequests.length).toBe(beforeEnter + 1);
  expect(app.shows("id:location-card-loc-1")).toBe(true);

  // Whitespace-only text normalizes to no q.
  await app.press("id:places-search-clear");
  await waitForListQuery(app, listRequests, (query) => query.get("q") === null);
  const beforeBlank = listRequests.length;
  await app.type("id:places-search", "   ");
  await app.submit("id:places-search");
  await app.wait(50);
  expect(app.value("id:places-search")).toBe("");
  expect(listRequests.length).toBe(beforeBlank);
});

test("filters: type toggle, open-only, inline/common tags, tag sheet draft, clear all", async () => {
  const { app, listRequests } = await launch("/places?city_id=city-sz");
  await app.waitFor("id:location-card-loc-1");
  await app.waitFor("id:places-open-only");
  await app.waitFor("id:places-tag-common-tag-weekend");
  expect(app.accessibility("id:places-type-all")?.selected).toBe(true);

  // Type tabs are single-select: pressing another type replaces it, and the selected type stays active.
  await app.press("id:places-type-citywalk");
  await waitForListQuery(app, listRequests, (query) => query.get("type") === "citywalk");
  expect(app.accessibility("id:places-type-citywalk")?.selected).toBe(true);
  expect(app.shows("id:places-clear")).toBe(true);
  await app.waitFor("id:location-card-loc-1");
  expect(app.shows("id:location-card-loc-4")).toBe(true);
  expect(app.shows("id:location-card-loc-2")).toBe(false);

  await app.press("id:places-type-travel");
  await waitForListQuery(app, listRequests, (query) => query.get("type") === "travel");
  expect(lastListQuery(listRequests).get("type")).toBe("travel");
  expect(app.accessibility("id:places-type-travel")?.selected).toBe(true);
  expect(app.accessibility("id:places-type-citywalk")?.selected).toBe(false);
  await app.waitFor("id:location-card-pl-01");
  expect(app.shows("id:location-card-loc-1")).toBe(false);

  const beforeRepeatType = listRequests.length;
  await app.press("id:places-type-travel");
  await app.wait(50);
  expect(listRequests.length).toBe(beforeRepeatType);
  expect(app.accessibility("id:places-type-travel")?.selected).toBe(true);
  await app.press("id:places-type-all");
  await waitForListQuery(app, listRequests, (query) => query.get("type") === null);
  expect(app.accessibility("id:places-type-all")?.selected).toBe(true);
  expect(app.shows("id:places-clear")).toBe(false);
  await app.waitFor("id:location-card-loc-1");

  // has_open toggle combines with the others.
  await app.press("id:places-open-only");
  await waitForListQuery(app, listRequests, (query) => query.get("has_open") === "1");
  expect(app.accessibility("id:places-open-only")?.selected).toBe(true);
  await app.waitFor("id:location-card-loc-1");
  expect(app.shows("id:location-card-loc-2")).toBe(false);
  await app.press("id:places-open-only");
  await waitForListQuery(app, listRequests, (query) => query.get("has_open") === null);
  expect(app.accessibility("id:places-open-only")?.selected).toBe(false);
  await app.waitFor("id:location-card-loc-2");

  // Inline common tags apply immediately; the selected pill removes it.
  await app.press("id:places-tag-common-tag-weekend");
  await waitForListQuery(app, listRequests, (query) => query.get("tag_ids") === "tag-weekend");
  expect(app.shows("id:places-tag-tag-weekend")).toBe(true);
  expect(app.shows("id:places-tag-common-tag-weekend")).toBe(false);
  expect(app.texts()).toContain("标签 · 1");
  await app.waitFor("id:location-card-loc-1");
  expect(app.shows("id:location-card-loc-2")).toBe(true);
  expect(app.shows("id:location-card-loc-3")).toBe(false);
  await app.press("id:places-tag-tag-weekend");
  await waitForListQuery(app, listRequests, (query) => query.get("tag_ids") === null);
  expect(app.shows("id:places-tag-tag-weekend")).toBe(false);
  expect(app.shows("id:places-tag-common-tag-weekend")).toBe(true);
  expect(app.shows("id:places-clear")).toBe(false);

  // Tag sheet: draft stays local, cancel/backdrop discard, reset clears the draft, apply sends once.
  await app.press("id:places-tags-open");
  await app.waitFor("id:places-tag-sheet");
  expect(app.texts()).toContain(PLACE_COPY.tagSheetTitle);
  expect(app.texts()).toContain(PLACE_COPY.tagSheetSubtitle);
  expect(app.texts()).toContain(PLACE_COPY.tagSheetApply);
  expect(app.shows("id:places-tag-option-tag-1")).toBe(true);
  expect(app.shows("id:places-tag-option-tag-coffee")).toBe(true);
  const beforeDraft = listRequests.length;
  await app.press("id:places-tag-option-tag-coffee");
  await app.waitUntil(
    () => app.accessibility("id:places-tag-option-tag-coffee")?.selected === true,
  );
  await app.press("id:places-tag-option-tag-photography");
  expect(listRequests.length).toBe(beforeDraft);
  expect(app.texts()).not.toContain("看 1 个地点");

  await app.press("id:places-tag-cancel");
  await app.waitUntil(() => !app.shows("id:places-tag-sheet"));
  expect(listRequests.length).toBe(beforeDraft);
  expect(app.shows("id:places-tag-tag-coffee")).toBe(false);

  // Reopening starts from the applied tags, not the discarded draft.
  await app.press("id:places-tags-open");
  await app.waitFor("id:places-tag-sheet");
  expect(app.accessibility("id:places-tag-option-tag-coffee")?.selected).toBe(false);
  expect(app.accessibility("id:places-tag-option-tag-photography")?.selected).toBe(false);
  await app.press("id:places-tag-option-tag-coffee");
  await app.press("id:places-tag-sheet-backdrop");
  await app.waitUntil(() => !app.shows("id:places-tag-sheet"));
  expect(listRequests.length).toBe(beforeDraft);
  expect(app.shows("id:places-tag-tag-coffee")).toBe(false);

  await app.press("id:places-tags-open");
  await app.waitFor("id:places-tag-sheet");
  await app.press("id:places-tag-option-tag-coffee");
  await app.press("id:places-tag-option-tag-photography");
  await app.waitUntil(
    () => app.accessibility("id:places-tag-option-tag-photography")?.selected === true,
  );
  await app.press("id:places-tag-reset");
  await app.waitUntil(
    () => app.accessibility("id:places-tag-option-tag-coffee")?.selected === false,
  );
  expect(app.accessibility("id:places-tag-option-tag-photography")?.selected).toBe(false);
  await app.press("id:places-tag-option-tag-coffee");
  await app.press("id:places-tag-option-tag-photography");
  const beforeApply = listRequests.length;
  await app.press("id:places-tag-apply");
  await waitForListQuery(
    app,
    listRequests,
    (query) => query.get("tag_ids") === "tag-coffee,tag-photography",
  );
  expect(listRequests.length).toBe(beforeApply + 1);
  expect(app.shows("id:places-tag-sheet")).toBe(false);
  expect(app.shows("id:places-tag-tag-coffee")).toBe(true);
  expect(app.shows("id:places-tag-tag-photography")).toBe(true);
  expect(app.shows("id:places-tag-common-tag-weekend")).toBe(true);
  expect(app.texts()).toContain("标签 · 2");
  await app.waitFor("id:location-card-loc-1");
  expect(app.shows("id:location-card-loc-4")).toBe(false);
  expect(app.shows("id:location-card-loc-2")).toBe(false);

  // Removing one selected tag keeps the other.
  await app.press("id:places-tag-tag-coffee");
  await waitForListQuery(app, listRequests, (query) => query.get("tag_ids") === "tag-photography");
  expect(app.shows("id:places-tag-tag-coffee")).toBe(false);
  expect(app.shows("id:places-tag-tag-photography")).toBe(true);
  await app.waitFor("id:location-card-loc-1");
  expect(app.shows("id:location-card-pl-01")).toBe(true);

  // Clear resets search, type, tags and open-only in one navigation.
  await app.type("id:places-search", "南头");
  await app.wait(350);
  await waitForListQuery(app, listRequests, (query) => query.get("q") === "南头");
  await app.press("id:places-type-hiking");
  await waitForListQuery(
    app,
    listRequests,
    (query) => query.get("q") === "南头" && query.get("type") === "hiking",
  );
  await app.press("id:places-open-only");
  await waitForListQuery(
    app,
    listRequests,
    (query) => query.get("type") === "hiking" && query.get("has_open") === "1",
  );
  const beforeClear = listRequests.length;
  await app.press("id:places-clear");
  await waitForListQuery(app, listRequests, (query) => {
    return (
      query.get("q") === null &&
      query.get("type") === null &&
      query.get("tag_ids") === null &&
      query.get("has_open") === null
    );
  });
  expect(listRequests.length).toBe(beforeClear + 1);
  expect(app.value("id:places-search")).toBe("");
  expect(app.accessibility("id:places-type-hiking")?.selected).toBe(false);
  expect(app.accessibility("id:places-open-only")?.selected).toBe(false);
  expect(app.shows("id:places-tag-tag-photography")).toBe(false);
  expect(app.shows("id:places-clear")).toBe(false);
  expect(app.shows("id:places-search-clear")).toBe(false);
  await app.waitFor("id:location-card-loc-2");
});

test("deep link, city switch, back and load more keep the current conditions; filtered empty clears", async () => {
  const { app, listRequests } = await launch(
    "/places?city_id=city-sz&q=%E5%8D%97%E5%A4%B4&type=citywalk&tag_ids=tag-weekend,tag-coffee&open=1",
  );
  await app.waitFor("id:location-card-loc-1");
  const initial = lastListQuery(listRequests);
  expect(initial.get("city_id")).toBe("city-sz");
  expect(initial.get("q")).toBe("南头");
  expect(initial.get("type")).toBe("citywalk");
  expect(initial.get("tag_ids")).toBe("tag-weekend,tag-coffee");
  expect(initial.get("has_open")).toBe("1");
  expect(app.value("id:places-search")).toBe("南头");
  expect(app.accessibility("id:places-type-citywalk")?.selected).toBe(true);
  expect(app.accessibility("id:places-open-only")?.selected).toBe(true);
  expect(app.shows("id:places-tag-tag-weekend")).toBe(true);
  expect(app.shows("id:places-tag-tag-coffee")).toBe(true);
  expect(app.shows("id:places-clear")).toBe(true);
  expect(app.shows("id:location-card-loc-2")).toBe(false);

  // Card and detail show suitable types and all tags; back restores the filtered list.
  expect(app.texts()).toContain("适合 城市漫步 · 徒步");
  expect(app.shows("id:location-tags-loc-1")).toBe(true);
  expect(app.texts()).toContain("+1");
  await app.press("id:location-card-loc-1");
  await app.waitFor("id:place-name");
  expect(app.texts()).toContain("南头古城");
  expect(app.texts()).toContain("适合 城市漫步 · 徒步");
  expect(app.shows("id:place-tags")).toBe(true);
  expect(app.texts()).toContain("🏷 古建");
  expect(app.texts()).toContain("🎉 周末");
  expect(app.texts()).toContain("☕ 咖啡");
  expect(app.texts()).toContain("📷 摄影");
  await app.press("id:place-back");
  await app.waitFor("id:location-card-loc-1");
  expect(app.value("id:places-search")).toBe("南头");
  expect(app.accessibility("id:places-type-citywalk")?.selected).toBe(true);
  expect(app.accessibility("id:places-open-only")?.selected).toBe(true);
  const afterBack = lastListQuery(listRequests);
  expect(afterBack.get("q")).toBe("南头");
  expect(afterBack.get("type")).toBe("citywalk");
  expect(afterBack.get("tag_ids")).toBe("tag-weekend,tag-coffee");
  expect(afterBack.get("has_open")).toBe("1");

  // Switching city keeps every condition; Guangzhou has no q match -> filtered empty.
  await app.press("id:city-switch");
  await app.waitFor("id:city-dialog");
  await app.press("id:city-option-city-gz");
  await app.press("id:city-apply");
  await waitForListQuery(app, listRequests, (query) => query.get("city_id") === "city-gz");
  const gzFiltered = lastListQuery(listRequests);
  expect(gzFiltered.get("q")).toBe("南头");
  expect(gzFiltered.get("type")).toBe("citywalk");
  expect(gzFiltered.get("tag_ids")).toBe("tag-weekend,tag-coffee");
  expect(gzFiltered.get("has_open")).toBe("1");
  await app.waitFor("id:places-empty-filtered");
  expect(app.texts()).toContain(PLACE_COPY.filteredEmptyTitle);
  expect(app.texts()).toContain(PLACE_COPY.filteredEmptyBody);
  expect(app.shows("id:places-empty")).toBe(false);
  expect(app.value("id:places-search")).toBe("南头");
  expect(app.accessibility("id:places-type-citywalk")?.selected).toBe(true);
  expect(app.accessibility("id:places-open-only")?.selected).toBe(true);
  expect(app.shows("id:places-tag-tag-weekend")).toBe(true);
  expect(app.shows("id:places-tag-tag-coffee")).toBe(true);

  // The empty card's clear button resets all conditions and reloads the city.
  await app.press("id:places-empty-clear");
  await waitForListQuery(app, listRequests, (query) => {
    return (
      query.get("city_id") === "city-gz" &&
      query.get("q") === null &&
      query.get("type") === null &&
      query.get("tag_ids") === null &&
      query.get("has_open") === null
    );
  });
  await app.waitFor("id:location-card-gz-1");
  expect(app.shows("id:places-empty-filtered")).toBe(false);
  expect(app.value("id:places-search")).toBe("");
  expect(app.shows("id:places-search-clear")).toBe(false);
  expect(app.accessibility("id:places-type-citywalk")?.selected).toBe(false);
  expect(app.accessibility("id:places-open-only")?.selected).toBe(false);
  expect(app.shows("id:places-clear")).toBe(false);
});

test("filtered empty from search and clear; load more follows current filters; zero display hides", async () => {
  const { app, listRequests } = await launch("/places?city_id=city-sz");
  await app.waitFor("id:location-card-loc-1");
  await app.waitFor("id:places-tags-open");

  // Display: zero suitable types/tags render nothing; one/many render as specified.
  expect(app.shows("id:location-suitable-loc-0")).toBe(false);
  expect(app.shows("id:location-tags-loc-0")).toBe(false);
  expect(app.shows("id:location-suitable-loc-2")).toBe(true);
  expect(app.shows("id:location-tags-loc-2")).toBe(true);
  expect(app.shows("id:location-suitable-loc-3")).toBe(true);
  expect(app.shows("id:location-tags-loc-3")).toBe(false);
  expect(app.shows("id:location-tags-extra-loc-1")).toBe(true);

  // Search with no match shows the filtered empty card and clear restores the list.
  await app.type("id:places-search", "不存在的地方");
  await app.submit("id:places-search");
  await waitForListQuery(app, listRequests, (query) => query.get("q") === "不存在的地方");
  await app.waitFor("id:places-empty-filtered");
  expect(app.shows("id:places-empty")).toBe(false);
  expect(app.shows("id:places-empty-clear")).toBe(true);
  await app.press("id:places-empty-clear");
  await waitForListQuery(app, listRequests, (query) => query.get("q") === null);
  await app.waitFor("id:location-card-loc-1");
  expect(app.shows("id:places-empty-filtered")).toBe(false);

  // Deep link to a place with no suitable types/tags hides both detail rows.
  const zero = (await launch("/places/loc-0")).app;
  await zero.waitFor("id:place-name");
  expect(zero.texts()).toContain("无类型小站");
  expect(zero.shows("id:place-suitable")).toBe(false);
  expect(zero.shows("id:place-tags")).toBe(false);
});

test("load more sends the active filters and cursor; finished list hides the button", async () => {
  const { app, listRequests } = await launch(
    "/places?city_id=city-sz&type=travel&tag_ids=tag-photography",
  );
  await app.waitFor("id:location-card-pl-01");
  await app.waitFor("id:places-load-more");
  const first = lastListQuery(listRequests);
  expect(first.get("type")).toBe("travel");
  expect(first.get("tag_ids")).toBe("tag-photography");
  expect(first.get("cursor")).toBe(null);
  // 22 matches, 20 per page: pl-21 is on the second page and not shown yet.
  expect(app.shows("id:location-card-pl-01")).toBe(true);
  expect(app.shows("id:location-card-pl-20")).toBe(true);
  expect(app.shows("id:location-card-pl-21")).toBe(false);
  await app.press("id:places-load-more");
  await waitForListQuery(app, listRequests, (query) => query.get("cursor") === "pl-20");
  const second = lastListQuery(listRequests);
  expect(second.get("type")).toBe("travel");
  expect(second.get("tag_ids")).toBe("tag-photography");
  expect(second.get("limit")).toBe("20");
  await app.waitFor("id:location-card-pl-22");
  expect(app.shows("id:places-load-more")).toBe(false);
  expect(app.shows("id:location-card-pl-01")).toBe(true);
});
