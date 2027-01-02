// Frozen regression baseline (task #84): add new coverage to focused domain
// test files rather than growing this phase suite.
import { expect, test } from "nsh/test";
import type { ActivityDetail, ActivityPublic, ActivityViewer } from "@gomate/app/core";
import {
  OFF_CAMPAIGN_NOW,
  TAG_1,
  baseShell,
  makeActivity,
  makeLocation as location,
  makeViewer,
  openTestApp,
  problem,
  type Net,
  type Req,
} from "./test-fixtures";

const CITY = { id: "city-sz", name: "深圳市" };

const SESSION = {
  user: { id: "u-1", email: "linmo@example.com", nickname: "林默" },
};

function activity(overrides: Partial<ActivityPublic> = {}): ActivityPublic {
  return makeActivity({
    tags: [TAG_1],
    going_count: 1,
    spots_left: 4,
    host: { nickname: "林默", avatar_url: null },
    ...overrides,
  });
}

function viewer(overrides: Partial<ActivityViewer> = {}): ActivityViewer {
  return makeViewer({
    role: "host",
    joined: true,
    conversation_id: "conv-1",
    can_join: false,
    can_confirm: true,
    can_edit: true,
    can_cancel: true,
    can_remove_members: true,
    can_read_group: true,
    can_view_members: true,
    ...overrides,
  });
}

function detail(overrides: Partial<ActivityDetail> = {}): ActivityDetail {
  return { ...activity(), viewer: viewer(), ...overrides };
}

function profile(overrides: Record<string, unknown> = {}) {
  return {
    user_id: "u-1",
    name: "linmo",
    nickname: "林默",
    email: "linmo@example.com",
    email_verified: false,
    avatar_url: null,
    bio: null,
    gender: null,
    role: "member",
    status: "active",
    created_at: "2026-12-19T08:00:00.000Z",
    ...overrides,
  };
}

function shell(overrides: Record<string, unknown> = {}) {
  return baseShell(
    {
      "GET */v1/locations?*": {
        status: 200,
        body: {
          items: [
            location(),
            location({ id: "loc-2", name: "深圳湾公园", address: "深圳市南山区滨海大道" }),
          ],
          next_cursor: null,
        },
      },
      ...overrides,
    },
    { session: SESSION },
  );
}

function launch(
  start: string,
  network: Net,
  options: { width?: number; height?: number; manualClock?: boolean } = {},
) {
  return openTestApp(start, network, { now: OFF_CAMPAIGN_NOW }, options);
}

type App = Awaited<ReturnType<typeof launch>>;

async function setPublishTime(
  app: App,
  input: { date: string; time: string; duration: string },
): Promise<void> {
  await app.press("id:publish-time-summary");
  await app.waitFor("id:publish-time-date-panel");
  await app.clear("id:publish-start-date");
  await app.type("id:publish-start-date", input.date);
  await app.press("id:publish-time-next");
  await app.waitFor("id:publish-time-time-panel");
  await app.clear("id:publish-start-time");
  await app.type("id:publish-start-time", input.time);
  await app.clear("id:publish-duration-custom");
  await app.type("id:publish-duration-custom", input.duration);
  await app.press("id:publish-time-done");
  await app.waitUntil(() => !app.shows("id:publish-time-dialog"));
}

async function fillPublishBasics(app: App) {
  await app.type("id:publish-title", "  南头古城巷弄散步  ");
  await app.press("id:publish-location");
  await app.waitFor("id:location-option-loc-1");
  await app.press("id:location-option-loc-1");
  await app.press("id:location-apply");
  await app.waitUntil(() => !app.shows("id:location-dialog"));
  await app.press("id:publish-type-citywalk");
  await setPublishTime(app, { date: "2026-12-26", time: "16:30", duration: "90" });
  await app.type("id:publish-capacity", "5");
}

test("activity time picker keeps the narrow date panel usable at 320px", async () => {
  const app = await launch("/activities/new", shell(), { width: 320, height: 568 });
  await app.waitFor("id:publish-time-summary");
  await app.press("id:publish-time-summary");
  await app.waitFor("id:publish-time-date-panel");

  const scroll = app.layout("id:publish-time-scroll");
  const cancel = app.layout("id:publish-time-cancel");
  const next = app.layout("id:publish-time-next");
  if (!scroll || !cancel || !next) throw new Error("narrow picker controls missing");
  expect(scroll.height).toBeLessThanOrEqual(Math.ceil(568 * 0.88));
  expect(cancel.height).toBeGreaterThanOrEqual(44);
  expect(next.height).toBeGreaterThanOrEqual(44);

  await app.press("id:publish-time-next");
  await app.waitFor("id:publish-time-time-panel");
  await app.press("id:publish-time-back");
  await app.waitFor("id:publish-time-date-panel");
  expect(app.shows("id:publish-time-next")).toBe(true);
});

test("activity time picker rejects malformed dates before entering the time step", async () => {
  const app = await launch("/activities/new", shell(), { width: 390, height: 844 });
  await app.waitFor("id:publish-time-summary");
  await app.press("id:publish-time-summary");
  await app.waitFor("id:publish-time-date-panel");

  await app.clear("id:publish-start-date");
  await app.type("id:publish-start-date", "2027-02-31");
  expect(app.texts()).toContain("请输入有效日期，格式为 YYYY-MM-DD");
  expect(app.accessibility("id:publish-time-next")?.disabled).toBe(true);
  expect(app.shows("id:publish-time-time-panel")).toBe(false);

  await app.clear("id:publish-start-date");
  await app.type("id:publish-start-date", "2027-2-1");
  expect(app.accessibility("id:publish-time-next")?.disabled).toBe(true);
});

test("activity time picker disables done for an empty custom duration", async () => {
  const app = await launch("/activities/new", shell(), { width: 390, height: 844 });
  await app.waitFor("id:publish-time-summary");
  await app.press("id:publish-time-summary");
  await app.waitFor("id:publish-time-date-panel");
  await app.press("id:publish-time-next");
  await app.waitFor("id:publish-time-time-panel");

  await app.clear("id:publish-duration-custom");
  expect(app.texts()).toContain("请输入有效的分钟数");
  expect(app.accessibility("id:publish-time-done")?.disabled).toBe(true);
  expect(app.shows("id:publish-time-dialog")).toBe(true);

  await app.type("id:publish-duration-custom", "90");
  expect(app.accessibility("id:publish-time-done")?.disabled).toBe(false);
});

test("activity time picker keeps edits local until done and previews a cross-day end", async () => {
  const app = await launch("/activities/new", shell(), { width: 390, height: 844 });
  await app.waitFor("id:publish-time-summary");

  await app.press("id:publish-time-summary");
  await app.waitFor("id:publish-time-date-panel");
  expect(app.accessibility("id:publish-time-dialog")?.role).toBe("dialog");
  expect(app.shows("id:publish-time-shortcut-today")).toBe(true);
  expect(app.shows("id:publish-time-shortcut-weekend")).toBe(true);
  await app.press("id:publish-time-next");
  await app.waitFor("id:publish-time-time-panel");
  await app.clear("id:publish-start-time");
  await app.type("id:publish-start-time", "23:30");
  expect(app.value("id:publish-start-time")).toBe("23:30");
  await app.clear("id:publish-duration-custom");
  await app.type("id:publish-duration-custom", "120");
  expect(app.texts()).toContain("次日 01:30");
  await app.press("id:publish-time-back");
  await app.waitFor("id:publish-time-date-panel");
  await app.press("id:publish-time-next");
  await app.waitFor("id:publish-time-time-panel");
  expect(app.value("id:publish-start-time")).toBe("23:30");
  expect(app.value("id:publish-duration-custom")).toBe("120");
  await app.press("id:publish-time-close");
  await app.waitUntil(() => !app.shows("id:publish-time-dialog"));
  expect(app.texts()).toContain("选择日期和开始时间");

  await setPublishTime(app, { date: "2026-12-26", time: "23:30", duration: "120" });
  expect(app.texts()).toContain("12月26日 周六 23:30 · 2小时 · 预计 次日 01:30");
});

test("publish form validates each field and reviews the arrangement before submitting", async () => {
  const postBodies: unknown[] = [];
  const network = shell({
    "POST */v1/activities": (request: Req) => {
      postBodies.push(JSON.parse(request.body ?? "{}"));
      return {
        status: 201,
        body: detail({
          id: "act-new",
          title: "南头古城巷弄散步",
          description: "",
          tags: [TAG_1],
          starts_at: "2026-12-26T08:30:00.000Z",
          ends_at: "2026-12-26T10:00:00.000Z",
          capacity: 5,
          is_multi_stop: true,
        }),
      };
    },
  });
  const app = await launch("/activities/new", network);
  await app.waitFor("id:publish-title");
  expect(app.texts()).toContain("发起活动");
  expect(app.texts()).toContain("活动标题 *");
  expect(app.texts()).toContain("主地点 *");
  expect(app.texts()).toContain("活动时间 *");
  expect(app.texts()).toContain("计划人数（含你自己） *");
  expect(app.texts()).toContain("主要玩法 · 单选");
  expect(app.texts()).toContain("公共标签 · 可多选");
  expect(app.shows("id:publish-type-citywalk")).toBe(true);
  expect(app.shows("id:publish-tag-tag-1")).toBe(true);

  await app.press("id:publish-next");
  await app.waitFor("id:publish-error");
  expect(app.texts()).toContain("请填写活动标题");
  expect(app.texts()).toContain("起个标题，让别人一眼知道要去玩什么。");

  await app.type("id:publish-title", "南头古城巷弄散步");
  await app.press("id:publish-next");
  await app.waitUntil(() => app.texts().includes("请选择主地点"));

  await app.press("id:publish-location");
  await app.waitFor("id:location-option-loc-1");
  expect(app.texts()).toContain("选最核心的那一处就好，其他地点或集合细节写在活动说明里。");
  expect(app.texts()).toContain("深圳湾公园");
  await app.press("id:location-option-loc-2");
  await app.press("id:location-apply");
  await app.waitUntil(() => app.texts().includes("深圳 · 深圳湾公园"));

  await app.press("id:publish-next");
  await app.waitUntil(() => app.texts().includes("请选择主要玩法"));
  await app.press("id:publish-type-citywalk");

  await app.press("id:publish-next");
  await app.waitUntil(() => app.texts().includes("请填写正确的起止时间"));

  await setPublishTime(app, { date: "2026-12-26", time: "16:30", duration: "0" });
  await app.type("id:publish-capacity", "5");
  await app.press("id:publish-next");
  await app.waitUntil(() => app.texts().includes("结束时间要比开始晚"));
  expect(app.texts()).toContain("检查一下结束时间吧。");

  await setPublishTime(app, { date: "2026-12-26", time: "16:30", duration: "90" });
  await app.clear("id:publish-capacity");
  await app.type("id:publish-capacity", "1");
  await app.press("id:publish-next");
  await app.waitUntil(() => app.texts().includes("人数需在 2–100 人之间"));
  await app.clear("id:publish-capacity");
  await app.type("id:publish-capacity", "5");

  await app.press("id:publish-tag-tag-1");
  await app.press("id:publish-tag-tag-2");
  await app.press("id:publish-multi-stop");
  await app.type("id:publish-description", "从南门牌坊走到中山公园。   ");

  await app.press("id:publish-next");
  await app.waitFor("id:publish-summary");
  expect(app.texts()).toContain("核对安排");
  expect(app.texts()).toContain("地点和玩法都选好了 · 总人数里已经算上你。");
  expect(app.texts()).toContain("尚未发布");
  expect(app.texts()).toContain("12月26日 周六");
  expect(app.texts()).toContain("16:30 – 18:00");
  expect(app.texts()).toContain("主地点\u3000深圳 · 深圳湾公园");
  expect(app.texts()).toContain("标签\u3000古建、摄影");
  expect(app.texts()).toContain("计划人数 5 人");
  expect(postBodies.length).toBe(0);

  await app.press("id:publish-back");
  await app.waitFor("id:publish-title");
  await app.press("id:publish-next");
  await app.waitFor("id:publish-summary");
  await app.press("id:publish-submit");
  await app.waitFor("id:publish-success-title");
  expect(postBodies.length).toBe(1);
  const body = postBodies[0] as Record<string, unknown>;
  expect(typeof body.request_key).toBe("string");
  expect(String(body.request_key).length).toBeGreaterThan(0);
  expect(body.title).toBe("南头古城巷弄散步");
  expect(body.description).toBe("从南门牌坊走到中山公园。");
  expect(body.primary_location_id).toBe("loc-2");
  expect(body.type).toBe("citywalk");
  expect(body.tag_ids).toEqual(["tag-1", "tag-2"]);
  expect(body.starts_at).toBe("2026-12-26T08:30:00.000Z");
  expect(body.ends_at).toBe("2026-12-26T10:00:00.000Z");
  expect(body.capacity).toBe(5);
  expect(body.is_multi_stop).toBe(true);

  expect(app.texts()).toContain("活动已经发出去啦");
  expect(app.texts()).toContain("你是第一位成员，活动群也建好了。等人齐了记得回来确认成行哦。");
  expect(app.texts()).toContain("管理这场活动");
  expect(app.texts()).toContain("查看公开详情");
});

test("activity detail labels an empty description as activity information", async () => {
  const app = await launch(
    "/activities/act-1",
    shell({
      "GET */v1/activities/act-1": { status: 200, body: detail({ id: "act-1", description: "" }) },
    }),
  );
  await app.waitFor("id:activity-title");
  expect(app.texts()).toContain("活动说明");
  expect(app.texts()).toContain("发起人还没写活动说明，好奇的话可以先问问 TA。");
});

test("publish retries reuse the request key and a conflict clears it", async () => {
  const postKeys: string[] = [];
  let calls = 0;
  const network = shell({
    "GET */v1/activities/act-new": { status: 200, body: detail({ id: "act-new" }) },
    "POST */v1/activities": (request: Req) => {
      const body = JSON.parse(request.body ?? "{}") as { request_key: string };
      postKeys.push(body.request_key);
      calls += 1;
      if (calls === 1) return problem(409, "request_key_conflict");
      if (calls === 2) return problem(503, "internal_error");
      return { status: 201, body: detail({ id: "act-new" }) };
    },
  });
  const app = await launch("/activities/new", network);
  await app.waitFor("id:publish-title");
  await fillPublishBasics(app);
  await app.press("id:publish-next");
  await app.waitFor("id:publish-summary");

  // First attempt conflicts: the key is dropped and the user can retry.
  await app.press("id:publish-submit");
  await app.waitFor("id:publish-error");
  expect(app.texts()).toContain("刚刚的操作撞车了，再试一次就好");

  // Second attempt gets a fresh key and fails with a server error; a third
  // attempt with the same draft reuses that key.
  await app.press("id:publish-submit");
  await app.waitUntil(
    () => calls === 2 && app.texts().includes("服务器刚刚开了个小差，稍后再试试吧"),
  );
  await app.press("id:publish-submit");
  await app.waitFor("id:publish-success-title");
  expect(postKeys.length).toBe(3);
  expect(postKeys[0]).not.toBe(postKeys[1]);
  expect(postKeys[1]).toBe(postKeys[2]);

  await app.press("id:publish-manage");
  await app.waitFor("id:activity-title");
});

test("publish requires sign-in and returns to the publish form afterwards", async () => {
  let signedIn = false;
  const network = shell({
    "GET */v1/auth/get-session": () => ({
      status: 200,
      body: signedIn ? SESSION : null,
    }),
    "POST */v1/auth/sign-in/email": () => {
      signedIn = true;
      return { status: 200, body: { token: "test", user: SESSION.user } };
    },
  });
  const app = await launch("/activities/new", network);
  await app.waitFor("id:require-login");
  expect(app.texts()).toContain("登录后，就能发起自己的活动啦。");
  await app.press("id:require-login");
  await app.waitFor("id:login-title");
  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");
  await app.waitFor("id:publish-title");
  expect(app.texts()).toContain("发起活动");
});

test("edit form locks place and schedule after members join and patches only changed fields", async () => {
  const original = detail({
    going_count: 3,
    spots_left: 2,
    plan_revision: 4,
    viewer: viewer({ can_edit: true }),
  });
  const updated = detail({
    ...original,
    title: "南头古城巷弄散步（夜游）",
    description: "从南门牌坊走到中山公园，约 2 公里。带手电。",
    going_count: 3,
    spots_left: 2,
    plan_revision: 5,
  });
  const patchBodies: unknown[] = [];
  let patched = false;
  const network = shell({
    "GET */v1/activities/act-1": () => ({ status: 200, body: patched ? updated : original }),
    "PATCH */v1/activities/act-1": (request: Req) => {
      patchBodies.push(JSON.parse(request.body ?? "{}"));
      patched = true;
      return { status: 200, body: updated };
    },
  });
  const app = await launch("/activities/act-1/edit", network);
  await app.waitFor("id:edit-title");
  expect(app.value("id:edit-title")).toBe("南头古城巷弄散步");
  expect(app.shows("id:edit-start-date")).toBe(false);
  expect(app.shows("id:edit-location")).toBe(true);
  expect(app.texts()).toContain("主地点（已有伙伴报名，不可修改）");
  expect(app.texts()).toContain("起止时间（已有伙伴报名，不可修改）");
  expect(app.texts()).toContain("深圳 · 南头古城");
  expect(app.texts()).toContain("2026-12-26 16:30 — 2026-12-26 18:00");
  expect(app.texts()).toContain("已有报名记录，主地点和时间已锁定。");

  await app.press("id:edit-next");
  await app.waitFor("id:edit-error");
  expect(app.texts()).toContain("还没改动任何内容");

  await app.type("id:edit-title", "（夜游）");
  await app.type("id:edit-description", "带手电。");
  await app.press("id:edit-next");
  await app.waitFor("id:edit-diff");
  expect(app.texts()).toContain("核对这次修改");
  expect(app.texts()).toContain("将修改：活动标题、活动说明");
  expect(app.texts()).toContain("原活动说明");
  expect(app.texts()).toContain("新活动说明");
  expect(app.texts()).toContain("从南门牌坊走到中山公园，约 2 公里。");
  expect(app.texts()).toContain("从南门牌坊走到中山公园，约 2 公里。带手电。");
  expect(patchBodies.length).toBe(0);

  await app.press("id:edit-back");
  await app.waitFor("id:edit-title");
  expect(app.value("id:edit-title")).toBe("南头古城巷弄散步（夜游）");
  await app.press("id:edit-next");
  await app.waitFor("id:edit-diff");
  await app.press("id:edit-save");
  await app.waitFor("id:activity-title");
  expect(patchBodies).toEqual([
    {
      plan_revision: 4,
      title: "南头古城巷弄散步（夜游）",
      description: "从南门牌坊走到中山公园，约 2 公里。带手电。",
    },
  ]);
  await app.waitFor("id:notice");
  expect(app.texts()).toContain("活动已更新");
  expect(app.texts()).toContain("南头古城巷弄散步（夜游）");
});

test("edit refreshes on plan_changed and reports locked and capacity errors", async () => {
  let revision = 2;
  const base = detail({ going_count: 1, plan_revision: 1 });
  let patchCalls = 0;
  const network = shell({
    "GET */v1/activities/act-1": () => ({
      status: 200,
      body: detail({ ...base, plan_revision: revision }),
    }),
    "PATCH */v1/activities/act-1": (request: Req) => {
      patchCalls += 1;
      const body = JSON.parse(request.body ?? "{}") as { plan_revision: number; title?: string };
      if (patchCalls === 1) {
        revision = 2;
        return problem(409, "plan_changed", { current_plan_revision: 2 });
      }
      if (body.plan_revision !== 2)
        return problem(409, "plan_changed", { current_plan_revision: 2 });
      return {
        status: 200,
        body: detail({ ...base, title: body.title ?? base.title, plan_revision: 3 }),
      };
    },
  });
  const app = await launch("/activities/act-1/edit", network);
  await app.waitFor("id:edit-title");
  await app.type("id:edit-title", "（更新）");
  await app.press("id:edit-next");
  await app.waitFor("id:edit-diff");
  await app.press("id:edit-save");
  await app.waitFor("id:edit-error");
  expect(app.texts()).toContain("活动信息刚刚有变化");
  expect(app.texts()).toContain("已经帮你拉了最新版，看一眼再保存吧。");
  await app.press("id:edit-reload");
  await app.waitUntil(() => !app.shows("id:edit-error"));
  await app.press("id:edit-save");
  await app.waitFor("id:activity-title");
  expect(patchCalls).toBe(2);

  // capacity_below_going uses the current going count in the copy.
  let capCalls = 0;
  const capNetwork = shell({
    "GET */v1/activities/act-2": {
      status: 200,
      body: detail({ id: "act-2", going_count: 4, plan_revision: 2 }),
    },
    "PATCH */v1/activities/act-2": () => {
      capCalls += 1;
      if (capCalls === 1) return problem(409, "capacity_below_going");
      return problem(409, "activity_locked");
    },
  });
  const capApp = await launch("/activities/act-2/edit", capNetwork);
  await capApp.waitFor("id:edit-title");
  expect(capApp.shows("id:edit-start-date")).toBe(false);
  await capApp.clear("id:edit-capacity");
  await capApp.type("id:edit-capacity", "4");
  await capApp.press("id:edit-next");
  await capApp.waitFor("id:edit-diff");
  await capApp.press("id:edit-save");
  await capApp.waitFor("id:edit-error");
  expect(capApp.texts()).toContain("容量不能少于 4 人");
  expect(capApp.texts()).toContain("当前已有 4 人参加，含发起人。请调整容量后再保存。");
  await capApp.press("id:edit-reload");
  await capApp.waitUntil(() => !capApp.shows("id:edit-error"));
  await capApp.press("id:edit-save");
  await capApp.waitFor("id:edit-error");
  expect(capApp.texts()).toContain("未能保存修改");
  expect(capApp.texts()).toContain("已有报名记录，主地点和时间已锁定。");
});

test("edit entry rejects non-hosts and activities that are no longer editable", async () => {
  const nonHost = await launch(
    "/activities/act-1/edit",
    shell({
      "GET */v1/activities/act-1": {
        status: 200,
        body: detail({ viewer: viewer({ role: "member", can_edit: false, joined: true }) }),
      },
    }),
  );
  await nonHost.waitFor("id:edit-load-error");
  expect(nonHost.texts()).toContain("只有发起人可以编辑活动。");
  await nonHost.press("id:edit-back-activity");
  await nonHost.waitFor("id:activity-title");

  const confirmed = await launch(
    "/activities/act-1/edit",
    shell({
      "GET */v1/activities/act-1": {
        status: 200,
        body: detail({
          lifecycle: "confirmed",
          confirmed_at: "2026-12-19T09:00:00.000Z",
          viewer: viewer({ can_edit: false }),
        }),
      },
    }),
  );
  await confirmed.waitFor("id:edit-load-error");
  expect(confirmed.texts()).toContain("已经确认成行啦，安排锁定不能再改，有补充可以直接在群里说。");
});

test("my trips filters by when and role, paginates with a cursor, and keeps cancelled hosted activities", async () => {
  const hostedPending = detail({
    id: "trip-1",
    title: "我发起的待确认活动",
    starts_at: "2026-12-12T08:30:00.000Z",
    ends_at: "2026-12-12T10:00:00.000Z",
    viewer: viewer({ role: "host", can_edit: true }),
  });
  const joinedConfirmed = detail({
    id: "trip-2",
    title: "已加入的成行活动",
    lifecycle: "confirmed",
    confirmed_at: "2026-12-19T09:00:00.000Z",
    going_count: 3,
    viewer: viewer({
      role: "member",
      joined: true,
      can_edit: false,
      can_confirm: false,
      can_cancel: false,
      can_remove_members: false,
    }),
  });
  const hostedCancelled = detail({
    id: "trip-3",
    title: "已取消的发起活动",
    lifecycle: "cancelled",
    cancelled_at: "2026-12-19T09:00:00.000Z",
    viewer: viewer({ role: "host", can_edit: false }),
  });
  const pastItem = detail({
    id: "trip-4",
    title: "过去的散步",
    lifecycle: "ended",
    viewer: viewer({ role: "member", can_edit: false, can_confirm: false }),
  });
  const requests: string[] = [];
  let pastCalls = 0;
  const network = shell({
    "GET */v1/activities/trip-4": { status: 200, body: pastItem },
    "GET */v1/me/activities?*": (request: Req) => {
      requests.push(request.url);
      const query = new URL(request.url).searchParams;
      const when = query.get("when");
      const role = query.get("role");
      if (when === "past") {
        pastCalls += 1;
        if (pastCalls === 1) return problem(500, "internal_error");
        return { status: 200, body: { items: [pastItem], next_cursor: null } };
      }
      if (role === "hosted") {
        return {
          status: 200,
          body: { items: [hostedPending, hostedCancelled], next_cursor: null },
        };
      }
      if (role === "joined") {
        return { status: 200, body: { items: [joinedConfirmed], next_cursor: null } };
      }
      if (query.get("cursor") === "trip-cur-2") {
        return { status: 200, body: { items: [hostedCancelled], next_cursor: "trip-cur-3" } };
      }
      if (query.get("cursor") === "trip-cur-3") {
        return { status: 200, body: { items: [], next_cursor: null } };
      }
      return {
        status: 200,
        body: { items: [hostedPending, joinedConfirmed], next_cursor: "trip-cur-2" },
      };
    },
  });
  const app = await launch("/trips", network);
  await app.waitFor("id:trip-item-trip-1");
  expect(app.texts()).toContain("行程 · 即将出发");
  expect(app.texts()).toContain("我的行程");
  expect(app.texts()).toContain("我发起的 · 待确认成行");
  expect(app.texts()).toContain("已加入");
  expect(app.texts()).toContain("12月12日 周六");
  expect(app.texts()).toContain("16:30 – 18:00");
  expect(app.texts()).toContain("南头古城");
  expect(app.texts()).toContain("待确认出发");
  expect(app.texts()).toContain("编辑");
  expect(app.texts()).toContain("群聊");

  const first = new URL(requests[0] ?? "").searchParams;
  expect(first.get("when")).toBe("upcoming");
  expect(first.get("role")).toBe(null);
  expect(first.get("limit")).toBe("20");

  await app.waitFor("id:trips-load-more");
  await app.press("id:trips-load-more");
  await app.waitFor("id:trip-item-trip-3");
  expect(app.texts()).toContain("我发起的 · 已取消");
  expect(new URL(requests[1] ?? "").searchParams.get("cursor")).toBe("trip-cur-2");
  await app.waitFor("id:trips-load-more");
  await app.press("id:trips-load-more");
  await app.waitFor("id:trips-end");
  expect(app.shows("id:trips-load-more")).toBe(false);

  await app.press("id:trips-filter-hosted");
  await app.waitUntil(
    () =>
      new URL(requests[requests.length - 1] ?? "").searchParams.get("role") === "hosted" &&
      app.shows("id:trip-item-trip-1") &&
      app.shows("id:trip-item-trip-3") &&
      !app.shows("id:trip-item-trip-2"),
  );
  await app.press("id:trips-filter-joined");
  await app.waitUntil(
    () =>
      new URL(requests[requests.length - 1] ?? "").searchParams.get("role") === "joined" &&
      app.shows("id:trip-item-trip-2") &&
      !app.shows("id:trip-item-trip-1"),
  );
  await app.press("id:trips-filter-all");
  await app.waitUntil(
    () =>
      new URL(requests[requests.length - 1] ?? "").searchParams.get("role") === null &&
      app.shows("id:trip-item-trip-1") &&
      app.shows("id:trip-item-trip-2"),
  );

  // Past tab shows an error with retry, then the history list.
  await app.press("id:trips-tab-past");
  await app.waitFor("id:trips-error");
  expect(app.texts()).toContain("服务器刚刚开了个小差，稍后再试试吧");
  await app.press("id:trips-retry");
  await app.waitFor("id:trip-item-trip-4");
  expect(app.texts()).toContain("行程 · 走过的路");
  expect(app.texts()).toContain("已加入 · 已结束");
  expect(new URL(requests[requests.length - 1] ?? "").searchParams.get("when")).toBe("past");

  await app.press("id:trip-item-trip-4");
  await app.waitFor("id:activity-title");
});

test("my trips empty state offers discover and publish, and publish opens from trips", async () => {
  const network = shell({
    "GET */v1/me/activities?*": { status: 200, body: { items: [], next_cursor: null } },
  });
  const app = await launch("/trips", network);
  await app.waitFor("id:trips-empty");
  expect(app.texts()).toContain("日历还是空的");
  expect(app.texts()).toContain("加入或自己发起一场活动，你的周末安排就会躺在这里。");
  expect(app.shows("id:trips-empty-discover")).toBe(true);

  await app.press("id:trips-tab-past");
  await app.waitUntil(() => app.texts().includes("还没有走过的记录"));
  expect(app.texts()).toContain("一起去过的活动都会留在这里，以后翻翻也挺有意思。");
  expect(app.shows("id:trips-empty-publish")).toBe(false);

  await app.press("id:trips-tab-upcoming");
  await app.waitUntil(() => app.texts().includes("日历还是空的"));
  await app.press("id:trips-empty-publish");
  await app.waitFor("id:publish-title");
  expect(app.texts()).toContain("发起活动");
});

test("me is a read-only profile and the narrow edit page validates, saves with a toast, and confirms discards", async () => {
  let current = profile({ bio: null });
  const patchBodies: unknown[] = [];
  const network = shell({
    "GET */v1/me": () => ({ status: 200, body: current }),
    "PATCH */v1/me": (request: Req) => {
      const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
      patchBodies.push(body);
      current = profile({
        nickname: typeof body.nickname === "string" ? body.nickname : current.nickname,
        bio: typeof body.bio === "string" ? body.bio : null,
      });
      return { status: 200, body: current };
    },
  });
  const app = await launch("/me", network, { manualClock: true });
  await app.waitFor("id:me-account-card");
  expect(app.texts()).not.toContain("我的 / 个人中心");
  expect(app.shows("id:me-status")).toBe(false);
  expect(app.accessibility("id:me-nickname")?.level).toBe(1);
  expect(app.texts()).toContain("林默");
  expect(app.texts()).toContain("深圳");
  expect(app.texts()).toContain("写一句简介，让同行的人更快认识你");
  expect(app.texts()).toContain("linmo@example.com");
  expect(app.texts()).toContain("账号设置");
  expect(app.texts()).toContain("保持资料真实、可联系");
  expect(app.texts()).toContain("外观设置");
  expect(app.texts()).toContain("版本与产品说明");
  expect(app.shows("id:me-edit-profile")).toBe(true);
  expect(app.shows("id:profile-form")).toBe(false);
  expect(app.shows("id:profile-edit-page")).toBe(false);

  // Entering the edit page copies the profile into a draft and disables Save until dirty.
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  expect(app.shows("id:shell-narrow")).toBe(false);
  expect(app.shows("id:bottom-nav")).toBe(false);
  expect(app.shows("id:profile-edit-dialog")).toBe(false);
  expect(app.value("id:profile-nickname")).toBe("林默");
  expect(app.value("id:profile-bio")).toBe("");
  expect(app.texts()).toContain("2/30");
  expect(app.texts()).toContain("0/200");
  expect(app.texts()).toContain("大家会在活动和群里看到你的昵称，简介则展示在你的主页。");
  expect(app.enabled("id:profile-edit-save")).toBe(false);
  expect(app.accessibility("id:profile-edit-save")?.disabled).toBe(true);

  // Dirty is compared with the entry snapshot: restoring the value disables Save again.
  await app.clear("id:profile-nickname");
  expect(app.enabled("id:profile-edit-save")).toBe(true);
  await app.type("id:profile-nickname", "林默");
  expect(app.enabled("id:profile-edit-save")).toBe(false);

  // Empty / too-long nickname and too-long bio stay in the edit page.
  await app.clear("id:profile-nickname");
  await app.press("id:profile-edit-save");
  await app.waitFor("id:profile-error");
  expect(app.texts()).toContain("昵称不能为空");
  await app.type("id:profile-nickname", "字".repeat(31));
  await app.waitUntil(() => app.texts().includes("31/30"));
  await app.press("id:profile-edit-save");
  await app.waitUntil(() => app.texts().includes("昵称不能超过 30 字"));
  await app.clear("id:profile-nickname");
  await app.type("id:profile-nickname", "林默");
  await app.clear("id:profile-bio");
  await app.type("id:profile-bio", "字".repeat(201));
  await app.waitUntil(() => app.texts().includes("201/200"));
  await app.press("id:profile-edit-save");
  await app.waitUntil(() => app.texts().includes("简介不能超过 200 字"));
  expect(patchBodies.length).toBe(0);

  // Save sends only { nickname, bio } (no gender), returns to read-only and shows a short toast.
  await app.clear("id:profile-bio");
  await app.type("id:profile-bio", "喜欢城市漫步");
  await app.waitUntil(() => app.texts().includes("6/200"));
  expect(app.enabled("id:profile-edit-save")).toBe(true);
  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(patchBodies).toEqual([{ nickname: "林默", bio: "喜欢城市漫步" }]);
  expect(app.texts()).toContain("资料已保存");
  expect(app.texts()).toContain("喜欢城市漫步");
  expect(app.shows("id:shell-narrow")).toBe(true);
  expect(app.shows("id:bottom-nav")).toBe(true);
  await app.clock!.runFor(2500);
  await app.waitUntil(() => !app.shows("id:profile-notice"));

  // Cancel without changes exits immediately without a request.
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  await app.press("id:profile-edit-cancel");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:me-account-card"));
  expect(app.shows("id:confirm-title")).toBe(false);

  // Cancel with changes asks first: Continue keeps the draft; Discard drops it.
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  await app.clear("id:profile-bio");
  await app.type("id:profile-bio", "新简介");
  await app.press("id:profile-edit-cancel");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("放弃修改？");
  expect(app.texts()).toContain("你修改的昵称或简介还没有保存。");
  expect(app.texts()).toContain("放弃修改");
  expect(app.texts()).toContain("继续编辑");
  await app.press("id:confirm-cancel");
  await app.waitUntil(() => !app.shows("id:confirm-title"));
  expect(app.shows("id:profile-edit-page")).toBe(true);
  expect(app.value("id:profile-bio")).toBe("新简介");
  await app.press("id:profile-edit-cancel");
  await app.waitFor("id:confirm-title");
  await app.press("id:confirm-action");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && !app.shows("id:confirm-title"));
  expect(app.texts()).toContain("喜欢城市漫步");
  expect(patchBodies.length).toBe(1);

  // A blank bio saves as null and the read-only page falls back to the empty-bio hint.
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  await app.clear("id:profile-bio");
  await app.press("id:profile-edit-save");
  await app.waitUntil(() => patchBodies.length === 2 && !app.shows("id:profile-edit-page"));
  expect(patchBodies[1]).toEqual({ nickname: "林默", bio: null });
  expect(app.texts()).toContain("写一句简介，让同行的人更快认识你");
});

test("profile save failure keeps the draft and saving disables Save against double submits", async () => {
  let current = profile({ bio: null });
  let attempts = 0;
  const patchBodies: unknown[] = [];
  const network = shell({
    "GET */v1/me": () => ({ status: 200, body: current }),
    "PATCH */v1/me": (request: Req) => {
      attempts += 1;
      const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
      patchBodies.push(body);
      if (attempts === 1) return problem(500, "internal_error");
      current = profile({
        nickname: typeof body.nickname === "string" ? body.nickname : current.nickname,
        bio: typeof body.bio === "string" ? body.bio : null,
      });
      return { status: 200, delay: 600, body: current };
    },
  });
  const app = await launch("/me", network, { manualClock: true });
  await app.waitFor("id:me-account-card");
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  await app.clear("id:profile-nickname");
  await app.type("id:profile-nickname", "林默二号");
  await app.press("id:profile-edit-save");
  await app.waitFor("id:profile-error");
  expect(app.texts()).toContain("服务器刚刚开了个小差，稍后再试试吧");
  expect(app.shows("id:profile-edit-page")).toBe(true);
  expect(app.value("id:profile-nickname")).toBe("林默二号");
  expect(app.enabled("id:profile-edit-save")).toBe(true);

  await app.press("id:profile-edit-save");
  await app.waitUntil(() => app.texts().includes("保存中…"));
  expect(app.enabled("id:profile-edit-save")).toBe(false);
  expect(app.accessibility("id:profile-edit-save")?.disabled).toBe(true);
  await app.clock!.runFor(100);
  expect(attempts).toBe(2);
  await app.clock!.runFor(500);
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(patchBodies[1]).toEqual({ nickname: "林默二号", bio: null });
  expect(app.texts()).toContain("林默二号");
});

test("wide me page uses two columns and its edit dialog shares the dirty discard rules", async () => {
  let current = profile({ bio: "周末散步" });
  const patchBodies: unknown[] = [];
  const network = shell({
    "GET */v1/me": () => ({ status: 200, body: current }),
    "PATCH */v1/me": (request: Req) => {
      const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
      patchBodies.push(body);
      current = profile({
        nickname: typeof body.nickname === "string" ? body.nickname : current.nickname,
        bio: typeof body.bio === "string" ? body.bio : null,
      });
      return { status: 200, body: current };
    },
  });
  const app = await launch("/me", network, { width: 1280, height: 900 });
  await app.waitFor("id:me-account-card");
  expect(app.texts()).toContain("周末散步");
  expect(app.shows("id:topbar-account")).toBe(true);
  const identity = app.layout("id:me-identity-card");
  const account = app.layout("id:me-account-card");
  expect(identity).not.toBe(null);
  expect(account).not.toBe(null);
  expect(identity!.width).toBeLessThanOrEqual(265);
  expect(account!.x).toBeGreaterThanOrEqual(identity!.x + identity!.width - 0.5);

  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-dialog");
  expect(app.shows("id:profile-edit-page")).toBe(false);
  expect(app.enabled("id:profile-edit-save")).toBe(false);
  expect(app.accessibility("id:profile-edit-dialog")?.role).toBe("dialog");
  await app.press("id:profile-edit-close");
  await app.waitUntil(() => !app.shows("id:profile-edit-dialog"));
  expect(app.shows("id:confirm-title")).toBe(false);

  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-dialog");
  await app.clear("id:profile-bio");
  await app.type("id:profile-bio", "新简介");
  await app.press("id:profile-edit-close");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("放弃修改？");
  await app.press("id:confirm-cancel");
  await app.waitUntil(() => !app.shows("id:confirm-title"));
  expect(app.shows("id:profile-edit-dialog")).toBe(true);
  expect(app.value("id:profile-bio")).toBe("新简介");
  await app.press("id:profile-edit-cancel");
  await app.waitFor("id:confirm-title");
  await app.press("id:confirm-action");
  await app.waitUntil(() => !app.shows("id:confirm-title") && !app.shows("id:profile-edit-dialog"));
  expect(app.texts()).toContain("周末散步");
  expect(patchBodies.length).toBe(0);

  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-dialog");
  await app.clear("id:profile-nickname");
  await app.type("id:profile-nickname", "阿默");
  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-dialog") && app.shows("id:profile-notice"));
  expect(patchBodies).toEqual([{ nickname: "阿默", bio: "周末散步" }]);
  expect(app.texts()).toContain("阿默");
});

test("me narrow profile fits the 390px viewport at both supported heights", async () => {
  for (const height of [844, 660]) {
    const app = await launch("/me", shell({ "GET */v1/me": { status: 200, body: profile() } }), {
      width: 390,
      height,
    });
    await app.waitFor("id:me-account-card");

    const content = app.layout("id:me-content");
    const account = app.layout("id:me-account-card");
    expect(content).not.toBe(null);
    expect(account).not.toBe(null);
    expect(content!.x).toBeGreaterThanOrEqual(0);
    expect(content!.width).toBeLessThanOrEqual(390);
    expect(account!.x).toBeGreaterThanOrEqual(0);
    expect(account!.width).toBeLessThanOrEqual(390);
    expect(app.shows("id:me-scroll")).toBe(true);
    expect(app.shows("id:bottom-nav")).toBe(true);
  }
});

test("account email card sends verification, counts down 60 seconds, and reports 429 and network failures", async () => {
  const sendBodies: unknown[] = [];
  let sendCalls = 0;
  const network = shell({
    "GET */v1/me": { status: 200, body: profile() },
    "POST */v1/auth/send-verification-email": (request: Req) => {
      sendCalls += 1;
      sendBodies.push(JSON.parse(request.body ?? "{}"));
      if (sendCalls === 1) return { status: 200, delay: 500, body: { status: true } };
      if (sendCalls === 2) return { status: 200, body: { status: true } };
      if (sendCalls === 3) return problem(429, "rate_limited");
      return { error: "offline" };
    },
  });
  const app = await launch("/me", network, { manualClock: true });
  await app.waitFor("id:me-account-card");
  expect(app.texts()).toContain("未验证");
  expect(app.texts()).toContain("验证一下邮箱，活动成行或取消的通知才能第一时间发给你。");
  expect(app.texts()).toContain("发送验证邮件");
  expect(app.enabled("id:me-send-verification")).toBe(true);

  // While sending, the link is disabled and cannot issue another request.
  await app.press("id:me-send-verification");
  await app.waitUntil(() => app.texts().includes("发送中…"));
  expect(app.enabled("id:me-send-verification")).toBe(false);
  expect(sendBodies).toEqual([{ email: "linmo@example.com" }]);
  await app.clock!.runFor(100);
  expect(sendCalls).toBe(1);

  await app.clock!.runFor(400);
  await app.waitUntil(() =>
    app.texts().includes("验证邮件已寄出，去收件箱看看吧（没找到的话翻翻垃圾箱）。"),
  );
  expect(app.texts()).toContain("60 秒后可重新发送");
  expect(app.enabled("id:me-send-verification")).toBe(false);
  await app.clock!.runFor(1000);
  await app.waitUntil(() => app.texts().includes("59 秒后可重新发送"));
  expect(sendCalls).toBe(1);
  await app.clock!.runFor(59000);
  await app.waitUntil(() => app.texts().includes("重新发送验证邮件"));
  expect(app.enabled("id:me-send-verification")).toBe(true);

  // Resending succeeds and starts a new cooldown, but leaving and re-entering resets it.
  await app.press("id:me-send-verification");
  await app.waitUntil(() => app.texts().includes("60 秒后可重新发送"));
  expect(sendCalls).toBe(2);
  await app.press("id:nav-trips");
  await app.waitUntil(() => app.accessibility("id:nav-trips")?.selected === true);
  expect(app.shows("id:me-account-card")).toBe(false);
  await app.press("id:nav-me");
  await app.waitUntil(() => app.accessibility("id:nav-me")?.selected === true);
  await app.waitFor("id:me-account-card");
  expect(app.texts()).toContain("发送验证邮件");
  expect(app.texts()).not.toContain("60 秒后可重新发送");
  expect(app.enabled("id:me-send-verification")).toBe(true);

  await app.press("id:me-send-verification");
  await app.waitUntil(() => app.texts().includes("发送太频繁，请稍后再试"));
  expect(app.texts()).toContain("发送验证邮件");
  expect(app.enabled("id:me-send-verification")).toBe(true);
  await app.press("id:me-send-verification");
  await app.waitUntil(() => app.texts().includes("没发出去，请检查网络后重试"));
  expect(sendCalls).toBe(4);

  // Re-entering the page resets the cooldown, and a verified account shows no note/button.
  const resetApp = await launch(
    "/me",
    shell({
      "GET */v1/me": { status: 200, body: profile() },
      "POST */v1/auth/send-verification-email": { status: 200, body: { status: true } },
    }),
  );
  await resetApp.waitFor("id:me-account-card");
  expect(resetApp.texts()).toContain("发送验证邮件");
  expect(resetApp.enabled("id:me-send-verification")).toBe(true);

  const verified = await launch(
    "/me",
    shell({
      "GET */v1/me": { status: 200, body: profile({ email_verified: true }) },
    }),
  );
  await verified.waitFor("id:me-account-card");
  expect(verified.texts()).toContain("已验证");
  expect(verified.shows("id:me-email-note")).toBe(false);
  expect(verified.shows("id:me-send-verification")).toBe(false);
});

test("me current city opens the city dialog, stays on me, and becomes the discover default", async () => {
  const cityGz = { id: "city-gz", name: "广州市" };
  const activityRequests: string[] = [];
  const network = shell({
    "GET */v1/cities": { status: 200, body: { items: [CITY, cityGz] } },
    "GET */v1/me": { status: 200, body: profile() },
    "GET */v1/activities?*": (request: Req) => {
      activityRequests.push(request.url);
      return { status: 200, body: { items: [], next_cursor: null } };
    },
  });
  const app = await launch("/me", network);
  await app.waitFor("id:me-account-card");
  expect(app.texts()).toContain("深圳 ▾");
  await app.press("id:me-city-row");
  await app.waitFor("id:city-dialog-title");
  await app.press("id:city-option-city-gz");
  await app.press("id:city-apply");
  await app.waitUntil(() => !app.shows("id:city-dialog-title"));
  expect(app.shows("id:me-account-card")).toBe(true);
  expect(app.shows("id:me-scroll")).toBe(true);
  expect(app.texts()).toContain("广州 ▾");
  expect(activityRequests.length).toBe(0);

  await app.press("id:nav-discover");
  await app.waitUntil(() =>
    activityRequests.some((url) => new URL(url).searchParams.get("city_id") === "city-gz"),
  );
  expect(app.shows("id:discover-scroll")).toBe(true);
});

test("retired blocks UI: entries are gone and the legacy deep link lands on messages", async () => {
  const network = shell({
    "GET */v1/me": { status: 200, body: profile() },
    "GET */v1/me/blocks": { status: 200, body: { items: [] } },
  });
  const app = await launch("/me", network);
  await app.waitFor("id:me-account-card");
  expect(app.shows("id:me-blocks-row")).toBe(false);
  expect(app.texts().join("\n")).not.toContain("屏蔽名单");

  const messages = await launch("/messages", network);
  await messages.waitFor("id:messages-title");
  expect(messages.shows("id:messages-blocks-entry")).toBe(false);
  expect(messages.texts().join("\n")).not.toContain("屏蔽与举报");

  const legacy = await launch("/messages/blocks", network);
  await legacy.waitFor("id:messages-title");
  expect(legacy.shows("id:blocks-page")).toBe(false);
  expect(legacy.texts().join("\n")).not.toContain("已屏蔽的用户");
});

test("me sign-out row confirms with the new copy and signs out", async () => {
  let signOutCalls = 0;
  const network = shell({
    "GET */v1/me": { status: 200, body: profile() },
    "POST */v1/auth/sign-out": () => {
      signOutCalls += 1;
      return { status: 200, body: { success: true } };
    },
  });
  const app = await launch("/me", network);
  await app.waitFor("id:me-account-card");
  expect(app.texts()).not.toContain("退出后需重新登录才能查看行程与消息");
  await app.press("id:sign-out");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("退出当前账号？");
  expect(app.texts()).toContain("退出后需要重新登录才能看行程和消息；你选的城市我们会替你记着。");
  expect(app.texts()).toContain("继续使用");
  await app.press("id:confirm-cancel");
  await app.waitUntil(() => !app.shows("id:confirm-title"));
  expect(signOutCalls).toBe(0);
  expect(app.shows("id:me-account-card")).toBe(true);

  await app.press("id:sign-out");
  await app.waitFor("id:confirm-action");
  await app.press("id:confirm-action");
  await app.waitFor("id:require-login");
  expect(signOutCalls).toBe(1);
  expect(app.shows("id:me-account-card")).toBe(false);
  expect(app.texts()).toContain("登录 GoMate");
  expect(app.shows("id:guest-me-settings-card")).toBe(true);
});
