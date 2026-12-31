/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import {
  api,
  bearer,
  createBearerUser,
  jsonRequest,
  seedCatalog,
  testEnv,
  uniqueIp,
  web,
  type BearerUser,
} from "./helpers";

interface TrpcItem {
  result?: { data?: unknown };
  error?: { data?: { code?: string; httpStatus?: number; requestId?: string; stack?: string } };
}

function trpcInput(input: unknown): string {
  return encodeURIComponent(JSON.stringify({ 0: input }));
}

function trpcGet(procedure: string, input: unknown, headers: Record<string, string> = {}) {
  return api(`/v1/trpc/${procedure}?batch=1&input=${trpcInput(input)}`, { headers });
}

function trpcPost(procedure: string, input: unknown, headers: Record<string, string> = {}) {
  return api(`/v1/trpc/${procedure}?batch=1`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ 0: input }),
  });
}

async function readBatch(response: Response): Promise<TrpcItem> {
  const body = (await response.json()) as TrpcItem[];
  return body[0] ?? {};
}

async function publishActivity(host: BearerUser, locationId: string): Promise<{ id: string }> {
  const response = await api(
    "/v1/trpc/activities.list",
    jsonRequest(
      {
        request_key: crypto.randomUUID(),
        title: "tRPC 社交域测试活动",
        description: "",
        primary_location_id: locationId,
        type: "citywalk",
        tag_ids: [],
        starts_at: new Date(Date.now() + 48 * 3600_000).toISOString(),
        ends_at: new Date(Date.now() + 51 * 3600_000).toISOString(),
        capacity: 4,
        is_multi_stop: false,
      },
      bearer(host.token),
    ),
  );
  expect(response.status).toBe(200);
  return (await response.json()) as { id: string };
}

async function joinActivity(user: BearerUser, activityId: string): Promise<void> {
  const response = await api(
    `/v1/trpc/activities.list/${activityId}/join`,
    jsonRequest({ plan_revision: 1 }, bearer(user.token)),
  );
  expect(response.status).toBe(200);
}

function data<T>(item: TrpcItem): T {
  if (!item.result || !("data" in item.result)) throw new Error(JSON.stringify(item));
  return item.result.data as T;
}

describe("Phase 3B social tRPC procedures", () => {
  it("serves all social procedures with canonical shapes", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("trpc-social-host@example.com", "Social Host");
    const member = await createBearerUser("trpc-social-member@example.com", "Social Member");
    const blocked = await createBearerUser("trpc-social-blocked@example.com", "Blocked User");
    const pending = await createBearerUser(
      "trpc-social-pending@example.com",
      "Pending User",
      false,
    );
    const hostHeaders = bearer(host.token);
    const memberHeaders = bearer(member.token);
    const activity = await publishActivity(host, catalog.locationId);
    await joinActivity(member, activity.id);

    const patched = await trpcPost(
      "me.patch",
      {
        nickname: "社交主持",
        bio: "用于 tRPC 社交域回归",
        gender: "other",
        appearance: { theme: "forest", mode: "dark", festive_decorations: false },
      },
      hostHeaders,
    );
    expect(patched.status).toBe(200);
    expect(
      data<{ nickname: string; appearance: { theme: string } }>(await readBatch(patched)),
    ).toMatchObject({
      nickname: "社交主持",
      appearance: { theme: "forest" },
    });

    const saved = await trpcPost(
      "me.saveGeneratedAvatar",
      { seed: crypto.randomUUID() },
      hostHeaders,
    );
    expect(saved.status).toBe(200);
    expect(data<{ avatar_url: string }>(await readBatch(saved)).avatar_url).toContain(
      "/v1/avatars/",
    );

    const deleted = await trpcPost("me.deleteAvatar", null, hostHeaders);
    expect(deleted.status).toBe(200);
    expect(data<{ avatar_url: string | null }>(await readBatch(deleted)).avatar_url).toBeNull();

    const verification = await trpcPost("me.sendVerificationEmail", null, {
      ...bearer(pending.token),
      "cf-connecting-ip": uniqueIp(),
    });
    expect(verification.status).toBe(200);
    expect(data<null>(await readBatch(verification))).toBeNull();

    const unread = await trpcGet("me.unread", null, hostHeaders);
    expect(unread.status).toBe(200);
    expect(data<{ total: number }>(await readBatch(unread)).total).toBeGreaterThanOrEqual(0);

    const blockedResult = await trpcPost("me.blockUser", { userId: blocked.userId }, hostHeaders);
    expect(blockedResult.status).toBe(200);
    expect(data<null>(await readBatch(blockedResult))).toBeNull();
    const blocks = await trpcGet("me.listBlocks", null, hostHeaders);
    expect(data<{ items: { user_id: string }[] }>(await readBatch(blocks)).items).toEqual([
      expect.objectContaining({ user_id: blocked.userId }),
    ]);
    const unblocked = await trpcPost("me.unblockUser", { userId: blocked.userId }, hostHeaders);
    expect(unblocked.status).toBe(200);
    expect(data<null>(await readBatch(unblocked))).toBeNull();

    const detail = await trpcGet("activities.get", { id: activity.id }, hostHeaders);
    const conversationId = data<{ viewer: { conversation_id: string | null } | null }>(
      await readBatch(detail),
    ).viewer?.conversation_id;
    expect(conversationId).toBeTruthy();
    const id = conversationId!;

    const conversations = await trpcGet(
      "conversations.list",
      { limit: 20, cursor: null, updatedSince: null },
      hostHeaders,
    );
    expect(conversations.status).toBe(200);
    expect(
      data<{ items: { id: string }[]; synced_at: string }>(await readBatch(conversations)),
    ).toMatchObject({
      items: [expect.objectContaining({ id })],
      synced_at: expect.any(String),
    });

    const conversation = await trpcGet("conversations.get", { id }, hostHeaders);
    expect(data<{ id: string }>(await readBatch(conversation)).id).toBe(id);

    const announcement = await trpcPost(
      "conversations.updateAnnouncement",
      { id, body: "欢迎参加本次活动" },
      hostHeaders,
    );
    expect(announcement.status).toBe(200);
    expect(
      data<{ announcement: { body: string } | null }>(await readBatch(announcement)).announcement,
    ).toMatchObject({
      body: "欢迎参加本次活动",
    });

    const marked = await trpcPost(
      "conversations.markRead",
      { id, lastReadMessageId: "0", joinNo: 1 },
      hostHeaders,
    );
    expect(marked.status).toBe(200);
    expect(
      data<{ last_read_message_id: string }>(await readBatch(marked)).last_read_message_id,
    ).toBe("0");

    const beforeMessages = await trpcGet(
      "conversations.listMessages",
      { conversationId: id, limit: 30, before: null, after: null },
      hostHeaders,
    );
    expect(beforeMessages.status).toBe(200);

    const messageInput = {
      conversationId: id,
      opKey: "trpc-social-message-1",
      body: "来自 tRPC 的消息",
      contextActivityId: null,
    };
    const sent = await trpcPost("conversations.sendMessage", messageInput, hostHeaders);
    expect(sent.status).toBe(200);
    const sentData = data<{ message: { id: string; body: string | null }; replayed: boolean }>(
      await readBatch(sent),
    );
    expect(sentData.replayed).toBe(false);
    expect(sentData.message.body).toBe("来自 tRPC 的消息");

    const replay = await trpcPost("conversations.sendMessage", messageInput, hostHeaders);
    expect(
      data<{ message: { id: string }; replayed: boolean }>(await readBatch(replay)),
    ).toMatchObject({
      message: { id: sentData.message.id },
      replayed: true,
    });

    const messages = await trpcGet(
      "conversations.listMessages",
      { conversationId: id, limit: 30, before: null, after: null },
      memberHeaders,
    );
    const messagePage = data<{ items: { id: string }[] }>(await readBatch(messages));
    expect(messagePage.items.some((item) => item.id === sentData.message.id)).toBe(true);

    const report = await trpcPost(
      "messages.report",
      { messageId: sentData.message.id, messageReason: "spam", note: "测试举报" },
      memberHeaders,
    );
    expect(report.status).toBe(200);
    expect(data<{ id: string; status: string }>(await readBatch(report))).toMatchObject({
      status: "open",
    });

    const ask = await trpcPost(
      "conversations.askHost",
      { activityId: activity.id, opKey: "trpc-social-ask-1", body: "想了解活动安排" },
      memberHeaders,
    );
    expect(ask.status).toBe(200);
    const askData = data<{ conversation_id: string; message: { kind: string } }>(
      await readBatch(ask),
    );
    expect(askData.message.kind).toBe("dm_request");
    expect(askData.conversation_id).toBeTruthy();

    const noticeEventId = crypto.randomUUID();
    const now = Date.now();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        `INSERT INTO activity_notice_event
           (id, activity_id, kind, occurrence_key, occurred_at, created_at, facts)
         VALUES (?, ?, 'confirmed', ?, ?, ?, '{}')`,
      ).bind(noticeEventId, activity.id, noticeEventId, now, now),
      testEnv.DB.prepare(
        "INSERT INTO activity_notice (event_id, user_id, created_at, read_at) VALUES (?, ?, ?, NULL)",
      ).bind(noticeEventId, host.userId, now),
    ]);

    const notices = await trpcGet("notices.list", { limit: 20, cursor: null }, hostHeaders);
    expect(notices.status).toBe(200);
    expect(
      data<{ items: { id: string }[]; unread_count: number }>(await readBatch(notices)),
    ).toMatchObject({
      items: [expect.objectContaining({ id: noticeEventId })],
      unread_count: 1,
    });
    const notice = await trpcGet("notices.get", { id: noticeEventId }, hostHeaders);
    expect(data<{ id: string }>(await readBatch(notice)).id).toBe(noticeEventId);
    const noticeRead = await trpcPost("notices.markRead", { id: noticeEventId }, hostHeaders);
    expect(data<{ id: string; read_at: string }>(await readBatch(noticeRead))).toMatchObject({
      id: noticeEventId,
      read_at: expect.any(String),
    });
    const allRead = await trpcPost("notices.markAllRead", null, hostHeaders);
    expect(data<{ updated: number }>(await readBatch(allRead)).updated).toBe(0);
  });

  it("preserves auth, origin, rate-limit, and error-boundary behavior", async () => {
    const unauthenticated = await trpcGet("me.unread", null, { "x-request-id": "req_social_auth" });
    expect(unauthenticated.status).toBe(401);
    const authError = (await readBatch(unauthenticated)).error;
    expect(authError?.data?.code).toBe("unauthenticated");
    expect(authError?.data?.stack).toBeUndefined();
    expect(authError?.data?.requestId).toBe("req_social_auth");

    const webWrite = await web("/v1/trpc/me.patch?batch=1", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ 0: { nickname: "没有 Origin" } }),
    });
    expect(webWrite.status).toBe(403);
    expect(((await webWrite.json()) as { code?: string }).code).toBe("origin_not_allowed");

    const catalog = await seedCatalog();
    const host = await createBearerUser("trpc-social-error-host@example.com", "Error Host");
    const asker = await createBearerUser("trpc-social-error-asker@example.com", "Error Asker");
    const blockedActivity = await publishActivity(host, catalog.locationId);
    const blocked = await trpcPost("me.blockUser", { userId: host.userId }, bearer(asker.token));
    expect(blocked.status).toBe(200);
    const blockedAsk = await trpcPost(
      "conversations.askHost",
      { activityId: blockedActivity.id, opKey: "blocked-ask", body: "被拦截的提问" },
      bearer(asker.token),
    );
    expect(blockedAsk.status).toBe(403);
    expect((await readBatch(blockedAsk)).error?.data?.code).toBe("blocked");

    const readOnlyActivity = await publishActivity(host, catalog.locationId);
    const readOnlyDetail = await trpcGet(
      "activities.get",
      { id: readOnlyActivity.id },
      bearer(host.token),
    );
    const readOnlyConversation = data<{ viewer: { conversation_id: string } }>(
      await readBatch(readOnlyDetail),
    ).viewer.conversation_id;
    const cancelled = await api(
      `/v1/trpc/activities.list/${readOnlyActivity.id}/cancel`,
      jsonRequest({}, bearer(host.token)),
    );
    expect(cancelled.status).toBe(200);
    const readOnlySend = await trpcPost(
      "conversations.sendMessage",
      {
        conversationId: readOnlyConversation,
        opKey: "read-only-send",
        body: "不能发送",
        contextActivityId: null,
      },
      bearer(host.token),
    );
    expect(readOnlySend.status).toBe(409);
    expect((await readBatch(readOnlySend)).error?.data?.code).toBe("group_read_only");

    const user = await createBearerUser("trpc-social-throttle@example.com", "Throttle", false);
    for (let index = 0; index < 5; index += 1) {
      const response = await trpcPost("me.sendVerificationEmail", null, {
        ...bearer(user.token),
        "cf-connecting-ip": uniqueIp(),
      });
      expect(response.status).toBe(200);
    }
    const limited = await trpcPost("me.sendVerificationEmail", null, {
      ...bearer(user.token),
      "cf-connecting-ip": uniqueIp(),
    });
    expect(limited.status).toBe(429);
    expect((await readBatch(limited)).error?.data?.code).toBe("rate_limited");
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
  });
});
