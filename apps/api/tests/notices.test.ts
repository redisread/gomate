/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import { bearer, createBearerUser, seedCatalog, testEnv, type BearerUser } from "./helpers";
import { api, readTrpc, trpcData, trpcGet, trpcPost, trpcProblem } from "./trpc-test-helpers";

interface Problem {
  code: string;
  status: number;
}

interface Notice {
  id: string;
  kind: string;
  activity: {
    id: string;
    title: string;
    starts_at: string;
    ends_at: string;
    timezone: string;
    primary_location_name: string;
  };
  occurred_at: string;
  created_at: string;
  read_at: string | null;
  facts: Record<string, unknown>;
}

interface NoticePage {
  items: Notice[];
  next_cursor: string | null;
  unread_count: number;
}

async function seedActivity(
  host: BearerUser,
  locationId: string,
  title = "周末老城漫步",
): Promise<string> {
  const id = crypto.randomUUID();
  const startsAt = Date.now() + 48 * 3600_000;
  await testEnv.DB.prepare(
    `INSERT INTO activity
       (id, host_user_id, primary_location_id, is_multi_stop, type, title, description,
        starts_at, ends_at, timezone, capacity, recruitment_open, plan_revision, created_at, updated_at)
     SELECT ?, ?, ?, 0, 'citywalk', ?, '', ?, ?, r.timezone, 4, 1, 1, ?, ?
       FROM location l JOIN region r ON r.id = l.region_id WHERE l.id = ?`,
  )
    .bind(
      id,
      host.userId,
      locationId,
      title,
      startsAt,
      startsAt + 3600_000,
      Date.now(),
      Date.now(),
      locationId,
    )
    .run();
  return id;
}

interface SeedNoticeInput {
  eventId: string;
  activityId: string;
  kind: string;
  occurrenceKey: string;
  occurredAt: number;
  createdAt: number;
  facts: Record<string, unknown>;
  recipients: { userId: string; readAt?: number | null }[];
}

async function seedNotice(input: SeedNoticeInput): Promise<void> {
  const statements = [
    testEnv.DB.prepare(
      `INSERT INTO activity_notice_event
         (id, activity_id, kind, occurrence_key, occurred_at, created_at, facts)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      input.eventId,
      input.activityId,
      input.kind,
      input.occurrenceKey,
      input.occurredAt,
      input.createdAt,
      JSON.stringify(input.facts),
    ),
    ...input.recipients.map((recipient) =>
      testEnv.DB.prepare(
        "INSERT INTO activity_notice (event_id, user_id, created_at, read_at) VALUES (?, ?, ?, ?)",
      ).bind(input.eventId, recipient.userId, input.createdAt, recipient.readAt ?? null),
    ),
  ];
  await testEnv.DB.batch(statements);
}

type TestResponse = Pick<Response, "status" | "headers" | "json" | "text">;

async function trpcResponse(request: Promise<Response>): Promise<TestResponse> {
  const response = await request;
  const item = await readTrpc(response);
  const problem = item.error ? trpcProblem(item) : undefined;
  const body = item.result ? trpcData(item) : problem;
  return {
    status: response.status === 200 && problem?.httpStatus ? problem.httpStatus : response.status,
    headers: response.headers,
    json: async <T>() => body as T,
    text: async () => JSON.stringify(body),
  };
}

function noticeReq(path: string, user: BearerUser, init: RequestInit = {}): Promise<TestResponse> {
  const headers = bearer(user.token);
  const method = init.method ?? "GET";
  const parts = path.split("?", 2);
  const pathname = parts[0] ?? "";
  const query = parts[1] ?? "";
  if (pathname === "/v1/notices/read-all") {
    return trpcResponse(trpcPost(api, "notices.markAllRead", null, headers));
  }
  const readMatch = /^\/v1\/notices\/([^/]+)\/read$/u.exec(pathname);
  if (readMatch && method === "POST") {
    return trpcResponse(trpcPost(api, "notices.markRead", { id: readMatch[1]! }, headers));
  }
  if (pathname === "/v1/notices" && method === "GET") {
    const params = new URLSearchParams(query);
    return trpcResponse(
      trpcGet(
        api,
        "notices.list",
        {
          limit: params.has("limit") ? Number(params.get("limit")) : 20,
          cursor: params.get("cursor"),
        },
        headers,
      ),
    );
  }
  const detailMatch = /^\/v1\/notices\/([^/]+)$/u.exec(pathname);
  if (detailMatch && method === "GET") {
    return trpcResponse(trpcGet(api, "notices.get", { id: detailMatch[1]! }, headers));
  }
  return trpcResponse(trpcGet(api, "notices.unknown", null, headers));
}

describe("formal notices API", () => {
  it("lists by created_at DESC, id DESC with independent unread_count and cursor paging", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("notice-host@example.com");
    const other = await createBearerUser("notice-other@example.com");
    const activityId = await seedActivity(host, catalog.locationId);
    const occurred = Date.parse("2026-12-20T08:00:00.000Z");
    await seedNotice({
      eventId: "event-a",
      activityId,
      kind: "confirmed",
      occurrenceKey: "occ-a",
      occurredAt: occurred,
      createdAt: 2000,
      facts: {
        plan_revision: 1,
        starts_at: Date.parse("2026-12-21T08:00:00.000Z"),
        ends_at: Date.parse("2026-12-21T11:00:00.000Z"),
        timezone: "Asia/Shanghai",
        location_name: "南头古城",
      },
      recipients: [{ userId: host.userId }],
    });
    await seedNotice({
      eventId: "event-b",
      activityId,
      kind: "cancelled",
      occurrenceKey: "occ-b",
      occurredAt: occurred + 1000,
      createdAt: 2000,
      facts: {
        plan_revision: 2,
        starts_at: occurred,
        ends_at: occurred + 3600_000,
        timezone: "Asia/Shanghai",
        location_name: "南头古城",
      },
      recipients: [{ userId: host.userId }],
    });
    await seedNotice({
      eventId: "event-z",
      activityId,
      kind: "member_removed",
      occurrenceKey: "occ-z",
      occurredAt: occurred + 2000,
      createdAt: 3000,
      facts: { starts_at: occurred, timezone: "Asia/Shanghai", location_name: "南头古城" },
      recipients: [{ userId: host.userId }],
    });

    const firstRes = await noticeReq("/v1/notices?limit=2", host);
    expect(firstRes.status).toBe(200);
    const first = (await firstRes.json()) as NoticePage;
    expect(first.items.map((n) => n.id)).toEqual(["event-z", "event-b"]);
    expect(first.unread_count).toBe(3);
    expect(first.next_cursor).toBeTruthy();
    expect(first.items[0]).toMatchObject({
      id: "event-z",
      kind: "member_removed",
      occurred_at: new Date(occurred + 2000).toISOString(),
      created_at: new Date(3000).toISOString(),
      read_at: null,
      activity: {
        id: activityId,
        title: "周末老城漫步",
        timezone: "Asia/Shanghai",
        primary_location_name: "南头古城",
      },
    });

    const secondRes = await noticeReq(
      `/v1/notices?limit=2&cursor=${encodeURIComponent(first.next_cursor!)}`,
      host,
    );
    expect(secondRes.status).toBe(200);
    const second = (await secondRes.json()) as NoticePage;
    expect(second.items.map((n) => n.id)).toEqual(["event-a"]);
    expect(second.next_cursor).toBeNull();
    expect(second.unread_count).toBe(3);

    // Tie on created_at resolves by id DESC.
    const tied = await noticeReq("/v1/notices?limit=50", host);
    expect(((await tied.json()) as NoticePage).items.map((n) => n.id)).toEqual([
      "event-z",
      "event-b",
      "event-a",
    ]);

    // Current activity snapshot is read on every request; facts stay historical.
    await testEnv.DB.prepare("UPDATE activity SET title = ? WHERE id = ?")
      .bind("更新后的活动标题", activityId)
      .run();
    await testEnv.DB.prepare("UPDATE location SET name = ? WHERE id = ?")
      .bind("更新后的地点", catalog.locationId)
      .run();
    const detail = (await (await noticeReq("/v1/notices/event-a", host)).json()) as Notice;
    expect(detail.activity.title).toBe("更新后的活动标题");
    expect(detail.activity.primary_location_name).toBe("更新后的地点");
    expect(detail.facts.location_name).toBe("南头古城");

    expect((await noticeReq("/v1/notices?limit=0", host)).status).toBe(400);
    expect((await noticeReq("/v1/notices?limit=51", host)).status).toBe(400);
    const badCursor = await noticeReq("/v1/notices?cursor=not-a-cursor", host);
    expect(badCursor.status).toBe(400);
    expect(((await badCursor.json()) as Problem).code).toBe("validation_failed");
    expect((await noticeReq("/v1/notices", other)).status).toBe(200);
    expect((await noticeReq("/v1/notices/event-a", other)).status).toBe(404);
    expect((await noticeReq("/v1/notices/event-a/read", other, { method: "POST" })).status).toBe(
      404,
    );
    expect(
      (await trpcResponse(trpcGet(api, "notices.list", { limit: 20, cursor: null }))).status,
    ).toBe(401);
  });

  it("marks one notice and all notices read idempotently", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("notice-read-host@example.com");
    const activityId = await seedActivity(host, catalog.locationId);
    const base = 10_000;
    await seedNotice({
      eventId: "read-1",
      activityId,
      kind: "cancelled",
      occurrenceKey: "occ-1",
      occurredAt: base,
      createdAt: base,
      facts: {},
      recipients: [{ userId: host.userId }],
    });
    await seedNotice({
      eventId: "read-2",
      activityId,
      kind: "unformed",
      occurrenceKey: "occ-2",
      occurredAt: base,
      createdAt: base + 1,
      facts: {},
      recipients: [{ userId: host.userId }],
    });

    const firstRead = await noticeReq("/v1/notices/read-1/read", host, { method: "POST" });
    expect(firstRead.status).toBe(200);
    const firstBody = (await firstRead.json()) as { id: string; read_at: string };
    expect(firstBody.id).toBe("read-1");
    expect(firstBody.read_at).toMatch(/^\d{4}-\d{2}-\d{2}T/u);

    const repeat = await noticeReq("/v1/notices/read-1/read", host, { method: "POST" });
    expect(repeat.status).toBe(200);
    expect((await repeat.json()) as { id: string; read_at: string }).toEqual(firstBody);

    const afterOne = (await (await noticeReq("/v1/notices", host)).json()) as NoticePage;
    expect(afterOne.unread_count).toBe(1);
    expect(afterOne.items.find((n) => n.id === "read-1")?.read_at).toBe(firstBody.read_at);

    const readAll = await noticeReq("/v1/notices/read-all", host, { method: "POST" });
    expect(readAll.status).toBe(200);
    expect(await readAll.json()).toEqual({ updated: 1 });
    const secondAll = await noticeReq("/v1/notices/read-all", host, { method: "POST" });
    expect(await secondAll.json()).toEqual({ updated: 0 });
    const afterAll = (await (await noticeReq("/v1/notices", host)).json()) as NoticePage;
    expect(afterAll.unread_count).toBe(0);
    expect(afterAll.items.every((n) => n.read_at !== null)).toBe(true);
  });
});
