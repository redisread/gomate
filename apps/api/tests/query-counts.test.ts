/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import { verifyCookieSession } from "../src/auth";
import type { Env } from "../src/env";
import { ApiError } from "../src/http/problem";
import {
  confirmActivity,
  getActivityDetail,
  joinActivity,
  listActivityMembers,
  listMyActivities,
  listPublicActivities,
  publishActivity,
} from "../src/modules/activities";
import { getUnread } from "../src/modules/identity";
import { listConversations, sendMessage } from "../src/modules/messaging";
import { listNotices } from "../src/modules/notices";
import {
  cookieHeader,
  createBearerUser,
  seedCatalog,
  signUpWeb,
  testEnv,
  webTrpcGet,
} from "./helpers";

const rawEnv = testEnv as unknown as Env;

interface QueryCounter {
  env: Env;
  /** Awaited D1 calls: one per batch() or one per first()/all()/run()/raw(). */
  roundTrips: number;
  /** Statements sent inside those calls (batch entries count individually). */
  statements: number;
  reset: () => void;
}

/**
 * Wraps `env.DB` to count awaited D1 round trips. Statement wrappers are
 * unwrapped before reaching the real D1 batch so workerd sees real prepared
 * statements.
 */
function withQueryCounter(): QueryCounter {
  const database = rawEnv.DB;
  const state = { roundTrips: 0, statements: 0 };
  const originals = new WeakMap<object, D1PreparedStatement>();

  const wrapStatement = (statement: D1PreparedStatement): D1PreparedStatement => {
    const wrapper = {
      bind: (...values: unknown[]) => wrapStatement(statement.bind(...values)),
      first: (...args: unknown[]) => {
        state.roundTrips += 1;
        state.statements += 1;
        return (statement.first as (...a: unknown[]) => Promise<unknown>)(...args);
      },
      all: () => {
        state.roundTrips += 1;
        state.statements += 1;
        return statement.all();
      },
      run: () => {
        state.roundTrips += 1;
        state.statements += 1;
        return statement.run();
      },
      raw: (...args: unknown[]) => {
        state.roundTrips += 1;
        state.statements += 1;
        return (statement.raw as (...a: unknown[]) => Promise<unknown>)(...args);
      },
    } as unknown as D1PreparedStatement;
    originals.set(wrapper, statement);
    return wrapper;
  };

  const db = {
    prepare: (query: string) => wrapStatement(database.prepare(query)),
    batch: (statements: D1PreparedStatement[]) => {
      state.roundTrips += 1;
      state.statements += statements.length;
      return database.batch(statements.map((item) => originals.get(item) ?? item));
    },
  } as unknown as D1Database;

  const env = new Proxy(rawEnv, {
    get(target, prop) {
      if (prop === "DB") return db;
      return Reflect.get(target, prop, target);
    },
  });

  return {
    env,
    get roundTrips() {
      return state.roundTrips;
    },
    get statements() {
      return state.statements;
    },
    reset() {
      state.roundTrips = 0;
      state.statements = 0;
    },
  };
}

async function expectApiError(promise: Promise<unknown>, code: string): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe(code);
    return error as ApiError;
  }
  throw new Error(`expected ApiError ${code}`);
}

async function publishFixture(
  hostUserId: string,
  catalog: { locationId: string; tagId: string },
  overrides: Record<string, unknown> = {},
) {
  const startsAt = Date.now() + 24 * 3600_000;
  return publishActivity(rawEnv, hostUserId, {
    request_key: crypto.randomUUID(),
    title: "周末老城漫步",
    description: "逛逛古城",
    primary_location_id: catalog.locationId,
    type: "citywalk",
    tag_ids: [catalog.tagId],
    starts_at: new Date(startsAt).toISOString(),
    ends_at: new Date(startsAt + 2 * 3600_000).toISOString(),
    capacity: 4,
    is_multi_stop: false,
    ...overrides,
  });
}

describe("D1 round-trip budgets", () => {
  it("getActivityDetail loads the whole detail in one round trip", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("detail-host@example.com", "发起人");
    const published = await publishFixture(host.userId, catalog);
    const counter = withQueryCounter();

    const detail = await getActivityDetail(counter.env, published.detail.id, host.userId);
    expect(counter.roundTrips).toBeLessThanOrEqual(1);
    expect(counter.roundTrips).toBe(1);
    expect(detail.viewer).toMatchObject({
      role: "host",
      joined: true,
      can_edit: true,
      can_confirm: true,
      can_view_members: true,
    });
    expect(detail.viewer?.conversation_id).toBeTruthy();
    expect(detail.going_count).toBe(1);
    expect(detail.spots_left).toBe(3);
    expect(detail.tags.map((tag) => tag.name)).toEqual(["看日落"]);
    expect(detail.primary_location.id).toBe(catalog.locationId);
    expect(detail.lifecycle).toBe("pending_confirmation");

    counter.reset();
    const anonymous = await getActivityDetail(counter.env, published.detail.id, null);
    expect(counter.roundTrips).toBe(1);
    expect(anonymous.viewer).toBeNull();
    expect(anonymous.going_count).toBe(1);
    expect(anonymous.tags.map((tag) => tag.name)).toEqual(["看日落"]);

    counter.reset();
    await expectApiError(getActivityDetail(counter.env, "missing-activity", null), "not_found");
    expect(counter.roundTrips).toBeLessThanOrEqual(1);
  });

  it("listPublicActivities uses at most two round trips and keeps its error codes", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("list-host@example.com", "发起人");
    const first = await publishFixture(host.userId, catalog);
    const second = await publishFixture(host.userId, catalog, { title: "第二场活动" });
    const counter = withQueryCounter();

    const page1 = await listPublicActivities(counter.env, {
      cityId: catalog.cityId,
      locationId: undefined,
      type: undefined,
      tagIds: [],
      limit: 1,
      cursor: null,
    });
    expect(counter.roundTrips).toBeLessThanOrEqual(2);
    expect(counter.roundTrips).toBe(2);
    expect(page1.items).toHaveLength(1);
    expect(page1.items[0]?.tags.map((tag) => tag.name)).toEqual(["看日落"]);
    expect(page1.items[0]?.going_count).toBe(1);
    expect(page1.next_cursor).not.toBeNull();

    counter.reset();
    const page2 = await listPublicActivities(counter.env, {
      cityId: catalog.cityId,
      locationId: undefined,
      type: undefined,
      tagIds: [],
      limit: 1,
      cursor: page1.next_cursor,
    });
    expect(counter.roundTrips).toBeLessThanOrEqual(2);
    expect(page2.items).toHaveLength(1);
    expect(new Set([page1.items[0]?.id, page2.items[0]?.id])).toEqual(
      new Set([first.detail.id, second.detail.id]),
    );

    counter.reset();
    const byLocation = await listPublicActivities(counter.env, {
      cityId: undefined,
      locationId: catalog.locationId,
      type: "citywalk",
      tagIds: [catalog.tagId],
      limit: 20,
      cursor: null,
    });
    expect(counter.roundTrips).toBeLessThanOrEqual(2);
    expect(byLocation.items).toHaveLength(2);

    counter.reset();
    await expectApiError(
      listPublicActivities(counter.env, {
        cityId: "unknown-city",
        locationId: undefined,
        type: undefined,
        tagIds: [],
        limit: 20,
        cursor: page1.next_cursor,
      }),
      "city_not_open",
    );
    expect(counter.roundTrips).toBeLessThanOrEqual(2);

    const mismatch = await expectApiError(
      listPublicActivities(counter.env, {
        cityId: "another-city",
        locationId: catalog.locationId,
        type: undefined,
        tagIds: [],
        limit: 20,
        cursor: null,
      }),
      "validation_failed",
    );
    expect(mismatch.errors).toEqual([{ path: "query.city_id", code: "invalid_value" }]);

    await expectApiError(
      listPublicActivities(counter.env, {
        cityId: undefined,
        locationId: "unknown-location",
        type: undefined,
        tagIds: [],
        limit: 20,
        cursor: null,
      }),
      "not_found",
    );

    await expectApiError(
      listPublicActivities(counter.env, {
        cityId: undefined,
        locationId: undefined,
        type: undefined,
        tagIds: [],
        limit: 20,
        cursor: null,
      }),
      "validation_failed",
    );

    await testEnv.DB.prepare("UPDATE region SET service_enabled = 0 WHERE id = ?")
      .bind(catalog.cityId)
      .run();
    counter.reset();
    await expectApiError(
      listPublicActivities(counter.env, {
        cityId: catalog.cityId,
        locationId: undefined,
        type: undefined,
        tagIds: [],
        limit: 20,
        cursor: page1.next_cursor,
      }),
      "city_not_open",
    );
    expect(counter.roundTrips).toBeLessThanOrEqual(2);
  });

  it("getUnread and listNotices each batch their counts in one round trip", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("unread-host@example.com", "发起人");
    const member = await createBearerUser("unread-member@example.com", "成员");
    const published = await publishFixture(host.userId, catalog);
    await joinActivity(rawEnv, member.userId, published.detail.id, published.detail.plan_revision);
    const counter = withQueryCounter();

    const before = await getUnread(counter.env, member.userId);
    expect(counter.roundTrips).toBeLessThanOrEqual(1);
    expect(counter.roundTrips).toBe(1);
    expect(before).toEqual({ total: 0, direct: 0, activity_group: 0, notices: 0 });

    await confirmActivity(rawEnv, host.userId, published.detail.id, published.detail.plan_revision);
    counter.reset();
    const after = await getUnread(counter.env, member.userId);
    expect(counter.roundTrips).toBeLessThanOrEqual(1);
    expect(after).toEqual({ total: 2, direct: 0, activity_group: 1, notices: 1 });

    counter.reset();
    const notices = await listNotices(counter.env, member.userId, { limit: 20, cursor: null });
    expect(counter.roundTrips).toBeLessThanOrEqual(1);
    expect(counter.roundTrips).toBe(1);
    expect(notices.unread_count).toBe(1);
    expect(notices.items).toHaveLength(1);
    expect(notices.items[0]?.kind).toBe("confirmed");
  });

  it("listActivityMembers loads its rows and members in one round trip", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("members-host@example.com", "发起人");
    const member = await createBearerUser("members-member@example.com", "成员");
    const stranger = await createBearerUser("members-stranger@example.com", "路人");
    const published = await publishFixture(host.userId, catalog);
    const activityId = published.detail.id;
    await joinActivity(rawEnv, member.userId, activityId, published.detail.plan_revision);
    const counter = withQueryCounter();

    const asHost = await listActivityMembers(counter.env, host.userId, activityId);
    expect(counter.roundTrips).toBeLessThanOrEqual(1);
    expect(counter.roundTrips).toBe(1);
    expect(asHost.items.map((item) => item.role)).toEqual(["host", "member"]);
    expect(asHost.items[0]?.user_id).toBe(host.userId);
    expect(asHost.items[1]?.user_id).toBe(member.userId);

    counter.reset();
    const asMember = await listActivityMembers(counter.env, member.userId, activityId);
    expect(counter.roundTrips).toBeLessThanOrEqual(1);
    expect(asMember.items).toHaveLength(2);

    counter.reset();
    await expectApiError(
      listActivityMembers(counter.env, stranger.userId, activityId),
      "not_found",
    );
    expect(counter.roundTrips).toBeLessThanOrEqual(1);
  });

  it("listMyActivities loads the whole page in two round trips", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("mine-host@example.com", "发起人");
    const member = await createBearerUser("mine-member@example.com", "成员");
    const first = await publishFixture(host.userId, catalog);
    await publishFixture(host.userId, catalog, {
      title: "第二场活动",
      starts_at: new Date(Date.now() + 48 * 3600_000).toISOString(),
      ends_at: new Date(Date.now() + 50 * 3600_000).toISOString(),
    });
    await joinActivity(rawEnv, member.userId, first.detail.id, first.detail.plan_revision);
    const counter = withQueryCounter();

    const hosted = await listMyActivities(counter.env, host.userId, {
      role: undefined,
      when: "upcoming",
      limit: 20,
      cursor: null,
    });
    expect(counter.roundTrips).toBeLessThanOrEqual(2);
    expect(counter.roundTrips).toBe(2);
    expect(hosted.items).toHaveLength(2);
    expect(hosted.items.every((item) => item.viewer?.role === "host")).toBe(true);
    expect(hosted.items.every((item) => item.tags.length === 1)).toBe(true);

    counter.reset();
    const joined = await listMyActivities(counter.env, member.userId, {
      role: "joined",
      when: "upcoming",
      limit: 20,
      cursor: null,
    });
    expect(counter.roundTrips).toBeLessThanOrEqual(2);
    expect(joined.items).toHaveLength(1);
    expect(joined.items[0]?.id).toBe(first.detail.id);
    expect(joined.items[0]?.viewer?.role).toBe("member");
    expect(joined.items[0]?.going_count).toBe(2);

    counter.reset();
    const paged = await listMyActivities(counter.env, host.userId, {
      role: "hosted",
      when: "upcoming",
      limit: 1,
      cursor: null,
    });
    expect(counter.roundTrips).toBeLessThanOrEqual(2);
    expect(paged.items).toHaveLength(1);
    expect(paged.next_cursor).not.toBeNull();

    counter.reset();
    const nextPage = await listMyActivities(counter.env, host.userId, {
      role: "hosted",
      when: "upcoming",
      limit: 1,
      cursor: paged.next_cursor,
    });
    expect(counter.roundTrips).toBeLessThanOrEqual(2);
    expect(nextPage.items).toHaveLength(1);
    expect(nextPage.items[0]?.id).not.toBe(paged.items[0]?.id);
  });

  it("listConversations loads a page of conversations in at most three round trips", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("conv-host@example.com", "阿晴");
    const member = await createBearerUser("conv-member@example.com", "林默");
    const peer = await createBearerUser("conv-peer@example.com", "小鹿");
    await testEnv.DB.batch([
      testEnv.DB.prepare("UPDATE users SET nickname = '阿晴' WHERE id = ?").bind(host.userId),
      testEnv.DB.prepare("UPDATE users SET nickname = '林默' WHERE id = ?").bind(member.userId),
      testEnv.DB.prepare("UPDATE users SET nickname = '小鹿' WHERE id = ?").bind(peer.userId),
    ]);
    const published = await publishFixture(host.userId, catalog);
    const activityId = published.detail.id;
    const groupConversationId = published.detail.viewer!.conversation_id!;
    await joinActivity(rawEnv, member.userId, activityId, published.detail.plan_revision);
    await sendMessage(rawEnv, host.userId, groupConversationId, {
      op_key: crypto.randomUUID(),
      body: "大家好",
    });
    const directConversationId = crypto.randomUUID();
    const low = host.userId < peer.userId ? host.userId : peer.userId;
    const high = host.userId < peer.userId ? peer.userId : host.userId;
    const now = Date.now();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO conversation (id, kind, dm_low_user_id, dm_high_user_id, created_at) VALUES (?, 'direct', ?, ?, ?)",
      ).bind(directConversationId, low, high, now),
      testEnv.DB.prepare(
        "INSERT INTO message (conversation_id, sender_user_id, body, kind, op_key, created_at) VALUES (?, ?, ?, 'text', ?, ?)",
      ).bind(directConversationId, peer.userId, "周末一起走走？", "test:hello", now + 1),
    ]);
    const counter = withQueryCounter();

    const hostPage = await listConversations(counter.env, host.userId, {
      limit: 20,
      cursor: null,
    });
    expect(counter.roundTrips).toBeLessThanOrEqual(3);
    expect(hostPage.items).toHaveLength(2);
    const hostDirect = hostPage.items.find((item) => item.kind === "direct");
    const hostGroup = hostPage.items.find((item) => item.kind === "activity_group");
    expect(hostDirect).toMatchObject({
      id: directConversationId,
      peer: { user_id: peer.userId, nickname: "小鹿" },
      unread_count: 1,
      last_message: { preview: "周末一起走走？", sender_nickname: "小鹿" },
      can_send: true,
      blocked_by_me: false,
      blocked_me: false,
    });
    expect(hostDirect?.first_unread_message_id).toBeTruthy();
    expect(hostGroup).toMatchObject({
      id: groupConversationId,
      activity_id: activityId,
      activity: { id: activityId, title: "周末老城漫步" },
      membership: { join_no: 1, after_message_id: "0", role: "host" },
      unread_count: 0,
      last_message: { preview: "大家好", sender_nickname: "阿晴" },
      can_send: true,
      can_change_announcement: true,
    });

    // One-item pages exercise the cursor path with the same budget.
    counter.reset();
    const firstPage = await listConversations(counter.env, host.userId, { limit: 1, cursor: null });
    expect(counter.roundTrips).toBeLessThanOrEqual(3);
    expect(firstPage.items).toHaveLength(1);
    expect(firstPage.next_cursor).not.toBeNull();
    counter.reset();
    const secondPage = await listConversations(counter.env, host.userId, {
      limit: 1,
      cursor: firstPage.next_cursor,
    });
    expect(counter.roundTrips).toBeLessThanOrEqual(3);
    expect(secondPage.items).toHaveLength(1);
    expect(secondPage.items[0]?.id).not.toBe(firstPage.items[0]?.id);

    counter.reset();
    const memberPage = await listConversations(counter.env, member.userId, {
      limit: 20,
      cursor: null,
    });
    expect(counter.roundTrips).toBeLessThanOrEqual(3);
    expect(memberPage.items).toHaveLength(1);
    expect(memberPage.items[0]).toMatchObject({
      id: groupConversationId,
      membership: { join_no: 1, after_message_id: "0", role: "member" },
      unread_count: 1,
      first_unread_message_id: expect.any(String),
      last_message: { preview: "大家好" },
      can_change_announcement: false,
    });

    counter.reset();
    const peerPage = await listConversations(counter.env, peer.userId, {
      limit: 20,
      cursor: null,
    });
    expect(counter.roundTrips).toBeLessThanOrEqual(3);
    expect(peerPage.items).toHaveLength(1);
    expect(peerPage.items[0]).toMatchObject({
      id: directConversationId,
      peer: { user_id: host.userId, nickname: "阿晴" },
      unread_count: 0,
      last_message: { preview: "周末一起走走？", sender_nickname: "小鹿" },
      can_send: true,
    });

    // Incremental filter keeps the same round-trip budget and returns a watermark.
    counter.reset();
    const incremental = await listConversations(counter.env, host.userId, {
      limit: 20,
      cursor: null,
      updatedSince: new Date(0).toISOString(),
    });
    expect(counter.roundTrips).toBeLessThanOrEqual(3);
    expect(incremental.items.map((item) => item.id).sort()).toEqual(
      [directConversationId, groupConversationId].sort(),
    );
    expect(incremental.synced_at).toBeTruthy();
  });

  it("verifyCookieSession validates the signed session cookie in one round trip", async () => {
    const user = await signUpWeb("cookie-count@example.com", "correct-horse-battery", "林默");
    await testEnv.DB.prepare(
      "UPDATE users SET nickname = ?, bio = ?, gender = ?, extra = ? WHERE id = ?",
    )
      .bind(
        "阿晴",
        "周末喜欢走老城。",
        "female",
        JSON.stringify({ appearance: { theme_mode: "dark" } }),
        user.userId,
      )
      .run();
    const counter = withQueryCounter();

    const ok = await verifyCookieSession(counter.env, cookieHeader(user.cookieJar));
    expect(counter.roundTrips).toBeLessThanOrEqual(1);
    expect(counter.roundTrips).toBe(1);
    expect(ok.user).toMatchObject({
      id: user.userId,
      nickname: "阿晴",
      bio: "周末喜欢走老城。",
      gender: "female",
      email: "cookie-count@example.com",
      role: "user",
      status: "active",
    });
    expect(ok.user?.extra).toEqual({ appearance: { theme_mode: "dark" } });
    expect(ok.sessionId).toBeTruthy();
    expect(ok.refreshCookie).toBeUndefined();

    // A tampered token is rejected before touching D1.
    counter.reset();
    const cookieEntry = [...user.cookieJar.entries()][0];
    expect(cookieEntry).toBeDefined();
    const [cookieName, cookieValue] = cookieEntry!;
    const tampered = new Map([[cookieName, `x${cookieValue.slice(1)}`]]);
    const rejected = await verifyCookieSession(counter.env, cookieHeader(tampered));
    expect(rejected).toMatchObject({ user: null, sessionId: null, reason: "unauthenticated" });
    expect(counter.roundTrips).toBe(0);

    // Account status and soft-delete are read fresh on every request.
    await testEnv.DB.prepare("UPDATE users SET status = 'suspended' WHERE id = ?")
      .bind(user.userId)
      .run();
    counter.reset();
    const suspended = await verifyCookieSession(counter.env, cookieHeader(user.cookieJar));
    expect(counter.roundTrips).toBe(1);
    expect(suspended).toMatchObject({ user: null, reason: "account_inactive" });

    await testEnv.DB.prepare("UPDATE users SET status = 'active', deleted_at = ? WHERE id = ?")
      .bind(Date.now(), user.userId)
      .run();
    counter.reset();
    const deleted = await verifyCookieSession(counter.env, cookieHeader(user.cookieJar));
    expect(counter.roundTrips).toBe(1);
    expect(deleted).toMatchObject({ user: null, reason: "unauthenticated" });

    await testEnv.DB.prepare("UPDATE users SET deleted_at = NULL WHERE id = ?")
      .bind(user.userId)
      .run();
    await testEnv.DB.prepare("UPDATE sessions SET expires_at = ? WHERE user_id = ?")
      .bind(Date.now() - 1000, user.userId)
      .run();
    counter.reset();
    const expired = await verifyCookieSession(counter.env, cookieHeader(user.cookieJar));
    expect(counter.roundTrips).toBe(1);
    expect(expired).toMatchObject({ user: null, reason: "unauthenticated" });

    // Sessions inside the update-age window slide forward and re-issue the cookie.
    const nearExpiry = Date.now() + 60_000;
    await testEnv.DB.prepare("UPDATE sessions SET expires_at = ? WHERE user_id = ?")
      .bind(nearExpiry, user.userId)
      .run();
    counter.reset();
    const refreshed = await verifyCookieSession(counter.env, cookieHeader(user.cookieJar));
    expect(refreshed.user?.id).toBe(user.userId);
    expect(counter.roundTrips).toBe(2);
    expect(refreshed.refreshCookie).toContain("Max-Age=604800");
    const sessionRow = await testEnv.DB.prepare("SELECT expires_at FROM sessions WHERE user_id = ?")
      .bind(user.userId)
      .first<{ expires_at: number }>();
    expect(sessionRow?.expires_at).toBeGreaterThan(nearExpiry + 6 * 24 * 3600_000);

    const refreshedPair = refreshed.refreshCookie!.split(";")[0]!;
    counter.reset();
    const again = await verifyCookieSession(counter.env, refreshedPair);
    expect(again.user?.id).toBe(user.userId);
    expect(counter.roundTrips).toBe(1);
  });

  it("sends the refreshed session cookie from the Web auth middleware", async () => {
    const user = await signUpWeb("cookie-refresh@example.com", "correct-horse-battery");
    const nearExpiry = Date.now() + 60_000;
    await testEnv.DB.prepare("UPDATE sessions SET expires_at = ? WHERE user_id = ?")
      .bind(nearExpiry, user.userId)
      .run();
    const me = await webTrpcGet("me.get", null, {
      headers: { cookie: cookieHeader(user.cookieJar) },
    });
    expect(me.status).toBe(200);
    const setCookies = me.headers.getSetCookie();
    const refreshed = setCookies.find((line) => line.includes("Max-Age=604800"));
    expect(refreshed).toContain("__Secure-better-auth.session_token=");
    expect(refreshed).toContain("HttpOnly");
    expect(refreshed).toContain("Secure");
    const row = await testEnv.DB.prepare("SELECT expires_at FROM sessions WHERE user_id = ?")
      .bind(user.userId)
      .first<{ expires_at: number }>();
    expect(row?.expires_at).toBeGreaterThan(nearExpiry + 6 * 24 * 3600_000);
  });
});
