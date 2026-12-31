/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import { bearer, createBearerUser, seedCatalog, testEnv, type BearerUser } from "./helpers";
import { api, readTrpc, trpcData, trpcGet, trpcPost, trpcProblem } from "./trpc-test-helpers";

interface Problem {
  code: string;
  status: number;
  errors?: { path: string; code: string }[];
}

interface Conversation {
  id: string;
  kind: "activity_group" | "direct";
  last_message: { id: string; preview: string; created_at: string } | null;
  created_at: string;
  updated_at: string;
}

interface ConversationPage {
  items: Conversation[];
  next_cursor: string | null;
  synced_at: string;
}

interface ActivityDetail {
  id: string;
  plan_revision: number;
  updated_at: string;
  viewer: { conversation_id: string | null } | null;
}

interface Message {
  id: string;
  created_at: string;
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

async function publishOk(
  host: BearerUser,
  locationId: string,
  overrides: Record<string, unknown> = {},
): Promise<ActivityDetail> {
  const res = await trpcResponse(
    trpcPost(
      api,
      "activities.publish",
      {
        requestKey: crypto.randomUUID(),
        title: "增量同步活动",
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
  return (await res.json()) as ActivityDetail;
}

function activityAction(
  user: BearerUser,
  activityId: string,
  name: string,
  body: Record<string, unknown> = {},
): Promise<TestResponse> {
  if (name.startsWith("members/") && name.endsWith("/remove")) {
    return trpcResponse(
      trpcPost(
        api,
        "activities.removeMember",
        { id: activityId, userId: name.slice("members/".length, -"/remove".length) },
        bearer(user.token),
      ),
    );
  }
  if (name === "ask-host") {
    return trpcResponse(
      trpcPost(
        api,
        "conversations.askHost",
        { activityId, opKey: body.op_key, body: body.body },
        bearer(user.token),
      ),
    );
  }
  return trpcResponse(
    trpcPost(
      api,
      `activities.${name}`,
      {
        id: activityId,
        ...(body.plan_revision !== undefined ? { planRevision: body.plan_revision } : {}),
      },
      bearer(user.token),
    ),
  );
}

function queryInput(query: string): Record<string, unknown> {
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  const input: Record<string, unknown> = { limit: 20, cursor: null, updatedSince: null };
  if (params.has("limit")) input.limit = Number(params.get("limit"));
  if (params.has("cursor")) input.cursor = params.get("cursor");
  if (params.has("updated_since")) input.updatedSince = params.get("updated_since");
  return input;
}

function listReq(user: BearerUser, query = ""): Promise<TestResponse> {
  return trpcResponse(trpcGet(api, "conversations.list", queryInput(query), bearer(user.token)));
}

async function listOk(user: BearerUser, query = ""): Promise<ConversationPage> {
  const res = await listReq(user, query);
  if (res.status !== 200) throw new Error(`list failed ${res.status} ${await res.text()}`);
  return (await res.json()) as ConversationPage;
}

async function getConversation(id: string, user: BearerUser): Promise<Conversation> {
  const res = await trpcResponse(trpcGet(api, "conversations.get", { id }, bearer(user.token)));
  if (res.status !== 200) throw new Error(`get failed ${res.status} ${await res.text()}`);
  return (await res.json()) as Conversation;
}

async function sendOk(conversationId: string, user: BearerUser, body: string): Promise<Message> {
  const res = await trpcResponse(
    trpcPost(
      api,
      "conversations.sendMessage",
      { conversationId, opKey: crypto.randomUUID(), body, contextActivityId: null },
      bearer(user.token),
    ),
    (data) => (data as { message: Message }).message,
  );
  if (res.status !== 200) throw new Error(`send failed ${res.status} ${await res.text()}`);
  return (await res.json()) as Message;
}

function encodeLegacyCursor(sortAt: number, id: string): string {
  const bytes = new TextEncoder().encode(JSON.stringify([sortAt, id]));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, "");
}

async function setConversationTimes(id: string, updatedAt: number, createdAt?: number) {
  if (createdAt === undefined) {
    await testEnv.DB.prepare("UPDATE conversation SET updated_at = ? WHERE id = ?")
      .bind(updatedAt, id)
      .run();
  } else {
    await testEnv.DB.prepare("UPDATE conversation SET updated_at = ?, created_at = ? WHERE id = ?")
      .bind(updatedAt, createdAt, id)
      .run();
  }
}

describe("conversation incremental sync (#75)", () => {
  it("returns updated_at and a stable synced_at, and filters updated_since inclusively", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("sync-list-host@example.com");
    const created = [
      await publishOk(host, catalog.locationId, { title: "活动 A" }),
      await publishOk(host, catalog.locationId, { title: "活动 B" }),
      await publishOk(host, catalog.locationId, { title: "活动 C" }),
    ];
    const base = Date.parse("2026-12-01T00:00:00.000Z");
    const ids = ["conv-a", "conv-b", "conv-c"];
    for (let index = 0; index < created.length; index += 1) {
      const cid = created[index]!.viewer!.conversation_id!;
      await testEnv.DB.prepare(
        "UPDATE conversation SET id = ?, created_at = ?, updated_at = ? WHERE id = ?",
      )
        .bind(ids[index], base + index * 1000, base + index * 1000, cid)
        .run();
    }

    // Default list (no updated_since) keeps sort order and returns a server watermark.
    const page1 = await listOk(host, "?limit=2");
    expect(page1.items.map((c) => c.id)).toEqual(["conv-c", "conv-b"]);
    expect(page1.next_cursor).not.toBeNull();
    expect(Number.isFinite(Date.parse(page1.synced_at))).toBe(true);
    expect(Date.parse(page1.items[0]!.updated_at)).toBe(base + 2000);
    expect(Date.parse(page1.items[1]!.updated_at)).toBe(base + 1000);
    const page2 = await listOk(host, `?limit=2&cursor=${encodeURIComponent(page1.next_cursor!)}`);
    expect(page2.items.map((c) => c.id)).toEqual(["conv-a"]);
    expect(page2.next_cursor).toBeNull();
    // All pages of one pagination sequence share the same synced_at.
    expect(page2.synced_at).toBe(page1.synced_at);

    // Inclusive boundary: updated_at == updated_since is returned.
    const boundary = await listOk(
      host,
      `?updated_since=${encodeURIComponent(new Date(base + 1000).toISOString())}`,
    );
    expect(boundary.items.map((c) => c.id)).toEqual(["conv-c", "conv-b"]);
    expect(boundary.items.every((c) => Date.parse(c.updated_at) >= base + 1000)).toBe(true);

    // ISO offset form is accepted and converted to the same instant.
    const withOffset = await listOk(
      host,
      `?updated_since=${encodeURIComponent("2026-12-01T08:00:01+08:00")}`,
    );
    expect(withOffset.items.map((c) => c.id)).toEqual(["conv-c", "conv-b"]);

    // Strictly newer than conv-b excludes it.
    const newer = await listOk(
      host,
      `?updated_since=${encodeURIComponent(new Date(base + 1001).toISOString())}`,
    );
    expect(newer.items.map((c) => c.id)).toEqual(["conv-c"]);

    // The filter combines with cursor pagination and keeps one synced_at.
    const filtered1 = await listOk(
      host,
      `?limit=1&updated_since=${encodeURIComponent(new Date(base + 1000).toISOString())}`,
    );
    expect(filtered1.items.map((c) => c.id)).toEqual(["conv-c"]);
    expect(filtered1.next_cursor).not.toBeNull();
    const filtered2 = await listOk(
      host,
      `?limit=1&updated_since=${encodeURIComponent(new Date(base + 1000).toISOString())}&cursor=${encodeURIComponent(filtered1.next_cursor!)}`,
    );
    expect(filtered2.items.map((c) => c.id)).toEqual(["conv-b"]);
    expect(filtered2.next_cursor).toBeNull();
    expect(filtered2.synced_at).toBe(filtered1.synced_at);

    // A pre-#75 cursor without the watermark still works.
    const legacy = await listOk(
      host,
      `?cursor=${encodeURIComponent(encodeLegacyCursor(base + 1000, "conv-b"))}`,
    );
    expect(legacy.items.map((c) => c.id)).toEqual(["conv-a"]);
    expect(Number.isFinite(Date.parse(legacy.synced_at))).toBe(true);

    // Validation: malformed timestamp is 400 validation_failed.
    for (const bad of ["not-a-date", "2026-12-01", ""]) {
      const res = await listReq(host, `?updated_since=${encodeURIComponent(bad)}`);
      expect(res.status).toBe(400);
      expect(((await res.json()) as Problem).code).toBe("validation_failed");
    }
  });

  it("message inserts bump updated_at, including hidden previews and system events", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("sync-msg-host@example.com");
    const member = await createBearerUser("sync-msg-member@example.com");
    const activity = await publishOk(host, catalog.locationId);
    const cid = activity.viewer!.conversation_id!;
    await activityAction(member, activity.id, "join", { plan_revision: 1 });

    // Ordinary group text insert touches conversation.updated_at.
    await setConversationTimes(cid, 1000);
    const sent = await sendOk(cid, host, "新消息");
    let conv = await getConversation(cid, host);
    expect(conv.updated_at).toBe(sent.created_at);
    expect(Date.parse(conv.updated_at)).toBeGreaterThan(1000);

    // Hiding the last message empties its preview but keeps insertion time.
    await testEnv.DB.prepare("UPDATE message SET hidden_at = ? WHERE id = ?")
      .bind(Date.now(), Number(sent.id))
      .run();
    conv = await getConversation(cid, host);
    expect(conv.last_message).toMatchObject({ id: sent.id, preview: "" });
    expect(conv.updated_at).toBe(sent.created_at);
    const listed = await listOk(host);
    expect(listed.items.find((c) => c.id === cid)?.updated_at).toBe(sent.created_at);

    // Announcement change and withdrawal insert system messages and bump it.
    await setConversationTimes(cid, 1000);
    const announced = await trpcResponse(
      trpcPost(
        api,
        "conversations.updateAnnouncement",
        { id: cid, body: "集合点在南门" },
        bearer(host.token),
      ),
    );
    expect(announced.status).toBe(200);
    const announcedConv = (await announced.json()) as Conversation;
    expect(Date.parse(announcedConv.updated_at)).toBeGreaterThan(1000);
    const event = await testEnv.DB.prepare(
      "SELECT created_at FROM message WHERE conversation_id = ? AND kind = 'announcement_changed'",
    )
      .bind(cid)
      .first<{ created_at: number }>();
    expect(announcedConv.updated_at).toBe(new Date(event!.created_at).toISOString());

    await setConversationTimes(cid, 1000);
    const withdrawn = await trpcResponse(
      trpcPost(
        api,
        "conversations.updateAnnouncement",
        { id: cid, body: null },
        bearer(host.token),
      ),
    );
    expect(withdrawn.status).toBe(200);
    const withdrawnConv = (await withdrawn.json()) as Conversation;
    expect(Date.parse(withdrawnConv.updated_at)).toBeGreaterThan(1000);
    const withdrawal = await testEnv.DB.prepare(
      "SELECT created_at FROM message WHERE conversation_id = ? AND kind = 'announcement_withdrawn'",
    )
      .bind(cid)
      .first<{ created_at: number }>();
    expect(withdrawnConv.updated_at).toBe(new Date(withdrawal!.created_at).toISOString());

    // Confirmation inserts the activity_confirmed system message and bumps it.
    await setConversationTimes(cid, 1000);
    const confirmed = await activityAction(host, activity.id, "confirm", { plan_revision: 1 });
    expect(confirmed.status).toBe(200);
    const confirmedConv = await getConversation(cid, host);
    expect(Date.parse(confirmedConv.updated_at)).toBeGreaterThan(1000);
    const confirmMessage = await testEnv.DB.prepare(
      "SELECT created_at FROM message WHERE conversation_id = ? AND kind = 'activity_confirmed'",
    )
      .bind(cid)
      .first<{ created_at: number }>();
    expect(confirmedConv.updated_at).toBe(new Date(confirmMessage!.created_at).toISOString());

    // Edit and cancel of the activity also touch the group conversation.
    const second = await publishOk(host, catalog.locationId, { title: "可编辑活动" });
    const secondCid = second.viewer!.conversation_id!;
    await setConversationTimes(secondCid, 1000);
    const edited = await trpcResponse(
      trpcPost(
        api,
        "activities.patch",
        { id: second.id, planRevision: 1, title: "改名后活动" },
        bearer(host.token),
      ),
    );
    expect(edited.status).toBe(200);
    expect(Date.parse((await getConversation(secondCid, host)).updated_at)).toBeGreaterThan(1000);
    await setConversationTimes(secondCid, 1000);
    const cancelled = await activityAction(host, second.id, "cancel");
    expect(cancelled.status).toBe(200);
    expect(Date.parse((await getConversation(secondCid, host)).updated_at)).toBeGreaterThan(1000);
  });

  it("DM request and direct text bump direct conversation updated_at", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("sync-dm-host@example.com");
    const asker = await createBearerUser("sync-dm-asker@example.com");
    const activity = await publishOk(host, catalog.locationId);

    const ask = await activityAction(asker, activity.id, "ask-host", {
      op_key: crypto.randomUUID(),
      body: "想问一下集合点",
    });
    expect(ask.status).toBe(200);
    const askBody = (await ask.json()) as { conversation_id: string; message: Message };
    const cid = askBody.conversation_id;
    let conv = await getConversation(cid, asker);
    expect(conv.updated_at).toBe(askBody.message.created_at);

    await setConversationTimes(cid, 1000);
    const reply = await sendOk(cid, host, "南门牌坊");
    conv = await getConversation(cid, asker);
    expect(conv.updated_at).toBe(reply.created_at);
  });

  it("membership join/leave/rejoin/remove bump activity and group conversation updated_at", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("sync-member-host@example.com");
    const member = await createBearerUser("sync-member-member@example.com");
    const activity = await publishOk(host, catalog.locationId);
    const cid = activity.viewer!.conversation_id!;

    async function resetTimes() {
      await testEnv.DB.batch([
        testEnv.DB.prepare("UPDATE activity SET updated_at = 1000 WHERE id = ?").bind(activity.id),
        testEnv.DB.prepare("UPDATE conversation SET updated_at = 1000 WHERE id = ?").bind(cid),
      ]);
    }

    await resetTimes();
    const joined = await activityAction(member, activity.id, "join", { plan_revision: 1 });
    expect(joined.status).toBe(200);
    const joinedDetail = (await joined.json()) as ActivityDetail;
    expect(Date.parse(joinedDetail.updated_at)).toBeGreaterThan(1000);
    let conv = await getConversation(cid, host);
    expect(Date.parse(conv.updated_at)).toBeGreaterThan(1000);
    expect(conv.updated_at).toBe(joinedDetail.updated_at);
    const afterJoin = await listOk(
      host,
      `?updated_since=${encodeURIComponent(new Date(500).toISOString())}`,
    );
    expect(afterJoin.items.map((c) => c.id)).toEqual([cid]);

    await resetTimes();
    const left = await activityAction(member, activity.id, "leave");
    expect(left.status).toBe(200);
    const leftDetail = (await left.json()) as ActivityDetail;
    expect(Date.parse(leftDetail.updated_at)).toBeGreaterThan(1000);
    conv = await getConversation(cid, host);
    expect(Date.parse(conv.updated_at)).toBeGreaterThan(1000);

    await resetTimes();
    const rejoined = await activityAction(member, activity.id, "join", { plan_revision: 1 });
    expect(rejoined.status).toBe(200);
    const rejoinedDetail = (await rejoined.json()) as ActivityDetail;
    expect(Date.parse(rejoinedDetail.updated_at)).toBeGreaterThan(1000);
    conv = await getConversation(cid, host);
    expect(Date.parse(conv.updated_at)).toBeGreaterThan(1000);

    await resetTimes();
    const removed = await activityAction(host, activity.id, `members/${member.userId}/remove`);
    expect(removed.status).toBe(200);
    const hostDetail = (await (
      await trpcResponse(trpcGet(api, "activities.get", { id: activity.id }, bearer(host.token)))
    ).json()) as ActivityDetail;
    expect(Date.parse(hostDetail.updated_at)).toBeGreaterThan(1000);
    conv = await getConversation(cid, host);
    expect(Date.parse(conv.updated_at)).toBeGreaterThan(1000);

    // Idempotent leave by a non-member must not touch timestamps.
    await resetTimes();
    const noop = await activityAction(member, activity.id, "leave");
    expect(noop.status).toBe(200);
    const noopConv = await getConversation(cid, host);
    expect(noopConv.updated_at).toBe(new Date(1000).toISOString());
    const noopDetail = (await (
      await trpcResponse(trpcGet(api, "activities.get", { id: activity.id }, bearer(host.token)))
    ).json()) as ActivityDetail;
    expect(noopDetail.updated_at).toBe(new Date(1000).toISOString());
  });
});
