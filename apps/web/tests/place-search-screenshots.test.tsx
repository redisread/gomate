import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { LocationPublic, Tag } from "@gomate/app/core";

/**
 * Screenshot evidence for task #65 (places search / filters / cards and
 * detail). Runs assertions headlessly and, under `nsh test --target web
 * place-search-screenshots.test.tsx`, draws PNGs into the gitignored
 * apps/web/.nsh/web-screenshots directory at 390 and 1280 widths.
 */

const ORIGIN = "https://gomate.test";
const SHOT_DIR = ".nsh/web-screenshots";
const CITY_SZ = { id: "city-sz", name: "深圳" };
const TAG_1: Tag = { id: "tag-1", name: "古建" };
const TAG_WEEKEND: Tag = { id: "tag-weekend", name: "周末" };
const TAG_COFFEE: Tag = { id: "tag-coffee", name: "咖啡" };
const TAG_PHOTO: Tag = { id: "tag-photography", name: "摄影" };

type Req = { method: string; url: string; body?: string | null };

const PLACES: LocationPublic[] = [
  {
    id: "loc-1",
    region_id: "region-sz",
    name: "南头古城",
    description: "街巷里是城墙遗迹、老屋和小店。",
    address: "深圳市南山区南头街道",
    suitable_activity_types: ["citywalk", "hiking"],
    tags: [TAG_WEEKEND, TAG_COFFEE, TAG_PHOTO, TAG_1],
    images: [],
    open_activity_count: 2,
  },
  {
    id: "loc-2",
    region_id: "region-sz",
    name: "深圳湾公园",
    description: "沿着海滨栈道走到红树林。",
    address: "深圳市南山区滨海大道",
    suitable_activity_types: ["hiking"],
    tags: [TAG_WEEKEND],
    images: [],
    open_activity_count: 1,
  },
  {
    id: "loc-3",
    region_id: "region-sz",
    name: "蛇口老街",
    description: "海风和老街小吃。",
    address: "深圳市南山区蛇口",
    suitable_activity_types: ["food_and_drink"],
    tags: [],
    images: [],
    open_activity_count: 0,
  },
  {
    id: "loc-4",
    region_id: "region-sz",
    name: "华侨城创意园",
    description: "旧厂房里的小店和展览。",
    address: "深圳市南山区侨城东路",
    suitable_activity_types: ["citywalk", "food_and_drink"],
    tags: [TAG_COFFEE],
    images: [],
    open_activity_count: 0,
  },
];

function filtered(url: string): LocationPublic[] {
  const query = new URL(url).searchParams;
  let result = PLACES;
  const q = (query.get("q") ?? "").trim();
  if (q.length > 0) {
    const terms = q.split(/\s+/).filter((term) => term.length > 0);
    result = result.filter((item) =>
      terms.every((term) =>
        [item.name, item.description, item.address ?? ""].some((field) => field.includes(term)),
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

function shell() {
  return {
    "GET */v1/auth/get-session": {
      status: 200,
      body: {
        user: { id: "u-me", email: "linmo@example.com", name: "林默", nickname: "林默" },
      },
    },
    "GET */v1/cities": { status: 200, body: { items: [CITY_SZ] } },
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
    "GET */v1/locations?*": (request: Req) => ({
      status: 200,
      body: { items: filtered(request.url), next_cursor: null },
    }),
    "GET */v1/locations/*": (request: Req) => {
      const id = request.url.split("/v1/locations/")[1]?.split("?")[0] ?? "";
      const item = PLACES.find((entry) => entry.id === id);
      return item === undefined
        ? { status: 404, body: { code: "not_found", status: 404 } }
        : { status: 200, body: item };
    },
  };
}

type App = Awaited<ReturnType<typeof open>>;
let canCapture = true;

async function capture(app: App, name: string): Promise<void> {
  if (!canCapture) return;
  try {
    await app.wait(300);
    await app.screenshot(`${SHOT_DIR}/${name}.png`);
  } catch {
    // Headless runs draw nothing and reject screenshot(): keep asserting.
    canCapture = false;
  }
}

function launch(start: string, width: number): Promise<App> {
  return open("./app-test-entry.tsx", {
    platform: "web",
    width,
    height: width >= 900 ? 900 : 844,
    host: { params: { api_base: ORIGIN, start } },
    network: shell(),
  });
}

async function captureStates(width: number): Promise<void> {
  const prefix = `place-search-${width}`;

  const searching = await launch(`/places?city_id=city-sz&q=${encodeURIComponent("南头")}`, width);
  await searching.waitFor("id:location-card-loc-1");
  expect(searching.value("id:places-search")).toBe("南头");
  await capture(searching, `${prefix}-searching`);

  const combined = await launch(
    `/places?city_id=city-sz&q=${encodeURIComponent("南头")}&type=citywalk&tag_ids=tag-weekend,tag-coffee&open=1`,
    width,
  );
  await combined.waitFor("id:location-card-loc-1");
  expect(combined.accessibility("id:places-type-citywalk")?.selected).toBe(true);
  expect(combined.accessibility("id:places-open-only")?.selected).toBe(true);
  await capture(combined, `${prefix}-combined`);
  await combined.press("id:places-tags-open");
  await combined.waitFor("id:places-tag-sheet");
  expect(combined.texts()).toContain("用这些标签看看");
  await capture(combined, `${prefix}-tag-sheet`);
  await combined.press("id:places-tag-cancel");

  const empty = await launch(`/places?city_id=city-sz&q=${encodeURIComponent("不存在")}`, width);
  await empty.waitFor("id:places-empty-filtered");
  await capture(empty, `${prefix}-empty`);
  await empty.press("id:places-empty-clear");
  await empty.waitFor("id:location-card-loc-1");
  expect(empty.shows("id:places-empty-filtered")).toBe(false);
  await capture(empty, `${prefix}-cleared`);

  const cards = await launch("/places?city_id=city-sz", width);
  await cards.waitFor("id:location-card-loc-1");
  await capture(cards, `${prefix}-cards`);
  await cards.press("id:location-card-loc-1");
  await cards.waitFor("id:place-name");
  expect(cards.texts()).toContain("适合 城市漫步 · 徒步");
  await capture(cards, `${prefix}-detail`);
}

test("place search screenshots at 390", async () => {
  await captureStates(390);
});

test("place search screenshots at 1280", async () => {
  await captureStates(1280);
});
