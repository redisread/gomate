import { expect, test } from "nsh/test";
import { openDeterministic as open, trpcCalls } from "./test-fixtures";
import type { StubRequest, StubResponse } from "nsh/test";

// The mobile host runs without origin overrides. All requests use network stubs.
const AUTH = "https://gomate.live";
const API = "https://api.gomate.live";
const TOKEN_KEY = `refresh_token:${AUTH}|${API}`;
const CITY = { id: "city-sz", name: "深圳" };
const TAG = { id: "tag-1", name: "古建" };
const ME = {
  user_id: "u-1",
  name: "林墨",
  nickname: "林墨",
  email: "linmo@example.com",
  email_verified: false,
  avatar_url: null,
  bio: null,
  gender: null,
  role: "user",
  status: "active",
  created_at: "2026-12-19T08:00:00.000Z",
};
const ACTIVITY = {
  id: "act-1",
  title: "南头古城巷弄散步",
  description: "从南门牌坊走到中山公园，约 2 公里。",
  type: "citywalk",
  tags: [TAG],
  primary_location: { id: "loc-1", name: "南头古城", address: "深圳市南山区", cover_image: null },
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
};
const LOCATION = {
  id: "loc-1",
  region_id: "region-1",
  name: "南头古城",
  description: "街巷里是城墙遗迹、老屋和小店。",
  address: "深圳市南山区",
  suitable_activity_types: ["citywalk"],
  tags: [],
  images: [],
  open_activity_count: 2,
};

type Req = StubRequest;
type Handler = (request: StubRequest) => StubResponse | Promise<StubResponse>;
type StubNet = Record<string, StubResponse | Handler>;

function fakeStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const calls: { op: string; key: string; value?: string }[] = [];
  return {
    data,
    calls,
    modules: {
      "gomate-native": {
        "SecureStore.get": async (key: string) => {
          calls.push({ op: "get", key });
          return data.get(key) ?? null;
        },
        "SecureStore.set": async (key: string, value: string) => {
          calls.push({ op: "set", key, value });
          data.set(key, value);
        },
        "SecureStore.delete": async (key: string) => {
          calls.push({ op: "delete", key });
          data.delete(key);
        },
      },
    },
  };
}

function form(body: string | null | undefined): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(body ?? ""));
}

function jsonBody(body: string | null | undefined): Record<string, unknown> {
  try {
    const parsed = JSON.parse(body ?? "{}");
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function problem(status: number, code: string): StubResponse {
  return {
    status,
    body: { type: `urn:gomate:problem:${code}`, title: code, status, code },
  };
}

function tokens(access: string, refresh: string) {
  return {
    status: 200,
    body: {
      access_token: access,
      refresh_token: refresh,
      token_type: "Bearer",
      expires_in: 3600,
      scope: "profile email offline_access",
    },
  };
}

function header(request: Req, name: string): string | null {
  const headers = request.headers ?? {};
  const key = Object.keys(headers).find((entry) => entry.toLowerCase() === name);
  return key ? (headers[key] ?? null) : null;
}

function unauthorized() {
  return {
    status: 401,
    body: {
      type: "urn:gomate:problem:unauthenticated",
      title: "unauthenticated",
      status: 401,
      code: "unauthenticated",
    },
  };
}

/** Public API fixtures shared by the guest home and the signed-in app. */
function apiRoutes(overrides: StubNet = {}): StubNet {
  return {
    "GET */v1/me": (request: StubRequest) => {
      const auth = header(request, "authorization");
      if (auth !== null && auth.startsWith("Bearer ")) return { status: 200, body: ME };
      return unauthorized();
    },
    "GET */v1/cities": { status: 200, body: { items: [CITY] } },
    "GET */v1/tags": { status: 200, body: { items: [TAG] } },
    "GET */v1/me/unread": {
      status: 200,
      body: { total: 0, direct: 0, activity_group: 0, notices: 0 },
    },
    "GET */v1/activities?*": { status: 200, body: { items: [ACTIVITY], next_cursor: null } },
    "GET */v1/locations?*": { status: 200, body: { items: [LOCATION], next_cursor: null } },
    "GET */v1/conversations?*": { status: 200, body: { items: [], next_cursor: null } },
    "GET */v1/notices?*": { status: 200, body: { items: [], next_cursor: null } },
    ...overrides,
  };
}

function launch(
  store: ReturnType<typeof fakeStore>,
  network: StubNet,
  storage?: Record<string, string>,
) {
  return open("./App.tsx", {
    platform: "ios",
    modules: store.modules,
    network,
    storage: storage ?? null,
  });
}

test("native defaults ignore preview tokens and share production Web links", async () => {
  const store = fakeStore({
    refresh_token: "rt-legacy",
    "refresh_token:https://web-preview.gomate.live|https://api-preview.gomate.live": "rt-preview",
  });
  const app = await launch(store, {
    ...apiRoutes(),
    [`GET ${API}/v1/activities/act-1`]: { status: 200, body: { ...ACTIVITY, viewer: null } },
    [`POST ${API}/v1/auth/native/sign-in`]: () => tokens("at-1", "rt-1"),
  });
  await app.waitFor("id:guest-login");
  expect(store.calls).toEqual([{ op: "get", key: TOKEN_KEY }]);
  expect(app.requests().some((request) => request.url.includes("/oauth2/"))).toBe(false);

  await app.openWithUrl("gomate:///activities/act-1");
  await app.waitFor("id:login-to-join");
  expect(app.shows("id:share-activity")).toBe(false);
  expect(app.texts()).toContain("登录后加入");
  await app.press("id:login-to-join");
  await app.waitFor("id:login-page");
  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");
  await app.waitFor("id:share-activity");
  expect(trpcCalls(app, "activities.join")).toHaveLength(0);
  await app.press("id:share-activity");
  await app.waitFor("id:share-url");
  expect(app.texts()).toContain(`${AUTH}/activities/act-1`);
});

test("guest sign-in opens the in-app login page, posts credentials to the native API, and keeps only the refresh token", async () => {
  const store = fakeStore();
  const signInBodies: Record<string, unknown>[] = [];
  const app = await launch(store, {
    ...apiRoutes(),
    [`POST ${API}/v1/auth/native/sign-in`]: (request: StubRequest) => {
      signInBodies.push(jsonBody(request.body));
      // Long enough that the in-flight 登录中… state is still on screen
      // when waitFor looks, even on a loaded CI runner.
      return { ...tokens("at-m1", "rt-m1"), delay: 1500 };
    },
    [`POST ${AUTH}/v1/auth/oauth2/revoke`]: { status: 200, body: {} },
  });

  // Signed out: the shared discover page and its public activities load from the API origin.
  await app.waitFor("id:guest-login");
  await app.waitFor("text:南头古城巷弄散步");

  await app.press("id:guest-login");
  await app.waitFor("id:login-page");
  await app.waitFor("id:login-title");
  expect(app.texts()).toContain("登录 GoMate");
  // The in-app login page replaces the old browser hop and waiting card.
  expect(app.shows("id:native-waiting")).toBe(false);
  expect(app.shows("id:native-cancel")).toBe(false);
  expect(app.shows("id:login-oauth-footer")).toBe(false);
  expect(app.texts()).not.toContain("正在等待浏览器登录…");
  expect(app.texts()).not.toContain("请在浏览器中完成登录；完成后会自动回到 GoMate。");
  expect(app.openedUrls().length).toBe(0);

  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  const beforeSignedInRequests = app.requests().length;
  await app.press("id:sign-in");
  // The login page's own button shows the in-flight state.
  await app.waitFor("text:登录中…");
  expect(app.enabled("id:sign-in")).toBe(false);

  // Signed in: GoMateApp loads GET /v1/me with the bearer token and shows discover.
  await app.waitFor("id:app-shell");
  await app.waitUntil(() => app.texts().includes("南头古城巷弄散步"));

  expect(signInBodies).toEqual([{ email: "linmo@example.com", password: "secret123" }]);
  expect(
    app.requests().some((r) => r.method === "POST" && r.url === `${API}/v1/auth/native/sign-in`),
  ).toBe(true);
  expect(app.requests().some((r) => r.url.includes("/oauth2/"))).toBe(false);
  expect(app.openedUrls().length).toBe(0);
  expect(store.data.get(TOKEN_KEY)).toBe("rt-m1");
  expect(store.data.size).toBe(1);
  expect(JSON.stringify(store.calls)).not.toContain("at-m1");

  const signedInTrpcRequests = app
    .requests()
    .slice(beforeSignedInRequests)
    .filter((request) => request.url.includes("/v1/trpc/"));
  expect(signedInTrpcRequests.length).toBeGreaterThan(0);
  for (const request of signedInTrpcRequests) {
    expect(request.url.startsWith(`${API}/v1/trpc/`)).toBe(true);
    expect(header(request as Req, "authorization")).toBe("Bearer at-m1");
  }
  expect(trpcCalls(app, "me.get").length).toBeGreaterThan(0);
  expect(trpcCalls(app, "activities.list").length).toBeGreaterThan(0);
});

test("switching the in-app form to sign-up posts to the native sign-up endpoint and lands signed in", async () => {
  const store = fakeStore();
  const signUpBodies: Record<string, unknown>[] = [];
  const newMe = {
    ...ME,
    user_id: "u-new",
    email: "new@example.com",
    nickname: "新朋友",
    name: "新朋友",
  };
  const app = await launch(store, {
    ...apiRoutes({
      "GET */v1/me": (request: StubRequest) => {
        if (header(request, "authorization") === "Bearer at-new") {
          return { status: 200, body: newMe };
        }
        return unauthorized();
      },
    }),
    [`POST ${API}/v1/auth/native/sign-up`]: (request: StubRequest) => {
      signUpBodies.push(jsonBody(request.body));
      return tokens("at-new", "rt-new");
    },
  });

  await app.waitFor("id:guest-login");
  await app.press("id:guest-login");
  await app.waitFor("id:login-title");
  expect(app.texts()).toContain("登录 GoMate");
  await app.press("id:toggle-auth-mode");
  await app.waitUntil(() => app.texts().includes("注册 GoMate"));
  await app.type("id:email", "new@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");

  await app.waitFor("id:app-shell");
  await app.waitUntil(() => app.texts().includes("南头古城巷弄散步"));
  expect(signUpBodies).toEqual([{ email: "new@example.com", password: "secret123" }]);
  expect(app.requests().some((r) => r.url.endsWith("/v1/auth/native/sign-in"))).toBe(false);
  expect(store.data.get(TOKEN_KEY)).toBe("rt-new");
  expect(store.data.size).toBe(1);
  expect(JSON.stringify(store.calls)).not.toContain("at-new");
  const meRequest = trpcCalls(app, "me.get")[0]?.request;
  expect(header(meRequest as Req, "authorization")).toBe("Bearer at-new");
});

test("wrong password shows the mapped copy and leaves the guest session untouched", async () => {
  const store = fakeStore();
  const app = await launch(store, {
    ...apiRoutes(),
    [`POST ${API}/v1/auth/native/sign-in`]: problem(400, "invalid_credentials"),
  });

  await app.waitFor("id:guest-login");
  await app.press("id:guest-login");
  await app.waitFor("id:login-title");
  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "wrong-password");
  await app.press("id:sign-in");

  await app.waitFor("id:login-error");
  expect(app.texts()).toContain("邮箱或密码不太对，再核对一下？");
  expect(app.shows("id:login-page")).toBe(true);
  expect(app.shows("id:app-shell")).toBe(false);
  expect(app.enabled("id:sign-in")).toBe(true);
  expect(store.data.size).toBe(0);
  expect(store.calls.some((call) => call.op === "set")).toBe(false);
  expect(trpcCalls(app, "me.get")).toHaveLength(0);
  expect(app.openedUrls().length).toBe(0);
});

test("duplicate sign-up shows the mapped copy and stays signed out", async () => {
  const store = fakeStore();
  const app = await launch(store, {
    ...apiRoutes(),
    [`POST ${API}/v1/auth/native/sign-up`]: problem(409, "email_taken"),
  });

  await app.waitFor("id:guest-login");
  await app.press("id:guest-login");
  await app.waitFor("id:login-title");
  await app.press("id:toggle-auth-mode");
  await app.waitUntil(() => app.texts().includes("注册 GoMate"));
  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");

  await app.waitFor("id:login-error");
  expect(app.texts()).toContain("这个邮箱已经注册过啦，直接登录就行");
  expect(app.shows("id:app-shell")).toBe(false);
  expect(store.data.size).toBe(0);
  expect(store.calls.some((call) => call.op === "set")).toBe(false);
});

test("native credential failures map rate limits, inactive accounts, validation and network errors to Chinese copy", async () => {
  const cases: { name: string; response: StubResponse; copy: string }[] = [
    {
      name: "rate limited",
      response: { ...problem(429, "rate_limited"), headers: { "Retry-After": "60" } },
      copy: "点得太快啦，歇几秒再试试",
    },
    {
      name: "account inactive",
      response: problem(403, "account_inactive"),
      copy: "这个账号目前已停用，暂时没法操作",
    },
    {
      name: "validation",
      response: problem(400, "validation_failed"),
      copy: "有几项内容不太对劲，检查一下再提交吧",
    },
    {
      name: "network",
      response: { error: "offline" },
      copy: "网络异常，请稍后重试",
    },
  ];
  for (const entry of cases) {
    const store = fakeStore();
    const app = await launch(store, {
      ...apiRoutes(),
      [`POST ${API}/v1/auth/native/sign-in`]: entry.response,
    });
    await app.waitFor("id:guest-login");
    await app.press("id:guest-login");
    await app.waitFor("id:login-title");
    await app.type("id:email", "linmo@example.com");
    await app.type("id:password", "secret123");
    await app.press("id:sign-in");
    await app.waitFor("id:login-error");
    expect(app.texts()).toContain(entry.copy);
    expect(app.shows("id:app-shell")).toBe(false);
    expect(store.data.size).toBe(0);
    expect(app.openedUrls().length).toBe(0);
  }
});

test("restore rotates the stored refresh token and signs into discover; an invalid one returns to guest home", async () => {
  const store = fakeStore({ [TOKEN_KEY]: "rt-old" });
  const app = await launch(store, {
    ...apiRoutes(),
    [`POST ${AUTH}/v1/auth/oauth2/token`]: (request: StubRequest) => {
      const body = form(request.body);
      if (body["refresh_token"] === "rt-old") return tokens("at-r", "rt-r");
      return { status: 400, body: { error: "invalid_grant" } };
    },
  });
  await app.waitFor("id:app-shell");
  await app.waitUntil(() => app.texts().includes("南头古城巷弄散步"));
  expect(store.data.get(TOKEN_KEY)).toBe("rt-r");
  const meRequest = trpcCalls(app, "me.get")[0]?.request;
  expect(header(meRequest as Req, "authorization")).toBe("Bearer at-r");

  const dead = fakeStore({ [TOKEN_KEY]: "rt-dead" });
  const app2 = await launch(dead, {
    ...apiRoutes(),
    [`POST ${AUTH}/v1/auth/oauth2/token`]: {
      status: 400,
      body: { error: "invalid_grant" },
    },
  });
  await app2.waitFor("id:guest-login");
  await app2.waitFor("id:native-error");
  expect(app2.texts()).toContain("登录已失效，请重新登录");
  expect(dead.data.has(TOKEN_KEY)).toBe(false);
});

test("mobile revokes the newly issued refresh token when the keychain write fails", async () => {
  const store = fakeStore();
  const revokeBodies: Record<string, string>[] = [];
  store.modules["gomate-native"]["SecureStore.set"] = async () => {
    throw new Error("keychain unavailable");
  };
  const app = await launch(store, {
    ...apiRoutes(),
    [`POST ${API}/v1/auth/native/sign-in`]: () => tokens("at-m2", "rt-m2"),
    [`POST ${AUTH}/v1/auth/oauth2/revoke`]: (request: StubRequest) => {
      revokeBodies.push(form(request.body));
      return { status: 200, body: {} };
    },
  });

  await app.waitFor("id:guest-login");
  await app.press("id:guest-login");
  await app.waitFor("id:login-title");
  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");
  await app.waitFor("id:login-error");
  expect(app.texts()).toContain("无法安全保存登录信息，请稍后重试");
  expect(app.shows("id:app-shell")).toBe(false);
  expect(revokeBodies).toEqual([
    { token: "rt-m2", token_type_hint: "refresh_token", client_id: "gomate-native" },
  ]);
  expect(store.data.size).toBe(0);
  expect(trpcCalls(app, "me.get")).toHaveLength(0);
  expect(JSON.stringify(store.calls)).not.toContain("at-m2");
});

test("401 rotates the refresh token once for concurrent requests and retries with the new token", async () => {
  const store = fakeStore({ [TOKEN_KEY]: "rt-old" });
  const tokenBodies: Record<string, string>[] = [];
  let unreadAttempts = 0;
  let citiesAttempts = 0;
  const app = await launch(store, {
    ...apiRoutes(),
    [`GET */v1/me/unread`]: (request: StubRequest) => {
      unreadAttempts++;
      if (header(request, "authorization") === "Bearer at-new") {
        return { status: 200, body: { total: 0, direct: 0, activity_group: 0, notices: 0 } };
      }
      return unauthorized();
    },
    [`GET */v1/cities`]: (request: StubRequest) => {
      citiesAttempts++;
      if (header(request, "authorization") === "Bearer at-new") {
        return { status: 200, body: { items: [CITY] } };
      }
      return unauthorized();
    },
    [`POST ${AUTH}/v1/auth/oauth2/token`]: (request: StubRequest) => {
      const body = form(request.body);
      tokenBodies.push(body);
      if (body["refresh_token"] === "rt-old") return tokens("at-first", "rt-mid");
      if (body["refresh_token"] === "rt-mid") {
        return { ...tokens("at-new", "rt-new"), delay: 20 };
      }
      return { status: 400, body: { error: "invalid_grant" } };
    },
  });

  expect(tokenBodies[0]?.["grant_type"]).toBe("refresh_token");
  await app.waitFor("id:app-shell");
  await app.waitUntil(() => app.texts().includes("南头古城巷弄散步"));

  const refreshes = tokenBodies.filter((body) => body["grant_type"] === "refresh_token");
  // Restore rotation (rt-old → rt-mid) plus one shared rotation for the two 401s.
  expect(refreshes.map((body) => body["refresh_token"])).toEqual(["rt-old", "rt-mid"]);
  expect(store.data.get(TOKEN_KEY)).toBe("rt-new");
  expect(unreadAttempts).toBe(2);
  expect(citiesAttempts).toBe(2);
  const retried = trpcCalls(app, "me.unread");
  expect(
    retried.some((call) => header(call.request as Req, "authorization") === "Bearer at-new"),
  ).toBe(true);
});

test("a failed refresh signs out: guest home shows the notice and the keychain entry is cleared", async () => {
  const store = fakeStore({ [TOKEN_KEY]: "rt-old" });
  const app = await launch(store, {
    ...apiRoutes(),
    [`GET */v1/me`]: (request: StubRequest) => {
      if (header(request, "authorization") === "Bearer at-first") return unauthorized();
      return { status: 200, body: ME };
    },
    [`POST ${AUTH}/v1/auth/oauth2/token`]: (request: StubRequest) => {
      const body = form(request.body);
      if (body["refresh_token"] === "rt-old") return tokens("at-first", "rt-mid");
      return { status: 400, body: { error: "invalid_grant" } };
    },
  });

  await app.waitFor("id:guest-login");
  await app.waitFor("id:native-error");
  expect(app.texts()).toContain("登录已失效，请重新登录");
  expect(store.data.has(TOKEN_KEY)).toBe(false);
  expect(store.calls.some((call) => call.op === "delete" && call.key === TOKEN_KEY)).toBe(true);
});

test("signing out from 我的 revokes both tokens, clears the keychain, and returns to guest discover", async () => {
  const store = fakeStore({ [TOKEN_KEY]: "rt-1" });
  const revokeBodies: Record<string, string>[] = [];
  const events: string[] = [];
  const deleteSpy = store.modules["gomate-native"]["SecureStore.delete"];
  store.modules["gomate-native"]["SecureStore.delete"] = async (key: string) => {
    events.push(`delete:${key}`);
    await deleteSpy(key);
  };
  const app = await launch(store, {
    ...apiRoutes(),
    [`POST ${AUTH}/v1/auth/oauth2/token`]: () => tokens("at-1", "rt-1"),
    [`POST ${AUTH}/v1/auth/oauth2/revoke`]: (request: StubRequest) => {
      const body = form(request.body);
      revokeBodies.push(body);
      events.push(`revoke:${body["token_type_hint"] ?? ""}`);
      return { status: 200, body: {} };
    },
  });

  await app.waitFor("id:app-shell");
  await app.press("id:nav-me");
  await app.waitFor("id:me-content");
  await app.waitFor("id:me-email");
  expect(app.texts()).toContain("linmo@example.com");

  await app.press("id:sign-out");
  await app.waitFor("id:confirm-action");
  await app.press("id:confirm-action");

  await app.waitFor("id:guest-login");
  expect(revokeBodies).toEqual([
    { token: "rt-1", token_type_hint: "refresh_token", client_id: "gomate-native" },
    { token: "at-1", token_type_hint: "access_token", client_id: "gomate-native" },
  ]);
  expect(store.data.size).toBe(0);
  expect(events.indexOf("revoke:refresh_token")).toBeLessThan(
    events.indexOf(`delete:${TOKEN_KEY}`),
  );
  await app.waitFor("id:discover-summary");
  expect(app.shows("id:bottom-nav")).toBe(true);
  expect(app.shows("id:nav-messages-badge")).toBe(false);
  expect(app.shows("id:me-content")).toBe(false);
  expect(app.texts()).not.toContain("linmo@example.com");
});

test("signed-in discover reads the stored city and a city switch persists it through Storage", async () => {
  const store = fakeStore({ [TOKEN_KEY]: "rt-1" });
  const cities = { items: [{ id: "city-sh", name: "上海" }, CITY] };
  const app = await launch(
    store,
    {
      ...apiRoutes({
        "GET */v1/cities": { status: 200, body: cities },
      }),
      [`POST ${AUTH}/v1/auth/oauth2/token`]: () => tokens("at-1", "rt-1"),
    },
    { "gm:city-id": "city-sz" },
  );

  await app.waitFor("id:app-shell");
  await app.waitUntil(() =>
    trpcCalls(app, "activities.list").some((call) => call.input.cityId === "city-sz"),
  );
  expect(app.texts().some((text) => text.includes("深圳"))).toBe(true);

  await app.press("id:city-switch");
  await app.waitFor("id:city-option-city-sh");
  await app.press("id:city-option-city-sh");
  await app.press("id:city-apply");
  await app.waitUntil(() => app.storage()["gm:city-id"] === "city-sh");
  await app.waitUntil(() =>
    trpcCalls(app, "activities.list").some((call) => call.input.cityId === "city-sh"),
  );
});

test("guest tabs browse places and keep private prompts inline without fetching account data", async () => {
  const app = await launch(
    fakeStore(),
    apiRoutes({
      "GET */v1/locations/loc-1": { status: 200, body: LOCATION },
    }),
  );
  await app.waitFor("id:activity-card-act-1");
  expect(app.shows("id:guest-home")).toBe(false);
  await app.press("id:nav-places");
  await app.waitFor("id:location-card-loc-1");
  await app.press("id:location-card-loc-1");
  await app.waitFor("id:place-name");
  expect(app.shows("id:place-share")).toBe(false);
  await app.press("id:place-back");
  for (const key of ["trips", "messages", "me"]) {
    await app.press(`id:nav-${key}`);
    await app.waitFor(`id:guest-${key}`);
    expect(app.accessibility(`id:nav-${key}`)?.selected).toBe(true);
    expect(app.shows("id:city-switch")).toBe(false);
    expect(app.shows("id:nav-messages-badge")).toBe(false);
  }
  expect(app.requests().some((r) => /\/v1\/(me|conversations|notices)\b/.test(r.url))).toBe(false);
  await app.press("id:nav-discover");
  await app.waitFor("id:discover-summary");
});

test("the verification email action calls the native bearer endpoint and reports success", async () => {
  const store = fakeStore({ [TOKEN_KEY]: "rt-1" });
  let verificationCalls = 0;
  let verificationAuth: string | null = null;
  let verificationMethod: string | null = null;
  const app = await launch(store, {
    ...apiRoutes(),
    [`POST ${API}/v1/me/verification-email`]: (request: StubRequest) => {
      verificationCalls++;
      verificationAuth = header(request, "authorization");
      verificationMethod = request.method;
      return { status: 204 };
    },
    [`POST ${AUTH}/v1/auth/oauth2/token`]: () => tokens("at-1", "rt-1"),
  });

  await app.waitFor("id:app-shell");
  await app.press("id:nav-me");
  await app.waitFor("id:me-content");
  await app.waitFor("id:me-send-verification");
  await app.press("id:me-send-verification");
  await app.waitFor("text:验证邮件已寄出，去收件箱看看吧（没找到的话翻翻垃圾箱）。");
  expect(verificationCalls).toBe(1);
  expect(verificationAuth).toBe("Bearer at-1");
  expect(verificationMethod).toBe("POST");
});

test("already-verified verification response refreshes the profile so 我的 shows 已验证", async () => {
  const store = fakeStore({ [TOKEN_KEY]: "rt-1" });
  let verified = false;
  let meCalls = 0;
  const app = await launch(store, {
    ...apiRoutes(),
    "GET */v1/me": () => {
      meCalls++;
      return { status: 200, body: { ...ME, email_verified: verified } };
    },
    [`POST ${API}/v1/me/verification-email`]: () => {
      verified = true;
      return {
        status: 400,
        body: {
          type: "urn:gomate:problem:validation_failed",
          title: "validation_failed",
          status: 400,
          code: "validation_failed",
          errors: [{ path: "body", code: "EMAIL_ALREADY_VERIFIED" }],
        },
      };
    },
    [`POST ${AUTH}/v1/auth/oauth2/token`]: () => tokens("at-1", "rt-1"),
  });

  await app.waitFor("id:app-shell");
  await app.press("id:nav-me");
  await app.waitFor("id:me-content");
  await app.waitFor("id:me-send-verification");
  const before = meCalls;
  await app.press("id:me-send-verification");
  await app.waitUntil(() => app.texts().includes("已验证"));
  expect(app.shows("id:me-send-verification")).toBe(false);
  expect(meCalls).toBeGreaterThan(before);
  expect(app.texts()).not.toContain("没发出去，请检查网络后重试");
});

test("a 429 with Retry-After shows the throttle note and honors the retry delay", async () => {
  const store = fakeStore({ [TOKEN_KEY]: "rt-1" });
  const app = await launch(store, {
    ...apiRoutes(),
    [`POST ${API}/v1/me/verification-email`]: {
      status: 429,
      headers: { "Retry-After": "120" },
      body: {
        type: "urn:gomate:problem:rate_limited",
        title: "rate_limited",
        status: 429,
        code: "rate_limited",
      },
    },
    [`POST ${AUTH}/v1/auth/oauth2/token`]: () => tokens("at-1", "rt-1"),
  });

  await app.waitFor("id:app-shell");
  await app.press("id:nav-me");
  await app.waitFor("id:me-content");
  await app.waitFor("id:me-send-verification");
  await app.press("id:me-send-verification");
  await app.waitUntil(() => app.texts().includes("发送太频繁，请稍后再试"));
  await app.waitUntil(() => app.texts().some((text) => /^\d+ 秒后可重新发送$/.test(text)));
  const cooldown = app.texts().find((text) => /^\d+ 秒后可重新发送$/.test(text)) ?? "";
  const seconds = Number(cooldown.split(" ")[0]);
  expect(seconds).toBeGreaterThan(60);
  expect(seconds).toBeLessThanOrEqual(120);
  expect(app.enabled("id:me-send-verification")).toBe(false);
});

test("returning to the foreground re-reads the session and profile after email verification", async () => {
  const store = fakeStore({ [TOKEN_KEY]: "rt-1" });
  let verified = false;
  let meCalls = 0;
  const app = await launch(store, {
    ...apiRoutes(),
    "GET */v1/me": () => {
      meCalls++;
      return { status: 200, body: { ...ME, email_verified: verified } };
    },
    [`POST ${AUTH}/v1/auth/oauth2/token`]: () => tokens("at-1", "rt-1"),
  });

  await app.waitFor("id:app-shell");
  await app.press("id:nav-me");
  await app.waitFor("id:me-content");
  await app.waitFor("id:me-send-verification");
  const before = meCalls;
  verified = true;
  await app.setLifecycle("background");
  await app.setLifecycle("active");
  await app.waitUntil(
    () => app.texts().includes("已验证") && !app.shows("id:me-send-verification"),
  );
  expect(meCalls).toBeGreaterThan(before);
});

test("an identity deep link opens the in-app login page and keeps next", async () => {
  const store = fakeStore();
  const app = await launch(store, {
    ...apiRoutes(),
    [`POST ${API}/v1/auth/native/sign-in`]: () => tokens("at-me", "rt-me"),
  });
  await app.waitFor("id:guest-login");
  await app.openWithUrl("gomate:///login?next=/me");
  await app.waitFor("id:login-page");
  await app.waitFor("id:login-title");
  expect(app.shows("id:native-waiting")).toBe(false);
  expect(app.shows("id:login-oauth-footer")).toBe(false);
  expect(app.openedUrls().length).toBe(0);

  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");
  await app.waitFor("id:app-shell");
  await app.waitFor("id:me-content");
  await app.waitFor("id:me-email");
  expect(app.texts()).toContain("linmo@example.com");
  expect(store.data.get(TOKEN_KEY)).toBe("rt-me");
});

test("a 403 account_inactive is not treated as a refreshable 401", async () => {
  const store = fakeStore({ [TOKEN_KEY]: "rt-1" });
  const tokenBodies: Record<string, string>[] = [];
  const app = await launch(store, {
    ...apiRoutes(),
    "GET */v1/me": problem(403, "account_inactive"),
    [`POST ${AUTH}/v1/auth/oauth2/token`]: (request: StubRequest) => {
      tokenBodies.push(form(request.body));
      return tokens("at-1", "rt-1");
    },
  });

  await app.waitFor("id:guest-login");
  // Only the startup restore rotation ran; the 403 did not trigger another.
  expect(tokenBodies.length).toBe(1);
  expect(app.shows("id:native-error")).toBe(false);
});

test("native avatar upload sends multipart with the bearer, refreshes once on 401, and saves", async () => {
  const PICKED_PNG = (() => {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const source =
      "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR42mP4z8AARwzEcQCukw/xOF6MEQAAAABJRU5ErkJggg==";
    const out: number[] = [];
    let buffer = 0;
    let bits = 0;
    for (const char of source) {
      if (char === "=") break;
      buffer = (buffer << 6) | alphabet.indexOf(char);
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((buffer >> bits) & 0xff);
      }
    }
    return new Uint8Array(out);
  })();
  const STORED = "/v1/media/avatars/u-1/0123456789abcdef.png";
  const store = fakeStore({ [TOKEN_KEY]: "rt-old" });
  let avatarUrl: string | null = null;
  let avatarCalls = 0;
  const avatarAuth: (string | null)[] = [];
  const avatarContentTypes: (string | null)[] = [];
  const tokenBodies: Record<string, string>[] = [];
  const app = await launch(store, {
    ...apiRoutes(),
    "GET */v1/me": () => ({ status: 200, body: { ...ME, avatar_url: avatarUrl } }),
    [`POST ${API}/v1/me/avatar`]: (request: StubRequest) => {
      avatarCalls++;
      avatarAuth.push(header(request, "authorization"));
      avatarContentTypes.push(header(request, "content-type"));
      // First attempt carries the expired access token: the runtime must
      // rotate the refresh token and retry the same multipart upload once.
      if (avatarCalls === 1) return unauthorized();
      avatarUrl = `${API}${STORED}`;
      return { status: 200, body: { ...ME, avatar_url: avatarUrl } };
    },
    [`POST ${AUTH}/v1/auth/oauth2/token`]: (request: StubRequest) => {
      const body = form(request.body);
      tokenBodies.push(body);
      if (body["refresh_token"] === "rt-old") return tokens("at-1", "rt-1");
      if (body["refresh_token"] === "rt-1") return tokens("at-2", "rt-2");
      return { status: 400, body: { error: "invalid_grant" } };
    },
  });
  await app.waitFor("id:app-shell");
  await app.press("id:nav-me");
  await app.waitFor("id:me-content");
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  app.onPick(() => [{ name: "me.png", type: "image/png", data: PICKED_PNG }]);
  await app.press("id:profile-avatar-change");
  await app.waitUntil(() => app.shows("id:profile-avatar-reset"));
  expect(avatarCalls).toBe(0);

  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(app.texts()).toContain("资料已保存");
  expect(avatarCalls).toBe(2);
  expect(avatarAuth).toEqual(["Bearer at-1", "Bearer at-2"]);
  expect(
    avatarContentTypes.every((type) => type?.startsWith("multipart/form-data; boundary=")),
  ).toBe(true);
  expect(
    tokenBodies
      .filter((body) => body["grant_type"] === "refresh_token")
      .map((body) => body["refresh_token"]),
  ).toEqual(["rt-old", "rt-1"]);
  expect(store.data.get(TOKEN_KEY)).toBe("rt-2");
  expect(app.requests().some((r) => r.url.includes("/v1/me/avatar") && r.method === "PATCH")).toBe(
    false,
  );
});

test("native random avatar saves the generated seed as JSON with the bearer and updates Me", async () => {
  const store = fakeStore({ [TOKEN_KEY]: "rt-old", access_token: "at-1" });
  let avatarUrl: string | null = null;
  const generated: StubRequest[] = [];
  const app = await launch(store, {
    ...apiRoutes(),
    "GET */v1/me": (request: StubRequest) => ({
      status: 200,
      body: { ...ME, avatar_url: avatarUrl },
    }),
    [`POST ${API}/v1/me/avatar/generated`]: (request: StubRequest) => {
      generated.push(request);
      const body = jsonBody(request.body);
      avatarUrl = `${API}/v1/avatars/${String(body.seed ?? "")}.svg`;
      return { status: 200, body: { ...ME, avatar_url: avatarUrl } };
    },
    [`POST ${AUTH}/v1/auth/oauth2/token`]: () => tokens("at-1", "rt-1"),
  });
  await app.waitFor("id:app-shell");
  await app.press("id:nav-me");
  await app.waitFor("id:me-content");
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");

  // Generating and rerolling stay client-local: no API request before save.
  expect(app.texts()).toContain("随机生成头像");
  await app.press("id:profile-avatar-random");
  await app.waitUntil(() => app.texts().includes("换一个"));
  expect(generated.length).toBe(0);
  await app.press("id:profile-avatar-random");
  await app.waitUntil(() => app.shows("id:profile-avatar-reset"));
  expect(generated.length).toBe(0);

  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(app.texts()).toContain("资料已保存");
  expect(generated.length).toBe(1);
  expect(generated[0]?.method).toBe("POST");
  expect(generated[0]?.url).toBe(`${API}/v1/me/avatar/generated`);
  expect(header(generated[0]!, "authorization")).toBe("Bearer at-1");
  expect(header(generated[0]!, "content-type")).toContain("application/json");
  const seed = String(jsonBody(generated[0]!.body).seed ?? "");
  expect(seed).toMatch(/^[a-z0-9]{32}$/);
  expect(avatarUrl).toBe(`${API}/v1/avatars/${seed}.svg`);
  expect(app.requests().some((r) => r.url.includes("/v1/me/avatar") && r.method === "DELETE")).toBe(
    false,
  );
});
