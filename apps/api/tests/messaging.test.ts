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
  title: string;
  lifecycle: string;
  starts_at: string;
  timezone: string;
  viewer: {
    conversation_id: string | null;
    membership: { join_no: number } | null;
  } | null;
}

interface Conversation {
  id: string;
  kind: "activity_group" | "direct";
  activity_id: string | null;
  activity: {
    id: string;
    title: string;
    lifecycle: string;
    starts_at: string;
    timezone: string;
  } | null;
  peer: { user_id: string; nickname: string | null; avatar_url: string | null } | null;
  announcement: { body: string; revision: number; updated_at: string } | null;
  membership: { join_no: number; after_message_id: string; role: "host" | "member" } | null;
  last_read_message_id: string;
  first_unread_message_id: string | null;
  unread_count: number;
  last_message: {
    id: string;
    kind: string;
    preview: string;
    sender_nickname: string | null;
    created_at: string;
  } | null;
  can_send: boolean;
  can_change_announcement: boolean;
  read_only: boolean;
  blocked_by_me: boolean;
  blocked_me: boolean;
  created_at: string;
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

interface MessagePage {
  items: Message[];
  next_cursor: string | null;
}

interface ConversationPage {
  items: Conversation[];
  next_cursor: string | null;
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

function activityAction(
  user: BearerUser,
  activityId: string,
  name: string,
  body: Record<string, unknown> = {},
): Promise<TestResponse> {
  const procedure = `activities.${name}`;
  const input = {
    id: activityId,
    ...(body.plan_revision !== undefined ? { planRevision: body.plan_revision } : {}),
  };
  return trpcResponse(trpcPost(api, procedure, input, bearer(user.token)));
}

async function joinOk(user: BearerUser, activityId: string): Promise<void> {
  const res = await activityAction(user, activityId, "join", { plan_revision: 1 });
  if (res.status !== 200) throw new Error(`join failed ${res.status} ${await res.text()}`);
}

function getConversationReq(id: string, user: BearerUser): Promise<TestResponse> {
  return trpcResponse(trpcGet(api, "conversations.get", { id }, bearer(user.token)));
}

async function getConversation(id: string, user: BearerUser): Promise<Conversation> {
  const res = await getConversationReq(id, user);
  if (res.status !== 200) throw new Error(`conversation failed ${res.status} ${await res.text()}`);
  return (await res.json()) as Conversation;
}

function queryInput(query: string): Record<string, unknown> {
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  const input: Record<string, unknown> = { limit: 20, cursor: null };
  if (params.has("limit")) input.limit = Number(params.get("limit"));
  if (params.has("cursor")) input.cursor = params.get("cursor");
  return input;
}

function listConversationsReq(user: BearerUser, query = ""): Promise<TestResponse> {
  return trpcResponse(trpcGet(api, "conversations.list", queryInput(query), bearer(user.token)));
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

async function postMessageOk(
  conversationId: string,
  user: BearerUser,
  body: Record<string, unknown>,
): Promise<{ status: number; message: Message }> {
  const res = await postMessageReq(conversationId, user, body);
  const json = (await res.json()) as Message;
  if (res.status !== 200) {
    throw new Error(`send failed ${res.status} ${JSON.stringify(json)}`);
  }
  return { status: res.status, message: json };
}

function messagesInput(conversationId: string, query: string): Record<string, unknown> {
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  return {
    conversationId,
    limit: params.has("limit") ? Number(params.get("limit")) : 30,
    before: params.get("before"),
    after: params.get("after"),
  };
}

function getMessages(conversationId: string, user: BearerUser, query = ""): Promise<TestResponse> {
  return trpcResponse(
    trpcGet(
      api,
      "conversations.listMessages",
      messagesInput(conversationId, query),
      bearer(user.token),
    ),
  );
}

function putAnnouncementReq(
  conversationId: string,
  user: BearerUser,
  body: { body?: string | null; extra?: unknown },
): Promise<TestResponse> {
  return trpcResponse(
    trpcPost(
      api,
      "conversations.updateAnnouncement",
      { id: conversationId, ...body },
      bearer(user.token),
    ),
  );
}

function readReq(
  conversationId: string,
  user: BearerUser,
  body: Record<string, unknown>,
): Promise<TestResponse> {
  return trpcResponse(
    trpcPost(
      api,
      "conversations.markRead",
      {
        id: conversationId,
        lastReadMessageId: body.last_read_message_id,
        joinNo: body.join_no,
        ...(body.extra !== undefined ? { extra: body.extra } : {}),
      },
      bearer(user.token),
    ),
  );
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

describe("conversations", () => {
  it("lists and returns group DTOs with visibility, lower bound, unread and membership", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("conv-host@example.com", "Host Name");
    const member = await createBearerUser("conv-member@example.com", "Member Name");
    const stranger = await createBearerUser("conv-stranger@example.com", "Stranger");
    await setNickname(host, "发起人");
    await setNickname(member, "阿晴");
    await testEnv.DB.prepare("UPDATE users SET image = ? WHERE id = ?")
      .bind("https://cdn.example/avatar.webp", host.userId)
      .run();

    const activity = await publishOk(host, catalog.locationId);
    const conversationId = activity.viewer?.conversation_id;
    expect(conversationId).toBeTruthy();

    const hostList = (await (await listConversationsReq(host)).json()) as ConversationPage;
    expect(hostList.next_cursor).toBeNull();
    expect(hostList.items).toHaveLength(1);
    const item = hostList.items[0]!;
    expect(item).toMatchObject({
      id: conversationId,
      kind: "activity_group",
      activity_id: activity.id,
      activity: {
        id: activity.id,
        title: "周末老城漫步",
        lifecycle: "pending_confirmation",
        starts_at: activity.starts_at,
        timezone: "Asia/Shanghai",
      },
      peer: null,
      announcement: null,
      membership: { join_no: 1, after_message_id: "0", role: "host" },
      last_read_message_id: "0",
      first_unread_message_id: null,
      unread_count: 0,
      last_message: null,
      can_send: true,
      can_change_announcement: true,
      read_only: false,
      blocked_by_me: false,
      blocked_me: false,
    });

    // Stranger and non-member cannot see the group.
    const strangerList = (await (await listConversationsReq(stranger)).json()) as ConversationPage;
    expect(strangerList.items).toEqual([]);
    expect((await getConversationReq(conversationId!, stranger)).status).toBe(404);
    expect((await getConversationReq(conversationId!, member)).status).toBe(404);

    const first = await postMessageOk(conversationId!, host, {
      op_key: crypto.randomUUID(),
      body: "  欢迎  ",
      context_activity_id: null,
    });
    expect(first.status).toBe(200);
    expect(first.message.body).toBe("欢迎");

    await joinOk(member, activity.id);
    const memberConv = await getConversation(conversationId!, member);
    expect(memberConv.membership).toEqual({
      join_no: 1,
      after_message_id: first.message.id,
      role: "member",
    });
    // Messages before the join lower bound are hidden from list previews and unread.
    expect(memberConv.last_message).toBeNull();
    expect(memberConv.unread_count).toBe(0);
    expect(memberConv.first_unread_message_id).toBeNull();
    const memberMessages = (await (
      await getMessages(conversationId!, member)
    ).json()) as MessagePage;
    expect(memberMessages.items).toEqual([]);

    const second = await postMessageOk(conversationId!, host, {
      op_key: crypto.randomUUID(),
      body: "新消息",
      context_activity_id: null,
    });
    const memberAfter = await getConversation(conversationId!, member);
    expect(memberAfter.unread_count).toBe(1);
    expect(memberAfter.first_unread_message_id).toBe(second.message.id);
    expect(memberAfter.last_message).toMatchObject({
      id: second.message.id,
      kind: "text",
      preview: "新消息",
      sender_nickname: "发起人",
    });

    const memberList = (await (await listConversationsReq(member)).json()) as ConversationPage;
    expect(memberList.items.map((c) => c.id)).toEqual([conversationId]);

    // Leaving revokes visibility in list and by id.
    expect((await activityAction(member, activity.id, "leave")).status).toBe(200);
    expect((await getConversationReq(conversationId!, member)).status).toBe(404);
    const afterLeave = (await (await listConversationsReq(member)).json()) as ConversationPage;
    expect(afterLeave.items).toEqual([]);
  });

  it("orders conversations by last visible message time (created_at fallback) with cursor pagination", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("conv-sort-host@example.com");
    const first = await publishOk(host, catalog.locationId);
    const second = await publishOk(host, catalog.locationId);
    const third = await publishOk(host, catalog.locationId);
    const ids = [
      first.viewer!.conversation_id!,
      second.viewer!.conversation_id!,
      third.viewer!.conversation_id!,
    ];
    const base = Date.now() - 10_000;
    for (let index = 0; index < ids.length; index += 1) {
      await testEnv.DB.prepare("UPDATE conversation SET created_at = ? WHERE id = ?")
        .bind(base + index * 1000, ids[index])
        .run();
    }
    // Deterministic conversation ids for tie-breaking.
    await testEnv.DB.prepare("UPDATE conversation SET id = ? WHERE id = ?")
      .bind("conv-a", ids[0])
      .run();
    await testEnv.DB.prepare("UPDATE conversation SET id = ? WHERE id = ?")
      .bind("conv-b", ids[1])
      .run();
    await testEnv.DB.prepare("UPDATE conversation SET id = ? WHERE id = ?")
      .bind("conv-c", ids[2])
      .run();

    const page1 = (await (await listConversationsReq(host, "?limit=2")).json()) as ConversationPage;
    expect(page1.items.map((c) => c.id)).toEqual(["conv-c", "conv-b"]);
    expect(page1.next_cursor).not.toBeNull();
    const page2 = (await (
      await listConversationsReq(host, `?limit=2&cursor=${encodeURIComponent(page1.next_cursor!)}`)
    ).json()) as ConversationPage;
    expect(page2.items.map((c) => c.id)).toEqual(["conv-a"]);
    expect(page2.next_cursor).toBeNull();

    // A new message moves the oldest conversation to the top.
    await postMessageOk("conv-a", host, { op_key: crypto.randomUUID(), body: "最新" });
    const reordered = (await (await listConversationsReq(host)).json()) as ConversationPage;
    expect(reordered.items.map((c) => c.id)).toEqual(["conv-a", "conv-c", "conv-b"]);

    const badCursor = await listConversationsReq(host, "?cursor=not-a-cursor");
    expect(badCursor.status).toBe(400);
    expect(((await badCursor.json()) as Problem).code).toBe("validation_failed");
    const badLimit = await listConversationsReq(host, "?limit=51");
    expect(badLimit.status).toBe(400);
  });
});

describe("group messages", () => {
  it("paginates before/after with visible lower bounds, dedupes op_key and validates", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("msg-host@example.com");
    const member = await createBearerUser("msg-member@example.com");
    const activity = await publishOk(host, catalog.locationId);
    const cid = activity.viewer!.conversation_id!;

    const sent: Message[] = [];
    for (let index = 1; index <= 5; index += 1) {
      sent.push(
        (await postMessageOk(cid, host, { op_key: crypto.randomUUID(), body: `消息${index}` }))
          .message,
      );
    }

    const latest = (await (await getMessages(cid, host, "?limit=2")).json()) as MessagePage;
    expect(latest.items.map((m) => m.body)).toEqual(["消息4", "消息5"]);
    expect(latest.next_cursor).toBe(sent[3]!.id);

    const older = (await (
      await getMessages(cid, host, `?limit=2&before=${latest.next_cursor}`)
    ).json()) as MessagePage;
    expect(older.items.map((m) => m.body)).toEqual(["消息2", "消息3"]);
    expect(older.next_cursor).toBe(sent[1]!.id);

    const oldest = (await (
      await getMessages(cid, host, `?limit=2&before=${older.next_cursor}`)
    ).json()) as MessagePage;
    expect(oldest.items.map((m) => m.body)).toEqual(["消息1"]);
    expect(oldest.next_cursor).toBeNull();

    const newer = (await (
      await getMessages(cid, host, `?limit=2&after=${sent[1]!.id}`)
    ).json()) as MessagePage;
    expect(newer.items.map((m) => m.body)).toEqual(["消息3", "消息4"]);
    expect(newer.next_cursor).toBe(sent[3]!.id);
    const caughtUp = (await (
      await getMessages(cid, host, `?limit=2&after=${newer.next_cursor}`)
    ).json()) as MessagePage;
    expect(caughtUp.items.map((m) => m.body)).toEqual(["消息5"]);
    expect(caughtUp.next_cursor).toBeNull();

    const both = await getMessages(cid, host, `?before=${sent[2]!.id}&after=${sent[0]!.id}`);
    expect(both.status).toBe(400);
    expect(((await both.json()) as Problem).code).toBe("validation_failed");
    // Visibility (404) precedes explicit query validation.
    const strangerBoth = await getMessages(
      cid,
      await createBearerUser("msg-bound-stranger2@example.com"),
      `?before=${sent[2]!.id}&after=${sent[0]!.id}`,
    );
    expect(strangerBoth.status).toBe(404);
    expect((await getMessages(cid, host, "?limit=0")).status).toBe(400);
    expect((await getMessages(cid, host, "?limit=51")).status).toBe(400);
    expect((await getMessages(cid, host, "?before=abc")).status).toBe(400);

    // op_key replay/conflict, trim normalization and reserved system prefixes.
    const key = crypto.randomUUID();
    const first = await postMessageOk(cid, host, { op_key: key, body: "  hi  " });
    expect(first.status).toBe(200);
    expect(first.message.body).toBe("hi");
    const replay = await postMessageOk(cid, host, { op_key: key, body: "hi" });
    expect(replay.status).toBe(200);
    expect(replay.message.id).toBe(first.message.id);
    const conflict = await postMessageReq(cid, host, { op_key: key, body: "different" });
    expect(conflict.status).toBe(409);
    expect(((await conflict.json()) as Problem).code).toBe("op_key_conflict");
    await joinOk(member, activity.id);
    // Client op_keys are stored per sender, so another sender reusing the same
    // client key gets an independent message.
    const otherSender = await postMessageOk(cid, member, { op_key: key, body: "hi" });
    expect(otherSender.status).toBe(200);
    expect(otherSender.message.id).not.toBe(first.message.id);
    const otherReplay = await postMessageOk(cid, member, { op_key: key, body: " hi " });
    expect(otherReplay.status).toBe(200);
    expect(otherReplay.message.id).toBe(otherSender.message.id);
    const otherConflict = await postMessageReq(cid, member, { op_key: key, body: "different" });
    expect(otherConflict.status).toBe(409);
    expect(((await otherConflict.json()) as Problem).code).toBe("op_key_conflict");
    const storedKeys = await testEnv.DB.prepare(
      "SELECT op_key FROM message WHERE id IN (?, ?) ORDER BY id ASC",
    )
      .bind(Number(first.message.id), Number(otherSender.message.id))
      .all<{ op_key: string }>();
    expect(storedKeys.results?.map((row) => row.op_key)).toEqual([
      `u:${host.userId}:${key}`,
      `u:${member.userId}:${key}`,
    ]);

    const nonEmptyContext = await postMessageReq(cid, host, {
      op_key: crypto.randomUUID(),
      body: "hi",
      context_activity_id: activity.id,
    });
    expect(nonEmptyContext.status).toBe(400);
    const reserved = await postMessageReq(cid, host, {
      op_key: "announcement:99",
      body: "hi",
    });
    expect(reserved.status).toBe(400);
    expect(((await reserved.json()) as Problem).code).toBe("validation_failed");
    const empty = await postMessageReq(cid, host, { op_key: crypto.randomUUID(), body: "   " });
    expect(empty.status).toBe(400);
    expect(((await empty.json()) as Problem).code).toBe("validation_failed");
    const tooLong = await postMessageReq(cid, host, {
      op_key: crypto.randomUUID(),
      body: "x".repeat(2001),
    });
    expect(tooLong.status).toBe(400);

    // Hidden messages keep id/order/sender with body null and empty preview.
    await testEnv.DB.prepare("UPDATE message SET hidden_at = ? WHERE id = ?")
      .bind(Date.now(), Number(first.message.id))
      .run();
    const hiddenPage = (await (await getMessages(cid, host, "?limit=50")).json()) as MessagePage;
    const hidden = hiddenPage.items.find((m) => m.id === first.message.id);
    expect(hidden).toMatchObject({ hidden: true, body: null });
    expect(hidden?.sender?.user_id).toBe(host.userId);
  });

  it("applies join lower bounds, clears read on leave/rejoin, and enforces terminal read-only", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("msg-bound-host@example.com");
    const member = await createBearerUser("msg-bound-member@example.com");
    const stranger = await createBearerUser("msg-bound-stranger@example.com");
    const activity = await publishOk(host, catalog.locationId);
    const cid = activity.viewer!.conversation_id!;
    await postMessageOk(cid, host, { op_key: crypto.randomUUID(), body: "旧1" });
    const m2 = (await postMessageOk(cid, host, { op_key: crypto.randomUUID(), body: "旧2" }))
      .message;

    await joinOk(member, activity.id);
    let conv = await getConversation(cid, member);
    expect(conv.membership).toEqual({ join_no: 1, after_message_id: m2.id, role: "member" });
    expect((await (await getMessages(cid, member)).json()) as MessagePage).toMatchObject({
      items: [],
    });

    const m3 = (await postMessageOk(cid, host, { op_key: crypto.randomUUID(), body: "新3" }))
      .message;
    const memberMessages = (await (await getMessages(cid, member)).json()) as MessagePage;
    expect(memberMessages.items.map((m) => m.id)).toEqual([m3.id]);

    // Member can send; host sees it.
    const memberMsg = (
      await postMessageOk(cid, member, { op_key: crypto.randomUUID(), body: "成员说" })
    ).message;
    const hostPage = (await (await getMessages(cid, host)).json()) as MessagePage;
    expect(
      hostPage.items.some((m) => m.id === memberMsg.id && m.sender?.user_id === member.userId),
    ).toBe(true);

    // Mark read then leave: read position is cleared and group becomes invisible.
    const read = await readReq(cid, member, {
      last_read_message_id: memberMsg.id,
      join_no: 1,
    });
    expect(read.status).toBe(200);
    expect((await activityAction(member, activity.id, "leave")).status).toBe(200);
    expect((await getConversationReq(cid, member)).status).toBe(404);
    expect((await getMessages(cid, member)).status).toBe(404);
    expect(
      (await postMessageReq(cid, member, { op_key: crypto.randomUUID(), body: "hi" })).status,
    ).toBe(404);
    const readRow = await testEnv.DB.prepare(
      "SELECT 1 AS ok FROM conversation_read WHERE conversation_id = ? AND user_id = ?",
    )
      .bind(cid, member.userId)
      .first<{ ok: number }>();
    expect(readRow).toBeNull();

    await joinOk(member, activity.id);
    conv = await getConversation(cid, member);
    expect(conv.membership).toEqual({
      join_no: 2,
      after_message_id: memberMsg.id,
      role: "member",
    });
    expect(conv.last_read_message_id).toBe("0");
    expect(conv.unread_count).toBe(0);
    const m4 = (await postMessageOk(cid, host, { op_key: crypto.randomUUID(), body: "重入后" }))
      .message;
    conv = await getConversation(cid, member);
    expect(conv.unread_count).toBe(1);
    expect(conv.first_unread_message_id).toBe(m4.id);

    // Terminal group stays readable for retained members, but writes are rejected.
    expect((await activityAction(host, activity.id, "cancel")).status).toBe(200);
    const terminalHost = await getConversation(cid, host);
    expect(terminalHost).toMatchObject({
      can_send: false,
      can_change_announcement: false,
      read_only: true,
    });
    expect(terminalHost.activity?.lifecycle).toBe("cancelled");
    const terminalMember = await getConversation(cid, member);
    expect(terminalMember).toMatchObject({ can_send: false, read_only: true });
    expect((await getMessages(cid, member)).status).toBe(200);
    // Validation precedes the terminal-state rejection.
    const invalidTerminal = await postMessageReq(cid, host, {
      op_key: crypto.randomUUID(),
      body: "  ",
    });
    expect(invalidTerminal.status).toBe(400);
    const terminalSend = await postMessageReq(cid, member, {
      op_key: crypto.randomUUID(),
      body: "不能发",
    });
    expect(terminalSend.status).toBe(409);
    expect(((await terminalSend.json()) as Problem).code).toBe("group_read_only");
    // Retained member can still advance read state in a terminal group.
    const terminalRead = await readReq(cid, member, {
      last_read_message_id: m4.id,
      join_no: 2,
    });
    expect(terminalRead.status).toBe(200);
    expect(await terminalRead.json()).toMatchObject({
      last_read_message_id: m4.id,
      unread_count: 0,
    });
    // Stranger still cannot read or send.
    expect((await getConversationReq(cid, stranger)).status).toBe(404);
    expect((await getMessages(cid, stranger)).status).toBe(404);
  });
});

describe("announcements and read state", () => {
  it("updates/withdraws announcements atomically without storing old bodies", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("ann-host@example.com");
    const member = await createBearerUser("ann-member@example.com");
    const stranger = await createBearerUser("ann-stranger@example.com");
    const activity = await publishOk(host, catalog.locationId);
    const cid = activity.viewer!.conversation_id!;

    const v1 = await putAnnouncementReq(cid, host, { body: "  集合点在南门牌坊  " });
    expect(v1.status).toBe(200);
    const conv1 = (await v1.json()) as Conversation;
    expect(conv1.announcement).toMatchObject({ body: "集合点在南门牌坊", revision: 1 });
    expect(conv1.announcement?.updated_at).toBeTruthy();
    const event1 = await testEnv.DB.prepare(
      "SELECT id FROM message WHERE conversation_id = ? AND op_key = 'announcement:1'",
    )
      .bind(cid)
      .first<{ id: number }>();
    expect(event1).toBeTruthy();

    await joinOk(member, activity.id);
    const v2 = await putAnnouncementReq(cid, host, { body: "新公告" });
    expect(v2.status).toBe(200);
    const conv2 = (await v2.json()) as Conversation;
    expect(conv2.announcement).toMatchObject({ body: "新公告", revision: 2 });

    const events = await testEnv.DB.prepare(
      `SELECT id, kind, op_key, sender_user_id, body, context_activity_id
         FROM message WHERE conversation_id = ? ORDER BY id ASC`,
    )
      .bind(cid)
      .all<{
        id: number;
        kind: string;
        op_key: string;
        sender_user_id: string | null;
        body: string | null;
        context_activity_id: string | null;
      }>();
    expect(events.results?.map(({ id: _id, ...row }) => row)).toEqual([
      {
        kind: "announcement_changed",
        op_key: "announcement:1",
        sender_user_id: null,
        body: null,
        context_activity_id: null,
      },
      {
        kind: "announcement_changed",
        op_key: "announcement:2",
        sender_user_id: null,
        body: null,
        context_activity_id: null,
      },
    ]);
    const event1Id = String(events.results![0]!.id);
    const event2Id = String(events.results![1]!.id);
    const storedBodies = await testEnv.DB.prepare(
      "SELECT body FROM message WHERE conversation_id = ? AND body IS NOT NULL",
    )
      .bind(cid)
      .all<{ body: string }>();
    expect(storedBodies.results).toEqual([]);
    const current = await testEnv.DB.prepare(
      "SELECT announcement_body FROM conversation WHERE id = ?",
    )
      .bind(cid)
      .first<{ announcement_body: string }>();
    expect(current?.announcement_body).toBe("新公告");

    // Member joined after v1, so only v2 event is above the lower bound; the
    // current announcement itself is still visible.
    const memberConv = await getConversation(cid, member);
    expect(memberConv.membership?.after_message_id).toBe(event1Id);
    expect(memberConv.announcement?.body).toBe("新公告");
    expect(memberConv.unread_count).toBe(1);
    expect(memberConv.first_unread_message_id).toBe(event2Id);

    const withdrawn = await putAnnouncementReq(cid, host, { body: null });
    expect(withdrawn.status).toBe(200);
    const conv3 = (await withdrawn.json()) as Conversation;
    expect(conv3.announcement).toBeNull();
    const withdrawal = await testEnv.DB.prepare(
      "SELECT kind, op_key FROM message WHERE conversation_id = ? ORDER BY id DESC LIMIT 1",
    )
      .bind(cid)
      .first<{ kind: string; op_key: string }>();
    expect(withdrawal).toEqual({ kind: "announcement_withdrawn", op_key: "announcement:3" });

    expect((await putAnnouncementReq(cid, host, { body: "" })).status).toBe(400);
    expect((await putAnnouncementReq(cid, host, { body: "   " })).status).toBe(400);
    expect((await putAnnouncementReq(cid, host, { body: "x".repeat(501) })).status).toBe(400);
    expect((await putAnnouncementReq(cid, host, { body: "ok", extra: true })).status).toBe(400);
    const forbidden = await putAnnouncementReq(cid, member, { body: "成员不能改" });
    expect(forbidden.status).toBe(403);
    expect(((await forbidden.json()) as Problem).code).toBe("forbidden");
    expect((await putAnnouncementReq(cid, stranger, { body: "x" })).status).toBe(404);

    // Direct conversations are not announcement targets.
    const ask = await askHostReq(member, activity.id, {
      op_key: crypto.randomUUID(),
      body: "问一下",
    });
    expect(ask.status).toBe(200);
    const directId = ((await ask.json()) as { conversation_id: string }).conversation_id;
    expect((await putAnnouncementReq(directId, member, { body: "x" })).status).toBe(404);

    // Terminal priority: validation (400) -> host permission (403) -> terminal (409).
    expect((await activityAction(host, activity.id, "cancel")).status).toBe(200);
    const terminalInvalid = await putAnnouncementReq(cid, host, { body: "  " });
    expect(terminalInvalid.status).toBe(400);
    const terminalForbidden = await putAnnouncementReq(cid, member, { body: "x" });
    expect(terminalForbidden.status).toBe(403);
    const terminalReadOnly = await putAnnouncementReq(cid, host, { body: "x" });
    expect(terminalReadOnly.status).toBe(409);
    expect(((await terminalReadOnly.json()) as Problem).code).toBe("group_read_only");
  });

  it("enforces join_no generation and monotonic forward-only read positions", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("read-host@example.com");
    const member = await createBearerUser("read-member@example.com");
    const stranger = await createBearerUser("read-stranger@example.com");
    const activity = await publishOk(host, catalog.locationId);
    const cid = activity.viewer!.conversation_id!;
    await joinOk(member, activity.id);
    const m1 = (await postMessageOk(cid, host, { op_key: crypto.randomUUID(), body: "1" })).message;
    const m2 = (await postMessageOk(cid, host, { op_key: crypto.randomUUID(), body: "2" })).message;
    const m3 = (await postMessageOk(cid, host, { op_key: crypto.randomUUID(), body: "3" })).message;

    const wrong = await readReq(cid, member, { last_read_message_id: m2.id, join_no: 2 });
    expect(wrong.status).toBe(409);
    const wrongBody = (await wrong.json()) as Problem;
    expect(wrongBody.code).toBe("stale_membership");
    expect(wrongBody.current_join_no).toBe(1);

    const missingJoin = await readReq(cid, member, { last_read_message_id: m2.id });
    expect(missingJoin.status).toBe(409);

    const forward = await readReq(cid, member, { last_read_message_id: m2.id, join_no: 1 });
    expect(forward.status).toBe(200);
    expect(await forward.json()).toEqual({ last_read_message_id: m2.id, unread_count: 1 });

    // Backward submission is a no-op.
    const backward = await readReq(cid, member, { last_read_message_id: m1.id, join_no: 1 });
    expect(backward.status).toBe(200);
    expect(await backward.json()).toEqual({ last_read_message_id: m2.id, unread_count: 1 });

    const allRead = await readReq(cid, member, { last_read_message_id: m3.id, join_no: 1 });
    expect(await allRead.json()).toEqual({ last_read_message_id: m3.id, unread_count: 0 });

    // Host uses synthetic generation 1.
    const hostRead = await readReq(cid, host, { last_read_message_id: m1.id, join_no: 1 });
    expect(hostRead.status).toBe(200);
    const hostWrong = await readReq(cid, host, { last_read_message_id: m2.id, join_no: 2 });
    expect(hostWrong.status).toBe(409);
    expect(((await hostWrong.json()) as Problem).current_join_no).toBe(1);

    // Leave + rejoin creates generation 2; old generation read is stale.
    expect((await activityAction(member, activity.id, "leave")).status).toBe(200);
    await joinOk(member, activity.id);
    const stale = await readReq(cid, member, { last_read_message_id: m3.id, join_no: 1 });
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as Problem).current_join_no).toBe(2);
    const fresh = await readReq(cid, member, { last_read_message_id: m3.id, join_no: 2 });
    expect(fresh.status).toBe(200);
    expect(await fresh.json()).toMatchObject({ last_read_message_id: m3.id });

    // Invalid payloads and non-members.
    expect((await readReq(cid, member, { last_read_message_id: "abc", join_no: 2 })).status).toBe(
      400,
    );
    expect((await readReq(cid, member, { last_read_message_id: "-1", join_no: 2 })).status).toBe(
      400,
    );
    expect(
      (await readReq(cid, member, { last_read_message_id: m1.id, join_no: 2, extra: 1 })).status,
    ).toBe(400);
    const strangerRead = await readReq(cid, stranger, { last_read_message_id: m1.id, join_no: 1 });
    expect(strangerRead.status).toBe(404);
    const strangerRow = await testEnv.DB.prepare(
      "SELECT 1 AS ok FROM conversation_read WHERE conversation_id = ? AND user_id = ?",
    )
      .bind(cid, stranger.userId)
      .first<{ ok: number }>();
    expect(strangerRow).toBeNull();
  });

  it("returns real direct, group and notice unread totals", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("unread-host@example.com");
    const member = await createBearerUser("unread-member@example.com");
    const activity = await publishOk(host, catalog.locationId);
    const cid = activity.viewer!.conversation_id!;
    await joinOk(member, activity.id);

    const ask = await askHostReq(member, activity.id, {
      op_key: crypto.randomUUID(),
      body: "首问",
    });
    expect(ask.status).toBe(200);

    // One formal notice row for the host (notice APIs are task #24).
    const eventId = crypto.randomUUID();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        `INSERT INTO activity_notice_event
           (id, activity_id, kind, occurrence_key, occurred_at, created_at, facts)
         VALUES (?, ?, 'confirmed', ?, ?, ?, '{}')`,
      ).bind(eventId, activity.id, `test:${eventId}`, Date.now(), Date.now()),
      testEnv.DB.prepare(
        "INSERT INTO activity_notice (event_id, user_id, created_at) VALUES (?, ?, ?)",
      ).bind(eventId, host.userId, Date.now()),
    ]);

    const hostUnread = (await (
      await trpcResponse(trpcGet(api, "me.unread", null, bearer(host.token)))
    ).json()) as { total: number; direct: number; activity_group: number; notices: number };
    expect(hostUnread).toEqual({ total: 2, direct: 1, activity_group: 0, notices: 1 });

    await postMessageOk(cid, host, { op_key: crypto.randomUUID(), body: "群消息" });
    const memberUnread = (await (
      await trpcResponse(trpcGet(api, "me.unread", null, bearer(member.token)))
    ).json()) as { total: number; direct: number; activity_group: number; notices: number };
    expect(memberUnread).toEqual({ total: 1, direct: 0, activity_group: 1, notices: 0 });

    // Reading the direct conversation clears the host's direct unread only.
    const hostConv = await getConversation(
      ((await ask.json()) as { conversation_id: string }).conversation_id,
      host,
    );
    const directMsgId = hostConv.last_message!.id;
    const directRead = await readReq(hostConv.id, host, {
      last_read_message_id: directMsgId,
      join_no: 99,
    });
    expect(directRead.status).toBe(200);
    expect(await directRead.json()).toMatchObject({
      last_read_message_id: directMsgId,
      unread_count: 0,
    });
    const hostAfter = (await (
      await trpcResponse(trpcGet(api, "me.unread", null, bearer(host.token)))
    ).json()) as { total: number; direct: number; activity_group: number; notices: number };
    expect(hostAfter).toEqual({ total: 1, direct: 0, activity_group: 0, notices: 1 });
  });
});
