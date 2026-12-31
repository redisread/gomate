import { expect, test } from "nsh/test";
import {
  appearanceProfile,
  baseShell,
  CITY_SZ,
  makeActivity,
  makePlace,
  makeViewer,
  OFF_CAMPAIGN_NOW,
  openTestApp,
  SESSION_USER,
  trpcCalls,
  type Net,
} from "./test-fixtures";

const place = makePlace("loc-1");
const activity = makeActivity();
function launch(start = "/", overrides: Net = {}, width = 390) {
  const network = baseShell(
    {
      "GET */v1/activities?*": { status: 200, body: { items: [activity], next_cursor: null } },
      "GET */v1/locations?*": { status: 200, body: { items: [place], next_cursor: null } },
      "GET */v1/locations/loc-1": { status: 200, body: place },
      "GET */v1/activities/act-1": { status: 200, body: { ...activity, viewer: null } },
      "GET */v1/me": { status: 200, body: appearanceProfile() },
      "GET */v1/me/activities?*": { status: 200, body: { items: [], next_cursor: null } },
      "POST */v1/auth/sign-in/email": { status: 200, body: { user: SESSION_USER } },
      ...overrides,
    },
    { cities: [CITY_SZ, { id: "city-gz", name: "广州" }] },
  );
  return openTestApp(start, network, { now: OFF_CAMPAIGN_NOW }, { width });
}

type App = Awaited<ReturnType<typeof launch>>;
async function signIn(app: App) {
  await app.waitFor("id:login-title");
  expect(app.shows("id:bottom-nav")).toBe(false);
  await app.type("id:email", "linmo@example.com");
  await app.type("id:password", "secret123");
  await app.press("id:sign-in");
}

test("guest shell waits for the session, then offers all five tabs without reading private data", async () => {
  const app = await launch(
    "/me",
    { "GET */v1/auth/get-session": { status: 200, delay: 400, body: null } },
    320,
  );
  expect(app.shows("id:session-startup")).toBe(true);
  expect(app.shows("id:guest-login")).toBe(false);
  expect(app.shows("id:bottom-nav")).toBe(false);
  await app.waitFor("id:guest-me");
  expect(app.texts()).not.toContain("管理昵称、头像和个人简介");
  expect(app.texts()).not.toContain("浏览公开地点和活动无需登录");
  expect(app.shows("id:guest-go-discover")).toBe(false);
  expect(app.shows("id:guest-me-login-card")).toBe(true);
  expect(app.shows("id:guest-me-settings-card")).toBe(true);
  expect(app.shows("id:me-city-row")).toBe(true);
  expect(app.shows("id:me-settings-row")).toBe(true);
  expect(app.shows("id:me-about-row")).toBe(true);
  await app.press("id:me-settings-row");
  await app.waitFor("id:appearance-page");
  await app.press("id:appearance-mode-dark");
  await app.waitUntil(() => app.accessibility("id:appearance-mode-dark")?.checked === "true");
  expect(app.requests().some((r) => /\/v1\/me\b/.test(r.url))).toBe(false);
  await app.press("id:appearance-back");
  await app.waitFor("id:guest-me");
  await app.press("id:me-about-row");
  await app.waitFor("id:about-page");
  expect(app.shows("id:guest-me")).toBe(false);
  await app.press("id:about-back-home");
  await app.waitFor("id:guest-me");
  await app.press("id:me-city-row");
  await app.waitFor("id:city-dialog");
  await app.press("id:city-option-city-gz");
  await app.press("id:city-apply");
  await app.waitUntil(() => app.texts().includes("广州 ▾"));
  await app.press("id:nav-discover");
  await app.waitFor("id:discover-filters");
  expect(app.shows("id:guest-home")).toBe(false);
  expect(app.shows("id:guest-footer")).toBe(false);
  const login = app.layout("id:guest-login");
  const city = app.layout("id:city-switch");
  if (!login || !city) throw new Error("missing login or city selector");
  expect(login.height).toBe(36);
  expect(login.x).toBeLessThan(20);
  expect(city.x + city.width).toBeLessThanOrEqual(320);
  expect(city.width).toBeGreaterThan(50);
  for (const [tab, target] of [
    ["places", "location-card-loc-1"],
    ["trips", "guest-trips"],
    ["messages", "guest-messages"],
    ["me", "guest-me"],
    ["discover", "discover-summary"],
  ] as const) {
    await app.press(`id:nav-${tab}`);
    await app.waitFor(`id:${target}`);
    expect(app.accessibility(`id:nav-${tab}`)?.selected).toBe(true);
    expect(app.shows("id:guest-login")).toBe(true);
    expect(app.shows("id:city-switch")).toBe(tab === "places" || tab === "discover");
    expect(app.shows("id:login-page")).toBe(false);
    expect(app.shows("id:nav-messages-badge")).toBe(false);
  }
  expect(app.requests().some((r) => /\/v1\/(me|notices|conversations)\b/.test(r.url))).toBe(false);
});

test("guest tab swipe leaves discover and opens the trips prompt without redirecting", async () => {
  const app = await launch();
  await app.waitFor("id:activity-card-act-1");
  await app.drag("id:narrow-swipe-surface", { x: -160 });
  await app.waitFor("id:location-card-loc-1");
  await app.wait(250);
  await app.drag("id:narrow-swipe-surface", { x: -160 });
  await app.waitFor("id:guest-trips");
  expect(app.accessibility("id:nav-trips")?.selected).toBe(true);
});

test("each private guest tab keeps its destination through cancel and sign in", async () => {
  for (const [key, heading, target] of [
    ["trips", "我的行程", "trips-empty"],
    ["messages", "消息", "messages-empty"],
    ["me", "登录 GoMate", "me-account-card"],
  ] as const) {
    const app = await launch(`/${key}`);
    await app.waitFor(`id:guest-${key}`);
    expect(app.texts()).toContain(heading);
    await app.press("id:guest-login");
    await app.waitFor("id:back-to-activity");
    await app.press("id:back-to-activity");
    await app.waitFor(`id:guest-${key}`);
    await app.press("id:require-login");
    await signIn(app);
    await app.waitFor(`id:${target}`);
    expect(app.accessibility(`id:nav-${key}`)?.selected).toBe(true);
    expect(app.shows("id:guest-login")).toBe(false);
  }
});

test("logged-in me keeps the About GoMate row and returns from about", async () => {
  const app = await launch("/me");
  await app.waitFor("id:guest-me");
  await app.press("id:require-login");
  await signIn(app);
  await app.waitFor("id:me-account-card");
  await app.press("id:me-about-row");
  await app.waitFor("id:about-page");
  await app.press("id:about-back-home");
  await app.waitFor("id:me-account-card");
});

test("guest city switch and header login preserve discover filters", async () => {
  const app = await launch("/discover?city_id=city-sz&type=hiking&tag_ids=tag-1");
  await app.waitFor("id:activity-card-act-1");
  await app.press("id:city-switch");
  await app.press("id:city-option-city-gz");
  await app.press("id:city-apply");
  await app.waitFor("id:activity-card-act-1");
  await app.press("id:guest-login");
  await signIn(app);
  await app.waitFor("id:activity-card-act-1");
  const activityCalls = trpcCalls(app, "activities.list");
  const activityInput = activityCalls[activityCalls.length - 1]?.input;
  expect(activityInput?.cityId).toBe("city-gz");
  expect(activityInput?.type).toBe("hiking");
  expect(activityInput?.tagIds).toEqual(["tag-1"]);
  expect(trpcCalls(app, "locations.list").length).toBe(0);
  expect(app.texts()).toContain("广州 · 1 个活动可加入");
  expect(app.texts()).toContain("筛选：徒步 · 古建");
});

test("registration returns to places with the pending search and filters intact", async () => {
  const app = await launch("/places?city_id=city-gz&type=citywalk&open=1", {
    "POST */v1/auth/sign-up/email": { status: 200, body: { user: SESSION_USER } },
  });
  await app.waitFor("id:location-card-loc-1");
  await app.type("id:places-search", "南头");
  await app.press("id:guest-login");
  await app.waitFor("id:toggle-auth-mode");
  await app.press("id:toggle-auth-mode");
  await app.waitFor("text:注册 GoMate");
  await signIn(app);
  await app.waitFor("id:location-card-loc-1");
  expect(app.shows("id:guest-login")).toBe(false);
  const locationCalls = trpcCalls(app, "locations.list");
  const locationInput = locationCalls[locationCalls.length - 1]?.input;
  expect(locationInput?.cityId).toBe("city-gz");
  expect(locationInput?.q).toBe("南头");
  expect(locationInput?.type).toBe("citywalk");
  expect(locationInput?.hasOpen).toBe(true);
  expect(app.texts()).toContain("地点 · 城市好去处");
  expect(app.texts()).toContain("地点 loc-1");
});

test("public place and activity hide sharing, login returns without joining", async () => {
  let signedIn = false;
  const app = await launch("/places", {
    "GET */v1/activities/act-1": () => ({
      status: 200,
      body: { ...activity, viewer: signedIn ? makeViewer() : null },
    }),
    "POST */v1/auth/sign-in/email": () => {
      signedIn = true;
      return { status: 200, body: { user: SESSION_USER } };
    },
  });
  await app.waitFor("id:location-card-loc-1");
  await app.press("id:location-card-loc-1");
  await app.waitFor("id:place-name");
  expect(app.shows("id:place-share")).toBe(false);
  expect(app.shows("id:city-switch")).toBe(true);
  await app.waitFor("id:activity-card-act-1");
  await app.press("id:activity-card-act-1");
  await app.waitFor("id:login-to-join");
  expect(app.shows("id:city-switch")).toBe(false);
  expect(app.shows("id:share-activity")).toBe(false);
  expect(app.texts()).toContain("登录后加入");
  await app.press("id:login-to-join");
  await signIn(app);
  await app.waitFor("id:join");
  expect(app.shows("id:share-activity")).toBe(true);
  expect(app.requests().some((r) => r.url.endsWith("/join"))).toBe(false);
});

test("guest session overrides stale join permissions from an activity response", async () => {
  const app = await launch("/activities/act-1", {
    "GET */v1/activities/act-1": { status: 200, body: { ...activity, viewer: makeViewer() } },
  });
  await app.waitFor("id:login-to-join");
  expect(app.shows("id:join")).toBe(false);
  expect(app.shows("id:share-activity")).toBe(false);
});

test("wide guest details keep sharing and the original sign-in gate", async () => {
  const app = await launch("/activities/act-1", {}, 900);
  await app.waitFor("id:share-activity");
  expect(app.texts()).toContain("加入活动");
  await app.press("id:share-activity");
  await app.waitFor("id:share-title");
  await app.setViewport(899, 844);
  await app.waitFor("id:guest-login");
  expect(app.shows("id:share-title")).toBe(false);
  expect(app.shows("id:share-activity")).toBe(false);
  await app.setViewport(900, 844);
  await app.waitFor("id:share-activity");
  await app.press("id:nav-me");
  await app.waitFor("id:login-page");
});
