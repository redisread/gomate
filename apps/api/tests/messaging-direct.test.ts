/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import { bearer, createBearerUser, seedCatalog, testEnv, type BearerUser } from "./helpers";
import { api, readTrpc, trpcData, trpcGet, trpcPost, trpcProblem } from "./trpc-test-helpers";

interface Problem {
  code: string;
  status: number;
  errors?: { path: string; code: string }[];
  current_join_no?: number;
}

interface Detail {
  id: string;
  starts_at: string;
  viewer: { conversation_id: string | null } | null;
}

interface Message {
  id: string;
  conversation_id: string;
  kind: string;
  sender: { user_id: string; nickname: string | null; avatar_url: string | null } | null;
  body: string | null;
  context_activity_id: string | null;
  hidden: boolean;
  created_at: string;
}

interface Conversation {
  id: string;
  kind: "activity_group" | "direct";
  activity_id: string | null;
  activity: unknown;
  peer: { user_id: string; nickname: string | null; avatar_url: string | null } | null;
  announcement: { body: string | null; revision: number; updated_at: string } | null;
  membership: { join_no: number; after_message_id: string; role: string } | null;
  last_read_message_id: string;
  first_unread_message_id: string | null;
  unread_count: number;
  last_message: {
    id: string;
    kind: string;
    preview: string;
    sender_nickname: string | null;
  } | null;
  can_send: boolean;
  can_change_announcement: boolean;
  read_only: boolean;
  blocked_by_me: boolean;
  blocked_me: boolean;
}

interface AskHostResult {
  conversation_id: string;
  message: Message;
}

function futureIso(hours: number): string {
  return new Date(Date.now() + hours * 3600_000).toISOString();
}

type TestResponse = Pick<Response, "status" | "headers" | "json" | "text">;

async function trpcResponse(
  request: Promise<Response>,
  map: (data: unknown) => unknown = (data) => data,
): Promise<TestResponse> {
  const response = await request;
  const item = await readTrpc(response);
  const problem = item.error ? trpcProblem(item) : undefined;
  const body = item.result ? map(trpcData(item)) : problem;
  return {
    status: response.status === 200 && problem?.httpStatus ? problem.httpStatus : response.status,
    headers: response.headers,
    json: async <T>() => body as T,
    text: async () => JSON.stringify(body),
  };
}

async function setNickname(user: BearerUser, nickname: string): Promise<void> {
  const res = await trpcResponse(trpcPost(api, "me.patch", { nickname }, bearer(user.token)));
  if (res.status !== 200) throw new Error(`nickname failed ${res.status}`);
}

async function publishOk(
  host: BearerUser,
  locationId: string,
  overrides: Record<string, unknown> = {},
): Promise<Detail> {
  const res = await trpcResponse(
    trpcPost(
      api,
      "activities.publish",
      {
        requestKey: crypto.randomUUID(),
        title: "周末老城漫步",
        description: "",
        primaryLocationId: locationId,
        type: "citywalk",
        tagIds: [],
        startsAt: futureIso(48),
        endsAt: futureIso(51),
        capacity: 4,
        isMultiStop: false,
        ...overrides,
      },
      bearer(host.token),
    ),
  );
  if (res.status !== 200) throw new Error(`publish failed ${res.status} ${await res.text()}`);
  return (await res.json()) as Detail;
}

function action(
  user: BearerUser,
  activityId: string,
  name: string,
  body: Record<string, unknown> = {},
): Promise<TestResponse> {
  const input = {
    id: activityId,
    ...(body.plan_revision !== undefined ? { planRevision: body.plan_revision } : {}),
  };
  return trpcResponse(trpcPost(api, `activities.${name}`, input, bearer(user.token)));
}

async function joinOk(user: BearerUser, activityId: string): Promise<void> {
  const res = await action(user, activityId, "join", { plan_revision: 1 });
  if (res.status !== 200) throw new Error(`join failed ${res.status}`);
}

function askHostReq(
  user: BearerUser,
  activityId: string,
  body: Record<string, unknown>,
): Promise<TestResponse> {
  return trpcResponse(
    trpcPost(
      api,
      "conversations.askHost",
      { activityId, opKey: body.op_key, body: body.body },
      bearer(user.token),
    ),
  );
}

function postMessageReq(
  conversationId: string,
  user: BearerUser,
  body: Record<string, unknown>,
): Promise<TestResponse> {
  return trpcResponse(
    trpcPost(
      api,
      "conversations.sendMessage",
      {
        conversationId,
        opKey: body.op_key,
        body: body.body,
        contextActivityId: body.context_activity_id ?? null,
        ...(body.extra !== undefined ? { extra: body.extra } : {}),
      },
      bearer(user.token),
    ),
    (data) => (data as { message: Message }).message,
  );
}

function getMessagesReq(conversationId: string, user: BearerUser): Promise<TestResponse> {
  return trpcResponse(
    trpcGet(
      api,
      "conversations.listMessages",
      { conversationId, limit: 30, before: null, after: null },
      bearer(user.token),
    ),
  );
}

function getConversationReq(conversationId: string, user: BearerUser): Promise<TestResponse> {
  return trpcResponse(
    trpcGet(api, "conversations.get", { id: conversationId }, bearer(user.token)),
  );
}

async function getConversation(conversationId: string, user: BearerUser): Promise<Conversation> {
  const res = await getConversationReq(conversationId, user);
  if (res.status !== 200) throw new Error(`conversation failed ${res.status} ${await res.text()}`);
  return (await res.json()) as Conversation;
}

function blockReq(user: BearerUser, targetId: string): Promise<TestResponse> {
  return trpcResponse(trpcPost(api, "me.blockUser", { userId: targetId }, bearer(user.token)));
}

function unblockReq(user: BearerUser, targetId: string): Promise<TestResponse> {
  return trpcResponse(trpcPost(api, "me.unblockUser", { userId: targetId }, bearer(user.token)));
}

function reportReq(
  user: BearerUser,
  messageId: string,
  body: Record<string, unknown>,
): Promise<TestResponse> {
  return trpcResponse(
    trpcPost(
      api,
      "messages.report",
      {
        messageId,
        messageReason: body.message_reason,
        ...(body.note !== undefined ? { note: body.note } : {}),
        ...(body.extra !== undefined ? { extra: body.extra } : {}),
      },
      bearer(user.token),
    ),
  );
}

describe("ask-host and direct conversations", () => {
  it("validates ask-host preconditions and creates the dm_request pair", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("ask-host@example.com");
    const asker = await createBearerUser("ask-asker@example.com");
    await setNickname(host, "发起人");
    await setNickname(asker, "提问者");
    await testEnv.DB.prepare("UPDATE users SET image = ? WHERE id = ?")
      .bind("https://cdn.example/host.webp", host.userId)
      .run();
    const activity = await publishOk(host, catalog.locationId);

    const self = await askHostReq(host, activity.id, { op_key: crypto.randomUUID(), body: "hi" });
    expect(self.status).toBe(409);
    expect(((await self.json()) as Problem).code).toBe("cannot_ask_self");
    const missing = await askHostReq(asker, "missing-activity", {
      op_key: crypto.randomUUID(),
      body: "hi",
    });
    expect(missing.status).toBe(404);

    const cancelled = await publishOk(host, catalog.locationId);
    expect((await action(host, cancelled.id, "cancel")).status).toBe(200);
    const cancelledAsk = await askHostReq(asker, cancelled.id, {
      op_key: crypto.randomUUID(),
      body: "hi",
    });
    expect(cancelledAsk.status).toBe(409);
    expect(((await cancelledAsk.json()) as Problem).code).toBe("activity_cancelled");

    const inactiveHost = await createBearerUser("ask-inactive-host@example.com");
    const inactiveActivity = await publishOk(inactiveHost, catalog.locationId);
    await testEnv.DB.prepare("UPDATE users SET status = 'suspended' WHERE id = ?")
      .bind(inactiveHost.userId)
      .run();
    const inactiveAsk = await askHostReq(asker, inactiveActivity.id, {
      op_key: crypto.randomUUID(),
      body: "hi",
    });
    expect(inactiveAsk.status).toBe(404);
    expect(((await inactiveAsk.json()) as Problem).code).toBe("not_found");

    const badEmpty = await askHostReq(asker, activity.id, {
      op_key: crypto.randomUUID(),
      body: "   ",
    });
    expect(badEmpty.status).toBe(400);
    const badLong = await askHostReq(asker, activity.id, {
      op_key: crypto.randomUUID(),
      body: "x".repeat(2001),
    });
    expect(badLong.status).toBe(400);

    const key = crypto.randomUUID();
    const first = await askHostReq(asker, activity.id, { op_key: key, body: "  你好发起人  " });
    expect(first.status).toBe(200);
    const created = (await first.json()) as AskHostResult;
    expect(created.message).toMatchObject({
      conversation_id: created.conversation_id,
      kind: "dm_request",
      sender: { user_id: asker.userId, nickname: "提问者", avatar_url: null },
      body: "你好发起人",
      context_activity_id: activity.id,
      hidden: false,
    });
    const pair = await testEnv.DB.prepare(
      "SELECT dm_low_user_id, dm_high_user_id FROM conversation WHERE id = ?",
    )
      .bind(created.conversation_id)
      .first<{ dm_low_user_id: string; dm_high_user_id: string }>();
    expect([pair?.dm_low_user_id, pair?.dm_high_user_id].sort()).toEqual(
      [host.userId, asker.userId].sort(),
    );
    expect(pair!.dm_low_user_id < pair!.dm_high_user_id).toBe(true);

    const replay = await askHostReq(asker, activity.id, { op_key: key, body: "你好发起人" });
    expect(replay.status).toBe(200);
    expect(((await replay.json()) as AskHostResult).message.id).toBe(created.message.id);
    const conflict = await askHostReq(asker, activity.id, { op_key: key, body: "换一句" });
    expect(conflict.status).toBe(409);
    expect(((await conflict.json()) as Problem).code).toBe("op_key_conflict");

    const askerConv = await getConversation(created.conversation_id, asker);
    expect(askerConv).toMatchObject({
      kind: "direct",
      activity_id: null,
      activity: null,
      announcement: null,
      membership: null,
      peer: {
        user_id: host.userId,
        nickname: "发起人",
        avatar_url: "https://cdn.example/host.webp",
      },
      unread_count: 0,
      can_send: false,
      can_change_announcement: false,
      read_only: false,
      blocked_by_me: false,
      blocked_me: false,
    });
    expect(askerConv.last_message).toMatchObject({ id: created.message.id, kind: "dm_request" });

    const hostConv = await getConversation(created.conversation_id, host);
    expect(hostConv).toMatchObject({
      peer: { user_id: asker.userId, nickname: "提问者", avatar_url: null },
      unread_count: 1,
      first_unread_message_id: created.message.id,
      can_send: true,
    });

    // Requester cannot continue before the recipient replies.
    const awaiting = await postMessageReq(created.conversation_id, asker, {
      op_key: crypto.randomUUID(),
      body: "在吗",
    });
    expect(awaiting.status).toBe(409);
    expect(((await awaiting.json()) as Problem).code).toBe("awaiting_reply");
    const awaitingAsk = await askHostReq(asker, activity.id, {
      op_key: crypto.randomUUID(),
      body: "再问一次",
    });
    expect(awaitingAsk.status).toBe(409);
    expect(((await awaitingAsk.json()) as Problem).code).toBe("awaiting_reply");

    const reply = await postMessageReq(created.conversation_id, host, {
      op_key: crypto.randomUUID(),
      body: "收到",
    });
    expect(reply.status).toBe(200);
    expect((await reply.json()) as Message).toMatchObject({
      kind: "text",
      sender: { user_id: host.userId },
      body: "收到",
      context_activity_id: null,
    });
    const afterReply = await getConversation(created.conversation_id, asker);
    expect(afterReply).toMatchObject({ unread_count: 1, can_send: true });

    const followUpKey = crypto.randomUUID();
    const followUp = await postMessageReq(created.conversation_id, asker, {
      op_key: followUpKey,
      body: "谢谢",
    });
    expect(followUp.status).toBe(200);
    const hostSameKey = await postMessageReq(created.conversation_id, host, {
      op_key: followUpKey,
      body: "不客气",
    });
    expect(hostSameKey.status).toBe(200);
    expect(((await hostSameKey.json()) as Message).id).not.toBe(
      ((await followUp.json()) as Message).id,
    );

    // The same pair reuses the conversation across activities; after the
    // recipient has replied, ask-host writes a normal text with context.
    const secondActivity = await publishOk(host, catalog.locationId);
    const contextAsk = await askHostReq(asker, secondActivity.id, {
      op_key: crypto.randomUUID(),
      body: "另一个活动的问题",
    });
    expect(contextAsk.status).toBe(200);
    const contextResult = (await contextAsk.json()) as AskHostResult;
    expect(contextResult.conversation_id).toBe(created.conversation_id);
    expect(contextResult.message).toMatchObject({
      kind: "text",
      context_activity_id: secondActivity.id,
      body: "另一个活动的问题",
    });
    const dmRequestCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM message WHERE conversation_id = ? AND kind = 'dm_request'",
    )
      .bind(created.conversation_id)
      .first<{ n: number }>();
    expect(dmRequestCount?.n).toBe(1);
  });

  it("rejects ordinary direct posts before ask-host and enforces blocks both ways", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("direct-host@example.com");
    const asker = await createBearerUser("direct-asker@example.com");
    const u1 = await createBearerUser("direct-u1@example.com");
    const u2 = await createBearerUser("direct-u2@example.com");
    const activity = await publishOk(host, catalog.locationId);

    // Seeded direct conversation with no dm_request cannot be started by POST.
    const low = u1.userId < u2.userId ? u1 : u2;
    const high = low === u1 ? u2 : u1;
    const seededId = crypto.randomUUID();
    await testEnv.DB.prepare(
      `INSERT INTO conversation (id, kind, dm_low_user_id, dm_high_user_id, created_at)
       VALUES (?, 'direct', ?, ?, ?)`,
    )
      .bind(seededId, low.userId, high.userId, Date.now())
      .run();
    const noRequest = await postMessageReq(seededId, low, {
      op_key: crypto.randomUUID(),
      body: "hi",
    });
    expect(noRequest.status).toBe(409);
    expect(((await noRequest.json()) as Problem).code).toBe("dm_request_required");
    expect((await getConversationReq(seededId, u1)).status).toBe(200);
    const outsider = await createBearerUser("direct-outsider@example.com");
    expect((await getConversationReq(seededId, outsider)).status).toBe(404);
    expect((await getMessagesReq(seededId, outsider)).status).toBe(404);

    const ask = await askHostReq(asker, activity.id, {
      op_key: crypto.randomUUID(),
      body: "你好",
    });
    expect(ask.status).toBe(200);
    const cid = ((await ask.json()) as AskHostResult).conversation_id;
    const reply = await postMessageReq(cid, host, {
      op_key: crypto.randomUUID(),
      body: "回复",
    });
    expect(reply.status).toBe(200);

    // Self/existing-target block validation, idempotency and listing.
    const selfBlock = await blockReq(asker, asker.userId);
    expect(selfBlock.status).toBe(400);
    expect(((await selfBlock.json()) as Problem).code).toBe("validation_failed");
    const missingBlock = await blockReq(asker, "missing-user");
    expect(missingBlock.status).toBe(404);
    expect((await blockReq(asker, host.userId)).status).toBe(200);
    expect((await blockReq(asker, host.userId)).status).toBe(200);
    const list = (await (
      await trpcResponse(trpcGet(api, "me.listBlocks", null, bearer(asker.token)))
    ).json()) as {
      items: {
        user_id: string;
        nickname: string | null;
        avatar_url: string | null;
        created_at: string;
      }[];
    };
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ user_id: host.userId, nickname: null, avatar_url: null });
    expect(list.items[0]?.created_at).toBeTruthy();

    const askerBlocked = await getConversation(cid, asker);
    expect(askerBlocked).toMatchObject({
      blocked_by_me: true,
      blocked_me: false,
      can_send: false,
    });
    const hostBlocked = await getConversation(cid, host);
    expect(hostBlocked).toMatchObject({
      blocked_by_me: false,
      blocked_me: true,
      can_send: false,
    });
    for (const user of [asker, host]) {
      const res = await postMessageReq(cid, user, { op_key: crypto.randomUUID(), body: "blocked" });
      expect(res.status).toBe(403);
      expect(((await res.json()) as Problem).code).toBe("blocked");
      // 403 blocked precedes 400 body validation.
      const invalidWhileBlocked = await postMessageReq(cid, user, {
        op_key: crypto.randomUUID(),
        body: "   ",
      });
      expect(invalidWhileBlocked.status).toBe(403);
      expect(((await invalidWhileBlocked.json()) as Problem).code).toBe("blocked");
    }
    const blockedAsk = await askHostReq(asker, activity.id, {
      op_key: crypto.randomUUID(),
      body: "被屏蔽",
    });
    expect(blockedAsk.status).toBe(403);
    expect(((await blockedAsk.json()) as Problem).code).toBe("blocked");
    const blockedAskInvalid = await askHostReq(asker, activity.id, {
      op_key: crypto.randomUUID(),
      body: "   ",
    });
    expect(blockedAskInvalid.status).toBe(403);
    expect(((await blockedAskInvalid.json()) as Problem).code).toBe("blocked");

    // Blocks do not affect activity group membership or messaging.
    await joinOk(asker, activity.id);
    const activityDetail = (await (
      await trpcResponse(trpcGet(api, "activities.get", { id: activity.id }, bearer(asker.token)))
    ).json()) as { viewer: { conversation_id: string } };
    const groupId = activityDetail.viewer.conversation_id;
    const groupSend = await postMessageReq(groupId, asker, {
      op_key: crypto.randomUUID(),
      body: "群聊不受屏蔽影响",
    });
    expect(groupSend.status).toBe(200);
    const groupReply = await postMessageReq(groupId, host, {
      op_key: crypto.randomUUID(),
      body: "收到",
    });
    expect(groupReply.status).toBe(200);

    expect((await unblockReq(asker, host.userId)).status).toBe(200);
    expect((await unblockReq(asker, host.userId)).status).toBe(200);
    expect((await getConversation(cid, asker)).blocked_by_me).toBe(false);
    expect((await getConversation(cid, host)).blocked_me).toBe(false);
    const unblockedSend = await postMessageReq(cid, asker, {
      op_key: crypto.randomUUID(),
      body: "恢复",
    });
    expect(unblockedSend.status).toBe(200);
  });

  it("throttles stranger first questions per sender (5 / 10 min) and ignores replays", async () => {
    const catalog = await seedCatalog();
    const sender = await createBearerUser("throttle-sender@example.com");
    const hosts: BearerUser[] = [];
    const activities: Detail[] = [];
    for (let index = 0; index < 6; index += 1) {
      const host = await createBearerUser(`throttle-host-${index}@example.com`);
      hosts.push(host);
      activities.push(await publishOk(host, catalog.locationId));
    }

    const key0 = crypto.randomUUID();
    const first = await askHostReq(sender, activities[0]!.id, { op_key: key0, body: "问题0" });
    expect(first.status).toBe(200);
    for (let index = 0; index < 3; index += 1) {
      const replay = await askHostReq(sender, activities[0]!.id, { op_key: key0, body: "问题0" });
      expect(replay.status).toBe(200);
    }
    for (let index = 1; index <= 4; index += 1) {
      const res = await askHostReq(sender, activities[index]!.id, {
        op_key: crypto.randomUUID(),
        body: `问题${index}`,
      });
      expect(res.status).toBe(200);
    }
    const blocked = await askHostReq(sender, activities[5]!.id, {
      op_key: crypto.randomUUID(),
      body: "问题5",
    });
    expect(blocked.status).toBe(429);
    expect(((await blocked.json()) as Problem).code).toBe("rate_limited");
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);

    const directRows = await testEnv.DB.prepare(
      `SELECT id FROM conversation
        WHERE kind = 'direct' AND (dm_low_user_id = ? OR dm_high_user_id = ?)`,
    )
      .bind(sender.userId, sender.userId)
      .all<{ id: string }>();
    expect(directRows.results?.length).toBe(5);
    const dmRows = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM message WHERE sender_user_id = ? AND kind = 'dm_request'",
    )
      .bind(sender.userId)
      .first<{ n: number }>();
    expect(dmRows?.n).toBe(5);
  });
});

describe("message reports", () => {
  it("reports only others' currently readable messages, with idempotent replay", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("report-host@example.com");
    const member = await createBearerUser("report-member@example.com");
    const stranger = await createBearerUser("report-stranger@example.com");
    const activity = await publishOk(host, catalog.locationId);
    const cid = activity.viewer!.conversation_id!;
    await joinOk(member, activity.id);

    const hostMessage = (await (
      await postMessageReq(cid, host, { op_key: crypto.randomUUID(), body: "群消息" })
    ).json()) as Message;
    const memberMessage = (await (
      await postMessageReq(cid, member, { op_key: crypto.randomUUID(), body: "成员消息" })
    ).json()) as Message;

    expect((await reportReq(host, hostMessage.id, { message_reason: "spam" })).status).toBe(404);
    const notMember = await reportReq(stranger, hostMessage.id, { message_reason: "spam" });
    expect(notMember.status).toBe(404);
    expect(((await notMember.json()) as Problem).code).toBe("message_not_readable");
    expect((await reportReq(member, "not-a-message", { message_reason: "spam" })).status).toBe(404);
    expect((await reportReq(member, hostMessage.id, { message_reason: "bad" })).status).toBe(400);
    expect(
      (await reportReq(member, hostMessage.id, { message_reason: "spam", note: "x".repeat(201) }))
        .status,
    ).toBe(400);
    expect(
      (await reportReq(member, hostMessage.id, { message_reason: "spam", extra: 1 })).status,
    ).toBe(400);

    const first = await reportReq(member, hostMessage.id, {
      message_reason: "harassment",
      note: "  说明  ",
    });
    expect(first.status).toBe(200);
    const report = (await first.json()) as { id: string; status: string };
    expect(report.status).toBe("open");
    const duplicate = await reportReq(member, hostMessage.id, { message_reason: "spam" });
    expect(duplicate.status).toBe(200);
    expect(await duplicate.json()).toEqual(report);

    await testEnv.DB.prepare("UPDATE message_report SET status = 'resolved' WHERE id = ?")
      .bind(report.id)
      .run();
    const afterResolve = await reportReq(member, hostMessage.id, { message_reason: "spam" });
    expect(afterResolve.status).toBe(200);
    expect(await afterResolve.json()).toEqual({ id: report.id, status: "resolved" });

    // Direct conversation report: the host can report the requester's dm_request.
    const ask = await askHostReq(member, activity.id, {
      op_key: crypto.randomUUID(),
      body: "首问",
    });
    expect(ask.status).toBe(200);
    const askResult = (await ask.json()) as AskHostResult;
    const directReport = await reportReq(host, askResult.message.id, { message_reason: "unsafe" });
    expect(directReport.status).toBe(200);

    // Hidden messages and system events are not reportable; exited/lower-bound
    // messages also become unreadable.
    await testEnv.DB.prepare("UPDATE message SET hidden_at = ? WHERE id = ?")
      .bind(Date.now(), Number(memberMessage.id))
      .run();
    expect((await reportReq(host, memberMessage.id, { message_reason: "spam" })).status).toBe(404);

    expect((await action(host, activity.id, "confirm", { plan_revision: 1 })).status).toBe(200);
    const messages = (await (await getMessagesReq(cid, member)).json()) as { items: Message[] };
    const systemMessage = messages.items.find((m) => m.kind === "activity_confirmed");
    expect(systemMessage).toBeTruthy();
    expect((await reportReq(member, systemMessage!.id, { message_reason: "spam" })).status).toBe(
      404,
    );

    const readableBeforeLeave = (await (
      await postMessageReq(cid, host, { op_key: crypto.randomUUID(), body: "离开前" })
    ).json()) as Message;
    expect((await action(member, activity.id, "leave")).status).toBe(200);
    expect(
      (await reportReq(member, readableBeforeLeave.id, { message_reason: "spam" })).status,
    ).toBe(404);
  });
});

describe("messaging concurrency", () => {
  it("keeps op_key dedupe, report uniqueness and announcement revisions atomic", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("race-host@example.com");
    const member = await createBearerUser("race-member@example.com");
    const activity = await publishOk(host, catalog.locationId);
    const cid = activity.viewer!.conversation_id!;
    await joinOk(member, activity.id);

    const key = crypto.randomUUID();
    const sameKey = await Promise.all([
      postMessageReq(cid, host, { op_key: key, body: "并发" }),
      postMessageReq(cid, host, { op_key: key, body: "并发" }),
    ]);
    expect(sameKey.map((r) => r.status).sort()).toEqual([200, 200]);
    const sameMessages = await Promise.all(sameKey.map((r) => r.json() as Promise<Message>));
    expect(sameMessages[0]!.id).toBe(sameMessages[1]!.id);
    const count = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM message WHERE conversation_id = ? AND op_key = ?",
    )
      .bind(cid, `u:${host.userId}:${key}`)
      .first<{ n: number }>();
    expect(count?.n).toBe(1);

    const reportMessage = sameMessages[0]!;
    const reports = await Promise.all([
      reportReq(member, reportMessage.id, { message_reason: "spam" }),
      reportReq(member, reportMessage.id, { message_reason: "spam" }),
    ]);
    expect(reports.map((r) => r.status).sort()).toEqual([200, 200]);
    const reportBodies = await Promise.all(
      reports.map((r) => r.json() as Promise<{ id: string; status: string }>),
    );
    expect(reportBodies[0]!.id).toBe(reportBodies[1]!.id);
    const reportCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM message_report WHERE message_id = ? AND reporter_user_id = ?",
    )
      .bind(Number(reportMessage.id), member.userId)
      .first<{ n: number }>();
    expect(reportCount?.n).toBe(1);

    const announcements = await Promise.all([
      trpcResponse(
        trpcPost(
          api,
          "conversations.updateAnnouncement",
          { id: cid, body: "公告甲" },
          bearer(host.token),
        ),
      ),
      trpcResponse(
        trpcPost(
          api,
          "conversations.updateAnnouncement",
          { id: cid, body: "公告乙" },
          bearer(host.token),
        ),
      ),
    ]);
    expect(announcements.map((r) => r.status)).toEqual([200, 200]);
    const finalConv = await getConversation(cid, host);
    expect(finalConv.announcement?.revision).toBe(2);
    expect(["公告甲", "公告乙"]).toContain(finalConv.announcement?.body);
    const eventRows = await testEnv.DB.prepare(
      `SELECT op_key FROM message
        WHERE conversation_id = ? AND kind = 'announcement_changed'
        ORDER BY id ASC`,
    )
      .bind(cid)
      .all<{ op_key: string }>();
    expect(eventRows.results?.map((row) => row.op_key)).toEqual([
      "announcement:1",
      "announcement:2",
    ]);
  });

  it("keeps ask-host first-request creation and replay atomic under concurrency", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("race-ask-host@example.com");
    const asker = await createBearerUser("race-ask-asker@example.com");

    const activity = await publishOk(host, catalog.locationId);
    const key = crypto.randomUUID();
    const sameKey = await Promise.all([
      askHostReq(asker, activity.id, { op_key: key, body: "并发首问" }),
      askHostReq(asker, activity.id, { op_key: key, body: "并发首问" }),
    ]);
    expect(sameKey.map((r) => r.status).sort()).toEqual([200, 200]);
    const sameBodies = await Promise.all(sameKey.map((r) => r.json() as Promise<AskHostResult>));
    expect(sameBodies[0]!.conversation_id).toBe(sameBodies[1]!.conversation_id);
    expect(sameBodies[0]!.message.id).toBe(sameBodies[1]!.message.id);

    const secondHost = await createBearerUser("race-ask-host2@example.com");
    const secondActivity = await publishOk(secondHost, catalog.locationId);
    const differentKeys = await Promise.all([
      askHostReq(asker, secondActivity.id, { op_key: crypto.randomUUID(), body: "首问A" }),
      askHostReq(asker, secondActivity.id, { op_key: crypto.randomUUID(), body: "首问B" }),
    ]);
    const statuses = differentKeys.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
    const conflictRes = differentKeys.find((r) => r.status === 409)!;
    expect(((await conflictRes.json()) as Problem).code).toBe("awaiting_reply");

    const dmCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM message WHERE sender_user_id = ? AND kind = 'dm_request'",
    )
      .bind(asker.userId)
      .first<{ n: number }>();
    expect(dmCount?.n).toBe(2);
  });
});
