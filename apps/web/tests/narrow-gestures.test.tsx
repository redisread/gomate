import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { TouchAction } from "nsh/test";
import type {
  ActivityDetail,
  ActivityPublic,
  Conversation,
  LocationPublic,
  Message,
  Notice,
} from "@gomate/app/core";
import { makeConversation, makeMessage, makeNotice } from "./local-store-fixtures";
import {
  ORIGIN,
  TAG_1,
  TAG_2,
  baseShell,
  makeActivity,
  makeLocation,
  openTestApp,
  type Net,
} from "./test-fixtures";

const CITY = { id: "city-sz", name: "深圳" };
const PEER = { user_id: "u-2", nickname: "小满", avatar_url: null };
const ME_SUMMARY = { user_id: "u-me", nickname: "林默", avatar_url: null };
const ME = {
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
  created_at: "2026-12-01T00:00:00.000Z",
};

type App = Awaited<ReturnType<typeof open>>;

function activity(overrides: Partial<ActivityPublic> = {}): ActivityPublic {
  return makeActivity({ tags: [TAG_1], ...overrides });
}

function detail(overrides: Partial<ActivityDetail> = {}): ActivityDetail {
  return { ...activity(), viewer: null, ...overrides };
}

function location(overrides: Partial<LocationPublic> = {}): LocationPublic {
  return makeLocation({ open_activity_count: 1, ...overrides });
}

const ACT = activity();
const LOC = location();

function groupConversation(): Conversation {
  return makeConversation({
    id: "conv-group",
    kind: "activity_group",
    activity_id: "act-1",
    activity: {
      id: "act-1",
      title: "南头古城巷弄散步",
      lifecycle: "pending_confirmation",
      starts_at: "2026-12-26T08:30:00.000Z",
      timezone: "Asia/Shanghai",
    },
    peer: null,
    membership: { join_no: 1, after_message_id: null, role: "member" },
    last_read_message_id: null,
    last_message: {
      id: "m-1",
      kind: "text",
      preview: "到了吗",
      sender_nickname: "小满",
      created_at: "2026-12-19T09:00:00.000Z",
    },
    created_at: "2026-12-19T08:00:00.000Z",
    updated_at: "2026-12-19T09:00:00.000Z",
  });
}

function textMessage(overrides: Partial<Message> = {}): Message {
  return makeMessage({
    id: "m-1",
    conversation_id: "conv-group",
    sender: PEER,
    body: "到了吗",
    created_at: "2026-12-19T09:00:00.000Z",
    ...overrides,
  });
}

function notice(overrides: Partial<Notice> = {}): Notice {
  return makeNotice({
    id: "n-1",
    activity: {
      id: "act-1",
      title: "南头古城巷弄散步",
      starts_at: "2026-12-26T08:30:00.000Z",
      ends_at: "2026-12-26T10:00:00.000Z",
      timezone: "Asia/Shanghai",
      primary_location_name: "南头古城",
    },
    occurred_at: "2026-12-19T10:00:00.000Z",
    created_at: "2026-12-19T10:00:00.000Z",
    ...overrides,
  });
}

function shell(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return baseShell(
    {
      "GET */v1/me": { status: 200, body: ME },
      "GET */v1/activities?*": { status: 200, body: { items: [ACT], next_cursor: null } },
      "GET */v1/activities/act-1": { status: 200, body: detail() },
      "GET */v1/activities/act-1/members": { status: 200, body: { items: [] } },
      "GET */v1/me/activities?*": { status: 200, body: { items: [], next_cursor: null } },
      "GET */v1/locations?*": { status: 200, body: { items: [LOC], next_cursor: null } },
      "GET */v1/locations/loc-1": { status: 200, body: LOC },
      ...overrides,
    },
    { cities: [CITY] },
  );
}

function launch(
  start: string,
  network: Net,
  options: {
    width?: number;
    height?: number;
    signedIn?: boolean;
    platform?: "ios" | "web";
  } = {},
) {
  return openTestApp(
    start,
    network,
    { signedIn: options.signedIn ?? true, nativeRuntime: true },
    { platform: options.platform ?? "ios", width: options.width, height: options.height },
  );
}

/**
 * A drag across the given target view: down at `from`, moves spread over
 * `steps` display frames to `to`, then up. `pause` rests after each move and
 * `holdBeforeUp` rests before lifting, so the release has no speed.
 */
async function swipe(
  app: App,
  target: string,
  from: { x: number; y: number },
  to: { x: number; y: number },
  options: { steps?: number; pause?: number; holdBeforeUp?: number } = {},
) {
  const steps = options.steps ?? 4;
  const actions: TouchAction[] = [{ type: "down", target, position: from }];
  for (let i = 1; i <= steps; i++) {
    actions.push({
      type: "move",
      position: {
        x: from.x + ((to.x - from.x) * i) / steps,
        y: from.y + ((to.y - from.y) * i) / steps,
      },
    });
    if (options.pause) actions.push({ type: "pause", duration: options.pause });
  }
  if (options.holdBeforeUp) actions.push({ type: "pause", duration: options.holdBeforeUp });
  actions.push({ type: "up" });
  await app.touch([{ id: 1, actions }]);
}

/** A quick flick: three frames of movement, no pause. */
function flick(app: App, target: string, from: { x: number; y: number }, dx: number) {
  return swipe(app, target, from, { x: from.x + dx, y: from.y }, { steps: 3 });
}

const SURFACE = "id:narrow-swipe-surface";

test("narrow gestures A: signed-in tab swipes walk all five tabs and stop at both ends", async () => {
  const app = await launch("/", shell());
  await app.waitFor("id:discover-scroll");
  expect(app.accessibility("id:nav-discover")?.selected).toBe(true);

  await flick(app, SURFACE, { x: 300, y: 320 }, -160);
  await app.waitFor("id:places-scroll");
  expect(app.shows("id:discover-scroll")).toBe(false);
  expect(app.accessibility("id:nav-places")?.selected).toBe(true);

  await flick(app, SURFACE, { x: 300, y: 320 }, -160);
  await app.waitFor("id:trips-scroll");
  expect(app.accessibility("id:nav-trips")?.selected).toBe(true);

  await flick(app, SURFACE, { x: 300, y: 320 }, -160);
  await app.waitFor("id:messages-scroll");
  expect(app.accessibility("id:nav-messages")?.selected).toBe(true);

  await flick(app, SURFACE, { x: 300, y: 320 }, -160);
  await app.waitFor("id:me-scroll");
  expect(app.accessibility("id:nav-me")?.selected).toBe(true);

  // Left swipe on 我的 (the last tab) does not wrap.
  await flick(app, SURFACE, { x: 300, y: 320 }, -160);
  await app.wait(220);
  expect(app.shows("id:me-scroll")).toBe(true);
  expect(app.accessibility("id:nav-me")?.selected).toBe(true);

  // Right swipes walk back towards 发现.
  await flick(app, SURFACE, { x: 90, y: 320 }, 160);
  await app.waitFor("id:messages-scroll");
  expect(app.accessibility("id:nav-messages")?.selected).toBe(true);
  await flick(app, SURFACE, { x: 90, y: 320 }, 160);
  await app.waitFor("id:trips-scroll");
  await flick(app, SURFACE, { x: 90, y: 320 }, 160);
  await app.waitFor("id:places-scroll");
  await flick(app, SURFACE, { x: 90, y: 320 }, 160);
  await app.waitFor("id:discover-scroll");
  expect(app.accessibility("id:nav-discover")?.selected).toBe(true);

  // Right swipe on 发现 (the first tab) does not wrap.
  await flick(app, SURFACE, { x: 90, y: 320 }, 160);
  await app.wait(220);
  expect(app.shows("id:discover-scroll")).toBe(true);
  expect(app.shows("id:me-scroll")).toBe(false);
  expect(app.accessibility("id:nav-discover")?.selected).toBe(true);
});

test("narrow gestures A: signed-out swipe to a private tab shows a prompt with that tab as next", async () => {
  const app = await launch("/places", shell(), { signedIn: false });
  await app.waitFor("id:places-scroll");

  await flick(app, SURFACE, { x: 300, y: 320 }, -160);
  await app.waitFor("id:guest-trips");
  expect(app.accessibility("id:nav-trips")?.selected).toBe(true);
  expect(app.shows("id:login-page")).toBe(false);
  await app.press("id:require-login");
  await app.waitFor("id:login-page");
  expect(app.shows("id:places-scroll")).toBe(false);
  expect(app.shows("id:bottom-nav")).toBe(false);

  // Signing in continues to the tab the swipe asked for (行程), not 发现.
  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");
  await app.waitFor("id:trips-scroll");
  expect(app.accessibility("id:nav-trips")?.selected).toBe(true);
});

test("narrow gestures A: vertical drags, vertical-then-horizontal drags and taps still work", async () => {
  const app = await launch("/", shell());
  await app.waitFor("id:discover-scroll");

  // A vertical scroll starting on the list never becomes a tab swipe, even
  // when the finger later turns sideways.
  await app.touch([
    {
      id: 1,
      actions: [
        { type: "down", target: "id:discover-scroll", position: { x: 260, y: 420 } },
        { type: "move", position: { x: 262, y: 350 } },
        { type: "move", position: { x: 180, y: 330 } },
        { type: "move", position: { x: 60, y: 330 } },
        { type: "up" },
      ],
    },
  ]);
  await app.wait(250);
  expect(app.shows("id:discover-scroll")).toBe(true);
  expect(app.accessibility("id:nav-discover")?.selected).toBe(true);

  // A tap on a filter chip still filters, and the surface swallows nothing.
  await app.press("id:filter-type-citywalk");
  await app.waitUntil(() => app.accessibility("id:filter-type-citywalk")?.selected === true);
  expect(app.shows("id:discover-scroll")).toBe(true);
  expect(app.shows("id:places-scroll")).toBe(false);
});

test("narrow gestures A: an open dialog does not switch tabs while dragged", async () => {
  const app = await launch("/", shell());
  await app.waitFor("id:discover-scroll");
  await app.press("id:city-switch");
  await app.waitFor("id:city-dialog");

  await flick(app, "id:city-dialog", { x: 300, y: 120 }, -160);
  await app.wait(250);
  expect(app.shows("id:city-dialog")).toBe(true);
  expect(app.shows("id:discover-scroll")).toBe(true);
  expect(app.accessibility("id:nav-discover")?.selected).toBe(true);
});

test("narrow gestures A: the tag sheet blocks tab swipes until closed", async () => {
  const app = await launch("/", shell());
  await app.waitFor("id:discover-scroll");
  await app.waitFor("id:filter-tags-open");
  await app.press("id:filter-tags-open");
  await app.waitFor("id:tag-sheet");

  await flick(app, "id:tag-sheet-title", { x: 300, y: 120 }, -160);
  await app.wait(250);
  await flick(app, "id:tag-sheet-title", { x: 80, y: 120 }, 160);
  await app.wait(250);
  expect(app.shows("id:tag-sheet")).toBe(true);
  expect(app.shows("id:discover-scroll")).toBe(true);
  expect(app.accessibility("id:nav-discover")?.selected).toBe(true);

  await app.press("id:tag-sheet-close");
  await app.waitUntil(() => !app.shows("id:tag-sheet"));
  await flick(app, SURFACE, { x: 240, y: 320 }, -80);
  await app.waitFor("id:places-scroll");
  expect(app.accessibility("id:nav-places")?.selected).toBe(true);
});

test("narrow gestures A: a short slow drag rebounds; a quick flick switches", async () => {
  const app = await launch("/", shell());
  await app.waitFor("id:discover-scroll");

  // 60pt over ~330ms, then held still before lifting: under the 22% distance
  // (86pt) and too slow to be a flick, so it rebounds on 发现.
  await swipe(
    app,
    SURFACE,
    { x: 240, y: 320 },
    { x: 180, y: 322 },
    {
      steps: 5,
      pause: 60,
      holdBeforeUp: 120,
    },
  );
  await app.wait(260);
  expect(app.shows("id:discover-scroll")).toBe(true);
  expect(app.accessibility("id:nav-discover")?.selected).toBe(true);

  // A 45pt flick over 3 frames is fast enough to switch.
  await flick(app, SURFACE, { x: 240, y: 320 }, -45);
  await app.waitFor("id:places-scroll");
  expect(app.accessibility("id:nav-places")?.selected).toBe(true);
});

test("narrow gestures A: disabled on wide layouts and signed-in Web", async () => {
  const wide = await launch("/", shell(), { width: 1280, height: 900 });
  await wide.waitFor("id:discover-split");
  await flick(wide, "id:discover-list-scroll", { x: 300, y: 320 }, -160);
  await wide.wait(250);
  expect(wide.shows("id:discover-split")).toBe(true);
  expect(wide.shows("id:places-split")).toBe(false);

  const web = await launch("/", shell(), { platform: "web" });
  await web.waitFor("id:discover-scroll");
  await flick(web, SURFACE, { x: 300, y: 320 }, -160);
  await web.wait(250);
  expect(web.shows("id:discover-scroll")).toBe(true);
  expect(web.shows("id:places-scroll")).toBe(false);
});

test("narrow gestures B: edge swipe on activity detail restores discover filters; other drags do not return", async () => {
  const app = await launch("/?type=citywalk&tag_ids=tag-1", shell());
  await app.waitFor("id:discover-scroll");
  await app.waitFor("id:filter-tag-tag-1");
  expect(app.accessibility("id:filter-type-citywalk")?.selected).toBe(true);
  expect(app.accessibility("id:filter-tag-tag-1")?.selected).toBe(true);

  await app.press("id:activity-card-act-1");
  await app.waitFor("id:activity-title");
  expect(app.shows("id:activity-back")).toBe(true);

  // A leftward drag is never a back swipe; a rightward drag away from the
  // left edge or on a secondary page is not one either.
  await flick(app, "id:activity-scroll", { x: 30, y: 200 }, -160);
  await app.wait(220);
  expect(app.shows("id:activity-title")).toBe(true);
  await swipe(app, "id:activity-scroll", { x: 120, y: 200 }, { x: 300, y: 202 });
  await app.wait(220);
  expect(app.shows("id:activity-title")).toBe(true);

  await swipe(app, "id:activity-scroll", { x: 6, y: 200 }, { x: 280, y: 204 });
  await app.waitFor("id:discover-scroll");
  expect(app.shows("id:activity-title")).toBe(false);
  expect(app.accessibility("id:nav-discover")?.selected).toBe(true);
  expect(app.accessibility("id:filter-type-citywalk")?.selected).toBe(true);
  expect(app.accessibility("id:filter-tag-tag-1")?.selected).toBe(true);
});

test("narrow gestures B: edge swipe back from place detail, place→activity chain and deep links", async () => {
  const app = await launch("/places", shell());
  await app.waitFor("id:places-scroll");
  await app.press("id:location-card-loc-1");
  await app.waitFor("id:place-name");
  expect(app.shows("id:place-back")).toBe(true);

  // Into the place's activity, then back to the place detail first.
  await app.waitFor("id:activity-card-act-1");
  await app.press("id:activity-card-act-1");
  await app.waitFor("id:activity-title");
  await swipe(app, "id:activity-scroll", { x: 6, y: 200 }, { x: 280, y: 204 });
  await app.waitFor("id:place-name");
  expect(app.shows("id:activity-title")).toBe(false);
  expect(app.shows("id:place-scroll")).toBe(true);

  // Then back to the places list.
  await swipe(app, "id:place-scroll", { x: 6, y: 200 }, { x: 280, y: 204 });
  await app.waitFor("id:places-scroll");
  expect(app.shows("id:place-name")).toBe(false);
  expect(app.shows("id:location-card-loc-1")).toBe(true);

  // Deep links have no source page: they fall back to 发现 / 地点列表.
  const deepActivity = await launch("/activities/act-1", shell());
  await deepActivity.waitFor("id:activity-title");
  await swipe(deepActivity, "id:activity-scroll", { x: 6, y: 200 }, { x: 280, y: 204 });
  await deepActivity.waitFor("id:discover-scroll");
  expect(deepActivity.shows("id:activity-title")).toBe(false);

  const deepPlace = await launch("/places/loc-1", shell());
  await deepPlace.waitFor("id:place-name");
  await swipe(deepPlace, "id:place-scroll", { x: 6, y: 200 }, { x: 280, y: 204 });
  await deepPlace.waitFor("id:places-scroll");
  expect(deepPlace.shows("id:place-name")).toBe(false);
});

test("narrow gestures B: edge swipe back on conversation, notices, notice and ask_host", async () => {
  const convNet = shell({
    "GET */v1/conversations/conv-group": { status: 200, body: groupConversation() },
    "GET */v1/conversations/conv-group/messages?*": {
      status: 200,
      body: { items: [textMessage()], next_cursor: null },
    },
    "POST */v1/conversations/conv-group/read": {
      status: 200,
      body: { last_read_message_id: "m-1", unread_count: 0 },
    },
  });
  const conv = await launch("/messages/conv-group", convNet);
  await conv.waitFor("id:conversation-back");
  // Secondary pages never switch tabs on a left swipe.
  await flick(conv, SURFACE, { x: 300, y: 320 }, -160);
  await conv.wait(220);
  expect(conv.shows("id:conversation-scroll")).toBe(true);
  expect(conv.shows("id:discover-scroll")).toBe(false);
  await swipe(conv, "id:conversation-scroll", { x: 6, y: 200 }, { x: 280, y: 204 });
  await conv.waitFor("id:messages-scroll");
  expect(conv.shows("id:conversation-scroll")).toBe(false);

  const notices = await launch("/messages/notices", shell());
  await notices.waitFor("id:notices-page");
  await swipe(notices, "id:notices-scroll", { x: 6, y: 200 }, { x: 280, y: 204 });
  await notices.waitFor("id:messages-scroll");
  expect(notices.shows("id:notices-page")).toBe(false);

  const noticeNet = shell({
    "GET */v1/notices/n-1": { status: 200, body: notice() },
    "POST */v1/notices/n-1/read": {
      status: 200,
      body: { id: "n-1", read_at: "2026-12-19T10:01:00.000Z" },
    },
  });
  const noticeApp = await launch("/messages/notices/n-1", noticeNet);
  await noticeApp.waitFor("id:notice-back");
  await swipe(noticeApp, "id:notice-scroll", { x: 6, y: 200 }, { x: 280, y: 204 });
  await noticeApp.waitFor("id:notices-page");
  expect(noticeApp.shows("id:notice-scroll")).toBe(false);

  const ask = await launch("/activities/act-1/ask-host", shell());
  await ask.waitFor("id:ask-host-page");
  await swipe(ask, "id:ask-host-scroll", { x: 6, y: 200 }, { x: 280, y: 204 });
  await ask.waitFor("id:activity-title");
  expect(ask.shows("id:ask-host-page")).toBe(false);
});

test("narrow gestures B: login edge swipe returns like the bottom 返回 link", async () => {
  const app = await launch("/login?next=%2Factivities%2Fact-1", shell(), { signedIn: false });
  await app.waitFor("id:login-title");

  // Away from the left edge the login page does not go back.
  await swipe(app, "id:login-swipe-surface", { x: 120, y: 400 }, { x: 340, y: 402 });
  await app.wait(220);
  expect(app.shows("id:login-page")).toBe(true);

  await swipe(app, "id:login-swipe-surface", { x: 6, y: 400 }, { x: 300, y: 404 });
  await app.waitFor("id:activity-title");
  expect(app.shows("id:login-page")).toBe(false);
});
