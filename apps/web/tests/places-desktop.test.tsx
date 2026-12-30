import { expect, test } from "nsh/test";
import type { ActivityPublic, LocationPublic, Tag } from "@gomate/app/core";
import {
  OFF_CAMPAIGN_NOW,
  baseShell,
  openTestApp,
  makeActivity,
  makePlace,
  type Req,
} from "./test-fixtures";

/**
 * Task #100: desktop (wide) places tab — compact row list with wrapping
 * filters and a result count, a detail pane that auto-selects a place, and
 * the selected place kept in `?place=` (deep link, refresh, back/forward,
 * filter changes). Narrow places stays the card list it was.
 *
 * Browser back/forward between two selected places (same list key → only the
 * detail pane reloads) shares `follow` → `navigate` with links; the headless
 * engine has no browser history, so that path is checked on preview with a
 * real browser (docs/design/places-desktop.md §4).
 */

const CITY_SZ = { id: "city-sz", name: "深圳" };
const TAG_WEEKEND: Tag = { id: "tag-weekend", name: "周末" };
const TAG_COFFEE: Tag = { id: "tag-coffee", name: "咖啡" };
const TAG_PHOTO: Tag = { id: "tag-photography", name: "摄影" };
const TAG_1: Tag = { id: "tag-1", name: "古建" };

function places(): LocationPublic[] {
  return [
    makePlace("loc-1", {
      name: "南头古城",
      description: "街巷里是城墙遗迹、老屋和小店。",
      address: "深圳市南山区南头街道",
      suitable_activity_types: ["citywalk", "hiking"],
      tags: [TAG_WEEKEND, TAG_COFFEE, TAG_PHOTO, TAG_1],
      open_activity_count: 2,
    }),
    makePlace("loc-2", {
      name: "深圳湾公园",
      description: "沿着海滨栈道走到红树林。",
      address: "深圳市南山区滨海大道",
      suitable_activity_types: ["hiking"],
      tags: [TAG_WEEKEND],
      open_activity_count: 0,
    }),
    makePlace("loc-3", {
      name: "蛇口老街",
      description: "海风和老街小吃。",
      address: "深圳市南山区蛇口",
      suitable_activity_types: ["food_and_drink"],
      tags: [],
      open_activity_count: 1,
    }),
  ];
}

function filtered(url: string, items: LocationPublic[]): LocationPublic[] {
  const query = new URL(url).searchParams;
  const term = query.get("q");
  const type = query.get("type");
  return items.filter(
    (item) =>
      (!term || item.name.includes(term)) &&
      (!type || item.suitable_activity_types.some((value) => value === type)) &&
      (query.get("has_open") !== "1" || item.open_activity_count > 0),
  );
}

function activitiesAt(locationId: string): ActivityPublic[] {
  if (locationId !== "loc-1") return [];
  return [
    makeActivity({
      id: "act-1",
      title: "南头古城巷弄散步",
      primary_location: {
        id: "loc-1",
        name: "南头古城",
        address: "深圳市南山区",
        cover_image: null,
      },
    }),
  ];
}

async function launch(
  start: string,
  width = 1280,
  options: {
    platform?: "web" | "macos";
    items?: LocationPublic[];
    guest?: boolean;
  } = {},
) {
  const listRequests: string[] = [];
  const placeRequests: string[] = [];
  const items = options.items ?? places();
  const gz = makePlace("gz-1", { name: "越秀公园" });
  const network = baseShell(
    {
      "GET */v1/locations?*": (request: Req) => {
        listRequests.push(request.url);
        const query = new URL(request.url).searchParams;
        const matches = filtered(request.url, query.get("city_id") === "city-gz" ? [gz] : items);
        const offset = Number(query.get("cursor") ?? 0);
        const end = offset + 20;
        return {
          status: 200,
          body: {
            items: matches.slice(offset, end),
            next_cursor: end < matches.length ? String(end) : null,
          },
        };
      },
      "GET */v1/locations/*": (request: Req) => {
        const id = request.url.split("/v1/locations/")[1]?.split("?")[0] ?? "";
        placeRequests.push(id);
        const item = [gz, ...items].find((entry) => entry.id === id);
        return item === undefined
          ? { status: 404, body: { code: "not_found", status: 404 } }
          : { status: 200, body: item };
      },
      "GET */v1/activities?*": (request: Req) => {
        const locationId = new URL(request.url).searchParams.get("location_id") ?? "";
        return { status: 200, body: { items: activitiesAt(locationId), next_cursor: null } };
      },
    },
    {
      session: options.guest
        ? null
        : { user: { id: "u-me", email: "linmo@example.com", name: "林默", nickname: "林默" } },
      cities: [CITY_SZ, { id: "city-gz", name: "广州" }],
      tags: [
        TAG_WEEKEND,
        TAG_COFFEE,
        TAG_PHOTO,
        TAG_1,
        ...["山野", "亲子", "城市漫游", "看日落", "自然"].map((name, i) => ({
          id: `extra-${i}`,
          name,
        })),
      ],
    },
  );
  const app = await openTestApp(
    start,
    network,
    { now: OFF_CAMPAIGN_NOW },
    {
      platform: options.platform,
      width,
      height: width >= 900 ? 800 : 844,
    },
  );
  return { app, listRequests, placeRequests };
}

test("wide places: auto-selects the first place, compact rows, result count and wrapping filters", async () => {
  const { app, placeRequests } = await launch("/places?city_id=city-sz");
  await app.waitFor("id:places-split");
  await app.waitFor("id:place-name");
  expect(app.texts("id:place-name")).toEqual(["南头古城"]);
  expect(app.shows("id:places-guide")).toBe(false);
  expect(app.accessibility("id:location-card-loc-1")?.selected).toBe(true);
  expect(placeRequests).toEqual(["loc-1"]);

  // Compact rows: thumbnail + name + suitable + at most two tags (+N), no long description.
  await app.waitFor("id:location-count-loc-1");
  const card1 = app.texts("id:location-card-loc-1").join("|");
  expect(card1).toContain("南头古城");
  expect(card1).toContain("适合 城市漫步 · 徒步");
  expect(card1).toContain("2 个活动可加入");
  expect(card1).toContain("+2");
  expect(card1).not.toContain("街巷里是城墙遗迹");
  // Places without open activities carry no badge and no "暂无活动" row.
  expect(app.shows("id:location-count-loc-2")).toBe(false);
  expect(app.texts().join("|")).not.toContain("暂无活动");
  // Breadcrumbs stay narrow-only.
  expect(app.texts().join("|")).not.toContain("地点 · 城市好去处");
  expect(app.texts().join("|")).not.toContain("地点 · 详细介绍");
  // Detail pane: wider column with the share entry beside the place name.
  expect(app.texts("id:place-share")).toEqual(["分享地点 ↗"]);
  await app.waitFor("id:place-activity-count");
  expect(app.texts("id:place-activity-count")).toEqual(["2 个活动"]);

  // Wide filters wrap instead of scrolling sideways, so every chip is on screen.
  await app.waitFor("id:places-type-wrap");
  await app.waitFor("id:places-tag-wrap");
  expect(app.shows("id:places-type-scroll")).toBe(false);
  expect(app.shows("id:places-tag-scroll")).toBe(false);
  expect(app.shows("id:places-type-food_and_drink")).toBe(true);
  expect(app.shows("id:places-tag-common-tag-coffee")).toBe(true);
  expect(app.shows("id:places-tags-open")).toBe(true);

  // Result count follows the active filters.
  await app.waitFor("id:places-result-count");
  expect(app.texts("id:places-result-count")).toEqual(["共 3 个地点"]);
  await app.press("id:places-type-hiking");
  await app.waitUntil(() => app.texts("id:places-result-count").join("") === "找到 2 个地点");
  expect(app.shows("id:location-card-loc-3")).toBe(false);
  const selectedTypeCount = app.texts("id:places-result-count").length;
  await app.press("id:places-type-hiking");
  await app.wait(50);
  expect(app.texts("id:places-result-count").length).toBe(selectedTypeCount);
  expect(app.accessibility("id:places-type-hiking")?.selected).toBe(true);
  await app.press("id:places-type-all");
  await app.waitUntil(() => app.texts("id:places-result-count").join("") === "共 3 个地点");
});

test("wide places: filter changes keep a still-matching selection and fall back to the first result otherwise", async () => {
  const { app } = await launch("/places?city_id=city-sz");
  await app.waitFor("id:place-name");
  await app.press("id:location-card-loc-2");
  await app.waitUntil(() => app.accessibility("id:location-card-loc-2")?.selected === true);
  await app.waitUntil(() => app.texts("id:place-name").join("") === "深圳湾公园");
  await app.waitFor("id:place-empty");
  expect(app.texts("id:place-activity-count")).toEqual(["0 个活动"]);
  // The wide empty-activities card drops the narrow-only "other places" button.
  expect(app.shows("id:place-see-places")).toBe(false);
  expect(app.shows("id:place-see-all")).toBe(true);

  // hiking still includes loc-2 -> selection and detail pane stay put.
  await app.press("id:places-type-hiking");
  await app.waitUntil(() => app.texts("id:places-result-count").join("") === "找到 2 个地点");
  expect(app.accessibility("id:location-card-loc-2")?.selected).toBe(true);
  expect(app.texts("id:place-name")).toEqual(["深圳湾公园"]);
  expect(app.shows("id:location-card-loc-3")).toBe(false);

  // open-only drops loc-2 -> falls back to the first remaining place (loc-1).
  await app.press("id:places-open-only");
  await app.waitUntil(() => app.texts("id:places-result-count").join("") === "找到 1 个地点");
  await app.waitUntil(() => app.texts("id:place-name").join("") === "南头古城");
  expect(app.accessibility("id:location-card-loc-1")?.selected).toBe(true);
  expect(app.shows("id:location-card-loc-2")).toBe(false);

  // A search with no match empties the list and clears the selection (guide shows).
  await app.type("id:places-search", "不存在的地方");
  await app.submit("id:places-search");
  await app.waitFor("id:places-empty-filtered");
  await app.waitUntil(() => app.shows("id:places-guide"));
  expect(app.shows("id:place-name")).toBe(false);

  // Clearing brings the full list back and selects the first place again.
  await app.press("id:places-empty-clear");
  await app.waitUntil(() => app.shows("id:location-card-loc-3"));
  await app.waitFor("id:place-name");
  await app.waitUntil(() => app.accessibility("id:location-card-loc-1")?.selected === true);
  expect(app.texts("id:place-name")).toEqual(["南头古城"]);
});

test("wide places: ?place= deep link selects that place and an unknown id falls back to the first", async () => {
  const deep = await launch("/places?city_id=city-sz&place=loc-3");
  await deep.app.waitFor("id:place-name");
  expect(deep.app.texts("id:place-name")).toEqual(["蛇口老街"]);
  expect(deep.app.accessibility("id:location-card-loc-3")?.selected).toBe(true);
  expect(deep.app.shows("id:places-guide")).toBe(false);
  expect(deep.app.shows("id:location-card-loc-1")).toBe(true);

  const unknown = await launch("/places?city_id=city-sz&place=loc-missing");
  await unknown.app.waitFor("id:place-name");
  await unknown.app.waitUntil(() => unknown.app.texts("id:place-name").join("") === "南头古城");
  expect(unknown.app.accessibility("id:location-card-loc-1")?.selected).toBe(true);
  expect(unknown.app.shows("id:place-error")).toBe(false);
  expect(unknown.app.shows("id:places-guide")).toBe(false);
});

test("wide places: selection keeps one detail at a time and re-pressing it loads nothing", async () => {
  const { app, listRequests, placeRequests } = await launch("/places?city_id=city-sz");
  await app.waitFor("id:place-name");
  await app.waitUntil(() => app.texts("id:place-name").join("") === "南头古城");
  expect(listRequests.length).toBe(1);

  await app.press("id:location-card-loc-2");
  await app.waitUntil(() => app.texts("id:place-name").join("") === "深圳湾公园");
  expect(app.accessibility("id:location-card-loc-2")?.selected).toBe(true);
  expect(app.accessibility("id:location-card-loc-1")?.selected).toBe(false);
  // Selecting a place never refetches the list.
  expect(listRequests.length).toBe(1);

  // Pressing the already-selected row changes nothing and loads no detail again.
  await app.press("id:location-card-loc-2");
  await app.waitUntil(() => app.texts("id:place-name").join("") === "深圳湾公园");
  expect(placeRequests).toEqual(["loc-1", "loc-2"]);
  expect(listRequests.length).toBe(1);

  // The detail pane stays on the selected place when its activity list is empty.
  expect(app.shows("id:place-empty")).toBe(true);
  expect(app.shows("id:place-see-places")).toBe(false);
  expect(app.shows("id:place-see-all")).toBe(true);
});

test("narrow places stays a full card list without auto-selection", async () => {
  const { app } = await launch("/places?city_id=city-sz", 390);
  await app.waitFor("id:location-card-loc-1");
  expect(app.shows("id:places-split")).toBe(false);
  expect(app.shows("id:place-name")).toBe(false);
  expect(app.shows("id:places-type-scroll")).toBe(true);
  expect(app.shows("id:places-type-wrap")).toBe(false);
  expect(app.shows("id:places-result-count")).toBe(false);
  expect(app.texts()).toContain("地点 · 城市好去处");
  // Narrow cards keep the full description, all tags (+overflow) and "暂无活动".
  const card1 = app.texts("id:location-card-loc-1").join("|");
  expect(card1).toContain("街巷里是城墙遗迹");
  expect(card1).toContain("+1");
  expect(app.texts("id:location-card-loc-2").join("|")).toContain("暂无活动");

  await app.press("id:location-card-loc-1");
  await app.waitFor("id:place-name");
  expect(app.shows("id:place-back")).toBe(true);
  expect(app.texts()).toContain("地点 · 详细介绍");
  expect(app.shows("id:place-share")).toBe(true);
  const back = app.layout("id:place-back");
  const share = app.layout("id:place-share");
  expect(share?.y).toBe(back?.y);
  // Narrow keeps the full place detail with the activity list under it.
  await app.waitFor("id:activity-card-act-1");
  await app.press("id:place-back");
  await app.waitUntil(() => app.shows("id:places-scroll"));
  await app.press("id:location-card-loc-2");
  await app.waitFor("id:place-empty");
  expect(app.shows("id:place-see-places")).toBe(true);
  expect(app.shows("id:place-see-all")).toBe(true);
});

test("pressing the active tab preserves the list and the selected place", async () => {
  const { app, listRequests, placeRequests } = await launch("/places");
  await app.waitFor("id:place-name");
  await app.press("id:location-card-loc-2");
  await app.waitUntil(() => app.texts("id:place-name")[0] === "深圳湾公园");
  await app.press("id:nav-places");
  expect(app.accessibility("id:location-card-loc-2")?.selected).toBe(true);
  expect(app.shows("id:places-guide")).toBe(false);
  expect(listRequests.length).toBe(1);
  expect(placeRequests).toEqual(["loc-1", "loc-2"]);
});

test("a deep link or wider filters find place 21 before deciding to fall back", async () => {
  const items = Array.from({ length: 21 }, (_, i) =>
    makePlace(`loc-${i + 1}`, { name: `地点${i + 1}` }),
  );
  const { app, listRequests, placeRequests } = await launch(
    "/places?city_id=city-sz&place=loc-21",
    1280,
    { items },
  );
  await app.waitFor("id:place-name");
  expect(app.texts("id:place-name")).toEqual(["地点21"]);
  expect(listRequests.length).toBe(2);
  expect(new URL(listRequests[1]).searchParams.get("cursor")).toBe("20");
  expect(app.accessibility("id:location-card-loc-21")?.selected).toBe(true);
  await app.type("id:places-search", "地点21");
  await app.submit("id:places-search");
  await app.waitUntil(() => app.texts("id:places-result-count")[0] === "找到 1 个地点");
  await app.press("id:places-search-clear");
  await app.waitUntil(() => app.texts("id:places-result-count")[0] === "共 21 个地点");
  expect(app.accessibility("id:location-card-loc-21")?.selected).toBe(true);
  expect(placeRequests).toEqual(["loc-21"]);
});

test("desktop result count distinguishes a partial page and shows six rows at 1280x800", async () => {
  const items = Array.from({ length: 21 }, (_, i) => ({ ...places()[0], id: `loc-${i + 1}` }));
  const { app } = await launch("/places?city_id=city-sz", 1280, { items });
  await app.waitFor("id:place-name");
  expect(app.texts("id:places-result-count")).toEqual(["已显示 20 个地点"]);
  const sixth = app.layout("id:location-card-loc-6");
  if (!sixth) throw new Error("missing sixth row");
  expect(sixth.y + sixth.height <= 800).toBe(true);
  const pane = app.layout("id:places-list-pane");
  if (!pane) throw new Error("missing places pane");
  for (const id of [
    "places-open-only",
    "places-type-food_and_drink",
    "places-tags-open",
    "places-tag-common-extra-4",
  ]) {
    const frame = app.layout(`id:${id}`);
    if (!frame) throw new Error(`missing ${id}`);
    expect(frame.x + frame.width <= pane.x + pane.width).toBe(true);
  }
  await app.press("id:places-load-more");
  await app.waitUntil(() => app.texts("id:places-result-count")[0] === "共 21 个地点");
  expect(app.accessibility("id:location-card-loc-1")?.selected).toBe(true);
});

test("resizing across 900 reconciles the split without refetching or losing filters", async () => {
  const { app, listRequests } = await launch("/places?city_id=city-sz&type=hiking", 390);
  await app.waitFor("id:location-card-loc-1");
  await app.setViewport(1280, 800);
  await app.waitFor("id:place-name");
  await app.press("id:location-card-loc-2");
  await app.waitUntil(() => app.texts("id:place-name")[0] === "深圳湾公园");
  await app.setViewport(899, 844);
  await app.waitFor("id:places-scroll");
  expect(app.accessibility("id:location-card-loc-2")?.selected).toBe(false);
  await app.setViewport(900, 800);
  await app.waitUntil(() => app.texts("id:place-name")[0] === "南头古城");
  expect(app.texts("id:places-result-count")).toEqual(["找到 2 个地点"]);
  expect(listRequests.length).toBe(1);
});

test("switching city from a city-less link selects the new first result", async () => {
  const { app, listRequests } = await launch("/places");
  await app.waitFor("id:place-name");
  await app.press("id:city-switch");
  await app.press("id:city-option-city-gz");
  await app.press("id:city-apply");
  await app.waitUntil(() => app.texts("id:place-name")[0] === "越秀公园");
  await app.press("id:city-switch");
  await app.press("id:city-option-city-sz");
  await app.press("id:city-apply");
  await app.waitUntil(() => app.texts("id:place-name")[0] === "南头古城");
  expect(listRequests.map((url) => new URL(url).searchParams.get("city_id"))).toEqual([
    "city-sz",
    "city-gz",
    "city-sz",
  ]);
});

test("native wide windows and signed-out web keep manual selection and the full cards", async () => {
  for (const options of [{ platform: "macos" as const }, { guest: true }]) {
    const { app, placeRequests } = await launch("/places?city_id=city-sz", 1280, options);
    await app.waitFor("id:location-card-loc-1");
    expect(app.shows("id:places-guide")).toBe(true);
    expect(app.shows("id:places-type-scroll")).toBe(true);
    expect(app.shows("id:places-result-count")).toBe(false);
    expect(placeRequests.length).toBe(0);
    await app.press("id:location-card-loc-2");
    await app.waitFor("id:place-empty");
    expect(app.shows("id:place-see-places")).toBe(true);
    expect(app.texts()).toContain("地点 · 详细介绍");
  }
});
