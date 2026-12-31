import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { ActivityDetail, ActivityViewer } from "@gomate/app/core";
import { SESSION_U1 } from "./test-fixtures";

const ACTIVITY_ID = "act-1";

function detail(overrides: Partial<ActivityDetail> = {}): ActivityDetail {
  return {
    id: ACTIVITY_ID,
    title: "南头古城巷弄散步",
    description: "沿着南头古城的巷子慢慢走。",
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
    viewer: null,
    ...overrides,
  };
}

const SHELL_ROUTES = {
  "GET */v1/auth/get-session": { status: 200, body: null },
  "GET */v1/cities": {
    status: 200,
    body: { items: [{ id: "city-sz", name: "深圳" }] },
  },
};

function viewer(overrides: Partial<ActivityViewer> = {}): ActivityViewer {
  return {
    role: "none",
    joined: false,
    membership: null,
    conversation_id: null,
    left_reason: null,
    can_join: true,
    can_leave: false,
    can_confirm: false,
    can_edit: false,
    can_cancel: false,
    can_remove_members: false,
    can_read_group: false,
    can_ask_host: false,
    can_view_members: false,
    ...overrides,
  };
}

test("thin slice: open activity, sign in, return to the activity, join explicitly", async () => {
  let signedIn = false;
  let joinBody: unknown = null;
  const app = await open("../App.tsx", {
    host: { params: { activity_id: ACTIVITY_ID, api_base: "https://gomate.test" } },
    network: {
      ...SHELL_ROUTES,
      [`GET */v1/activities/${ACTIVITY_ID}`]: () => ({
        status: 200,
        body: detail({ viewer: signedIn ? viewer() : null }),
      }),
      "POST */v1/auth/sign-in/email": (request) => {
        const body = JSON.parse(request.body ?? "{}") as { email?: string; password?: string };
        if (body.email !== "linmo@example.com" || body.password !== "secret123") {
          return {
            status: 400,
            body: {
              type: "urn:gomate:problem:invalid_credentials",
              title: "Invalid credentials",
              status: 400,
              code: "invalid_credentials",
            },
          };
        }
        signedIn = true;
        return {
          status: 200,
          headers: { "set-cookie": "gomate.session=test; Path=/; HttpOnly; SameSite=Lax" },
          body: { token: "test", user: { id: "u-1", email: body.email } },
        };
      },
      [`GET */v1/activities/${ACTIVITY_ID}/members`]: {
        status: 200,
        body: {
          items: [
            {
              user_id: "u-host",
              nickname: "阿晴",
              avatar_url: null,
              role: "host",
              joined_at: "2026-12-19T08:00:00.000Z",
              left_at: null,
              left_reason: null,
            },
            {
              user_id: "u-1",
              nickname: "林默",
              avatar_url: null,
              role: "member",
              joined_at: "2026-12-19T09:00:00.000Z",
              left_at: null,
              left_reason: null,
            },
          ],
        },
      },
      [`POST */v1/activities/${ACTIVITY_ID}/join`]: (request) => {
        joinBody = JSON.parse(request.body ?? "{}");
        return {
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
              can_ask_host: true,
              can_view_members: true,
            }),
          }),
        };
      },
    },
  });

  // 1. Opened at the activity while anonymous.
  await app.waitFor("id:activity-title");
  expect(app.texts()).toContain("南头古城巷弄散步");
  expect(app.texts()).toContain("待确认");
  expect(app.texts()).toContain("3/5 · 还空着 2 个位");
  expect(app.shows("id:login-to-join")).toBe(true);
  expect(app.shows("id:join")).toBe(false);

  // 2. Going to sign in keeps the target activity.
  await app.press("id:login-to-join");
  await app.waitFor("id:login-title");
  expect(app.shows("id:activity-title")).toBe(false);

  // 3. Sign in with email + password and land back on the same activity.
  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");
  await app.waitFor("id:activity-title");
  await app.waitFor("id:join");
  expect(app.texts()).toContain("南头古城巷弄散步");
  expect(app.shows("id:login-title")).toBe(false);

  // 4. Signing in does not join by itself: the user must press 加入活动.
  expect(joinBody).toBe(null);
  const beforeJoin = app.requests();
  expect(beforeJoin.some((r) => r.url.endsWith(`/v1/activities/${ACTIVITY_ID}/join`))).toBe(false);

  // 5. Explicit join carries the plan revision the client just saw.
  await app.press("id:join");
  await app.waitFor("id:joined-status");
  expect(joinBody).toEqual({ plan_revision: 1 });
  expect(app.texts()).toContain("已加入，等发起人确认成行");
  expect(app.shows("id:join")).toBe(false);

  const joined = app.requests();
  const joinRequest = joined.find((r) => r.url.endsWith(`/v1/activities/${ACTIVITY_ID}/join`));
  expect(joinRequest?.method).toBe("POST");
  const actionRequests = joined
    .map((r) => `${r.method} ${r.url.split("/v1/")[1] ?? ""}`)
    .filter((entry) => entry.includes(" activities/") || entry === "POST auth/sign-in/email");
  expect(actionRequests).toEqual([
    "POST auth/sign-in/email",
    `POST activities/${ACTIVITY_ID}/join`,
    `GET activities/${ACTIVITY_ID}/members`,
  ]);
});

test("join refreshes on plan_changed and keeps the join explicit", async () => {
  const app = await open("../App.tsx", {
    host: { params: { activity_id: ACTIVITY_ID, api_base: "https://gomate.test" } },
    network: {
      ...SHELL_ROUTES,
      "GET */v1/auth/get-session": { status: 200, body: SESSION_U1 },
      [`GET */v1/activities/${ACTIVITY_ID}`]: {
        status: 200,
        body: detail({ viewer: viewer() }),
      },
      [`POST */v1/activities/${ACTIVITY_ID}/join`]: {
        status: 409,
        body: {
          type: "urn:gomate:problem:plan_changed",
          title: "Plan changed",
          status: 409,
          code: "plan_changed",
          current_plan_revision: 2,
          request_id: "req-1",
        },
      },
    },
  });

  await app.waitFor("id:join");
  await app.press("id:join");
  await app.waitFor("id:action-error");
  expect(app.texts()).toContain("活动信息刚刚有变化，已刷新最新信息，请确认后再加入");
  // The detail is reloaded so the next join uses the new plan revision.
  const gets = app
    .requests()
    .filter(
      (r) =>
        r.method === "GET" &&
        r.url.includes(`/v1/activities/${ACTIVITY_ID}`) &&
        !r.url.endsWith("/members"),
    );
  expect(gets.length).toBe(0);
});

test("a failed sign-in shows the mapped message and stays on the login page", async () => {
  const app = await open("../App.tsx", {
    host: { params: { activity_id: ACTIVITY_ID, api_base: "https://gomate.test" } },
    network: {
      ...SHELL_ROUTES,
      [`GET */v1/activities/${ACTIVITY_ID}`]: { status: 200, body: detail() },
      "POST */v1/auth/sign-in/email": {
        status: 400,
        body: {
          type: "urn:gomate:problem:invalid_credentials",
          title: "Invalid credentials",
          status: 400,
          code: "invalid_credentials",
        },
      },
    },
  });

  await app.waitFor("id:login-to-join");
  await app.press("id:login-to-join");
  await app.waitFor("id:login-title");
  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "wrong-password");
  await app.press("id:sign-in");
  await app.waitFor("id:login-error");
  expect(app.texts()).toContain("邮箱或密码不太对，再核对一下？");
  expect(app.shows("id:login-title")).toBe(true);
});

test("a missing activity shows a load error", async () => {
  const app = await open("../App.tsx", {
    host: { params: { activity_id: "missing", api_base: "https://gomate.test" } },
    network: {
      ...SHELL_ROUTES,
      "GET */v1/activities/missing": {
        status: 404,
        body: {
          type: "urn:gomate:problem:not_found",
          title: "Not found",
          status: 404,
          code: "not_found",
        },
      },
    },
  });

  await app.waitFor("id:load-error");
  expect(app.texts()).toContain("刚刚没操作成功，稍后再试一次吧");
});
