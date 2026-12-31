import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { ActivityDetail, ActivityMember, ActivityViewer } from "@gomate/app/core";

/**
 * Activity detail members row (#68): horizontal avatars with hover, long-press
 * and press name tips; the host removes a member by pressing their avatar.
 * Runs assertions headlessly and, with `nsh test --target web --filter
 * activity-detail-members`, draws PNGs into the gitignored
 * apps/web/.nsh/web-screenshots directory (390 and 1280 widths).
 */

const ACTIVITY_ID = "act-1";
const ORIGIN = "https://gomate.test";
// Not about appearance: pin the campaign clock outside the Christmas window.
const OFF_CAMPAIGN_NOW = Date.parse("2026-06-01T04:00:00.000Z");
const SHOT_DIR = ".nsh/web-screenshots";

function detail(overrides: Partial<ActivityDetail> = {}): ActivityDetail {
  return {
    id: ACTIVITY_ID,
    title: "南头古城巷弄散步",
    description: "从南门牌坊走到中山公园，约 2 公里。沿途看看老屋、小店和城墙遗迹，节奏轻松。",
    type: "citywalk",
    tags: [],
    primary_location: {
      id: "loc-1",
      name: "南头古城",
      address: "深圳市南山区南头街道",
      cover_image: null,
    },
    is_multi_stop: false,
    starts_at: "2026-12-26T08:30:00.000Z",
    ends_at: "2026-12-26T10:00:00.000Z",
    timezone: "Asia/Shanghai",
    capacity: 6,
    going_count: 6,
    spots_left: 0,
    recruitment_open: true,
    lifecycle: "pending_confirmation",
    plan_revision: 1,
    confirmed_at: null,
    cancelled_at: null,
    host: { nickname: "阿晴", avatar_url: null },
    created_at: "2026-12-19T08:00:00.000Z",
    updated_at: "2026-12-19T08:00:00.000Z",
    viewer: null,
    ...overrides,
  };
}

function viewer(overrides: Partial<ActivityViewer> = {}): ActivityViewer {
  return {
    role: "member",
    joined: true,
    membership: { joined_at: "2026-12-19T09:00:00.000Z", join_no: 1 },
    conversation_id: "conv-1",
    left_reason: null,
    can_join: false,
    can_leave: true,
    can_confirm: false,
    can_edit: false,
    can_cancel: false,
    can_remove_members: false,
    can_read_group: true,
    can_ask_host: false,
    can_view_members: true,
    ...overrides,
  };
}

const NAMES = ["阿晴", "林默", "小鹿", "陈屿", "周周", "老唐"];

function members(): ActivityMember[] {
  return NAMES.map((nickname, index) => ({
    user_id: index === 0 ? "u-host" : `u-${index}`,
    nickname,
    avatar_url: null,
    role: index === 0 ? "host" : "member",
    joined_at: `2026-12-19T0${index}:00:00.000Z`,
    left_at: null,
    left_reason: null,
  }));
}

type Net = NonNullable<NonNullable<Parameters<typeof open>[1]>["network"]>;

function shell(memberViewer: ActivityViewer): Net {
  return {
    "GET */v1/auth/get-session": {
      status: 200,
      body: { user: { id: "u-1", email: "linmo@example.com", nickname: "林默" } },
    },
    "GET */v1/cities": { status: 200, body: { items: [{ id: "city-sz", name: "深圳" }] } },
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
    "GET */v1/activities?*": { status: 200, body: { items: [], next_cursor: null } },
    [`GET */v1/activities/${ACTIVITY_ID}`]: {
      status: 200,
      body: detail({ viewer: memberViewer }),
    },
    [`GET */v1/activities/${ACTIVITY_ID}/members`]: {
      status: 200,
      body: { items: members() },
    },
  } as Net;
}

type App = Awaited<ReturnType<typeof open>>;
let canCapture = true;

async function capture(app: App, name: string): Promise<void> {
  if (!canCapture) return;
  try {
    await app.wait(200);
    await app.screenshot(`${SHOT_DIR}/${name}.png`);
  } catch {
    // Headless runs draw nothing and reject screenshot(): keep asserting.
    canCapture = false;
  }
}

function launch(memberViewer: ActivityViewer, width = 390, height = 900): Promise<App> {
  return open("./app-test-entry.tsx", {
    platform: "web",
    width,
    height,
    host: {
      params: { api_base: ORIGIN, start: `/activities/${ACTIVITY_ID}`, now: OFF_CAMPAIGN_NOW },
    },
    network: shell(memberViewer),
  });
}

async function launchLoaded(memberViewer: ActivityViewer, width = 390, height = 900) {
  const app = await launch(memberViewer, width, height);
  await app.waitFor("id:activity-title");
  await app.waitFor("id:member-u-5");
  return app;
}

test("activity-detail-members: hover and press show name tips; removable avatars open the remove confirm", async () => {
  const app = await launchLoaded(
    viewer({
      role: "host",
      joined: true,
      membership: { joined_at: "2026-12-19T08:00:00.000Z", join_no: 1 },
      conversation_id: "conv-host",
      can_leave: false,
      can_confirm: true,
      can_edit: true,
      can_cancel: true,
      can_remove_members: true,
      can_read_group: true,
    }),
  );
  // Only the header count and the host hint are text; member names live in tips.
  expect(app.texts()).toContain("6 人");
  expect(app.texts()).toContain("按住或悬停头像看名字 · 点成员头像可管理");
  expect(app.texts()).not.toContain("林默");
  expect(app.texts()).not.toContain("小鹿");
  expect(app.accessibility("id:member-u-1")?.role).toBe("button");
  expect(app.accessibility("id:member-u-1")?.name).toBe("林默");
  expect(app.accessibility("id:member-u-host")?.role).not.toBe("button");
  expect(app.accessibility("id:member-u-host")?.name).toBe("阿晴 · 发起人");

  // Hover shows the tip; moving to another avatar hides the first and shows the next.
  await app.hover("id:member-u-1");
  await app.waitFor("id:member-tip-u-1");
  expect(app.texts()).toContain("林默");
  await app.hover("id:member-u-2");
  await app.waitFor("id:member-tip-u-2");
  await app.waitUntil(() => !app.shows("id:member-tip-u-1"));
  expect(app.texts()).toContain("小鹿");
  expect(app.texts()).not.toContain("林默");

  // The host avatar is not removable: pressing shows its tip and never confirms.
  await app.press("id:member-u-host");
  await app.waitFor("id:member-tip-u-host");
  expect(app.texts()).toContain("阿晴 · 发起人");
  expect(app.shows("id:confirm-title")).toBe(false);

  // A removable member's avatar clears the tip and opens the existing remove confirm.
  await app.hover("id:member-u-1");
  await app.waitFor("id:member-tip-u-1");
  await app.press("id:member-u-2");
  await app.waitFor("id:confirm-title");
  expect(app.shows("id:member-tip-u-1")).toBe(false);
  expect(app.texts()).toContain("要把 小鹿 移出这场活动吗？");
  await app.press("id:confirm-cancel");
  await app.waitUntil(() => !app.shows("id:confirm-title"));

  await app.press("id:member-u-1");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("要把 林默 移出这场活动吗？");
  await app.press("id:confirm-cancel");
  await app.waitUntil(() => !app.shows("id:confirm-title"));
});

test("activity-detail-members: plain member presses toggle tips only, with no hint or removable role", async () => {
  const app = await launchLoaded(viewer());
  expect(app.texts()).toContain("6 人");
  expect(app.texts().join("\n")).not.toContain("按住或悬停头像看名字");
  expect(app.accessibility("id:member-u-1")?.role).not.toBe("button");
  expect(app.accessibility("id:member-u-host")?.role).not.toBe("button");

  await app.press("id:member-u-1");
  await app.waitFor("id:member-tip-u-1");
  expect(app.texts()).toContain("林默");
  expect(app.shows("id:confirm-title")).toBe(false);

  // Pressing another avatar switches the tip over without confirming.
  await app.press("id:member-u-2");
  await app.waitFor("id:member-tip-u-2");
  await app.waitUntil(() => !app.shows("id:member-tip-u-1"));
  expect(app.texts()).toContain("小鹿");
  expect(app.shows("id:confirm-title")).toBe(false);

  await app.press("id:member-u-host");
  await app.waitFor("id:member-tip-u-host");
  await app.waitUntil(() => !app.shows("id:member-tip-u-2"));
  expect(app.texts()).toContain("阿晴 · 发起人");
  expect(app.shows("id:confirm-title")).toBe(false);
});

test("activity-detail-members: touch long press shows the name tip until another avatar takes over", async () => {
  const app = await launchLoaded(viewer());
  await app.longPress("id:member-u-2");
  await app.waitFor("id:member-tip-u-2");
  expect(app.texts()).toContain("小鹿");
  await app.hover("id:member-u-1");
  await app.waitUntil(() => !app.shows("id:member-tip-u-2"));
  expect(app.texts()).not.toContain("小鹿");
});

type Layout = NonNullable<ReturnType<App["layout"]>>;

function expectBox(box: Layout | null, label: string): Layout {
  if (box === null) throw new Error(`${label}: missing layout`);
  return box;
}

test("activity-detail-members: six avatars lay out in one horizontal row at 390 and 1280, tip above and clear of the title", async () => {
  const ids = ["u-host", "u-1", "u-2", "u-3", "u-4", "u-5"];
  for (const width of [390, 1280]) {
    const app = await launchLoaded(viewer(), width, width >= 900 ? 900 : 844);
    const boxes = ids.map((id) => expectBox(app.layout(`id:member-${id}`), `${width} ${id}`));
    const first = boxes[0];
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i].y).toBe(first.y);
      expect(boxes[i].x).toBeGreaterThan(boxes[i - 1].x);
    }
    // All six stay inside the viewport and share one row at both widths.
    const last = boxes[boxes.length - 1];
    expect(last.x + last.width).toBeLessThanOrEqual(width);
    expect(boxes[0].width).toBeGreaterThanOrEqual(44);
    await capture(app, `activity-detail-members-${width}`);

    // The tip sits above the avatar and never covers the title.
    await app.hover("id:member-u-1");
    await app.waitFor("id:member-tip-u-1");
    const tip = expectBox(app.layout("id:member-tip-u-1"), `${width} tip`);
    const title = expectBox(app.layout("id:activity-title"), `${width} title`);
    const avatar = expectBox(app.layout("id:member-u-1"), `${width} avatar`);
    expect(tip.y + tip.height).toBeLessThanOrEqual(avatar.y + 1);
    expect(tip.y).toBeGreaterThanOrEqual(title.y + title.height);
    expect(tip.clipped).toBe(false);
    expect(tip.x).toBeGreaterThanOrEqual(0);
    expect(tip.x + tip.width).toBeLessThanOrEqual(width);
    await capture(app, `activity-detail-members-hover-${width}`);
  }
});
