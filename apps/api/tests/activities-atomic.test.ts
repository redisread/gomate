/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import {
  trpcGet,
  bearer,
  createBearerUser,
  seedCatalog,
  testEnv,
  trpcPost,
  trpcResponse,
  type BearerUser,
} from "./helpers";

interface Problem {
  code: string;
  status: number;
  current_plan_revision?: number;
  capacity?: number;
  going_count?: number;
}

interface Detail {
  id: string;
  going_count: number;
  spots_left: number;
  capacity: number;
  plan_revision: number;
  lifecycle: string;
  confirmed_at: string | null;
  cancelled_at: string | null;
  recruitment_open: boolean;
  viewer: { role: string; can_join: boolean; can_confirm: boolean } | null;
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
    capacity: 2,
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
  actionName: string,
  body: { plan_revision?: number } = {},
): Promise<Response> {
  const procedure = `activities.${actionName}`;
  return trpcPost(
    procedure,
    {
      id: activityId,
      ...(body.plan_revision !== undefined ? { planRevision: body.plan_revision } : {}),
    },
    {
      headers: bearer(user.token),
    },
  ).then(trpcResponse);
}

describe("activity publishing and public reads", () => {
  it("publishes with request_key idempotency and validates inputs", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("host-publish@example.com", "发起人");
    const key = crypto.randomUUID();
    const startsAt = futureIso(48);
    const endsAt = futureIso(50);

    const first = await publish(host, catalog.locationId, {
      request_key: key,
      starts_at: startsAt,
      ends_at: endsAt,
      tag_ids: [catalog.tagId, catalog.tag2Id, catalog.tagId],
      capacity: 4,
    });
    expect(first.status).toBe(200);
    const created = (await first.json()) as Detail;
    expect(created.lifecycle).toBe("pending_confirmation");
    expect(created.plan_revision).toBe(1);
    expect(created.capacity).toBe(4);
    expect(created.going_count).toBe(1);

    const replay = await publish(host, catalog.locationId, {
      request_key: key,
      starts_at: startsAt,
      ends_at: endsAt,
      tag_ids: [catalog.tag2Id, catalog.tagId],
      capacity: 4,
    });
    expect(replay.status).toBe(200);
    expect(((await replay.json()) as Detail).id).toBe(created.id);

    const conflict = await publish(host, catalog.locationId, {
      request_key: key,
      starts_at: startsAt,
      ends_at: endsAt,
      tag_ids: [catalog.tag2Id, catalog.tagId],
      capacity: 5,
    });
    expect(conflict.status).toBe(409);
    expect(((await conflict.json()) as Problem).code).toBe("request_key_conflict");

    const badSchedule = await publish(host, catalog.locationId, {
      starts_at: futureIso(50),
      ends_at: futureIso(48),
    });
    expect(badSchedule.status).toBe(400);
    expect(((await badSchedule.json()) as Problem).code).toBe("invalid_schedule");

    const pastSchedule = await publish(host, catalog.locationId, {
      starts_at: new Date(Date.now() - 3600_000).toISOString(),
      ends_at: futureIso(1),
    });
    expect(pastSchedule.status).toBe(400);
    expect(((await pastSchedule.json()) as Problem).code).toBe("invalid_schedule");

    const unknownTag = await publish(host, catalog.locationId, { tag_ids: ["missing-tag"] });
    expect(unknownTag.status).toBe(400);
    expect(((await unknownTag.json()) as Problem).code).toBe("unknown_tag");

    // Archived location cannot be used for new activities.
    await testEnv.DB.prepare("UPDATE location SET status = 'archived' WHERE id = ?")
      .bind(catalog.secondLocationId)
      .run();
    const unavailable = await publish(host, catalog.secondLocationId);
    expect(unavailable.status).toBe(409);
    expect(((await unavailable.json()) as Problem).code).toBe("location_not_available");
  });

  it("serves catalog reads with required city_id and open activity counts", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("host-catalog@example.com");

    const cities = await trpcGet("catalog.cities", null);
    expect(await cities.json()).toEqual({ items: [{ id: catalog.cityId, name: "深圳市" }] });

    const tags = (await (await trpcGet("catalog.tags", null)).json()) as {
      items: { id: string; name: string }[];
    };
    expect(tags.items.map((t) => t.name)).toEqual(["看日落", "老城漫步"]);

    const missingCity = await trpcGet("locations.list", {});
    expect(missingCity.status).toBe(400);
    const missingBody = (await missingCity.json()) as Problem & { errors: { path: string }[] };
    expect(missingBody.code).toBe("validation_failed");
    expect(missingBody.errors[0]?.path).toBe("query.city_id");

    const unknownCity = await trpcGet("locations.list", { cityId: "nope" });
    expect(unknownCity.status).toBe(404);
    expect(((await unknownCity.json()) as Problem).code).toBe("city_not_open");

    await publishOk(host, catalog.locationId, { capacity: 2 });
    const list = (await (
      await trpcGet("locations.list", { cityId: catalog.cityId, limit: 1 })
    ).json()) as {
      items: { id: string; open_activity_count: number }[];
      next_cursor: string | null;
    };
    expect(list.items).toHaveLength(1);
    expect(list.next_cursor).not.toBeNull();
    const page2 = (await (
      await trpcGet("locations.list", {
        cityId: catalog.cityId,
        limit: 1,
        cursor: list.next_cursor,
      })
    ).json()) as { items: { id: string }[]; next_cursor: string | null };
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0]?.id).not.toBe(list.items[0]?.id);
    expect(page2.next_cursor).toBeNull();

    const one = (await (await trpcGet("locations.get", { id: catalog.locationId })).json()) as {
      open_activity_count: number;
    };
    expect(one.open_activity_count).toBe(1);
  });
});

describe("D1 atomic batch concurrency", () => {
  it("last seat: exactly one of several concurrent joins wins, others get activity_full", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("host-lastseat@example.com");
    const activity = await publishOk(host, catalog.locationId, { capacity: 2 });
    const joiners = await Promise.all(
      Array.from({ length: 6 }, (_, i) => createBearerUser(`joiner${i}@example.com`, `参加者${i}`)),
    );

    const results = await Promise.all(
      joiners.map((j) => action(j, activity.id, "join", { plan_revision: 1 })),
    );
    const statuses = results.map((r) => r.status);
    const bodies = await Promise.all(results.map((r) => r.json() as Promise<Detail & Problem>));

    const winners = bodies.filter((_, i) => statuses[i] === 200);
    const losers = bodies.filter((_, i) => statuses[i] === 409);
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(5);
    for (const loser of losers) {
      expect(loser.code).toBe("activity_full");
      expect(loser.capacity).toBe(2);
      expect(loser.going_count).toBe(2);
    }

    const active = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM activity_member WHERE activity_id = ? AND left_at IS NULL",
    )
      .bind(activity.id)
      .first<{ n: number }>();
    expect(active?.n).toBe(1);

    const detail = (await (await trpcGet("activities.get", { id: activity.id })).json()) as Detail;
    expect(detail.going_count).toBe(2);
    expect(detail.spots_left).toBe(0);

    // Re-joining when already an active member is naturally idempotent (200).
    const winnerIndex = statuses.indexOf(200);
    const again = await action(joiners[winnerIndex]!, activity.id, "join", { plan_revision: 1 });
    expect(again.status).toBe(200);
    const stillOne = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM activity_member WHERE activity_id = ? AND left_at IS NULL",
    )
      .bind(activity.id)
      .first<{ n: number }>();
    expect(stillOne?.n).toBe(1);
  });

  it("join vs confirm: confirmation closes recruitment and never overfills the last seat", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("host-race@example.com");
    const activity = await publishOk(host, catalog.locationId, { capacity: 3 });
    const joiners = await Promise.all([
      createBearerUser("racer1@example.com"),
      createBearerUser("racer2@example.com"),
      createBearerUser("racer3@example.com"),
      createBearerUser("racer4@example.com"),
    ]);

    const [confirmRes, ...joinRes] = await Promise.all([
      action(host, activity.id, "confirm", { plan_revision: 1 }),
      ...joiners.map((j) => action(j, activity.id, "join", { plan_revision: 1 })),
    ]);
    expect(confirmRes.status).toBe(200);
    const confirmed = (await confirmRes.json()) as Detail;
    expect(confirmed.confirmed_at).not.toBeNull();
    expect(confirmed.recruitment_open).toBe(false);
    expect(confirmed.going_count).toBeLessThanOrEqual(3);

    const joinBodies = await Promise.all(joinRes.map((r) => r.json() as Promise<Detail & Problem>));
    const joinedCount = joinRes.filter((r) => r.status === 200).length;
    expect(joinedCount).toBe(confirmed.going_count - 1);
    for (let i = 0; i < joinRes.length; i += 1) {
      expect([201, 409]).toContain(joinRes[i]?.status);
      if (joinRes[i]?.status === 409) expect(joinBodies[i]?.code).toBe("recruitment_closed");
    }

    // Exactly one confirmation event, one group message and one notice per participant.
    const events = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM activity_notice_event WHERE activity_id = ? AND kind = 'confirmed'",
    )
      .bind(activity.id)
      .first<{ n: number }>();
    expect(events?.n).toBe(1);
    const messages = await testEnv.DB.prepare(
      `SELECT COUNT(*) AS n FROM message m JOIN conversation c ON c.id = m.conversation_id
        WHERE c.activity_id = ? AND m.kind = 'activity_confirmed'`,
    )
      .bind(activity.id)
      .first<{ n: number }>();
    expect(messages?.n).toBe(1);
    const notices = await testEnv.DB.prepare(
      `SELECT COUNT(*) AS n FROM activity_notice n
         JOIN activity_notice_event e ON e.id = n.event_id
        WHERE e.activity_id = ? AND e.kind = 'confirmed'`,
    )
      .bind(activity.id)
      .first<{ n: number }>();
    expect(notices?.n).toBe(confirmed.going_count);

    // Second confirm is idempotent: no new event rows.
    const confirmAgain = await action(host, activity.id, "confirm", { plan_revision: 1 });
    expect(confirmAgain.status).toBe(200);
    const eventsAfter = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM activity_notice_event WHERE activity_id = ?",
    )
      .bind(activity.id)
      .first<{ n: number }>();
    expect(eventsAfter?.n).toBe(1);

    // Anyone still trying to join after confirmation gets recruitment_closed.
    const late = joiners.find((_, i) => joinRes[i]?.status === 409);
    if (late) {
      const lateJoin = await action(late, activity.id, "join", { plan_revision: 1 });
      expect(lateJoin.status).toBe(409);
      expect(((await lateJoin.json()) as Problem).code).toBe("recruitment_closed");
    }
  });

  it("confirm vs cancel: concurrent confirm never reports success after losing the race", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("host-confirm-cancel@example.com");
    for (let i = 0; i < 6; i += 1) {
      const activity = await publishOk(host, catalog.locationId, { capacity: 2 });
      const [confirmRes, cancelRes] = await Promise.all([
        action(host, activity.id, "confirm", { plan_revision: 1 }),
        action(host, activity.id, "cancel"),
      ]);
      expect(cancelRes.status).toBe(200);
      const row = await testEnv.DB.prepare(
        "SELECT confirmed_at, cancelled_at FROM activity WHERE id = ?",
      )
        .bind(activity.id)
        .first<{ confirmed_at: number | null; cancelled_at: number | null }>();
      expect(row?.cancelled_at).not.toBeNull();

      const confirmedEvents = await testEnv.DB.prepare(
        "SELECT COUNT(*) AS n FROM activity_notice_event WHERE activity_id = ? AND kind = 'confirmed'",
      )
        .bind(activity.id)
        .first<{ n: number }>();
      const confirmedMessages = await testEnv.DB.prepare(
        `SELECT COUNT(*) AS n FROM message m JOIN conversation c ON c.id = m.conversation_id
          WHERE c.activity_id = ? AND m.kind = 'activity_confirmed'`,
      )
        .bind(activity.id)
        .first<{ n: number }>();

      if (confirmRes.status === 409) {
        // Cancel won: confirm maps the lost race to activity_cancelled and writes nothing.
        expect(((await confirmRes.json()) as Problem).code).toBe("activity_cancelled");
        expect(row?.confirmed_at).toBeNull();
        expect(confirmedEvents?.n).toBe(0);
        expect(confirmedMessages?.n).toBe(0);
      } else {
        // Confirm committed before cancel; cancel then cancelled the confirmed activity.
        expect(confirmRes.status).toBe(200);
        expect(row?.confirmed_at).not.toBeNull();
        expect(confirmedEvents?.n).toBe(1);
        expect(confirmedMessages?.n).toBe(1);
      }
    }
  });

  it("confirm vs key edit: stale plan_revision maps to plan_changed, never a silent 200", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("host-confirm-edit@example.com");
    for (let i = 0; i < 4; i += 1) {
      const activity = await publishOk(host, catalog.locationId, { capacity: 2 });
      const [editRes, confirmRes] = await Promise.all([
        trpcPost(
          "activities.patch",
          { id: activity.id, planRevision: 1, startsAt: futureIso(72), endsAt: futureIso(75) },
          { headers: bearer(host.token) },
        ),
        action(host, activity.id, "confirm", { plan_revision: 1 }),
      ]);
      if (editRes.status === 200) {
        expect(((await editRes.json()) as Detail).plan_revision).toBe(2);
        expect(confirmRes.status).toBe(409);
        const problem = (await confirmRes.json()) as Problem;
        expect(problem.code).toBe("plan_changed");
        expect(problem.current_plan_revision).toBe(2);
        const row = await testEnv.DB.prepare(
          "SELECT confirmed_at, plan_revision FROM activity WHERE id = ?",
        )
          .bind(activity.id)
          .first<{ confirmed_at: number | null; plan_revision: number }>();
        expect(row).toEqual({ confirmed_at: null, plan_revision: 2 });
      } else {
        // Confirm won first: the key edit is rejected and the plan stays at revision 1.
        expect(confirmRes.status).toBe(200);
        expect(editRes.status).toBe(409);
        expect(((await editRes.json()) as Problem).code).toBe("activity_locked");
        const row = await testEnv.DB.prepare(
          "SELECT confirmed_at, plan_revision FROM activity WHERE id = ?",
        )
          .bind(activity.id)
          .first<{ confirmed_at: number | null; plan_revision: number }>();
        expect(row?.confirmed_at).not.toBeNull();
        expect(row?.plan_revision).toBe(1);
      }
    }
  });

  it("reschedule conflict: concurrent key edits yield one winner and plan_changed for the stale revision", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("host-reschedule@example.com");
    const activity = await publishOk(host, catalog.locationId, { capacity: 3 });

    const patch = (body: Record<string, unknown>) =>
      trpcPost(
        "activities.patch",
        {
          id: activity.id,
          planRevision: body.plan_revision,
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.capacity !== undefined ? { capacity: body.capacity } : {}),
          ...(body.starts_at !== undefined ? { startsAt: body.starts_at } : {}),
          ...(body.ends_at !== undefined ? { endsAt: body.ends_at } : {}),
        },
        { headers: bearer(host.token) },
      );

    const newStartA = futureIso(72);
    const newStartB = futureIso(96);
    const [a, b] = await Promise.all([
      patch({ plan_revision: 1, starts_at: newStartA, ends_at: futureIso(75) }),
      patch({ plan_revision: 1, starts_at: newStartB, ends_at: futureIso(99) }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);
    const winner = a.status === 200 ? a : b;
    const loser = a.status === 409 ? a : b;
    const won = (await winner.json()) as Detail;
    expect(won.plan_revision).toBe(2);
    const lost = (await loser.json()) as Problem;
    expect(lost.code).toBe("plan_changed");
    expect(lost.current_plan_revision).toBe(2);

    // A non-key edit does not bump plan_revision, but still requires the current one.
    const nonKey = await patch({ plan_revision: 2, title: "改个标题" });
    expect(nonKey.status).toBe(200);
    expect(((await nonKey.json()) as Detail).plan_revision).toBe(2);

    // Stale revision is rejected with the current value in context.
    const stale = await patch({ plan_revision: 1, title: "用旧版本改" });
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as Problem).current_plan_revision).toBe(2);

    // Once a normal member record exists, key changes lock (activity_locked),
    // while non-key edits still work.
    const member = await createBearerUser("member-reschedule@example.com");
    const joined = await action(member, activity.id, "join", { plan_revision: 2 });
    expect(joined.status).toBe(200);
    const locked = await patch({
      plan_revision: 2,
      starts_at: futureIso(120),
      ends_at: futureIso(122),
    });
    expect(locked.status).toBe(409);
    expect(((await locked.json()) as Problem).code).toBe("activity_locked");

    // going = host + 1 member = 2: capacity 2 is still allowed...
    const equalCapacity = await patch({ plan_revision: 2, capacity: 2 });
    expect(equalCapacity.status).toBe(200);
    // ...but capacity below the current participants is rejected.
    await testEnv.DB.prepare("UPDATE activity SET capacity = 3 WHERE id = ?")
      .bind(activity.id)
      .run();
    const member2 = await createBearerUser("member-reschedule-2@example.com");
    expect((await action(member2, activity.id, "join", { plan_revision: 2 })).status).toBe(200);
    const below = await patch({ plan_revision: 2, capacity: 2 });
    expect(below.status).toBe(409);
    expect(((await below.json()) as Problem).code).toBe("capacity_below_going");
  });

  it("rolls back the whole confirm batch when a statement fails", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("host-rollback@example.com");
    const member = await createBearerUser("member-rollback@example.com");
    const activity = await publishOk(host, catalog.locationId, { capacity: 3 });
    expect((await action(member, activity.id, "join", { plan_revision: 1 })).status).toBe(200);

    await testEnv.DB.prepare(
      `CREATE TRIGGER fail_notice_insert BEFORE INSERT ON activity_notice
       BEGIN SELECT RAISE(ABORT, 'forced rollback'); END`,
    ).run();

    const failed = await action(host, activity.id, "confirm", { plan_revision: 1 });
    expect(failed.status).toBe(500);
    expect(((await failed.json()) as Problem).code).toBe("internal_error");

    // Nothing from the batch survived: activity unconfirmed, no message, no event, no notice.
    const row = await testEnv.DB.prepare(
      "SELECT confirmed_at, recruitment_open FROM activity WHERE id = ?",
    )
      .bind(activity.id)
      .first<{ confirmed_at: number | null; recruitment_open: number }>();
    expect(row).toEqual({ confirmed_at: null, recruitment_open: 1 });
    const counts = await testEnv.DB.prepare(
      `SELECT
         (SELECT COUNT(*) FROM message m JOIN conversation c ON c.id = m.conversation_id WHERE c.activity_id = ?) AS messages,
         (SELECT COUNT(*) FROM activity_notice_event WHERE activity_id = ?) AS events,
         (SELECT COUNT(*) FROM activity_notice n JOIN activity_notice_event e ON e.id = n.event_id WHERE e.activity_id = ?) AS notices`,
    )
      .bind(activity.id, activity.id, activity.id)
      .first<{ messages: number; events: number; notices: number }>();
    expect(counts).toEqual({ messages: 0, events: 0, notices: 0 });

    // With the fault removed the same confirm succeeds and commits everything.
    await testEnv.DB.prepare("DROP TRIGGER fail_notice_insert").run();
    const ok = await action(host, activity.id, "confirm", { plan_revision: 1 });
    expect(ok.status).toBe(200);
    const after = await testEnv.DB.prepare(
      `SELECT
         (SELECT COUNT(*) FROM message m JOIN conversation c ON c.id = m.conversation_id WHERE c.activity_id = ?) AS messages,
         (SELECT COUNT(*) FROM activity_notice_event WHERE activity_id = ?) AS events,
         (SELECT COUNT(*) FROM activity_notice n JOIN activity_notice_event e ON e.id = n.event_id WHERE e.activity_id = ?) AS notices`,
    )
      .bind(activity.id, activity.id, activity.id)
      .first<{ messages: number; events: number; notices: number }>();
    expect(after).toEqual({ messages: 1, events: 1, notices: 2 });
  });

  it("lifecycle and membership transitions", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("host-life@example.com");
    const member = await createBearerUser("member-life@example.com");
    const activity = await publishOk(host, catalog.locationId, { capacity: 3 });

    // Host cannot join own activity.
    const hostJoin = await action(host, activity.id, "join", { plan_revision: 1 });
    expect(hostJoin.status).toBe(409);
    expect(((await hostJoin.json()) as Problem).code).toBe("host_cannot_join");

    // Join, leave, rejoin increments join_no; non-member leave is 200.
    expect((await action(member, activity.id, "join", { plan_revision: 1 })).status).toBe(200);
    expect((await action(member, activity.id, "leave")).status).toBe(200);
    expect((await action(member, activity.id, "leave")).status).toBe(200);
    const rejoin = await action(member, activity.id, "join", { plan_revision: 1 });
    expect(rejoin.status).toBe(200);
    const rejoined = (await rejoin.json()) as Detail & {
      viewer: { membership: { join_no: number } };
    };
    expect(rejoined.viewer.membership.join_no).toBe(2);

    // Removed members cannot rejoin.
    await testEnv.DB.prepare(
      "UPDATE activity_member SET left_at = ?, left_reason = 'removed' WHERE activity_id = ? AND user_id = ?",
    )
      .bind(Date.now(), activity.id, member.userId)
      .run();
    const removed = await action(member, activity.id, "join", { plan_revision: 1 });
    expect(removed.status).toBe(403);
    expect(((await removed.json()) as Problem).code).toBe("removed_cannot_rejoin");

    // Cancel: host cancels, second cancel is idempotent, joins are rejected.
    const cancel = await action(host, activity.id, "cancel");
    expect(cancel.status).toBe(200);
    expect(((await cancel.json()) as Detail).lifecycle).toBe("cancelled");
    const cancelAgain = await action(host, activity.id, "cancel");
    expect(cancelAgain.status).toBe(200);
    const other = await createBearerUser("other-life@example.com");
    const joinCancelled = await action(other, activity.id, "join", { plan_revision: 1 });
    expect(joinCancelled.status).toBe(409);
    expect(((await joinCancelled.json()) as Problem).code).toBe("activity_cancelled");
    const confirmCancelled = await action(host, activity.id, "confirm", { plan_revision: 1 });
    expect(confirmCancelled.status).toBe(409);
    expect(((await confirmCancelled.json()) as Problem).code).toBe("activity_cancelled");
    const editCancelled = await trpcPost(
      "activities.patch",
      { id: activity.id, planRevision: 1, title: "取消后编辑" },
      { headers: bearer(host.token) },
    );
    expect(editCancelled.status).toBe(409);
    expect(((await editCancelled.json()) as Problem).code).toBe("activity_terminal");
  });
});
