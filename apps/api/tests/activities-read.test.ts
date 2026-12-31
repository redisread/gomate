/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import {
  trpcGet,
  trpcPost,
  trpcResponse,
  bearer,
  createBearerUser,
  seedCatalog,
  testEnv,
  type BearerUser,
} from "./helpers";

interface Problem {
  code: string;
  status: number;
  errors?: { path: string; code: string }[];
}

interface Detail {
  id: string;
  title: string;
  lifecycle: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  going_count: number;
  spots_left: number;
  plan_revision: number;
  recruitment_open: boolean;
  created_at: string;
  primary_location: {
    id: string;
    name: string;
    address: string | null;
    cover_image: string | null;
  };
  viewer: {
    role: string;
    joined: boolean;
    membership: { joined_at: string; join_no: number } | null;
    conversation_id: string | null;
    left_reason: string | null;
    can_join: boolean;
    can_leave: boolean;
    can_confirm: boolean;
    can_edit: boolean;
    can_cancel: boolean;
    can_remove_members: boolean;
    can_read_group: boolean;
    can_ask_host: boolean;
    can_view_members: boolean;
  } | null;
}

interface ListResponse<T> {
  items: T[];
  next_cursor: string | null;
}

interface MemberItem {
  user_id: string;
  nickname: string | null;
  avatar_url: string | null;
  role: "host" | "member";
  joined_at: string;
  left_at: string | null;
  left_reason: string | null;
}

function futureIso(hours: number): string {
  return new Date(Date.now() + hours * 3600_000).toISOString();
}

async function publish(
  host: BearerUser,
  locationId: string,
  overrides: Record<string, unknown> = {},
): Promise<Response> {
  const body = {
    request_key: crypto.randomUUID(),
    title: "周末老城漫步",
    description: "从南头古城走到海边。",
    primary_location_id: locationId,
    type: "citywalk",
    tag_ids: [],
    starts_at: futureIso(48),
    ends_at: futureIso(51),
    capacity: 3,
    is_multi_stop: false,
    ...overrides,
  };
  return trpcPost(
    "activities.publish",
    {
      requestKey: body.request_key,
      title: body.title,
      description: body.description,
      primaryLocationId: body.primary_location_id,
      type: body.type,
      tagIds: body.tag_ids,
      startsAt: body.starts_at,
      endsAt: body.ends_at,
      capacity: body.capacity,
      isMultiStop: body.is_multi_stop,
    },
    { headers: bearer(host.token) },
  ).then(trpcResponse);
}

async function publishOk(
  host: BearerUser,
  locationId: string,
  overrides: Record<string, unknown> = {},
): Promise<Detail> {
  const res = await publish(host, locationId, overrides);
  if (res.status !== 200) throw new Error(`publish failed ${res.status} ${await res.text()}`);
  return (await res.json()) as Detail;
}

function action(
  user: BearerUser,
  activityId: string,
  name: string,
  body: { plan_revision?: number } = {},
): Promise<Response> {
  return trpcPost(
    `activities.${name}`,
    {
      id: activityId,
      ...(body.plan_revision !== undefined ? { planRevision: body.plan_revision } : {}),
    },
    { headers: bearer(user.token) },
  ).then(trpcResponse);
}

describe("GET /v1/trpc/activities.list (public discovery)", () => {
  it("validates city/location inputs and resolves the city from location_id", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("list-city@example.com");
    const activity = await publishOk(host, catalog.locationId);

    const missing = await trpcGet("activities.list", {});
    expect(missing.status).toBe(400);
    const missingBody = (await missing.json()) as Problem;
    expect(missingBody.code).toBe("validation_failed");
    expect(missingBody.errors?.[0]?.path).toBe("query.city_id");

    const unknownCity = await trpcGet("activities.list", { cityId: "nope" });
    expect(unknownCity.status).toBe(404);
    expect(((await unknownCity.json()) as Problem).code).toBe("city_not_open");

    const unknownLocation = await trpcGet("activities.list", { locationId: "nope" });
    expect(unknownLocation.status).toBe(404);
    expect(((await unknownLocation.json()) as Problem).code).toBe("not_found");

    const mismatch = await trpcGet("activities.list", {
      cityId: "nope",
      locationId: catalog.locationId,
    });
    expect(mismatch.status).toBe(400);
    expect(((await mismatch.json()) as Problem).code).toBe("validation_failed");

    const badType = await trpcGet("activities.list", { cityId: catalog.cityId, type: "bogus" });
    expect(badType.status).toBe(400);
    expect(((await badType.json()) as Problem).code).toBe("validation_failed");

    const badLimit = await trpcGet("activities.list", { cityId: catalog.cityId, limit: "51" });
    expect(badLimit.status).toBe(400);
    expect(((await badLimit.json()) as Problem).code).toBe("validation_failed");

    // location_id alone resolves the city; invalid bearer must not be parsed.
    const byLocation = await trpcGet(
      "activities.list",
      { locationId: catalog.locationId },
      {
        headers: bearer("not-a-real-token"),
      },
    );
    expect(byLocation.status).toBe(200);
    const listed = (await byLocation.json()) as ListResponse<Detail>;
    expect(listed.items.map((a) => a.id)).toEqual([activity.id]);

    // Both provided and consistent is accepted.
    const both = await trpcGet("activities.list", {
      cityId: catalog.cityId,
      locationId: catalog.locationId,
    });
    expect(both.status).toBe(200);
    expect(((await both.json()) as ListResponse<Detail>).items).toHaveLength(1);

    // A draft location is not an error: the filter simply matches nothing.
    await testEnv.DB.prepare("UPDATE location SET status = 'draft' WHERE id = ?")
      .bind(catalog.secondLocationId)
      .run();
    const draftLocation = await trpcGet("activities.list", {
      locationId: catalog.secondLocationId,
    });
    expect(draftLocation.status).toBe(200);
    expect(await draftLocation.json()).toEqual({ items: [], next_cursor: null });

    // City closed: both city_id and location_id (whose city is closed) report city_not_open.
    await testEnv.DB.prepare("UPDATE region SET service_enabled = 0 WHERE id = ?")
      .bind(catalog.cityId)
      .run();
    const closedCity = await trpcGet("activities.list", { cityId: catalog.cityId });
    expect(closedCity.status).toBe(404);
    expect(((await closedCity.json()) as Problem).code).toBe("city_not_open");
    const closedViaLocation = await trpcGet("activities.list", { locationId: catalog.locationId });
    expect(closedViaLocation.status).toBe(404);
    expect(((await closedViaLocation.json()) as Problem).code).toBe("city_not_open");
  });

  it("returns ActivityPublic items without viewer and with primary_location cover_image", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("list-public@example.com");
    await testEnv.DB.prepare("UPDATE location SET images = ? WHERE id = ?")
      .bind(
        JSON.stringify(["https://cdn.example/cover.webp", "https://cdn.example/2.webp"]),
        catalog.locationId,
      )
      .run();
    const activity = await publishOk(host, catalog.locationId, { tag_ids: [catalog.tagId] });

    const res = await trpcGet("activities.list", { cityId: catalog.cityId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ListResponse<Detail & { viewer?: unknown }>;
    expect(body.next_cursor).toBeNull();
    expect(body.items).toHaveLength(1);
    const item = body.items[0]!;
    expect(item.id).toBe(activity.id);
    expect(item).not.toHaveProperty("viewer");
    expect(item.primary_location).toEqual({
      id: catalog.locationId,
      name: "南头古城",
      address: "深圳市南山区",
      cover_image: "https://cdn.example/cover.webp",
    });
    expect(item.primary_location).not.toHaveProperty("region_id");

    // Activity detail uses the same primary_location shape; anonymous viewer is null.
    const detail = (await (await trpcGet("activities.get", { id: activity.id })).json()) as Detail;
    expect(detail.primary_location).toEqual(item.primary_location);
    expect(detail.viewer).toBeNull();
  });

  it("applies the default scope: open, not cancelled, not ended, recruitment open, future start, spots left", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("list-scope-host@example.com");
    const member = await createBearerUser("list-scope-member@example.com");
    const included = await publishOk(host, catalog.locationId, {
      starts_at: futureIso(48),
      ends_at: futureIso(51),
    });

    const full = await publishOk(host, catalog.locationId, {
      capacity: 2,
      starts_at: futureIso(49),
      ends_at: futureIso(52),
    });
    expect((await action(member, full.id, "join", { plan_revision: 1 })).status).toBe(200);

    const confirmed = await publishOk(host, catalog.locationId, {
      starts_at: futureIso(50),
      ends_at: futureIso(53),
    });
    expect((await action(host, confirmed.id, "confirm", { plan_revision: 1 })).status).toBe(200);

    const cancelled = await publishOk(host, catalog.locationId, {
      starts_at: futureIso(51),
      ends_at: futureIso(54),
    });
    expect((await action(host, cancelled.id, "cancel")).status).toBe(200);

    const unformed = await publishOk(host, catalog.locationId, {
      starts_at: futureIso(52),
      ends_at: futureIso(55),
    });
    const now = Date.now();
    await testEnv.DB.prepare("UPDATE activity SET starts_at = ?, ends_at = ? WHERE id = ?")
      .bind(now - 3600_000, now + 3600_000, unformed.id)
      .run();

    const ended = await publishOk(host, catalog.locationId, {
      starts_at: futureIso(53),
      ends_at: futureIso(56),
    });
    expect((await action(host, ended.id, "confirm", { plan_revision: 1 })).status).toBe(200);
    await testEnv.DB.prepare("UPDATE activity SET starts_at = ?, ends_at = ? WHERE id = ?")
      .bind(now - 7200_000, now - 3600_000, ended.id)
      .run();

    const res = await trpcGet("activities.list", { cityId: catalog.cityId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ListResponse<Detail>;
    expect(body.items.map((a) => a.id)).toEqual([included.id]);
  });

  it("filters by location, type and all-match tag_ids, orders by starts_at ASC, id ASC, and paginates", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("list-filter@example.com");
    const base = Date.now();
    const t = (offset: number) => new Date(base + offset * 3600_000).toISOString();
    const starts48 = t(48);
    const ends51 = t(51);
    const starts60 = t(60);
    const ends63 = t(63);
    const starts72 = t(72);
    const ends75 = t(75);

    const late = await publishOk(host, catalog.locationId, {
      type: "citywalk",
      tag_ids: [catalog.tagId, catalog.tag2Id],
      starts_at: starts72,
      ends_at: ends75,
    });
    const early = await publishOk(host, catalog.locationId, {
      type: "hiking",
      tag_ids: [catalog.tagId],
      starts_at: starts48,
      ends_at: ends51,
    });
    const tieA = await publishOk(host, catalog.locationId, {
      type: "citywalk",
      tag_ids: [catalog.tag2Id],
      starts_at: starts60,
      ends_at: ends63,
    });
    const tieB = await publishOk(host, catalog.secondLocationId, {
      type: "citywalk",
      tag_ids: [catalog.tagId, catalog.tag2Id],
      starts_at: starts60,
      ends_at: ends63,
    });
    const tieSorted = [tieA.id, tieB.id].sort();

    const all = (await (
      await trpcGet("activities.list", { cityId: catalog.cityId })
    ).json()) as ListResponse<Detail>;
    expect(all.items.map((a) => a.id)).toEqual([early.id, ...tieSorted, late.id]);

    const byType = (await (
      await trpcGet("activities.list", { cityId: catalog.cityId, type: "hiking" })
    ).json()) as ListResponse<Detail>;
    expect(byType.items.map((a) => a.id)).toEqual([early.id]);

    const byLocation = (await (
      await trpcGet("activities.list", {
        cityId: catalog.cityId,
        locationId: catalog.secondLocationId,
      })
    ).json()) as ListResponse<Detail>;
    expect(byLocation.items.map((a) => a.id)).toEqual([tieB.id]);

    const tag1 = (await (
      await trpcGet("activities.list", { cityId: catalog.cityId, tagIds: [catalog.tagId] })
    ).json()) as ListResponse<Detail>;
    expect(tag1.items.map((a) => a.id)).toEqual([early.id, tieB.id, late.id]);

    const bothTags = (await (
      await trpcGet("activities.list", {
        cityId: catalog.cityId,
        tagIds: [catalog.tagId, catalog.tag2Id],
      })
    ).json()) as ListResponse<Detail>;
    expect(bothTags.items.map((a) => a.id)).toEqual([tieB.id, late.id]);

    const page1 = (await (
      await trpcGet("activities.list", { cityId: catalog.cityId, limit: 2 })
    ).json()) as ListResponse<Detail>;
    expect(page1.items.map((a) => a.id)).toEqual([early.id, tieSorted[0]]);
    expect(page1.next_cursor).not.toBeNull();
    expect(page1.next_cursor).not.toBe(early.id);

    const page2 = (await (
      await trpcGet("activities.list", {
        cityId: catalog.cityId,
        limit: 2,
        cursor: page1.next_cursor,
      })
    ).json()) as ListResponse<Detail>;
    expect(page2.items.map((a) => a.id)).toEqual([tieSorted[1], late.id]);
    expect(page2.next_cursor).toBeNull();

    const exact = (await (
      await trpcGet("activities.list", { cityId: catalog.cityId, limit: 4 })
    ).json()) as ListResponse<Detail>;
    expect(exact.items).toHaveLength(4);
    expect(exact.next_cursor).toBeNull();

    const badCursor = await trpcGet("activities.list", {
      cityId: catalog.cityId,
      cursor: "not-a-cursor",
    });
    expect(badCursor.status).toBe(400);
    const badBody = (await badCursor.json()) as Problem;
    expect(badBody.code).toBe("validation_failed");
    expect(badBody.errors?.[0]?.path).toBe("query.cursor");
  });
});

describe("GET /v1/trpc/activities.list/{id}/members", () => {
  it("returns host first then active members ordered by joined_at, user_id; only host/active members may read", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("members-host@example.com", "发起人");
    await testEnv.DB.prepare("UPDATE users SET nickname = ?, image = ? WHERE id = ?")
      .bind("阿晴", "https://img.example/host.png", host.userId)
      .run();
    const activity = await publishOk(host, catalog.locationId, { capacity: 6 });
    const mB = await createBearerUser("members-b@example.com", "乙");
    const mE = await createBearerUser("members-e@example.com", "戊");
    const mA = await createBearerUser("members-a@example.com", "甲");
    const mLeft = await createBearerUser("members-left@example.com", "退出");
    const mRemoved = await createBearerUser("members-removed@example.com", "移除");
    for (const [user, nick] of [
      [mB, "乙"],
      [mE, "戊"],
      [mA, "甲"],
      [mLeft, "退出"],
      [mRemoved, "移除"],
    ] as const) {
      await testEnv.DB.prepare("UPDATE users SET nickname = ? WHERE id = ?")
        .bind(nick, user.userId)
        .run();
    }
    for (const user of [mB, mE, mA, mLeft, mRemoved]) {
      const joined = await action(user, activity.id, "join", { plan_revision: 1 });
      expect(joined.status).toBe(200);
    }
    expect((await action(mLeft, activity.id, "leave")).status).toBe(200);
    const removed = await trpcPost(
      "activities.removeMember",
      { id: activity.id, userId: mRemoved.userId },
      { headers: bearer(host.token) },
    );
    expect(removed.status).toBe(200);

    const t0 = Date.now() - 10_000;
    const setJoined = (user: BearerUser, ms: number) =>
      testEnv.DB.prepare(
        "UPDATE activity_member SET joined_at = ? WHERE activity_id = ? AND user_id = ?",
      )
        .bind(ms, activity.id, user.userId)
        .run();
    // mB and mE share joined_at (tie broken by user_id ASC); mA joined later.
    await setJoined(mB, t0);
    await setJoined(mE, t0);
    await setJoined(mA, t0 + 2000);
    const tieSorted = [mB, mE].sort((a, b) =>
      a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0,
    );

    const expected = [
      {
        user_id: host.userId,
        nickname: "阿晴",
        avatar_url: "https://img.example/host.png",
        role: "host",
        joined_at: activity.created_at,
        left_at: null,
        left_reason: null,
      },
      ...tieSorted.map((u) => ({
        user_id: u.userId,
        nickname: u.userId === mB.userId ? "乙" : "戊",
        avatar_url: null,
        role: "member",
        joined_at: new Date(t0).toISOString(),
        left_at: null,
        left_reason: null,
      })),
      {
        user_id: mA.userId,
        nickname: "甲",
        avatar_url: null,
        role: "member",
        joined_at: new Date(t0 + 2000).toISOString(),
        left_at: null,
        left_reason: null,
      },
    ];

    const anon = await trpcGet("activities.members", { id: activity.id });
    expect(anon.status).toBe(401);
    expect(((await anon.json()) as Problem).code).toBe("unauthenticated");

    const hostRes = await trpcGet(
      "activities.members",
      { id: activity.id },
      {
        headers: bearer(host.token),
      },
    );
    expect(hostRes.status).toBe(200);
    expect(((await hostRes.json()) as { items: MemberItem[] }).items).toEqual(expected);

    const memberRes = await trpcGet(
      "activities.members",
      { id: activity.id },
      {
        headers: bearer(mA.token),
      },
    );
    expect(memberRes.status).toBe(200);
    expect(((await memberRes.json()) as { items: MemberItem[] }).items).toEqual(expected);

    const stranger = await createBearerUser("members-stranger@example.com");
    for (const [user, label] of [
      [stranger, "none"],
      [mLeft, "withdrawn"],
      [mRemoved, "removed"],
    ] as const) {
      const res = await trpcGet(
        "activities.members",
        { id: activity.id },
        {
          headers: bearer(user.token),
        },
      );
      expect(res.status, label).toBe(404);
      expect(((await res.json()) as Problem).code).toBe("not_found");
    }

    const unknown = await trpcGet(
      "activities.members",
      { id: "does-not-exist" },
      {
        headers: bearer(host.token),
      },
    );
    expect(unknown.status).toBe(404);

    // Terminal state keeps read access for the host and retained effective members.
    expect((await action(host, activity.id, "cancel")).status).toBe(200);
    const hostTerminal = await trpcGet(
      "activities.members",
      { id: activity.id },
      {
        headers: bearer(host.token),
      },
    );
    expect(hostTerminal.status).toBe(200);
    const memberTerminal = await trpcGet(
      "activities.members",
      { id: activity.id },
      {
        headers: bearer(mA.token),
      },
    );
    expect(memberTerminal.status).toBe(200);
    const formerTerminal = await trpcGet(
      "activities.members",
      { id: activity.id },
      {
        headers: bearer(mLeft.token),
      },
    );
    expect(formerTerminal.status).toBe(404);
  });
});

describe("GET /v1/trpc/activities.myList", () => {
  it("filters by role/when, excludes exited/removed from joined, keeps hosted cancelled, and paginates", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("my-host@example.com", "Host");
    const member = await createBearerUser("my-member@example.com", "Member");
    const other = await createBearerUser("my-other@example.com", "Other");
    const base = Date.now() + 24 * 3600_000;
    const at = (offsetHours: number) => new Date(base + offsetHours * 3600_000).toISOString();

    // Host's own activities: pending/confirmed upcoming + cancelled past.
    const hPending = await publishOk(host, catalog.locationId, {
      starts_at: at(10),
      ends_at: at(11),
    });
    const hCancelled = await publishOk(host, catalog.locationId, {
      starts_at: at(20),
      ends_at: at(21),
    });
    expect((await action(host, hCancelled.id, "cancel")).status).toBe(200);
    const hConfirmed = await publishOk(host, catalog.locationId, {
      starts_at: at(30),
      ends_at: at(31),
    });
    expect((await action(host, hConfirmed.id, "confirm", { plan_revision: 1 })).status).toBe(200);

    // Member's joined activities.
    const mPending = await publishOk(other, catalog.locationId, {
      starts_at: at(40),
      ends_at: at(41),
    });
    expect((await action(member, mPending.id, "join", { plan_revision: 1 })).status).toBe(200);

    const mLeft = await publishOk(other, catalog.locationId, {
      starts_at: at(50),
      ends_at: at(51),
    });
    expect((await action(member, mLeft.id, "join", { plan_revision: 1 })).status).toBe(200);
    expect((await action(member, mLeft.id, "leave")).status).toBe(200);

    const mRemoved = await publishOk(other, catalog.locationId, {
      starts_at: at(60),
      ends_at: at(61),
    });
    expect((await action(member, mRemoved.id, "join", { plan_revision: 1 })).status).toBe(200);
    expect(
      (
        await trpcPost(
          "activities.removeMember",
          { id: mRemoved.id, userId: member.userId },
          { headers: bearer(other.token) },
        )
      ).status,
    ).toBe(200);

    const mEnded = await publishOk(other, catalog.locationId, {
      starts_at: at(70),
      ends_at: at(71),
    });
    expect((await action(member, mEnded.id, "join", { plan_revision: 1 })).status).toBe(200);
    expect((await action(other, mEnded.id, "confirm", { plan_revision: 1 })).status).toBe(200);

    const mCancelled = await publishOk(other, catalog.locationId, {
      starts_at: at(80),
      ends_at: at(81),
    });
    expect((await action(member, mCancelled.id, "join", { plan_revision: 1 })).status).toBe(200);
    expect((await action(other, mCancelled.id, "cancel")).status).toBe(200);

    const mUnformed = await publishOk(other, catalog.locationId, {
      starts_at: at(90),
      ends_at: at(91),
    });
    expect((await action(member, mUnformed.id, "join", { plan_revision: 1 })).status).toBe(200);

    const mInProgress = await publishOk(other, catalog.locationId, {
      starts_at: at(110),
      ends_at: at(111),
    });
    expect((await action(member, mInProgress.id, "join", { plan_revision: 1 })).status).toBe(200);
    expect((await action(other, mInProgress.id, "confirm", { plan_revision: 1 })).status).toBe(200);

    const mHosted = await publishOk(member, catalog.locationId, {
      starts_at: at(100),
      ends_at: at(101),
    });

    const now = Date.now();
    const pastStart = now - 3600_000;
    await testEnv.DB.batch([
      testEnv.DB.prepare("UPDATE activity SET starts_at = ?, ends_at = ? WHERE id = ?").bind(
        pastStart - 3600_000,
        pastStart,
        mEnded.id,
      ),
      testEnv.DB.prepare("UPDATE activity SET starts_at = ?, ends_at = ? WHERE id = ?").bind(
        pastStart,
        now + 3600_000,
        mUnformed.id,
      ),
      testEnv.DB.prepare("UPDATE activity SET starts_at = ?, ends_at = ? WHERE id = ?").bind(
        pastStart,
        now + 3600_000,
        mInProgress.id,
      ),
    ]);
    const tieDesc = [mInProgress.id, mUnformed.id].sort().reverse();

    const anon = await trpcGet("activities.myList", {});
    expect(anon.status).toBe(401);

    const get = async (token: string, query = "") => {
      const params = new URLSearchParams(query);
      const res = await trpcGet(
        "activities.myList",
        {
          ...(params.get("role") ? { role: params.get("role") } : {}),
          ...(params.get("when") ? { when: params.get("when") } : {}),
          ...(params.get("cursor") ? { cursor: params.get("cursor") } : { cursor: null }),
          limit: Number(params.get("limit") ?? 20),
        },
        { headers: bearer(token) },
      );
      expect(res.status).toBe(200);
      return (await res.json()) as ListResponse<Detail>;
    };

    // role=joined: only current effective ordinary memberships, never hosted.
    const joined = await get(member.token, "?role=joined");
    expect(joined.items.map((a) => a.id)).toEqual([
      mCancelled.id,
      mPending.id,
      ...tieDesc,
      mEnded.id,
    ]);
    for (const item of joined.items) {
      expect(item.viewer?.role).toBe("member");
      expect(item.viewer?.joined).toBe(true);
      expect(item.viewer?.conversation_id).not.toBeNull();
    }
    expect(joined.items.some((a) => a.id === mLeft.id)).toBe(false);
    expect(joined.items.some((a) => a.id === mRemoved.id)).toBe(false);
    expect(joined.items.some((a) => a.id === mHosted.id)).toBe(false);
    expect(joined.items.some((a) => a.id === hPending.id)).toBe(false);

    const joinedUpcoming = await get(member.token, "?role=joined&when=upcoming");
    expect(joinedUpcoming.items.map((a) => a.id)).toEqual([mPending.id, mInProgress.id]);

    const joinedPast = await get(member.token, "?role=joined&when=past");
    expect(joinedPast.items.map((a) => a.id)).toEqual([mCancelled.id, mUnformed.id, mEnded.id]);

    // role=hosted keeps cancelled activities.
    const hosted = await get(host.token, "?role=hosted");
    expect(hosted.items.map((a) => a.id)).toEqual([hConfirmed.id, hCancelled.id, hPending.id]);
    expect(hosted.items.every((a) => a.viewer?.role === "host")).toBe(true);
    expect((await get(host.token, "?role=hosted&when=upcoming")).items.map((a) => a.id)).toEqual([
      hConfirmed.id,
      hPending.id,
    ]);
    expect((await get(host.token, "?role=hosted&when=past")).items.map((a) => a.id)).toEqual([
      hCancelled.id,
    ]);

    const memberHosted = await get(member.token, "?role=hosted");
    expect(memberHosted.items.map((a) => a.id)).toEqual([mHosted.id]);
    expect(memberHosted.items[0]?.viewer?.role).toBe("host");

    // Omitted role includes both hosted and joined.
    const all = await get(member.token);
    expect(all.items.map((a) => a.id)).toEqual([
      mHosted.id,
      mCancelled.id,
      mPending.id,
      ...tieDesc,
      mEnded.id,
    ]);

    // Cursor pagination.
    const page1 = await get(member.token, "?role=joined&limit=2");
    expect(page1.items.map((a) => a.id)).toEqual([mCancelled.id, mPending.id]);
    expect(page1.next_cursor).not.toBeNull();
    const page2 = await get(
      member.token,
      `?role=joined&limit=2&cursor=${encodeURIComponent(page1.next_cursor!)}`,
    );
    expect(page2.items.map((a) => a.id)).toEqual([tieDesc[0], tieDesc[1]]);
    expect(page2.next_cursor).not.toBeNull();
    const page3 = await get(
      member.token,
      `?role=joined&limit=2&cursor=${encodeURIComponent(page2.next_cursor!)}`,
    );
    expect(page3.items.map((a) => a.id)).toEqual([mEnded.id]);
    expect(page3.next_cursor).toBeNull();

    const badRole = await trpcGet(
      "activities.myList",
      { role: "owner" },
      {
        headers: bearer(member.token),
      },
    );
    expect(badRole.status).toBe(400);
    expect(((await badRole.json()) as Problem).code).toBe("validation_failed");
    const badWhen = await trpcGet(
      "activities.myList",
      { when: "soon" },
      {
        headers: bearer(member.token),
      },
    );
    expect(badWhen.status).toBe(400);
    const badCursor = await trpcGet(
      "activities.myList",
      { cursor: "bad" },
      {
        headers: bearer(member.token),
      },
    );
    expect(badCursor.status).toBe(400);
    expect(((await badCursor.json()) as Problem).errors?.[0]?.path).toBe("query.cursor");
  });
});
