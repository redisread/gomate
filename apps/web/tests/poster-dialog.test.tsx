import "./trpc-fixture";
import { SESSION_U1 } from "./test-fixtures";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { ActivityDetail, LocationPublic } from "@gomate/app/core";
import { ACTION_COPY, POSTER_COPY } from "@gomate/app/core";

/**
 * Share poster entry points and preview dialog (task #63).
 *
 * Every test runs on the headless engine and under `nsh test --target web`:
 * headless generation fails at `convertToBlob` (`poster-error`), while in the
 * browser the same flow reaches `poster-preview`; tests branch on the state
 * that actually rendered and save dialog screenshots when ready.
 */

const ORIGIN = "https://gomate.test";
const CITY = { id: "city-sz", name: "深圳" };
const TAG = { id: "tag-1", name: "古建" };
const SHOT_DIR = ".nsh/web-screenshots";

type Net = NonNullable<NonNullable<Parameters<typeof open>[1]>["network"]>;
type App = Awaited<ReturnType<typeof open>>;

function activity(overrides: Partial<ActivityDetail> = {}): ActivityDetail {
  return {
    id: "act-1",
    title: "南头古城巷弄散步",
    description: "从南门牌坊走到中山公园，约 2 公里。",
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

function place(overrides: Partial<LocationPublic> = {}): LocationPublic {
  return {
    id: "loc-1",
    region_id: "region-sz",
    name: "南头古城",
    description: "街巷里是城墙遗迹、老屋和小店。",
    address: "深圳市南山区南头街道",
    suitable_activity_types: ["citywalk", "food_and_drink"],
    tags: [],
    images: [],
    open_activity_count: 2,
    ...overrides,
  };
}

function shell(overrides: Record<string, unknown> = {}): Net {
  return {
    "GET */v1/auth/get-session": { status: 200, body: SESSION_U1 },
    "GET */v1/cities": { status: 200, body: { items: [CITY] } },
    "GET */v1/tags": { status: 200, body: { items: [TAG] } },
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

function activityNetwork(detail: ActivityDetail): Net {
  return shell({
    [`GET */v1/activities/${detail.id}`]: { status: 200, body: detail },
  });
}

function placeNetwork(placeItem: LocationPublic): Net {
  return shell({
    [`GET */v1/locations/${placeItem.id}`]: { status: 200, body: placeItem },
    "GET */v1/activities?*": {
      status: 200,
      body: { items: [activity()], next_cursor: null },
    },
  });
}

interface LaunchOptions {
  width?: number;
  height?: number;
  posterHost?: string;
  fakeShare?: string;
}

function launch(start: string, network: Net, options: LaunchOptions = {}): Promise<App> {
  const params: Record<string, unknown> = { api_base: ORIGIN, start };
  if (options.posterHost !== undefined) params.posterHost = options.posterHost;
  if (options.fakeShare !== undefined) params.fakeShare = options.fakeShare;
  return open("./app-test-entry.tsx", {
    platform: "web",
    width: options.width ?? 390,
    height: options.height ?? 844,
    host: { params },
    network,
  });
}

async function capture(app: App, name: string): Promise<void> {
  try {
    await app.wait(250);
    await app.screenshot(`${SHOT_DIR}/${name}`);
  } catch {
    // Headless runs draw nothing and reject screenshot().
  }
}

async function settlePoster(app: App): Promise<"ready" | "error"> {
  await app.waitUntil(() => app.shows("id:poster-preview") || app.shows("id:poster-error"), {
    timeout: 20000,
  });
  return app.shows("id:poster-preview") ? "ready" : "error";
}

// ---- Activity share dialog entry -------------------------------------------

test("poster-dialog: share-poster shows for recruiting, confirmed and ongoing activities", async () => {
  for (const lifecycle of ["pending_confirmation", "confirmed", "in_progress"] as const) {
    const detail = activity({ id: `act-${lifecycle}`, lifecycle });
    const app = await launch(`/activities/${detail.id}`, activityNetwork(detail));
    await app.waitFor("id:activity-title");
    await app.press("id:share-activity");
    await app.waitFor("id:share-title");
    expect(app.shows("id:share-poster")).toBe(true);
    expect(app.texts()).toContain(POSTER_COPY.entry);
    // Existing share actions stay in place.
    expect(app.shows("id:share-copy")).toBe(true);
    expect(app.shows("id:share-cancel")).toBe(true);
    await app.press("id:share-cancel");
    await app.waitUntil(() => !app.shows("id:share-title"));
  }
});

test("poster-dialog: share-poster is hidden for ended, cancelled and unformed activities", async () => {
  for (const lifecycle of ["ended", "cancelled", "unformed"] as const) {
    const detail = activity({ id: `act-${lifecycle}`, lifecycle });
    const app = await launch(`/activities/${detail.id}`, activityNetwork(detail));
    await app.waitFor("id:activity-title");
    await app.press("id:share-activity");
    await app.waitFor("id:share-title");
    expect(app.shows("id:share-poster")).toBe(false);
    expect(app.texts()).not.toContain(POSTER_COPY.entry);
    // Other buttons remain.
    expect(app.shows("id:share-copy")).toBe(true);
    expect(app.shows("id:share-cancel")).toBe(true);
  }
});

// ---- Place share dialog ----------------------------------------------------

test("poster-dialog: place-share opens place-share-dialog with URL, copy, cancel and poster entry", async () => {
  const loc = place();
  const app = await launch("/places/loc-1", placeNetwork(loc), {
    fakeShare: "missing",
  });
  await app.waitFor("id:place-name");
  expect(app.shows("id:place-share")).toBe(true);
  expect(app.texts()).toContain(POSTER_COPY.placeShare);

  await app.press("id:place-share");
  await app.waitFor("id:place-share-dialog");
  expect(app.texts()).toContain(POSTER_COPY.placeShareTitle);
  expect(app.texts()).toContain(POSTER_COPY.placeShareBody);
  const url = app.texts().find((text) => text.startsWith("http") && text.endsWith("/places/loc-1"));
  expect(url !== undefined).toBe(true);
  expect(app.shows("id:place-share-copy")).toBe(true);
  expect(app.shows("id:place-share-poster")).toBe(true);
  expect(app.shows("id:place-share-cancel")).toBe(true);
  // Without navigator.share the system share button is hidden.
  expect(app.shows("id:place-share-system")).toBe(false);
  await capture(app, "place-share-dialog.png");

  // Copy puts the public place link on the clipboard and shows the notice.
  await app.press("id:place-share-copy");
  await app.waitFor("id:notice");
  expect(app.clipboard()).toBe(url ?? null);
  expect(app.texts()).toContain(POSTER_COPY.placeShareCopied);
  await app.waitUntil(() => !app.shows("id:place-share-dialog"));
  expect(app.shows("id:place-name")).toBe(true);

  // Cancel closes without changing anything.
  await app.press("id:place-share");
  await app.waitFor("id:place-share-dialog");
  await app.press("id:place-share-cancel");
  await app.waitUntil(() => !app.shows("id:place-share-dialog"));

  // 生成海报 closes the share dialog and opens the poster preview.
  await app.press("id:place-share");
  await app.waitFor("id:place-share-dialog");
  await app.press("id:place-share-poster");
  await app.waitFor("id:poster-dialog");
  expect(app.shows("id:place-share-dialog")).toBe(false);
  expect(app.texts()).toContain(POSTER_COPY.dialogTitle);
  const state = await settlePoster(app);
  if (state === "error") {
    expect(app.texts()).toContain(POSTER_COPY.renderFailed);
    expect(app.shows("id:poster-retry")).toBe(true);
  } else {
    expect(app.shows("id:poster-preview")).toBe(true);
    expect(app.texts()).toContain(POSTER_COPY.saveWeb);
    expect(app.texts()).toContain(POSTER_COPY.close);
    await capture(app, "poster-dialog-place.png");
  }
  expect(app.shows("id:poster-close")).toBe(true);
  await app.press("id:poster-close");
  await app.waitUntil(() => !app.shows("id:poster-dialog"));
  expect(app.shows("id:place-name")).toBe(true);
});

test("poster-dialog: place-share-system follows navigator.share and handles ok, failure and cancel", async () => {
  const loc = place();

  // navigator.share resolves → notice and dialog closes.
  const okApp = await launch("/places/loc-1", placeNetwork(loc), {
    fakeShare: "ok",
  });
  await okApp.waitFor("id:place-name");
  await okApp.press("id:place-share");
  await okApp.waitFor("id:place-share-dialog");
  expect(okApp.shows("id:place-share-system")).toBe(true);
  await okApp.press("id:place-share-system");
  await okApp.waitUntil(() => !okApp.shows("id:place-share-dialog"));
  expect(okApp.texts()).toContain(ACTION_COPY.shareShared);

  // navigator.share rejects → inline error, dialog stays.
  const failApp = await launch("/places/loc-1", placeNetwork(loc), {
    fakeShare: "fail",
  });
  await failApp.waitFor("id:place-name");
  await failApp.press("id:place-share");
  await failApp.waitFor("id:place-share-dialog");
  await failApp.press("id:place-share-system");
  await failApp.waitFor("id:place-share-error");
  expect(failApp.texts()).toContain(ACTION_COPY.shareSystemFailed);
  expect(failApp.shows("id:place-share-dialog")).toBe(true);
  await failApp.press("id:place-share-cancel");

  // User cancels (AbortError) → dialog stays open without an error.
  const abortApp = await launch("/places/loc-1", placeNetwork(loc), {
    fakeShare: "abort",
  });
  await abortApp.waitFor("id:place-name");
  await abortApp.press("id:place-share");
  await abortApp.waitFor("id:place-share-dialog");
  await abortApp.press("id:place-share-system");
  await abortApp.wait(150);
  expect(abortApp.shows("id:place-share-dialog")).toBe(true);
  expect(abortApp.shows("id:place-share-error")).toBe(false);
});

// ---- Activity poster preview dialog ----------------------------------------

test("poster-dialog: share-poster opens the preview; error offers retry, ready shows export actions", async () => {
  const detail = activity();
  const app = await launch("/activities/act-1", activityNetwork(detail));
  await app.waitFor("id:activity-title");
  await app.press("id:share-activity");
  await app.waitFor("id:share-title");
  await app.press("id:share-poster");
  await app.waitFor("id:poster-dialog");
  expect(app.shows("id:share-dialog")).toBe(false);
  expect(app.texts()).toContain(POSTER_COPY.dialogTitle);
  const state = await settlePoster(app);
  if (state === "error") {
    // Headless engine cannot encode an OffscreenCanvas PNG.
    expect(app.texts()).toContain(POSTER_COPY.renderFailed);
    expect(app.shows("id:poster-retry")).toBe(true);
    expect(app.shows("id:poster-preview")).toBe(false);
    await app.press("id:poster-retry");
    await app.waitUntil(() => app.shows("id:poster-error"), { timeout: 10000 });
    expect(app.shows("id:poster-retry")).toBe(true);
  } else {
    expect(app.shows("id:poster-preview")).toBe(true);
    expect(app.texts()).toContain(POSTER_COPY.saveWeb);
    expect(app.texts()).toContain(POSTER_COPY.close);
    // Web actions are offered according to live capabilities; save is always
    // available where a document exists.
    expect(app.shows("id:poster-save")).toBe(true);
    await capture(app, "poster-dialog-activity.png");
  }
  expect(app.shows("id:poster-close")).toBe(true);
  await app.press("id:poster-close");
  await app.waitUntil(() => !app.shows("id:poster-dialog"));
  expect(app.shows("id:activity-title")).toBe(true);
});

test("poster-dialog: forced QR failure shows the link-too-long error and retry re-runs generation", async () => {
  const longId = `act-${"x".repeat(96)}`;
  const detail = activity({ id: longId });
  const app = await launch(`/activities/${longId}`, activityNetwork(detail));
  await app.waitFor("id:activity-title");
  await app.press("id:share-activity");
  await app.waitFor("id:share-title");
  await app.press("id:share-poster");
  await app.waitFor("id:poster-dialog");
  await settlePoster(app);
  expect(app.shows("id:poster-error")).toBe(true);
  expect(app.texts()).toContain(POSTER_COPY.qrTooDense);
  expect(app.shows("id:poster-retry")).toBe(true);
  await app.press("id:poster-retry");
  await app.waitUntil(() => app.shows("id:poster-error"), { timeout: 10000 });
  expect(app.texts()).toContain(POSTER_COPY.qrTooDense);
  await app.press("id:poster-close");
  await app.waitUntil(() => !app.shows("id:poster-dialog"));
});

test("poster-dialog: Web download uses the built-in host and shows its success status", async () => {
  const detail = activity();
  const app = await launch("/activities/act-1", activityNetwork(detail));
  await app.waitFor("id:activity-title");
  await app.press("id:share-activity");
  await app.waitFor("id:share-title");
  await app.press("id:share-poster");
  await app.waitFor("id:poster-dialog");
  const state = await settlePoster(app);
  if (state === "error") {
    // Headless: generation fails before any export action exists.
    expect(app.shows("id:poster-save")).toBe(false);
    expect(app.shows("id:poster-retry")).toBe(true);
    return;
  }
  expect(app.shows("id:poster-save")).toBe(true);
  expect(app.texts()).toContain(POSTER_COPY.saveWeb);
  await app.press("id:poster-save");
  await app.waitFor("id:poster-status");
  expect(app.texts()).toContain(POSTER_COPY.downloaded);
  await capture(app, "poster-dialog-downloaded.png");
});

// ---- Capabilities-driven buttons and host messages (#64 revision) ---------

test("poster-dialog: export buttons follow the registered host's capabilities", async () => {
  const detail = activity();

  const saveOnly = await launch("/activities/act-1", activityNetwork(detail), {
    posterHost: "saveOnly",
  });
  await saveOnly.waitFor("id:activity-title");
  await saveOnly.press("id:share-activity");
  await saveOnly.waitFor("id:share-title");
  await saveOnly.press("id:share-poster");
  await saveOnly.waitFor("id:poster-dialog");
  const saveOnlyState = await settlePoster(saveOnly);
  if (saveOnlyState === "ready") {
    expect(saveOnly.shows("id:poster-save")).toBe(true);
    expect(saveOnly.shows("id:poster-share")).toBe(false);
    expect(saveOnly.shows("id:poster-copy")).toBe(false);
    expect(saveOnly.texts()).toContain(POSTER_COPY.saveWeb);
    // Host success message is shown verbatim in poster-status.
    await saveOnly.press("id:poster-save");
    await saveOnly.waitFor("id:poster-status");
    expect(saveOnly.texts()).toContain("已存到相册");
  }

  const allOk = await launch("/activities/act-1", activityNetwork(detail), {
    posterHost: "allOk",
  });
  await allOk.waitFor("id:activity-title");
  await allOk.press("id:share-activity");
  await allOk.waitFor("id:share-title");
  await allOk.press("id:share-poster");
  await allOk.waitFor("id:poster-dialog");
  const allOkState = await settlePoster(allOk);
  if (allOkState === "ready") {
    expect(allOk.shows("id:poster-save")).toBe(true);
    expect(allOk.shows("id:poster-share")).toBe(true);
    expect(allOk.shows("id:poster-copy")).toBe(true);
    // Success without a message falls back to the default copy.
    await allOk.press("id:poster-copy");
    await allOk.waitFor("id:poster-status");
    expect(allOk.texts()).toContain(POSTER_COPY.copied);
    // Success with a custom message shows that message.
    await allOk.press("id:poster-share");
    await allOk.waitUntil(() => allOk.texts().includes("已分享海报"));
  }

  const failCopy = await launch("/activities/act-1", activityNetwork(detail), {
    posterHost: "failCopy",
  });
  await failCopy.waitFor("id:activity-title");
  await failCopy.press("id:share-activity");
  await failCopy.waitFor("id:share-title");
  await failCopy.press("id:share-poster");
  await failCopy.waitFor("id:poster-dialog");
  const failState = await settlePoster(failCopy);
  if (failState === "ready") {
    expect(failCopy.shows("id:poster-save")).toBe(false);
    expect(failCopy.shows("id:poster-share")).toBe(false);
    expect(failCopy.shows("id:poster-copy")).toBe(true);
    await failCopy.press("id:poster-copy");
    await failCopy.waitFor("id:poster-status");
    expect(failCopy.texts()).toContain("剪贴板没有权限");
  }
});

test("poster-dialog: wide window keeps the preview dialog usable and screenshots it", async () => {
  const detail = activity();
  const app = await launch("/activities/act-1", activityNetwork(detail), {
    width: 1280,
    height: 900,
  });
  await app.waitFor("id:activity-title");
  await app.press("id:share-activity");
  await app.waitFor("id:share-title");
  await capture(app, "share-dialog-wide.png");
  await app.press("id:share-poster");
  await app.waitFor("id:poster-dialog");
  const state = await settlePoster(app);
  if (state === "error") {
    expect(app.texts()).toContain(POSTER_COPY.renderFailed);
    expect(app.shows("id:poster-retry")).toBe(true);
  } else {
    expect(app.shows("id:poster-preview")).toBe(true);
    expect(app.shows("id:poster-close")).toBe(true);
    // Wide layout shows the preview next to its actions inside the dialog.
    expect(app.layout("id:poster-dialog") !== null).toBe(true);
    await capture(app, "poster-dialog-wide.png");
  }
  await app.press("id:poster-close");
  await app.waitUntil(() => !app.shows("id:poster-dialog"));
});
