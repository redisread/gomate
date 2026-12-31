/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import { removeActivityMember } from "../src/modules/activities";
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
  current_plan_revision?: number;
  capacity?: number;
  going_count?: number;
}

interface Detail {
  id: string;
  title: string;
  lifecycle: string;
  starts_at: string;
  ends_at: string;
  timezone: string;
  capacity: number;
  going_count: number;
  plan_revision: number;
  recruitment_open: boolean;
  confirmed_at: string | null;
  cancelled_at: string | null;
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

type State =
  "pending_confirmation" | "confirmed" | "in_progress" | "ended" | "cancelled" | "unformed";
const STATES: State[] = [
  "pending_confirmation",
  "confirmed",
  "in_progress",
  "ended",
  "cancelled",
  "unformed",
];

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

function publishBody(host: BearerUser, body: Record<string, unknown>): Promise<Response> {
  return trpcPost(
    "activities.publish",
    {
      requestKey: body.request_key,
      title: body.title,
      description: body.description ?? "",
      primaryLocationId: body.primary_location_id,
      type: body.type,
      tagIds: body.tag_ids ?? [],
      startsAt: body.starts_at,
      endsAt: body.ends_at,
      capacity: body.capacity ?? 3,
      isMultiStop: body.is_multi_stop ?? false,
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

function patch(
  user: BearerUser,
  activityId: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return trpcPost(
    "activities.patch",
    {
      id: activityId,
      planRevision: body.plan_revision,
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.tag_ids !== undefined ? { tagIds: body.tag_ids } : {}),
      ...(body.capacity !== undefined ? { capacity: body.capacity } : {}),
      ...(body.type !== undefined ? { type: body.type } : {}),
      ...(body.starts_at !== undefined ? { startsAt: body.starts_at } : {}),
      ...(body.ends_at !== undefined ? { endsAt: body.ends_at } : {}),
      ...(body.primary_location_id !== undefined
        ? { primaryLocationId: body.primary_location_id }
        : {}),
    },
    { headers: bearer(user.token) },
  ).then(trpcResponse);
}

function removeMember(host: BearerUser, activityId: string, userId: string): Promise<Response> {
  return trpcPost(
    "activities.removeMember",
    { id: activityId, userId },
    { headers: bearer(host.token) },
  ).then(trpcResponse);
}

async function getDetail(activityId: string, user?: BearerUser): Promise<Detail> {
  const res = await trpcGet(
    "activities.get",
    { id: activityId },
    user ? { headers: bearer(user.token) } : {},
  );
  if (res.status !== 200) throw new Error(`detail failed ${res.status} ${await res.text()}`);
  return (await res.json()) as Detail;
}

async function setState(
  host: BearerUser,
  activityId: string,
  state: State,
  now = Date.now(),
): Promise<void> {
  if (state === "pending_confirmation") return;
  if (state === "unformed") {
    await testEnv.DB.prepare("UPDATE activity SET starts_at = ?, ends_at = ? WHERE id = ?")
      .bind(now - 3600_000, now + 3600_000, activityId)
      .run();
    return;
  }
  if (state === "cancelled") {
    const res = await action(host, activityId, "cancel");
    if (res.status !== 200) throw new Error(`cancel failed ${res.status} ${await res.text()}`);
    return;
  }
  const confirmed = await action(host, activityId, "confirm", { plan_revision: 1 });
  if (confirmed.status !== 200) {
    throw new Error(`confirm failed ${confirmed.status} ${await confirmed.text()}`);
  }
  if (state === "confirmed") return;
  if (state === "in_progress") {
    await testEnv.DB.prepare("UPDATE activity SET starts_at = ?, ends_at = ? WHERE id = ?")
      .bind(now - 3600_000, now + 3600_000, activityId)
      .run();
  } else {
    await testEnv.DB.prepare("UPDATE activity SET starts_at = ?, ends_at = ? WHERE id = ?")
      .bind(now - 7200_000, now - 3600_000, activityId)
      .run();
  }
}

async function makeInState(
  host: BearerUser,
  locationId: string,
  state: State,
  options: { capacity?: number; join?: BearerUser[] } = {},
): Promise<Detail> {
  const activity = await publishOk(host, locationId, { capacity: options.capacity ?? 4 });
  for (const member of options.join ?? []) {
    const joined = await action(member, activity.id, "join", { plan_revision: 1 });
    if (joined.status !== 200)
      throw new Error(`join failed ${joined.status} ${await joined.text()}`);
  }
  await setState(host, activity.id, state);
  return getDetail(activity.id);
}

async function countEvents(activityId: string, kind: string): Promise<number> {
  const row = await testEnv.DB.prepare(
    "SELECT COUNT(*) AS n FROM activity_notice_event WHERE activity_id = ? AND kind = ?",
  )
    .bind(activityId, kind)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

describe("lifecycle × operation error priority matrix (§3.2.1)", () => {
  it("join: plan_changed, then lifecycle code, then eligibility (removed/full)", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("matrix-join-host@example.com");
    const outcomes: Record<State, string | null> = {
      pending_confirmation: null,
      confirmed: "recruitment_closed",
      in_progress: "activity_started",
      ended: "activity_started",
      cancelled: "activity_cancelled",
      unformed: "activity_started",
    };
    for (const state of STATES) {
      const activity = await makeInState(host, catalog.locationId, state);
      const joiner = await createBearerUser(`matrix-join-${state}@example.com`);

      // A stale plan_revision wins over every lifecycle/eligibility code.
      const stale = await action(joiner, activity.id, "join", { plan_revision: 99 });
      expect(stale.status, `${state} stale`).toBe(409);
      const staleBody = (await stale.json()) as Problem;
      expect(staleBody.code, `${state} stale code`).toBe("plan_changed");
      expect(staleBody.current_plan_revision).toBe(1);

      const res = await action(joiner, activity.id, "join", { plan_revision: 1 });
      const expected = outcomes[state];
      if (expected === null) {
        expect(res.status, `${state} join`).toBe(200);
      } else {
        expect(res.status, `${state} join`).toBe(409);
        expect(((await res.json()) as Problem).code, `${state} join code`).toBe(expected);
      }
    }

    // Removed members: state code first, then removed_cannot_rejoin in pending.
    const removedUser = await createBearerUser("matrix-join-removed@example.com");
    const pending = await makeInState(host, catalog.locationId, "pending_confirmation", {
      join: [removedUser],
    });
    await testEnv.DB.prepare(
      "UPDATE activity_member SET left_at = ?, left_reason = 'removed' WHERE activity_id = ? AND user_id = ?",
    )
      .bind(Date.now(), pending.id, removedUser.userId)
      .run();
    const removedJoin = await action(removedUser, pending.id, "join", { plan_revision: 1 });
    expect(removedJoin.status).toBe(403);
    expect(((await removedJoin.json()) as Problem).code).toBe("removed_cannot_rejoin");

    const removedCancelledUser = await createBearerUser(
      "matrix-join-removed-cancelled@example.com",
    );
    const cancelled = await makeInState(host, catalog.locationId, "cancelled", {
      join: [removedCancelledUser],
    });
    await testEnv.DB.prepare(
      "UPDATE activity_member SET left_at = ?, left_reason = 'removed' WHERE activity_id = ? AND user_id = ?",
    )
      .bind(Date.now(), cancelled.id, removedCancelledUser.userId)
      .run();
    const removedCancelledJoin = await action(removedCancelledUser, cancelled.id, "join", {
      plan_revision: 1,
    });
    expect(removedCancelledJoin.status).toBe(409);
    expect(((await removedCancelledJoin.json()) as Problem).code).toBe("activity_cancelled");

    // Full pending activity: activity_full carries capacity and going_count.
    const first = await createBearerUser("matrix-join-full-first@example.com");
    const late = await createBearerUser("matrix-join-full-late@example.com");
    const full = await makeInState(host, catalog.locationId, "pending_confirmation", {
      capacity: 2,
      join: [first],
    });
    const lateJoin = await action(late, full.id, "join", { plan_revision: 1 });
    expect(lateJoin.status).toBe(409);
    const fullBody = (await lateJoin.json()) as Problem;
    expect(fullBody.code).toBe("activity_full");
    expect(fullBody.capacity).toBe(2);
    expect(fullBody.going_count).toBe(2);

    // Host cannot join their own activity.
    const hostJoin = await action(host, pending.id, "join", { plan_revision: 1 });
    expect(hostJoin.status).toBe(409);
    expect(((await hostJoin.json()) as Problem).code).toBe("host_cannot_join");
  });

  it("confirm: host only, plan_changed first, idempotent after confirmed, cancelled/unformed codes", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("matrix-confirm-host@example.com");
    const other = await createBearerUser("matrix-confirm-other@example.com");

    for (const state of STATES) {
      const activity = await makeInState(host, catalog.locationId, state);
      const before = await countEvents(activity.id, "confirmed");
      const res = await action(host, activity.id, "confirm", { plan_revision: 1 });
      const after = await countEvents(activity.id, "confirmed");
      if (state === "pending_confirmation") {
        expect(res.status).toBe(200);
        const body = (await res.json()) as Detail;
        expect(body.lifecycle).toBe("confirmed");
        expect(body.recruitment_open).toBe(false);
        expect(body.viewer?.can_confirm).toBe(false);
        expect(after).toBe(before + 1);
      } else if (state === "confirmed" || state === "in_progress" || state === "ended") {
        expect(res.status, state).toBe(200);
        const body = (await res.json()) as Detail;
        expect(body.lifecycle).toBe(state);
        expect(after, `${state} no new event`).toBe(before);
      } else if (state === "cancelled") {
        expect(res.status).toBe(409);
        expect(((await res.json()) as Problem).code).toBe("activity_cancelled");
      } else {
        expect(res.status).toBe(409);
        expect(((await res.json()) as Problem).code).toBe("activity_started");
      }
    }

    // Stale plan_revision precedes the state/idempotency checks.
    const confirmed = await makeInState(host, catalog.locationId, "confirmed");
    const staleConfirmed = await action(host, confirmed.id, "confirm", { plan_revision: 99 });
    expect(staleConfirmed.status).toBe(409);
    expect(((await staleConfirmed.json()) as Problem).code).toBe("plan_changed");
    const cancelled = await makeInState(host, catalog.locationId, "cancelled");
    const staleCancelled = await action(host, cancelled.id, "confirm", { plan_revision: 99 });
    expect(staleCancelled.status).toBe(409);
    expect(((await staleCancelled.json()) as Problem).code).toBe("plan_changed");

    // Non-host is rejected with forbidden before looking at lifecycle.
    for (const target of [confirmed, cancelled]) {
      const res = await action(other, target.id, "confirm", { plan_revision: 1 });
      expect(res.status, target.lifecycle).toBe(403);
      expect(((await res.json()) as Problem).code).toBe("forbidden");
    }
  });

  it("cancel: host only, pending/confirmed/in_progress cancel, terminal codes, cancelled idempotent", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("matrix-cancel-host@example.com");
    const other = await createBearerUser("matrix-cancel-other@example.com");

    for (const state of STATES) {
      const activity = await makeInState(host, catalog.locationId, state);
      const before = await countEvents(activity.id, "cancelled");
      const res = await action(host, activity.id, "cancel");
      const after = await countEvents(activity.id, "cancelled");
      if (state === "pending_confirmation" || state === "confirmed" || state === "in_progress") {
        expect(res.status, state).toBe(200);
        const body = (await res.json()) as Detail;
        expect(body.lifecycle).toBe("cancelled");
        expect(body.recruitment_open).toBe(false);
        expect(body.cancelled_at).not.toBeNull();
        expect(after).toBe(before + 1);
        if (state === "pending_confirmation") {
          const notices = await testEnv.DB.prepare(
            `SELECT COUNT(*) AS n FROM activity_notice n
               JOIN activity_notice_event e ON e.id = n.event_id
              WHERE e.activity_id = ? AND e.kind = 'cancelled'`,
          )
            .bind(activity.id)
            .first<{ n: number }>();
          expect(notices?.n).toBe(1);
          const emails = await testEnv.DB.prepare(
            `SELECT COUNT(*) AS n FROM activity_notice_email em
               JOIN activity_notice_event e ON e.id = em.event_id
              WHERE e.activity_id = ? AND e.kind = 'cancelled' AND em.state = 'pending'`,
          )
            .bind(activity.id)
            .first<{ n: number }>();
          expect(emails?.n).toBe(1);
        }
      } else if (state === "cancelled") {
        expect(res.status).toBe(200);
        const body = (await res.json()) as Detail;
        expect(body.lifecycle).toBe("cancelled");
        expect(after).toBe(before);
      } else {
        expect(res.status, state).toBe(409);
        expect(((await res.json()) as Problem).code).toBe("activity_terminal");
        expect(after).toBe(before);
        const row = await testEnv.DB.prepare("SELECT cancelled_at FROM activity WHERE id = ?")
          .bind(activity.id)
          .first<{ cancelled_at: number | null }>();
        expect(row?.cancelled_at).toBeNull();
      }
    }

    // Cancel notifies host + effective members, writes no group message.
    const member = await createBearerUser("matrix-cancel-member@example.com");
    const withMember = await makeInState(host, catalog.locationId, "confirmed", { join: [member] });
    const cancelled = await action(host, withMember.id, "cancel");
    expect(cancelled.status).toBe(200);
    const noticeUsers = await testEnv.DB.prepare(
      `SELECT n.user_id FROM activity_notice n
         JOIN activity_notice_event e ON e.id = n.event_id
        WHERE e.activity_id = ? AND e.kind = 'cancelled'
        ORDER BY n.user_id`,
    )
      .bind(withMember.id)
      .all<{ user_id: string }>();
    expect((noticeUsers.results ?? []).map((r) => r.user_id).sort()).toEqual(
      [host.userId, member.userId].sort(),
    );
    const groupMessages = await testEnv.DB.prepare(
      `SELECT COUNT(*) AS n FROM message m JOIN conversation c ON c.id = m.conversation_id
        WHERE c.activity_id = ?`,
    )
      .bind(withMember.id)
      .first<{ n: number }>();
    expect(groupMessages?.n).toBe(1); // only the activity_confirmed system message

    // Non-host cancel is forbidden regardless of state (even when already cancelled).
    const pending = await makeInState(host, catalog.locationId, "pending_confirmation");
    const forbiddenPending = await action(other, pending.id, "cancel");
    expect(forbiddenPending.status).toBe(403);
    expect(((await forbiddenPending.json()) as Problem).code).toBe("forbidden");
    const cancelledAgain = await makeInState(host, catalog.locationId, "cancelled");
    const forbiddenCancelled = await action(other, cancelledAgain.id, "cancel");
    expect(forbiddenCancelled.status).toBe(403);
    expect(((await forbiddenCancelled.json()) as Problem).code).toBe("forbidden");
  });

  it("leave: effective ordinary members only; terminal states all map to activity_terminal", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("matrix-leave-host@example.com");
    const stranger = await createBearerUser("matrix-leave-stranger@example.com");

    for (const state of STATES) {
      const member = await createBearerUser(`matrix-leave-${state}@example.com`);
      const activity = await makeInState(host, catalog.locationId, state, { join: [member] });
      const detailBefore = await getDetail(activity.id, member);
      const conversationId = detailBefore.viewer?.conversation_id;
      expect(conversationId).not.toBeNull();
      if (state === "pending_confirmation" || state === "confirmed") {
        await testEnv.DB.prepare(
          "INSERT INTO conversation_read (conversation_id, user_id, last_read_message_id) VALUES (?, ?, 1)",
        )
          .bind(conversationId, member.userId)
          .run();
      }

      const res = await action(member, activity.id, "leave");
      if (state === "pending_confirmation" || state === "confirmed") {
        expect(res.status, state).toBe(200);
        const body = (await res.json()) as Detail;
        expect(body.viewer?.role).toBe("former_member");
        expect(body.viewer?.joined).toBe(false);
        expect(body.viewer?.left_reason).toBe("withdrawn");
        expect(body.viewer?.conversation_id).toBeNull();
        if (state === "confirmed") expect(body.recruitment_open).toBe(false);
        const row = await testEnv.DB.prepare(
          "SELECT left_reason AS reason, left_at FROM activity_member WHERE activity_id = ? AND user_id = ?",
        )
          .bind(activity.id, member.userId)
          .first<{ reason: string | null; left_at: number | null }>();
        expect(row?.reason).toBe("withdrawn");
        expect(row?.left_at).not.toBeNull();
        const readRow = await testEnv.DB.prepare(
          "SELECT 1 AS ok FROM conversation_read WHERE conversation_id = ? AND user_id = ?",
        )
          .bind(conversationId, member.userId)
          .first<{ ok: number }>();
        expect(readRow).toBeNull();

        // Second leave is idempotent 200.
        expect((await action(member, activity.id, "leave")).status).toBe(200);
      } else if (state === "in_progress") {
        expect(res.status).toBe(409);
        expect(((await res.json()) as Problem).code).toBe("activity_not_leaveable");
      } else {
        expect(res.status, state).toBe(409);
        expect(((await res.json()) as Problem).code).toBe("activity_terminal");
      }
    }

    // Non-members leave idempotently 200 before any state check; host cannot leave.
    const pending = await makeInState(host, catalog.locationId, "pending_confirmation");
    const cancelled = await makeInState(host, catalog.locationId, "cancelled");
    for (const target of [pending, cancelled]) {
      const res = await action(stranger, target.id, "leave");
      expect(res.status, `${target.lifecycle} stranger leave`).toBe(200);
      expect(((await res.json()) as Detail).viewer?.role).toBe("none");
    }
    const hostLeave = await action(host, pending.id, "leave");
    expect(hostLeave.status).toBe(403);
    expect(((await hostLeave.json()) as Problem).code).toBe("forbidden");
    const hostLeaveCancelled = await action(host, cancelled.id, "leave");
    expect(hostLeaveCancelled.status).toBe(403);
    expect(((await hostLeaveCancelled.json()) as Problem).code).toBe("forbidden");
  });

  it("PATCH: host only, validation before plan/state, key lock with member records", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("matrix-patch-host@example.com");
    const other = await createBearerUser("matrix-patch-other@example.com");

    for (const state of STATES) {
      const activity = await makeInState(host, catalog.locationId, state);
      const res = await patch(host, activity.id, { plan_revision: 1, title: `改-${state}` });
      if (state === "pending_confirmation") {
        expect(res.status).toBe(200);
        const body = (await res.json()) as Detail;
        expect(body.title).toBe(`改-${state}`);
        expect(body.plan_revision).toBe(1);
      } else if (state === "confirmed" || state === "in_progress") {
        expect(res.status, state).toBe(409);
        expect(((await res.json()) as Problem).code).toBe("activity_locked");
        expect((await getDetail(activity.id)).title).toBe("周末老城漫步");
      } else {
        expect(res.status, state).toBe(409);
        expect(((await res.json()) as Problem).code).toBe("activity_terminal");
        expect((await getDetail(activity.id)).title).toBe("周末老城漫步");
      }
    }

    // Pending with a member record: key fields locked as a whole (no partial save),
    // non-key edits and unchanged key fields still work without bumping revision.
    const member = await createBearerUser("matrix-patch-member@example.com");
    const pending = await makeInState(host, catalog.locationId, "pending_confirmation", {
      join: [member],
    });
    const locked = await patch(host, pending.id, {
      plan_revision: 1,
      title: "不该保存",
      starts_at: futureIso(96),
      ends_at: futureIso(99),
    });
    expect(locked.status).toBe(409);
    expect(((await locked.json()) as Problem).code).toBe("activity_locked");
    const unchanged = await getDetail(pending.id);
    expect(unchanged.title).toBe("周末老城漫步");
    expect(unchanged.starts_at).toBe(pending.starts_at);
    expect(unchanged.plan_revision).toBe(1);

    const nonKey = await patch(host, pending.id, { plan_revision: 1, title: "可以改" });
    expect(nonKey.status).toBe(200);
    expect(((await nonKey.json()) as Detail).plan_revision).toBe(1);

    const sameSchedule = await patch(host, pending.id, {
      plan_revision: 1,
      title: "同样安排",
      starts_at: pending.starts_at,
      ends_at: pending.ends_at,
    });
    expect(sameSchedule.status).toBe(200);
    expect(((await sameSchedule.json()) as Detail).plan_revision).toBe(1);

    // Stale plan_revision precedes state checks.
    const cancelled = await makeInState(host, catalog.locationId, "cancelled");
    const stale = await patch(host, cancelled.id, { plan_revision: 99, title: "用旧版本改" });
    expect(stale.status).toBe(409);
    const staleBody = (await stale.json()) as Problem;
    expect(staleBody.code).toBe("plan_changed");
    expect(staleBody.current_plan_revision).toBe(1);

    // Non-host is forbidden before validation/state.
    for (const target of [pending, cancelled]) {
      const res = await patch(other, target.id, { plan_revision: 1, title: "别人改" });
      expect(res.status, target.lifecycle).toBe(403);
      expect(((await res.json()) as Problem).code).toBe("forbidden");
    }

    // 400 validation runs before plan_changed / lifecycle state.
    const confirmed = await makeInState(host, catalog.locationId, "confirmed");
    const badSchedule = await patch(host, confirmed.id, {
      plan_revision: 1,
      starts_at: futureIso(-1),
      ends_at: futureIso(1),
    });
    expect(badSchedule.status).toBe(400);
    expect(((await badSchedule.json()) as Problem).code).toBe("invalid_schedule");

    const unknownTag = await patch(host, cancelled.id, {
      plan_revision: 1,
      tag_ids: ["missing-tag"],
    });
    expect(unknownTag.status).toBe(400);
    expect(((await unknownTag.json()) as Problem).code).toBe("unknown_tag");

    const schemaInvalid = await patch(host, confirmed.id, { plan_revision: 1, capacity: 1 });
    expect(schemaInvalid.status).toBe(400);
    expect(((await schemaInvalid.json()) as Problem).code).toBe("validation_failed");

    // Key edit: timezone follows the new primary location city and revision bumps once.
    const tokyoProvince = crypto.randomUUID();
    const tokyoCity = crypto.randomUUID();
    const tokyoLocation = crypto.randomUUID();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO region (id, parent_id, level, name, country_code) VALUES (?, NULL, 'province', '東京都', 'JP')",
      ).bind(tokyoProvince),
      testEnv.DB.prepare(
        "INSERT INTO region (id, parent_id, level, name, country_code, timezone, center_latitude, center_longitude, service_enabled, is_hot, sort_order) VALUES (?, ?, 'city', '东京', 'JP', 'Asia/Tokyo', 35.6762, 139.6503, 1, 0, 2)",
      ).bind(tokyoCity, tokyoProvince),
      testEnv.DB.prepare(
        "INSERT INTO location (id, region_id, name, address, description, status, first_published_at) VALUES (?, ?, '浅草', '东京都台东区', '老城', 'published', unixepoch() * 1000)",
      ).bind(tokyoLocation, tokyoCity),
    ]);
    const editable = await publishOk(host, catalog.locationId, {
      starts_at: futureIso(48),
      ends_at: futureIso(51),
    });
    const moved = await patch(host, editable.id, {
      plan_revision: 1,
      primary_location_id: tokyoLocation,
    });
    expect(moved.status).toBe(200);
    const movedBody = (await moved.json()) as Detail;
    expect(movedBody.primary_location.id).toBe(tokyoLocation);
    expect(movedBody.timezone).toBe("Asia/Tokyo");
    expect(movedBody.plan_revision).toBe(2);
    const titleOnly = await patch(host, editable.id, { plan_revision: 2, title: "新标题" });
    expect(titleOnly.status).toBe(200);
    expect(((await titleOnly.json()) as Detail).plan_revision).toBe(2);

    // Unavailable (archived) primary location is rejected without saving.
    await testEnv.DB.prepare("UPDATE location SET status = 'archived' WHERE id = ?")
      .bind(catalog.secondLocationId)
      .run();
    const unavailable = await patch(host, editable.id, {
      plan_revision: 2,
      primary_location_id: catalog.secondLocationId,
    });
    expect(unavailable.status).toBe(409);
    expect(((await unavailable.json()) as Problem).code).toBe("location_not_available");
    expect((await getDetail(editable.id)).primary_location.id).toBe(tokyoLocation);
  });
});

describe("POST /v1/trpc/activities.list/{id}/members/{user_id}/remove", () => {
  it("removes active members in pending/confirmed/in_progress with one atomic batch", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("remove-host@example.com");

    for (const state of ["pending_confirmation", "confirmed", "in_progress"] as const) {
      const member = await createBearerUser(`remove-${state}@example.com`);
      const activity = await makeInState(host, catalog.locationId, state, { join: [member] });
      const before = await getDetail(activity.id, member);
      const conversationId = before.viewer?.conversation_id;
      expect(conversationId).not.toBeNull();
      await testEnv.DB.prepare(
        "INSERT INTO conversation_read (conversation_id, user_id, last_read_message_id) VALUES (?, ?, 2)",
      )
        .bind(conversationId, member.userId)
        .run();
      const messagesBefore = await testEnv.DB.prepare(
        `SELECT COUNT(*) AS n FROM message m JOIN conversation c ON c.id = m.conversation_id
          WHERE c.activity_id = ?`,
      )
        .bind(activity.id)
        .first<{ n: number }>();

      const res = await removeMember(host, activity.id, member.userId);
      expect(res.status, state).toBe(200);
      expect(await res.json()).toEqual({ removed: true, user_id: member.userId });

      const row = await testEnv.DB.prepare(
        "SELECT left_at, left_reason FROM activity_member WHERE activity_id = ? AND user_id = ?",
      )
        .bind(activity.id, member.userId)
        .first<{ left_at: number | null; left_reason: string | null }>();
      expect(row?.left_at).not.toBeNull();
      expect(row?.left_reason).toBe("removed");

      expect(
        await testEnv.DB.prepare(
          "SELECT 1 AS ok FROM conversation_read WHERE conversation_id = ? AND user_id = ?",
        )
          .bind(conversationId, member.userId)
          .first(),
      ).toBeNull();

      const event = await testEnv.DB.prepare(
        "SELECT kind, occurrence_key, facts FROM activity_notice_event WHERE activity_id = ? AND kind = 'member_removed'",
      )
        .bind(activity.id)
        .first<{ kind: string; occurrence_key: string; facts: string }>();
      expect(event?.kind).toBe("member_removed");
      expect(event?.occurrence_key).toBe(`removed:${member.userId}:1`);
      expect(JSON.parse(event!.facts)).toMatchObject({
        starts_at: Date.parse(activity.starts_at),
        ends_at: Date.parse(activity.ends_at),
        timezone: "Asia/Shanghai",
        location_name: "南头古城",
        join_no: 1,
      });

      const notice = await testEnv.DB.prepare(
        `SELECT COUNT(*) AS n FROM activity_notice n
           JOIN activity_notice_event e ON e.id = n.event_id
          WHERE e.activity_id = ? AND e.kind = 'member_removed' AND n.user_id = ?`,
      )
        .bind(activity.id, member.userId)
        .first<{ n: number }>();
      expect(notice?.n).toBe(1);
      const emails = await testEnv.DB.prepare(
        `SELECT em.state FROM activity_notice_email em
           JOIN activity_notice_event e ON e.id = em.event_id
          WHERE e.activity_id = ? AND e.kind = 'member_removed' AND em.user_id = ?`,
      )
        .bind(activity.id, member.userId)
        .all<{ state: string }>();
      expect(emails.results).toEqual([{ state: "pending" }]);

      // No group content is written by removal.
      const messagesAfter = await testEnv.DB.prepare(
        `SELECT COUNT(*) AS n FROM message m JOIN conversation c ON c.id = m.conversation_id
          WHERE c.activity_id = ?`,
      )
        .bind(activity.id)
        .first<{ n: number }>();
      expect(messagesAfter?.n).toBe(messagesBefore?.n);

      const after = await getDetail(activity.id, member);
      expect(after.viewer?.role).toBe("former_member");
      expect(after.viewer?.joined).toBe(false);
      expect(after.viewer?.left_reason).toBe("removed");
      expect(after.viewer?.conversation_id).toBeNull();
      expect(after.viewer?.can_join).toBe(false);

      // Removed member sees 404 on members and cannot re-enter via join.
      expect(
        (
          await trpcGet(
            "activities.members",
            { id: activity.id },
            {
              headers: bearer(member.token),
            },
          )
        ).status,
      ).toBe(404);
      if (state === "pending_confirmation") {
        const rejoin = await action(member, activity.id, "join", { plan_revision: 1 });
        expect(rejoin.status).toBe(403);
        expect(((await rejoin.json()) as Problem).code).toBe("removed_cannot_rejoin");
      }

      // Second removal sees a non-active target.
      const again = await removeMember(host, activity.id, member.userId);
      expect(again.status).toBe(409);
      expect(((await again.json()) as Problem).code).toBe("member_not_active");
    }
  });

  it("rejects terminal states, non-hosts, non-active targets, and unknown resources", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("remove-terminal-host@example.com");
    const other = await createBearerUser("remove-terminal-other@example.com");

    for (const state of ["ended", "cancelled", "unformed"] as const) {
      const member = await createBearerUser(`remove-terminal-${state}@example.com`);
      const activity = await makeInState(host, catalog.locationId, state, { join: [member] });
      const res = await removeMember(host, activity.id, member.userId);
      expect(res.status, state).toBe(409);
      expect(((await res.json()) as Problem).code).toBe("activity_terminal");
      const row = await testEnv.DB.prepare(
        "SELECT left_at FROM activity_member WHERE activity_id = ? AND user_id = ?",
      )
        .bind(activity.id, member.userId)
        .first<{ left_at: number | null }>();
      expect(row?.left_at).toBeNull();
      expect(await countEvents(activity.id, "member_removed")).toBe(0);
    }

    const active = await createBearerUser("remove-active@example.com");
    const exited = await createBearerUser("remove-exited@example.com");
    const stranger = await createBearerUser("remove-stranger@example.com");
    const activity = await publishOk(host, catalog.locationId);
    expect((await action(active, activity.id, "join", { plan_revision: 1 })).status).toBe(200);
    expect((await action(exited, activity.id, "join", { plan_revision: 1 })).status).toBe(200);
    expect((await action(exited, activity.id, "leave")).status).toBe(200);

    // Non-host forbidden (identity before target/state checks).
    const forbidden = await removeMember(other, activity.id, active.userId);
    expect(forbidden.status).toBe(403);
    expect(((await forbidden.json()) as Problem).code).toBe("forbidden");

    // Host cannot target themselves; strangers/exited/none get member_not_active.
    for (const [targetId, label] of [
      [host.userId, "host"],
      [stranger.userId, "stranger"],
      [exited.userId, "exited"],
      ["missing-user", "missing"],
    ] as const) {
      const res = await removeMember(host, activity.id, targetId);
      expect(res.status, label).toBe(409);
      expect(((await res.json()) as Problem).code).toBe("member_not_active");
    }

    // member_not_active is checked before terminal state for non-effective targets.
    const cancelled = await makeInState(host, catalog.locationId, "cancelled");
    const cancelledNonMember = await removeMember(host, cancelled.id, stranger.userId);
    expect(cancelledNonMember.status).toBe(409);
    expect(((await cancelledNonMember.json()) as Problem).code).toBe("member_not_active");

    const unknown = await removeMember(host, "does-not-exist", active.userId);
    expect(unknown.status).toBe(404);
    expect(((await unknown.json()) as Problem).code).toBe("not_found");
  });

  it("records removed occurrence per join_no, skips email for unverified users, and rolls back atomically", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("remove-detail-host@example.com");
    const member = await createBearerUser("remove-detail-member@example.com");
    const activity = await publishOk(host, catalog.locationId);
    expect((await action(member, activity.id, "join", { plan_revision: 1 })).status).toBe(200);
    expect((await action(member, activity.id, "leave")).status).toBe(200);
    expect((await action(member, activity.id, "join", { plan_revision: 1 })).status).toBe(200);
    expect((await removeMember(host, activity.id, member.userId)).status).toBe(200);
    const event = await testEnv.DB.prepare(
      "SELECT occurrence_key, facts FROM activity_notice_event WHERE activity_id = ? AND kind = 'member_removed'",
    )
      .bind(activity.id)
      .first<{ occurrence_key: string; facts: string }>();
    expect(event?.occurrence_key).toBe(`removed:${member.userId}:2`);
    expect(JSON.parse(event!.facts).join_no).toBe(2);

    // Unverified email: in-app notice exists, pending email row does not.
    const unverified = await createBearerUser("remove-unverified@example.com");
    await testEnv.DB.prepare("UPDATE users SET email_verified = 0 WHERE id = ?")
      .bind(unverified.userId)
      .run();
    const unverifiedActivity = await publishOk(host, catalog.locationId);
    expect(
      (await action(unverified, unverifiedActivity.id, "join", { plan_revision: 1 })).status,
    ).toBe(200);
    expect((await removeMember(host, unverifiedActivity.id, unverified.userId)).status).toBe(200);
    const notice = await testEnv.DB.prepare(
      `SELECT COUNT(*) AS n FROM activity_notice n
         JOIN activity_notice_event e ON e.id = n.event_id
        WHERE e.activity_id = ? AND e.kind = 'member_removed' AND n.user_id = ?`,
    )
      .bind(unverifiedActivity.id, unverified.userId)
      .first<{ n: number }>();
    expect(notice?.n).toBe(1);
    const email = await testEnv.DB.prepare(
      `SELECT COUNT(*) AS n FROM activity_notice_email em
         JOIN activity_notice_event e ON e.id = em.event_id
        WHERE e.activity_id = ? AND e.kind = 'member_removed'`,
    )
      .bind(unverifiedActivity.id)
      .first<{ n: number }>();
    expect(email?.n).toBe(0);

    // Atomic batch rollback when a notice insert fails.
    const rollbackMember = await createBearerUser("remove-rollback-member@example.com");
    const rollbackActivity = await publishOk(host, catalog.locationId);
    expect(
      (await action(rollbackMember, rollbackActivity.id, "join", { plan_revision: 1 })).status,
    ).toBe(200);
    const beforeRead = await getDetail(rollbackActivity.id, rollbackMember);
    const conversationId = beforeRead.viewer!.conversation_id!;
    await testEnv.DB.prepare(
      "INSERT INTO conversation_read (conversation_id, user_id, last_read_message_id) VALUES (?, ?, 3)",
    )
      .bind(conversationId, rollbackMember.userId)
      .run();
    await testEnv.DB.prepare(
      `CREATE TRIGGER fail_remove_notice_insert BEFORE INSERT ON activity_notice
       BEGIN SELECT RAISE(ABORT, 'forced rollback'); END`,
    ).run();
    try {
      const failed = await removeMember(host, rollbackActivity.id, rollbackMember.userId);
      expect(failed.status).toBe(500);
      expect(((await failed.json()) as Problem).code).toBe("internal_error");
    } finally {
      await testEnv.DB.prepare("DROP TRIGGER IF EXISTS fail_remove_notice_insert").run();
    }
    const row = await testEnv.DB.prepare(
      "SELECT left_at, left_reason FROM activity_member WHERE activity_id = ? AND user_id = ?",
    )
      .bind(rollbackActivity.id, rollbackMember.userId)
      .first<{ left_at: number | null; left_reason: string | null }>();
    expect(row).toEqual({ left_at: null, left_reason: null });
    expect(await countEvents(rollbackActivity.id, "member_removed")).toBe(0);
    expect(
      await testEnv.DB.prepare(
        "SELECT 1 AS ok FROM conversation_read WHERE conversation_id = ? AND user_id = ?",
      )
        .bind(conversationId, rollbackMember.userId)
        .first(),
    ).not.toBeNull();

    const retry = await removeMember(host, rollbackActivity.id, rollbackMember.userId);
    expect(retry.status).toBe(200);
    expect(await countEvents(rollbackActivity.id, "member_removed")).toBe(1);
  });

  it("records the removal event against the current membership join_no", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("remove-race-host@example.com");
    const member = await createBearerUser("remove-race-member@example.com");
    const activity = await publishOk(host, catalog.locationId);
    expect((await action(member, activity.id, "join", { plan_revision: 1 })).status).toBe(200);

    // Simulate a concurrent leave+rejoin bumping join_no after the initial
    // membership read and before removeActivityMember's batch runs.
    const racyDb = new Proxy(testEnv.DB, {
      get(target, prop) {
        if (prop === "batch") {
          return async (statements: D1PreparedStatement[]) => {
            await target
              .prepare(
                `UPDATE activity_member SET join_no = join_no + 1
                  WHERE activity_id = ? AND user_id = ? AND left_at IS NULL`,
              )
              .bind(activity.id, member.userId)
              .run();
            return target.batch(statements);
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const racyEnv = new Proxy(testEnv, {
      get(target, prop) {
        if (prop === "DB") return racyDb;
        return Reflect.get(target, prop, target);
      },
    });
    const result = await removeActivityMember(racyEnv, host.userId, activity.id, member.userId);
    expect(result).toEqual({ removed: true, user_id: member.userId });

    const membership = await testEnv.DB.prepare(
      "SELECT join_no, left_at, left_reason FROM activity_member WHERE activity_id = ? AND user_id = ?",
    )
      .bind(activity.id, member.userId)
      .first<{ join_no: number; left_at: number | null; left_reason: string | null }>();
    expect(membership?.join_no).toBe(2);
    expect(membership?.left_at).not.toBeNull();
    expect(membership?.left_reason).toBe("removed");

    const event = await testEnv.DB.prepare(
      "SELECT occurrence_key, facts FROM activity_notice_event WHERE activity_id = ? AND kind = 'member_removed'",
    )
      .bind(activity.id)
      .first<{ occurrence_key: string; facts: string }>();
    expect(event?.occurrence_key).toBe(`removed:${member.userId}:2`);
    expect(JSON.parse(event!.facts).join_no).toBe(2);
    const notice = await testEnv.DB.prepare(
      `SELECT COUNT(*) AS n FROM activity_notice n
         JOIN activity_notice_event e ON e.id = n.event_id
        WHERE e.activity_id = ? AND e.kind = 'member_removed' AND n.user_id = ?`,
    )
      .bind(activity.id, member.userId)
      .first<{ n: number }>();
    expect(notice?.n).toBe(1);
  });
});

describe("publish idempotency and concurrency audit (§0.5/§0.6)", () => {
  it("same request_key replay returns 200 after edit and after starts_at has passed", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("audit-publish-host@example.com");

    // Replay after the activity was edited still returns the original activity (current fields).
    const key = crypto.randomUUID();
    const original = {
      request_key: key,
      title: "原活动",
      description: "描述",
      primary_location_id: catalog.locationId,
      type: "citywalk",
      tag_ids: [catalog.tagId],
      starts_at: futureIso(48),
      ends_at: futureIso(51),
      capacity: 4,
      is_multi_stop: false,
    };
    const created = await publishBody(host, original);
    expect(created.status).toBe(200);
    const activity = (await created.json()) as Detail;
    expect((await patch(host, activity.id, { plan_revision: 1, title: "改过的标题" })).status).toBe(
      200,
    );
    const replay = await publishBody(host, original);
    expect(replay.status).toBe(200);
    const replayed = (await replay.json()) as Detail;
    expect(replayed.id).toBe(activity.id);
    expect(replayed.title).toBe("改过的标题");

    // Replay after the original starts_at has passed stays 200 (fresh publish would be invalid_schedule).
    const soonStart = new Date(Date.now() + 900).toISOString();
    const soonEnd = new Date(Date.now() + 3600_000).toISOString();
    const soonBody = {
      request_key: crypto.randomUUID(),
      title: "马上开始",
      starts_at: soonStart,
      ends_at: soonEnd,
    };
    const soon = await publish(host, catalog.locationId, soonBody);
    expect(soon.status).toBe(200);
    const soonId = ((await soon.json()) as Detail).id;
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const replayLate = await publish(host, catalog.locationId, soonBody);
    expect(replayLate.status).toBe(200);
    expect(((await replayLate.json()) as Detail).id).toBe(soonId);
    const freshLate = await publish(host, catalog.locationId, {
      ...soonBody,
      request_key: crypto.randomUUID(),
    });
    expect(freshLate.status).toBe(400);
    expect(((await freshLate.json()) as Problem).code).toBe("invalid_schedule");
  });

  it("scopes request_key by host and resolves concurrent same-key requests atomically", async () => {
    const catalog = await seedCatalog();
    const hostA = await createBearerUser("audit-key-a@example.com");
    const hostB = await createBearerUser("audit-key-b@example.com");
    const sharedKey = crypto.randomUUID();
    const payload = {
      request_key: sharedKey,
      title: "共享键",
      description: "",
      primary_location_id: catalog.locationId,
      type: "citywalk",
      tag_ids: [],
      starts_at: futureIso(48),
      ends_at: futureIso(51),
      capacity: 3,
      is_multi_stop: false,
    };
    const [a, b] = await Promise.all([publishBody(hostA, payload), publishBody(hostB, payload)]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(((await a.json()) as Detail).id).not.toBe(((await b.json()) as Detail).id);

    // Concurrent same host+key: same payload → one 201, one 200, one row.
    const sameKey = crypto.randomUUID();
    const sameBody = { ...payload, request_key: sameKey };
    const sameResults = await Promise.all([
      publishBody(hostA, sameBody),
      publishBody(hostA, sameBody),
      publishBody(hostA, sameBody),
    ]);
    expect(sameResults.map((r) => r.status).sort()).toEqual([200, 200, 200]);
    const ids = new Set(
      await Promise.all(sameResults.map(async (r) => ((await r.json()) as Detail).id)),
    );
    expect(ids.size).toBe(1);
    const sameRows = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM activity_publish_request WHERE host_user_id = ? AND request_key = ?",
    )
      .bind(hostA.userId, sameKey)
      .first<{ n: number }>();
    expect(sameRows?.n).toBe(1);

    // Concurrent same host+key, different payload → one 201, the rest request_key_conflict.
    const conflictKey = crypto.randomUUID();
    const conflictResults = await Promise.all([
      publishBody(hostA, { ...payload, request_key: conflictKey, title: "版本一" }),
      publishBody(hostA, { ...payload, request_key: conflictKey, title: "版本二" }),
    ]);
    const statuses = conflictResults.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
    const loser = conflictResults.find((r) => r.status === 409)!;
    expect(((await loser.json()) as Problem).code).toBe("request_key_conflict");
  });
});
