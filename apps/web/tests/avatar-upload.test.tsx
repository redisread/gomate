import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";

const ORIGIN = "https://gomate.test";
const CITY = { id: "city-sz", name: "深圳市" };
const TAG = { id: "tag-1", name: "古建" };
const SESSION = {
  user: { id: "u-1", email: "linmo@example.com", nickname: "林默" },
};
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR42mP4z8AARwzEcQCukw/xOF6MEQAAAABJRU5ErkJggg==";
const STORED_PATH = "/v1/media/avatars/u-1/0123456789abcdef.png";
const AVATAR_URL = `${ORIGIN}${STORED_PATH}`;

type Req = { method: string; url: string; body?: string | null; headers?: Record<string, string> };
type Net = NonNullable<NonNullable<Parameters<typeof open>[1]>["network"]>;

function tinyPng(): Uint8Array {
  const binary = atob(TINY_PNG_BASE64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function oversizedPng(): Uint8Array {
  const bytes = new Uint8Array(2 * 1024 * 1024 + 64);
  bytes.set(tinyPng(), 0);
  return bytes;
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

function shell(overrides: Record<string, unknown> = {}): Net {
  return {
    "GET */v1/auth/get-session": { status: 200, body: SESSION },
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
  };
}

async function launch(
  network: Net,
  options: { width?: number; height?: number; manualClock?: boolean } = {},
) {
  return open("./app-test-entry.tsx", {
    platform: "web",
    width: options.width ?? 390,
    height: options.height ?? 844,
    host: { params: { api_base: ORIGIN, start: "/me" } },
    network,
    ...(options.manualClock ? { clock: {} } : {}),
  });
}

function problem(status: number, code: string) {
  return {
    status,
    body: { type: `urn:gomate:problem:${code}`, title: code, status, code },
  };
}

test("edit profile picks a PNG, previews it, uploads multipart on save and shows 资料已保存", async () => {
  let current = profile();
  const uploads: Req[] = [];
  const network = shell({
    "GET */v1/me": () => ({ status: 200, body: current }),
    "POST */v1/me/avatar": (request: Req) => {
      uploads.push(request);
      current = profile({ avatar_url: AVATAR_URL });
      return { status: 200, body: current };
    },
    "PATCH */v1/me": problem(500, "internal_error"),
  });
  const app = await launch(network);
  await app.waitFor("id:me-account-card");

  // Default avatar: no reset action until the user has an avatar or picks one.
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  expect(app.shows("id:profile-avatar-editor")).toBe(true);
  expect(app.texts()).toContain("更换头像");
  expect(app.texts()).toContain("支持 JPG、PNG、WebP，最大 2MB");
  expect(app.shows("id:profile-avatar-reset")).toBe(false);
  expect(app.enabled("id:profile-edit-save")).toBe(false);

  app.onPick(() => [{ name: "me.png", type: "image/png", data: tinyPng() }]);
  await app.press("id:profile-avatar-change");
  await app.waitUntil(() => app.shows("id:profile-avatar-reset"));
  const picks = app.picks();
  expect(picks.length).toBe(1);
  expect(picks[0]?.kind).toBe("images");
  expect(picks[0]?.multiple).toBe(false);
  expect(picks[0]?.maxDimension).toBe(512);
  expect(Math.abs((picks[0]?.quality ?? 0) - 0.85)).toBeLessThan(0.001);
  expect(picks[0]?.format).toBe("compatible");
  // Picking marks the form dirty; Cancel now asks about the unsaved avatar.
  expect(app.enabled("id:profile-edit-save")).toBe(true);
  expect(uploads.length).toBe(0);

  await app.press("id:profile-edit-cancel");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("放弃修改？");
  expect(app.texts()).toContain("你更换的头像还没有保存。");
  await app.press("id:confirm-cancel");
  await app.waitUntil(() => !app.shows("id:confirm-title"));
  expect(app.shows("id:profile-edit-page")).toBe(true);

  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(uploads.length).toBe(1);
  expect(uploads[0]?.method).toBe("POST");
  expect(new URL(uploads[0]!.url).pathname).toBe("/v1/me/avatar");
  expect(app.texts()).toContain("资料已保存");

  // Reopening shows the saved custom avatar and offers 恢复默认头像.
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  expect(app.shows("id:profile-avatar-reset")).toBe(true);
  expect(app.enabled("id:profile-edit-save")).toBe(false);
});

test("restore default avatar deletes on save without PATCH and asks before discarding", async () => {
  let current = profile({ avatar_url: AVATAR_URL });
  const deletes: Req[] = [];
  const patches: Req[] = [];
  const network = shell({
    "GET */v1/me": () => ({ status: 200, body: current }),
    "DELETE */v1/me/avatar": (request: Req) => {
      deletes.push(request);
      current = profile({ avatar_url: null });
      return { status: 200, body: current };
    },
    "PATCH */v1/me": (request: Req) => {
      patches.push(request);
      return { status: 500, body: { code: "internal_error", status: 500 } };
    },
  });
  const app = await launch(network);
  await app.waitFor("id:me-account-card");
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  expect(app.shows("id:profile-avatar-reset")).toBe(true);
  expect(app.enabled("id:profile-edit-save")).toBe(false);

  await app.press("id:profile-avatar-reset");
  expect(app.shows("id:profile-avatar-reset")).toBe(false);
  expect(app.enabled("id:profile-edit-save")).toBe(true);

  await app.press("id:profile-edit-cancel");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("你更换的头像还没有保存。");
  await app.press("id:confirm-action");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && !app.shows("id:confirm-title"));
  expect(deletes.length).toBe(0);

  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  await app.press("id:profile-avatar-reset");
  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(deletes.length).toBe(1);
  expect(deletes[0]?.method).toBe("DELETE");
  expect(new URL(deletes[0]!.url).pathname).toBe("/v1/me/avatar");
  expect(patches.length).toBe(0);
});

test("invalid picks are rejected right after selection before any upload", async () => {
  let uploads = 0;
  const network = shell({
    "GET */v1/me": { status: 200, body: profile() },
    "POST */v1/me/avatar": () => {
      uploads += 1;
      return { status: 200, body: profile({ avatar_url: AVATAR_URL }) };
    },
  });
  const app = await launch(network);
  await app.waitFor("id:me-account-card");
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");

  // GIF is never accepted.
  app.onPick(() => [
    { name: "anim.gif", type: "image/gif", data: new TextEncoder().encode("GIF89a......") },
  ]);
  await app.press("id:profile-avatar-change");
  await app.waitFor("id:profile-error");
  expect(app.texts()).toContain("暂不支持 GIF 等格式，请选择 JPG、PNG 或 WebP 格式的图片");
  expect(app.shows("id:profile-avatar-reset")).toBe(false);
  expect(app.enabled("id:profile-edit-save")).toBe(false);

  // An image the client cannot decode (e.g. HEIC on a browser unable to read it).
  app.onPick(() => [
    { name: "photo.heic", type: "image/heic", data: new Uint8Array([0, 0, 0, 24, 102, 116]) },
  ]);
  await app.press("id:profile-avatar-change");
  await app.waitUntil(() =>
    app.texts().includes("无法读取这张图片，请选择 JPG、PNG 或 WebP 格式的图片"),
  );
  expect(app.shows("id:profile-avatar-reset")).toBe(false);
  expect(app.enabled("id:profile-edit-save")).toBe(false);

  // A file that claims JPEG but has no image bytes.
  app.onPick(() => [
    { name: "broken.jpg", type: "image/jpeg", data: new TextEncoder().encode("not an image") },
  ]);
  await app.press("id:profile-avatar-change");
  await app.waitUntil(() =>
    app.texts().includes("无法读取这张图片，请选择 JPG、PNG 或 WebP 格式的图片"),
  );

  // Still over 2MB after preparation.
  app.onPick(() => [{ name: "huge.png", type: "image/png", data: oversizedPng() }]);
  await app.press("id:profile-avatar-change");
  await app.waitUntil(() => app.texts().includes("图片处理后仍超过 2MB，请换一张更小的图片"));
  expect(app.shows("id:profile-avatar-reset")).toBe(false);
  expect(app.enabled("id:profile-edit-save")).toBe(false);

  // Cancelling the picker changes nothing and keeps the page clear.
  app.onPick(() => null);
  await app.press("id:profile-avatar-change");
  await app.waitUntil(() => app.picks().length === 5);
  expect(app.shows("id:profile-avatar-reset")).toBe(false);
  expect(app.enabled("id:profile-edit-save")).toBe(false);
  expect(uploads).toBe(0);

  // A valid pick clears the error and enables Save.
  app.onPick(() => [{ name: "ok.png", type: "image/png", data: tinyPng() }]);
  await app.press("id:profile-avatar-change");
  await app.waitUntil(() => app.shows("id:profile-avatar-reset"));
  expect(app.shows("id:profile-error")).toBe(false);
  expect(app.enabled("id:profile-edit-save")).toBe(true);
  expect(uploads).toBe(0);
});

test("avatar succeeds but PATCH fails: avatar stays, retry sends only PATCH", async () => {
  let current = profile();
  const order: string[] = [];
  const patchBodies: unknown[] = [];
  let patchAttempts = 0;
  const network = shell({
    "GET */v1/me": () => ({ status: 200, body: current }),
    "POST */v1/me/avatar": () => {
      order.push("avatar");
      current = profile({ avatar_url: AVATAR_URL });
      return { status: 200, body: current };
    },
    "PATCH */v1/me": (request: Req) => {
      order.push("patch");
      patchAttempts += 1;
      patchBodies.push(JSON.parse(request.body ?? "{}"));
      if (patchAttempts === 1) return problem(500, "internal_error");
      const body = JSON.parse(request.body ?? "{}") as { nickname?: string; bio?: string | null };
      current = profile({
        nickname: body.nickname ?? current.nickname,
        bio: typeof body.bio === "string" ? body.bio : null,
        avatar_url: AVATAR_URL,
      });
      return { status: 200, body: current };
    },
  });
  const app = await launch(network);
  await app.waitFor("id:me-account-card");
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  app.onPick(() => [{ name: "me.png", type: "image/png", data: tinyPng() }]);
  await app.press("id:profile-avatar-change");
  await app.waitUntil(() => app.shows("id:profile-avatar-reset"));
  await app.clear("id:profile-nickname");
  await app.type("id:profile-nickname", "林默二号");

  await app.press("id:profile-edit-save");
  await app.waitFor("id:profile-error");
  expect(order).toEqual(["avatar", "patch"]);
  expect(app.texts()).toContain("服务器刚刚开了个小差，稍后再试试吧");
  // Still editing: the saved avatar no longer counts as unsaved, the nickname does.
  expect(app.shows("id:profile-edit-page")).toBe(true);
  expect(app.value("id:profile-nickname")).toBe("林默二号");
  expect(app.enabled("id:profile-edit-save")).toBe(true);

  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(order).toEqual(["avatar", "patch", "patch"]);
  expect(patchBodies).toEqual([
    { nickname: "林默二号", bio: null },
    { nickname: "林默二号", bio: null },
  ]);
  expect(app.texts()).toContain("资料已保存");
});

test("avatar upload failures stay in the edit page, keep the preview, and map 413/400", async () => {
  let mode: "too_large" | "invalid" = "too_large";
  const network = shell({
    "GET */v1/me": { status: 200, body: profile() },
    "POST */v1/me/avatar": () =>
      problem(413, mode === "too_large" ? "payload_too_large" : "validation_failed"),
  });
  const app = await launch(network);
  await app.waitFor("id:me-account-card");
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  app.onPick(() => [{ name: "me.png", type: "image/png", data: tinyPng() }]);
  await app.press("id:profile-avatar-change");
  await app.waitUntil(() => app.shows("id:profile-avatar-reset"));

  await app.press("id:profile-edit-save");
  await app.waitFor("id:profile-error");
  expect(app.texts()).toContain("图片处理后仍超过 2MB，请换一张更小的图片");
  expect(app.shows("id:profile-edit-page")).toBe(true);
  // The pending preview is still unsaved and can be retried or discarded.
  expect(app.shows("id:profile-avatar-reset")).toBe(true);
  expect(app.enabled("id:profile-edit-save")).toBe(true);

  mode = "invalid";
  await app.press("id:profile-edit-save");
  await app.waitUntil(() =>
    app.texts().includes("无法读取这张图片，请选择 JPG、PNG 或 WebP 格式的图片"),
  );
  expect(app.shows("id:profile-edit-page")).toBe(true);
});

test("random avatar previews and rerolls locally, then saves the generated seed without uploading", async () => {
  let current = profile();
  const generated: Req[] = [];
  const uploads: Req[] = [];
  const deletes: Req[] = [];
  const network = shell({
    "GET */v1/me": () => ({ status: 200, body: current }),
    "POST */v1/me/avatar/generated": (request: Req) => {
      generated.push(request);
      const body = JSON.parse(request.body ?? "{}") as { seed: string };
      current = profile({ avatar_url: `${ORIGIN}/v1/avatars/${body.seed}.svg` });
      return { status: 200, body: current };
    },
    "POST */v1/me/avatar": (request: Req) => {
      uploads.push(request);
      return { status: 500, body: { code: "internal_error", status: 500 } };
    },
    "DELETE */v1/me/avatar": (request: Req) => {
      deletes.push(request);
      current = profile({ avatar_url: null });
      return { status: 200, body: current };
    },
  });
  const app = await launch(network);
  await app.waitFor("id:me-account-card");
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");

  // Default avatar: no reset action; random generation is offered.
  expect(app.shows("id:profile-avatar-random")).toBe(true);
  expect(app.texts()).toContain("随机生成头像");
  expect(app.texts()).not.toContain("换一个");
  expect(app.shows("id:profile-avatar-reset")).toBe(false);
  expect(app.enabled("id:profile-edit-save")).toBe(false);

  // Generating and rerolling are client-local drafts: no API request yet.
  await app.press("id:profile-avatar-random");
  await app.waitUntil(() => app.texts().includes("换一个"));
  expect(app.shows("id:profile-avatar-reset")).toBe(true);
  expect(app.enabled("id:profile-edit-save")).toBe(true);
  expect(generated.length).toBe(0);
  expect(uploads.length).toBe(0);

  await app.press("id:profile-avatar-random");
  await app.waitUntil(() => app.enabled("id:profile-edit-save"));
  expect(app.texts()).toContain("换一个");
  expect(generated.length).toBe(0);
  // Unsaved random avatar triggers the discard prompt, like a picked photo.
  await app.press("id:profile-edit-cancel");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("你更换的头像还没有保存。");
  await app.press("id:confirm-cancel");
  await app.waitUntil(() => !app.shows("id:confirm-title"));

  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(generated.length).toBe(1);
  expect(generated[0]?.method).toBe("POST");
  expect(new URL(generated[0]!.url).pathname).toBe("/v1/me/avatar/generated");
  expect(generated[0]?.headers?.["content-type"]).toContain("application/json");
  const seed = (JSON.parse(generated[0]!.body ?? "{}") as { seed: string }).seed;
  expect(seed).toMatch(/^[a-z0-9]{32}$/);
  expect(uploads.length).toBe(0);
  expect(deletes.length).toBe(0);
  expect(app.texts()).toContain("资料已保存");

  // Reopening shows the saved generated avatar as non-default: the reset
  // action stays available, while the random button is back to 随机生成头像.
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  expect(app.texts()).toContain("随机生成头像");
  expect(app.texts()).not.toContain("换一个");
  expect(app.shows("id:profile-avatar-reset")).toBe(true);
  expect(app.enabled("id:profile-edit-save")).toBe(false);

  // A new random draft then 恢复默认头像 falls back to the default avatar and
  // saves with DELETE (the saved random avatar is non-default).
  await app.press("id:profile-avatar-random");
  await app.waitUntil(() => app.texts().includes("换一个"));
  await app.press("id:profile-avatar-reset");
  await app.waitUntil(() => !app.shows("id:profile-avatar-reset"));
  expect(app.texts()).toContain("随机生成头像");
  expect(app.enabled("id:profile-edit-save")).toBe(true);
  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(deletes.length).toBe(1);
  expect(new URL(deletes[0]!.url).pathname).toBe("/v1/me/avatar");
  expect(generated.length).toBe(1);
});

test("random draft over a default saved avatar never sends DELETE when reset or discarded", async () => {
  let current = profile();
  const generated: Req[] = [];
  const deletes: Req[] = [];
  const network = shell({
    "GET */v1/me": () => ({ status: 200, body: current }),
    "POST */v1/me/avatar/generated": (request: Req) => {
      generated.push(request);
      const body = JSON.parse(request.body ?? "{}") as { seed: string };
      current = profile({ avatar_url: `${ORIGIN}/v1/avatars/${body.seed}.svg` });
      return { status: 200, body: current };
    },
    "DELETE */v1/me/avatar": (request: Req) => {
      deletes.push(request);
      return { status: 200, body: profile() };
    },
  });
  const app = await launch(network);
  await app.waitFor("id:me-account-card");
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");

  // Draft a random avatar, then return to the (already default) avatar: the
  // form is clean again and Cancel closes without a prompt or DELETE.
  await app.press("id:profile-avatar-random");
  await app.waitUntil(() => app.texts().includes("换一个"));
  await app.press("id:profile-avatar-reset");
  await app.waitUntil(() => !app.shows("id:profile-avatar-reset"));
  expect(app.enabled("id:profile-edit-save")).toBe(false);
  await app.press("id:profile-edit-cancel");
  await app.waitUntil(() => !app.shows("id:profile-edit-page"));
  expect(app.shows("id:confirm-title")).toBe(false);
  expect(generated.length).toBe(0);
  expect(deletes.length).toBe(0);

  // Reset then draft again: the draft replaces the pending removal; saving
  // sends only the generated seed, never DELETE.
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  await app.press("id:profile-avatar-random");
  await app.waitUntil(() => app.texts().includes("换一个"));
  await app.press("id:profile-avatar-reset");
  await app.waitUntil(() => !app.shows("id:profile-avatar-reset"));
  await app.press("id:profile-avatar-random");
  await app.waitUntil(() => app.texts().includes("换一个"));
  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(generated.length).toBe(1);
  expect(deletes.length).toBe(0);
});

test("photo and random drafts replace each other and photo wins when both were touched", async () => {
  let current = profile();
  const generated: Req[] = [];
  const uploads: Req[] = [];
  const network = shell({
    "GET */v1/me": () => ({ status: 200, body: current }),
    "POST */v1/me/avatar/generated": (request: Req) => {
      generated.push(request);
      const body = JSON.parse(request.body ?? "{}") as { seed: string };
      current = profile({ avatar_url: `${ORIGIN}/v1/avatars/${body.seed}.svg` });
      return { status: 200, body: current };
    },
    "POST */v1/me/avatar": (request: Req) => {
      uploads.push(request);
      current = profile({ avatar_url: AVATAR_URL });
      return { status: 200, body: current };
    },
  });
  const app = await launch(network);
  await app.waitFor("id:me-account-card");
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");

  // Random draft, then a picked photo replaces it (button label returns to 随机生成头像).
  await app.press("id:profile-avatar-random");
  await app.waitUntil(() => app.texts().includes("换一个"));
  app.onPick(() => [{ name: "me.png", type: "image/png", data: tinyPng() }]);
  await app.press("id:profile-avatar-change");
  await app.waitUntil(() => app.texts().includes("随机生成头像"));
  expect(app.texts()).not.toContain("换一个");
  expect(app.shows("id:profile-avatar-reset")).toBe(true);
  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(uploads.length).toBe(1);
  expect(generated.length).toBe(0);

  // Photo draft, then 换一个 replaces it: saving sends only the seed.
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  app.onPick(() => [{ name: "me.png", type: "image/png", data: tinyPng() }]);
  await app.press("id:profile-avatar-change");
  await app.waitUntil(() => app.shows("id:profile-avatar-reset"));
  await app.press("id:profile-avatar-random");
  await app.waitUntil(() => app.texts().includes("换一个"));
  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(generated.length).toBe(1);
  expect(uploads.length).toBe(1);
});

test("generated avatar 429 keeps the draft in the edit page and can be retried", async () => {
  let current = profile();
  let attempts = 0;
  const network = shell({
    "GET */v1/me": () => ({ status: 200, body: current }),
    "POST */v1/me/avatar/generated": (request: Req) => {
      attempts += 1;
      if (attempts === 1) return problem(429, "rate_limited");
      const body = JSON.parse(request.body ?? "{}") as { seed: string };
      current = profile({ avatar_url: `${ORIGIN}/v1/avatars/${body.seed}.svg` });
      return { status: 200, body: current };
    },
  });
  const app = await launch(network);
  await app.waitFor("id:me-account-card");
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-page");
  await app.press("id:profile-avatar-random");
  await app.waitUntil(() => app.texts().includes("换一个"));
  await app.press("id:profile-edit-save");
  await app.waitFor("id:profile-error");
  expect(app.texts()).toContain("点得太快啦，歇几秒再试试");
  expect(app.shows("id:profile-edit-page")).toBe(true);
  // The draft survives the failed save and stays retryable.
  expect(app.texts()).toContain("换一个");
  expect(app.shows("id:profile-avatar-reset")).toBe(true);
  expect(app.enabled("id:profile-edit-save")).toBe(true);

  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-page") && app.shows("id:profile-notice"));
  expect(attempts).toBe(2);
  expect(app.texts()).toContain("资料已保存");
});

test("wide edit dialog edits the avatar and the discard copy covers avatar + text changes", async () => {
  let current = profile();
  const uploads: Req[] = [];
  const network = shell({
    "GET */v1/me": () => ({ status: 200, body: current }),
    "POST */v1/me/avatar": (request: Req) => {
      uploads.push(request);
      current = profile({ avatar_url: AVATAR_URL });
      return { status: 200, body: current };
    },
    "PATCH */v1/me": (request: Req) => {
      const body = JSON.parse(request.body ?? "{}") as { nickname?: string; bio?: string | null };
      current = profile({
        nickname: body.nickname ?? current.nickname,
        bio: typeof body.bio === "string" ? body.bio : null,
        avatar_url: AVATAR_URL,
      });
      return { status: 200, body: current };
    },
  });
  const app = await launch(network, { width: 1280, height: 900 });
  await app.waitFor("id:me-account-card");
  await app.press("id:me-edit-profile");
  await app.waitFor("id:profile-edit-dialog");
  expect(app.shows("id:profile-avatar-change")).toBe(true);
  app.onPick(() => [{ name: "me.png", type: "image/png", data: tinyPng() }]);
  await app.press("id:profile-avatar-change");
  await app.waitUntil(() => app.shows("id:profile-avatar-reset"));
  await app.clear("id:profile-bio");
  await app.type("id:profile-bio", "新简介");
  await app.press("id:profile-edit-close");
  await app.waitFor("id:confirm-title");
  expect(app.texts()).toContain("你修改的昵称、简介和头像还没有保存。");
  await app.press("id:confirm-cancel");
  await app.waitUntil(() => !app.shows("id:confirm-title"));
  await app.press("id:profile-edit-save");
  await app.waitUntil(() => !app.shows("id:profile-edit-dialog") && app.shows("id:profile-notice"));
  expect(uploads.length).toBe(1);
  expect(app.texts()).toContain("资料已保存");
});

for (const scenario of [
  {
    name: "random",
    avatarUrl: `${ORIGIN}/v1/avatars/${"c".repeat(32)}.svg`,
  },
  {
    name: "photo",
    avatarUrl: AVATAR_URL,
  },
] as const) {
  test(`restoring a saved ${scenario.name} avatar works when session.image is stale (reopened Web)`, async () => {
    let current = profile({ avatar_url: scenario.avatarUrl });
    const deletes: Req[] = [];
    const network = shell({
      "GET */v1/auth/get-session": {
        status: 200,
        body: { user: { ...SESSION.user, image: scenario.avatarUrl } },
      },
      "GET */v1/me": () => ({ status: 200, body: current }),
      "DELETE */v1/me/avatar": (request: Req) => {
        deletes.push(request);
        current = profile();
        return { status: 200, body: current };
      },
    });
    const app = await launch(network, { width: 1280, height: 900 });
    await app.waitFor("id:me-account-card");
    expect(app.shows("id:account-profile")).toBe(true);
    await app.press("id:me-edit-profile");
    await app.waitFor("id:profile-edit-dialog");
    expect(app.shows("id:profile-avatar-reset")).toBe(true);

    await app.press("id:profile-avatar-reset");
    await app.press("id:profile-edit-save");
    await app.waitUntil(
      () => !app.shows("id:profile-edit-dialog") && app.shows("id:profile-notice"),
    );
    expect(deletes.length).toBe(1);
    expect(new URL(deletes[0]!.url).pathname).toBe("/v1/me/avatar");
    expect(app.shows("id:me-account-card")).toBe(true);
    expect(app.shows("id:account-profile")).toBe(true);

    await app.press("id:me-edit-profile");
    await app.waitFor("id:profile-edit-dialog");
    expect(app.shows("id:profile-avatar-reset")).toBe(false);
  });
}
