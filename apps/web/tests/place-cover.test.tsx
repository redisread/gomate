import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { ActivityPublic, LocationPublic } from "@gomate/app/core";

const ORIGIN = "https://gomate.test";
const CITY = { id: "city-sz", name: "深圳" };
const LEGACY_COVER = "https://cos.gomate.live/locations/hiking/dayan-peak/dayanding_01.jpg";
const UNSPLASH_COVER = "https://images.unsplash.com/photo-1567449303078-57ad995bd17a?w=800&q=80";

type Net = NonNullable<NonNullable<Parameters<typeof open>[1]>["network"]>;
type App = Awaited<ReturnType<typeof launch>>;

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
function imagesIn(app: App, testID: string): number {
  const node = findNode(app.layoutTree() as unknown as TreeNode[], testID);
  return node ? imageCount(node) : -1;
}

async function launchCover(params: Record<string, unknown>) {
  return open("./component-test-entry.tsx", {
    platform: "web",
    width: 390,
    height: 844,
    host: { params: { component: "place-cover", ...params } },
  });
}

function place(id: string, overrides: Partial<LocationPublic> = {}): LocationPublic {
  return {
    id,
    region_id: "region-1",
    name: "南头古城",
    description: "街巷里是城墙遗迹、老屋和小店。",
    address: "深圳市南山区",
    suitable_activity_types: ["citywalk"],
    tags: [],
    images: [],
    open_activity_count: 1,
    ...overrides,
  };
}

function activity(overrides: Partial<ActivityPublic> = {}): ActivityPublic {
  return {
    id: "act-1",
    title: "大鹏年末短途游 · 去山海之间收个尾",
    description: "从南门牌坊走到中山公园，约 2 公里。",
    type: "citywalk",
    tags: [],
    primary_location: {
      id: "loc-dyd",
      name: "大雁顶",
      address: "深圳市大鹏新区",
      cover_image: null,
    },
    is_multi_stop: false,
    starts_at: "2026-12-26T08:30:00.000Z",
    ends_at: "2026-12-26T10:00:00.000Z",
    timezone: "Asia/Shanghai",
    capacity: 6,
    going_count: 1,
    spots_left: 5,
    recruitment_open: true,
    lifecycle: "pending_confirmation",
    plan_revision: 1,
    confirmed_at: null,
    cancelled_at: null,
    host: { nickname: "旧 GoMate 活动发起", avatar_url: null },
    created_at: "2026-12-19T08:00:00.000Z",
    updated_at: "2026-12-19T08:00:00.000Z",
    ...overrides,
  };
}

function signedInShell(overrides: Record<string, unknown> = {}): Net {
  return {
    "GET */v1/auth/get-session": {
      status: 200,
      body: { user: { id: "u-me", email: "linmo@example.com", name: "林默", nickname: "林默" } },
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
    ...overrides,
  } as Net;
}

async function launch(start: string, network: Net, width = 390) {
  return open("./app-test-entry.tsx", {
    platform: "web",
    width,
    height: 844,
    host: { params: { api_base: ORIGIN, start } },
    network,
  });
}

test("PlaceCover without images keeps the gradient monogram placeholder and requests no image", async () => {
  const app = await launchCover({ id: "loc-dyd", name: "大雁顶", images: [] });
  await app.waitFor("id:cover-status");
  expect(app.texts()).toContain("idle");
  expect(app.texts()).toContain("大");
  expect(imagesIn(app, "place-cover")).toBe(0);
});

test("PlaceCover ignores an empty images[0] and keeps the placeholder", async () => {
  const app = await launchCover({ id: "loc-dyd", name: "大雁顶", images: ["  "] });
  await app.waitFor("id:cover-status");
  expect(app.texts()).toContain("idle");
  expect(app.texts()).toContain("大");
  expect(imagesIn(app, "place-cover")).toBe(0);
});

test("PlaceCover loads images[0] over the placeholder and falls back when the image fails", async () => {
  const app = await launchCover({ id: "loc-dyd", name: "大雁顶", images: [LEGACY_COVER] });
  await app.waitFor("id:cover-status");
  // NSH headless never completes image loads, so the cover stays loading with
  // the monogram placeholder visible underneath; `failImages` matches the URL
  // whole, proving the component requested exactly images[0].
  expect(app.texts()).toContain("loading");
  expect(app.texts()).toContain("大");
  expect(imagesIn(app, "place-cover")).toBe(1);

  await app.failImages("https://cos.gomate.live/locations/hiking/dayan-peak/other.jpg");
  expect(app.texts()).toContain("loading");
  await app.failImages(LEGACY_COVER);
  expect(app.texts()).toContain("error");
  expect(app.texts()).toContain("大");
});

test("PlaceCover loads an Unsplash cover URL including its query string", async () => {
  const app = await launchCover({ id: "loc-yangtai", name: "阳台山", images: [UNSPLASH_COVER] });
  await app.waitFor("id:cover-status");
  expect(app.texts()).toContain("loading");
  expect(imagesIn(app, "place-cover")).toBe(1);

  await app.failImages(UNSPLASH_COVER);
  expect(app.texts()).toContain("error");
  expect(app.texts()).toContain("阳");
});

test("PlaceCover trims surrounding whitespace of images[0] before requesting it", async () => {
  const app = await launchCover({ id: "loc-dyd", name: "大雁顶", images: [` ${LEGACY_COVER} `] });
  await app.waitFor("id:cover-status");
  expect(app.texts()).toContain("loading");
  await app.failImages(LEGACY_COVER);
  expect(app.texts()).toContain("error");
});

test("discover activity cards show the primary location cover: real image when present, placeholder when null", async () => {
  const withCover = activity({
    id: "act-1",
    primary_location: {
      id: "loc-dyd",
      name: "大雁顶",
      address: "深圳市大鹏新区",
      cover_image: LEGACY_COVER,
    },
  });
  const withoutCover = activity({
    id: "act-2",
    title: "年末咖啡小聚",
    primary_location: {
      id: "loc-kuddo",
      name: "Kuddo Coffee",
      address: "深圳市南山区",
      cover_image: null,
    },
  });
  const network = signedInShell({
    "GET */v1/activities?*": {
      status: 200,
      body: { items: [withCover, withoutCover], next_cursor: null },
    },
  });
  const app = await launch("/discover", network);
  await app.waitFor("id:activity-card-act-1");
  expect(imagesIn(app, "activity-cover-act-1")).toBe(1);
  expect(imagesIn(app, "activity-cover-act-2")).toBe(0);
  // Both cards keep the gradient + monogram placeholder (visible while the
  // image loads / on failure, and the whole cover when there is no image).
  expect(app.texts()).toContain("大");
  expect(app.texts()).toContain("K");
  expect(app.shows("id:activity-card-act-2")).toBe(true);

  await app.failImages(LEGACY_COVER);
  // The failed cover keeps the placeholder monogram and the card stays usable.
  expect(app.texts()).toContain("大");
  expect(app.shows("id:activity-card-act-1")).toBe(true);
});

test("place cards and place detail share the real cover from location images", async () => {
  const withCover = place("loc-dyd", { name: "大雁顶", images: [LEGACY_COVER] });
  const withoutCover = place("loc-ntz", { name: "南头古城", images: [] });
  const network = signedInShell({
    "GET */v1/locations?*": {
      status: 200,
      body: { items: [withCover, withoutCover], next_cursor: null },
    },
    "GET */v1/locations/loc-dyd": { status: 200, body: withCover },
    "GET */v1/locations/loc-ntz": { status: 200, body: withoutCover },
    "GET */v1/activities?*": { status: 200, body: { items: [], next_cursor: null } },
  });
  const app = await launch("/places", network);
  await app.waitFor("id:location-card-loc-dyd");
  expect(imagesIn(app, "location-card-loc-dyd")).toBe(1);
  expect(imagesIn(app, "location-card-loc-ntz")).toBe(0);
  expect(app.texts()).toContain("大");
  expect(app.texts()).toContain("南");

  await app.press("id:location-card-loc-dyd");
  await app.waitFor("id:place-name");
  expect(imagesIn(app, "place-detail-cover")).toBe(1);
  expect(app.texts()).toContain("大雁顶");
});

test("wide discover keeps a cover on every activity card", async () => {
  const withCover = activity({
    id: "act-1",
    primary_location: {
      id: "loc-dyd",
      name: "大雁顶",
      address: "深圳市大鹏新区",
      cover_image: LEGACY_COVER,
    },
  });
  const network = signedInShell({
    "GET */v1/activities?*": { status: 200, body: { items: [withCover], next_cursor: null } },
  });
  const app = await launch("/discover", network, 1280);
  await app.waitFor("id:discover-split");
  expect(imagesIn(app, "activity-cover-act-1")).toBe(1);
  expect(app.texts()).toContain("大");
});

test("wide places switches the detail cover when another place is selected", async () => {
  const withCover = place("loc-dyd", { name: "大雁顶", images: [LEGACY_COVER] });
  const withoutCover = place("loc-ntz", { name: "南头古城", images: [] });
  const network = signedInShell({
    "GET */v1/locations?*": {
      status: 200,
      body: { items: [withCover, withoutCover], next_cursor: null },
    },
    "GET */v1/locations/loc-dyd": { status: 200, body: withCover },
    "GET */v1/locations/loc-ntz": { status: 200, body: withoutCover },
    "GET */v1/activities?*": { status: 200, body: { items: [], next_cursor: null } },
  });
  const app = await launch("/places", network, 1280);
  await app.waitFor("id:location-card-loc-dyd");
  await app.press("id:location-card-loc-dyd");
  await app.waitFor("id:place-name");
  expect(imagesIn(app, "place-detail-cover")).toBe(1);
  expect(app.texts()).toContain("大雁顶");

  await app.press("id:location-card-loc-ntz");
  await app.waitUntil(() => app.texts().includes("南头古城"));
  expect(imagesIn(app, "place-detail-cover")).toBe(0);
  expect(app.texts()).toContain("南");
});
