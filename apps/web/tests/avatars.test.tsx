import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import type { Conversation } from "@gomate/app/core";

const ORIGIN = "https://gomate.test";
const CITY = { id: "city-sz", name: "深圳市" };
const TAG_1 = { id: "tag-1", name: "古建" };
// Better Auth's default user ids: 32 random [A-Za-z0-9] characters.
const USER_ID = "AbCdEfGhIjKlMnOpQrStUvWxYz012345";
const PEER_ID = "ZzYyXxWwVvUuTtSsRrQqPpOoNnMm0011";
const AVATAR_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#f00"/></svg>';
const AVATAR_RESPONSE = {
  status: 200,
  headers: { "content-type": "image/svg+xml" },
  body: AVATAR_SVG,
};

type Net = NonNullable<NonNullable<Parameters<typeof open>[1]>["network"]>;
type App = Awaited<ReturnType<typeof launch>>;

interface TreeNode {
  type?: string | null;
  children?: TreeNode[] | null;
}

const SESSION = { user: { id: USER_ID, email: "linmo@example.com", nickname: "林默" } };

function directConversation(
  peer: Conversation["peer"],
  overrides: Partial<Conversation> = {},
): Conversation {
  return {
    id: "conv-dm",
    kind: "direct",
    activity_id: null,
    activity: null,
    peer,
    announcement: null,
    membership: null,
    last_read_message_id: "m-1",
    first_unread_message_id: null,
    unread_count: 0,
    last_message: null,
    can_send: true,
    can_change_announcement: false,
    read_only: false,
    blocked_by_me: false,
    blocked_me: false,
    created_at: "2026-12-19T09:00:00.000Z",
    updated_at: "2026-12-19T09:00:00.000Z",
    ...overrides,
  };
}

function profile(overrides: Record<string, unknown> = {}) {
  return {
    user_id: USER_ID,
    name: "linmo",
    nickname: "林默",
    email: "linmo@example.com",
    email_verified: true,
    avatar_url: null,
    bio: null,
    gender: null,
    role: "user",
    status: "active",
    created_at: "2026-12-19T08:00:00.000Z",
    ...overrides,
  };
}

function shell(overrides: Record<string, unknown> = {}) {
  return {
    "GET */v1/auth/get-session": { status: 200, body: SESSION },
    "GET */v1/me/unread": {
      status: 200,
      body: { total: 0, direct: 0, activity_group: 0, notices: 0 },
    },
    "GET */v1/cities": { status: 200, body: { items: [CITY] } },
    "GET */v1/tags": { status: 200, body: { items: [TAG_1] } },
    "GET */v1/conversations?*": { status: 200, body: { items: [], next_cursor: null } },
    "GET */v1/notices?*": { status: 200, body: { items: [], next_cursor: null, unread_count: 0 } },
    "GET */v1/avatars/*": AVATAR_RESPONSE,
    ...overrides,
  };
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

async function launchAvatar(params: Record<string, unknown>, network: Net = shell()) {
  return open("./component-test-entry.tsx", {
    platform: "web",
    width: 390,
    height: 844,
    host: { params: { api_base: ORIGIN, component: "avatar", ...params } },
    network,
  });
}

function imageCount(app: App): number {
  let count = 0;
  const walk = (nodes: TreeNode[]) => {
    for (const node of nodes) {
      if (node.type === "image") count += 1;
      if (Array.isArray(node.children)) walk(node.children);
    }
  };
  walk(app.layoutTree() as unknown as TreeNode[]);
  return count;
}

test("avatar_url null: the avatar renders the generated image with the initial fallback", async () => {
  const peer = { user_id: PEER_ID, nickname: "小满", avatar_url: null };
  const network = shell({
    "GET */v1/conversations?*": {
      status: 200,
      body: { items: [directConversation(peer)], next_cursor: null },
    },
  });
  const app = await launch("/messages", network);
  await app.waitFor("id:conversation-conv-dm");
  // NSH headless never finishes image loads, so the image slot stays and the
  // initial fallback remains on screen; the URL it requests is asserted below.
  expect(imageCount(app)).toBe(1);
  expect(app.texts()).toContain("小");
  expect(app.texts()).toContain("与小满的私聊");
});

test("explicit avatar_url keeps the image slot and the initial fallback", async () => {
  const peer = {
    user_id: PEER_ID,
    nickname: "小满",
    avatar_url: "https://cdn.example.com/avatars/xiaoman.svg",
  };
  const network = shell({
    "GET */v1/conversations?*": {
      status: 200,
      body: { items: [directConversation(peer)], next_cursor: null },
    },
    "GET https://cdn.example.com/avatars/xiaoman.svg": AVATAR_RESPONSE,
  });
  const app = await launch("/messages", network);
  await app.waitFor("id:conversation-conv-dm");
  expect(imageCount(app)).toBe(1);
  expect(app.texts()).toContain("小");
});

test("failed avatar image keeps the initial fallback", async () => {
  const peer = { user_id: PEER_ID, nickname: "小满", avatar_url: null };
  const network = shell({
    "GET */v1/conversations?*": {
      status: 200,
      body: { items: [directConversation(peer)], next_cursor: null },
    },
  });
  const app = await launch("/messages", network);
  await app.waitFor("id:conversation-conv-dm");
  await app.failImages(`${ORIGIN}/v1/avatars/${PEER_ID}.svg`);
  expect(app.texts()).toContain("小");
});

test("peer without user id shows the initial fallback and renders no image", async () => {
  const network = shell({
    "GET */v1/conversations?*": {
      status: 200,
      body: { items: [directConversation(null)], next_cursor: null },
    },
  });
  const app = await launch("/messages", network);
  await app.waitFor("id:conversation-conv-dm");
  expect(imageCount(app)).toBe(0);
  expect(app.texts()).toContain("对");
});

test("self avatar (me page and wide sidebar) uses the generated image with the initial fallback", async () => {
  const network = shell({
    "GET */v1/me": { status: 200, body: profile() },
  });
  const app = await launch("/me", network, 1280);
  await app.waitFor("id:me-account-card");
  // Me card + wide sidebar account.
  expect(imageCount(app)).toBe(2);
  expect(app.texts()).toContain("林");
  expect(app.texts()).toContain("林默");
});

test("self avatar falls back to the initial without an image on narrow me page when no session id", async () => {
  const network = shell({
    "GET */v1/auth/get-session": {
      status: 200,
      body: { user: { email: "linmo@example.com", nickname: "林默" } },
    },
    "GET */v1/me": { status: 200, body: profile({ user_id: null }) },
  });
  const app = await launch("/me", network, 390);
  await app.waitFor("id:me-account-card");
  expect(imageCount(app)).toBe(0);
  expect(app.texts()).toContain("林");
});

test("UserAvatar requests /v1/avatars/<32-char user id>.svg for the generated default", async () => {
  const app = await launchAvatar({ user_id: PEER_ID });
  await app.waitFor("id:avatar-status");
  expect(app.texts()).toContain("小");
  expect(app.texts()).toContain("loading");

  // NSH headless never completes image loads, but `failImages` fails only an
  // image whose src equals the URL whole, so the status turning to "error"
  // proves the component requested exactly this generated route.
  await app.failImages(`${ORIGIN}/v1/avatars/NOT_THE_USER_ID.svg`);
  expect(app.texts()).toContain("loading");
  await app.failImages(`${ORIGIN}/v1/avatars/${PEER_ID}.svg`);
  expect(app.texts()).toContain("error");
  expect(app.texts()).toContain("小");
});

test("UserAvatar requests an explicit avatar_url instead of the generated route", async () => {
  const custom = "https://cdn.example.com/avatars/xiaoman.svg";
  const app = await launchAvatar({ user_id: PEER_ID, avatar_url: custom });
  await app.waitFor("id:avatar-status");
  expect(app.texts()).toContain("loading");

  await app.failImages(`${ORIGIN}/v1/avatars/${PEER_ID}.svg`);
  expect(app.texts()).toContain("loading");
  await app.failImages(custom);
  expect(app.texts()).toContain("error");
  expect(app.texts()).toContain("小");
});

test("UserAvatar without user id or avatar_url stays on the initial fallback", async () => {
  const app = await launchAvatar({});
  await app.waitFor("id:avatar-status");
  expect(imageCount(app)).toBe(0);
  expect(app.texts()).toContain("小");
  expect(app.texts()).toContain("idle");
});

test("a loaded profile's default avatar wins over a stale session random/photo image", async () => {
  const staleRandom = `${ORIGIN}/v1/avatars/${"r".repeat(32)}.svg`;
  const stalePhoto = `${ORIGIN}/v1/media/avatars/${USER_ID}/0123456789abcdef.png`;
  const defaultUrl = `${ORIGIN}/v1/avatars/${USER_ID}.svg`;
  for (const stale of [staleRandom, stalePhoto]) {
    const app = await launchAvatar({
      account_profile: true,
      profile_loaded: true,
      avatar_url: null,
      session_image: stale,
      user_id: USER_ID,
    });
    await app.waitFor("id:avatar-status");
    expect(app.texts()).toContain("loading");
    // The stale URL is not the avatar any more: failing it changes nothing.
    await app.failImages(stale);
    expect(app.texts()).toContain("loading");
    // The generated default URL is the requested image.
    await app.failImages(defaultUrl);
    expect(app.texts()).toContain("error");
    expect(app.texts()).toContain("小");
  }
});

test("a loaded profile's saved random/photo avatar wins over a stale session image", async () => {
  const savedRandom = `${ORIGIN}/v1/avatars/${"s".repeat(32)}.svg`;
  const savedPhoto = `${ORIGIN}/v1/media/avatars/${USER_ID}/saved.png`;
  const staleOther = `${ORIGIN}/v1/avatars/${"o".repeat(32)}.svg`;
  const defaultUrl = `${ORIGIN}/v1/avatars/${USER_ID}.svg`;
  for (const saved of [savedRandom, savedPhoto]) {
    const app = await launchAvatar({
      account_profile: true,
      profile_loaded: true,
      avatar_url: saved,
      session_image: staleOther,
      user_id: USER_ID,
    });
    await app.waitFor("id:avatar-status");
    await app.failImages(defaultUrl);
    expect(app.texts()).toContain("loading");
    await app.failImages(saved);
    expect(app.texts()).toContain("error");
  }
});

test("before the profile loads the session image is the avatar fallback", async () => {
  const sessionPhoto = `${ORIGIN}/v1/media/avatars/${USER_ID}/0123456789abcdef.png`;
  const defaultUrl = `${ORIGIN}/v1/avatars/${USER_ID}.svg`;
  const app = await launchAvatar({
    account_profile: true,
    profile_loaded: false,
    avatar_url: null,
    session_image: sessionPhoto,
    user_id: USER_ID,
  });
  await app.waitFor("id:avatar-status");
  await app.failImages(defaultUrl);
  expect(app.texts()).toContain("loading");
  await app.failImages(sessionPhoto);
  expect(app.texts()).toContain("error");
});
