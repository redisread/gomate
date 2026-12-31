/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import { api, bearer, createBearerUser, seedCatalog, testEnv, type BearerUser } from "./helpers";
import { readTrpc, trpcData, trpcGet, trpcPost, trpcProblem } from "./trpc-test-helpers";

interface Detail {
  id: string;
  lifecycle: string;
  viewer: {
    role: string;
    joined: boolean;
    can_join: boolean;
    conversation_id: string | null;
  } | null;
}

function futureIso(hours: number): string {
  return new Date(Date.now() + hours * 3600_000).toISOString();
}

function patchMe(user: BearerUser, body: Record<string, unknown>): Promise<Response> {
  return trpcPost(api, "me.patch", body, bearer(user.token));
}

async function trpcBody<T>(response: Response): Promise<T> {
  return trpcData<T>(await readTrpc(response));
}

function publish(
  host: BearerUser,
  locationId: string,
  overrides: Record<string, unknown> = {},
): Promise<Response> {
  return trpcPost(
    api,
    "activities.publish",
    {
      requestKey: crypto.randomUUID(),
      title: "契约核对活动",
      description: "",
      primaryLocationId: locationId,
      type: "citywalk",
      tagIds: [],
      startsAt: futureIso(48),
      endsAt: futureIso(51),
      capacity: 3,
      isMultiStop: false,
      ...overrides,
    },
    bearer(host.token),
  );
}

async function publishOk(
  host: BearerUser,
  locationId: string,
  overrides: Record<string, unknown> = {},
): Promise<Detail> {
  const res = await publish(host, locationId, overrides);
  if (res.status !== 200) throw new Error(`publish failed ${res.status} ${await res.text()}`);
  return await trpcBody<Detail>(res);
}

function action(user: BearerUser, id: string, name: string, body?: unknown): Promise<Response> {
  const input = body as { plan_revision?: number } | undefined;
  const procedure = `activities.${name}`;
  return trpcPost(
    api,
    procedure,
    input?.plan_revision === undefined ? { id } : { id, planRevision: input.plan_revision },
    bearer(user.token),
  );
}

describe("existing endpoints contract audit", () => {
  it("PATCH /v1/me enforces strict fields, length limits, nullable bio/gender, and trimming", async () => {
    const user = await createBearerUser("audit-me@example.com", "Me");

    const unknownField = await patchMe(user, { nickname: "林默", extra: true });
    expect(unknownField.status).toBe(400);
    expect(trpcProblem(await readTrpc(unknownField))?.code).toBe("validation_failed");

    const tooLongNickname = await patchMe(user, { nickname: "x".repeat(31) });
    expect(tooLongNickname.status).toBe(400);
    expect(trpcProblem(await readTrpc(tooLongNickname))?.code).toBe("validation_failed");

    const tooLongBio = await patchMe(user, { bio: "b".repeat(201) });
    expect(tooLongBio.status).toBe(400);
    expect(trpcProblem(await readTrpc(tooLongBio))?.code).toBe("validation_failed");

    const badGender = await patchMe(user, { gender: "unknown" });
    expect(badGender.status).toBe(400);
    expect(trpcProblem(await readTrpc(badGender))?.code).toBe("validation_failed");

    const ok = await patchMe(user, { nickname: "  林默  ", bio: "简介", gender: "female" });
    expect(ok.status).toBe(200);
    expect(await trpcBody(ok)).toMatchObject({ nickname: "林默", bio: "简介", gender: "female" });

    const cleared = await patchMe(user, { bio: null, gender: null });
    expect(cleared.status).toBe(200);
    expect(await trpcBody(cleared)).toMatchObject({ nickname: "林默", bio: null, gender: null });

    const me = await trpcGet(api, "me.get", null, bearer(user.token));
    expect(me.status).toBe(200);
    expect(await trpcBody(me)).toMatchObject({
      user_id: user.userId,
      nickname: "林默",
      bio: null,
      gender: null,
    });
  });

  it("GET /v1/activities/{id}: 404 missing, terminal activities stay publicly readable, viewer reflects facts", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("audit-detail-host@example.com", "Host");
    const member = await createBearerUser("audit-detail-member@example.com", "Member");
    const stranger = await createBearerUser("audit-detail-stranger@example.com", "Stranger");

    const missing = await trpcGet(api, "activities.get", { id: "does-not-exist" });
    expect(missing.status).toBe(404);
    expect(trpcProblem(await readTrpc(missing))?.code).toBe("not_found");

    const activity = await publishOk(host, catalog.locationId);
    expect((await action(member, activity.id, "join", { plan_revision: 1 })).status).toBe(200);
    expect((await action(host, activity.id, "cancel")).status).toBe(200);

    const anon = await trpcGet(api, "activities.get", { id: activity.id });
    expect(anon.status).toBe(200);
    const anonBody = await trpcBody<Detail>(anon);
    expect(anonBody.lifecycle).toBe("cancelled");
    expect(anonBody.viewer).toBeNull();

    const hostViewResponse = await trpcGet(
      api,
      "activities.get",
      { id: activity.id },
      bearer(host.token),
    );
    const hostView = await trpcBody<Detail>(hostViewResponse);
    expect(hostView.viewer?.role).toBe("host");
    expect(hostView.viewer?.joined).toBe(true);
    // Terminal groups remain readable for retained eligibility (host + effective member).
    expect(hostView.viewer?.conversation_id).not.toBeNull();

    const memberView = await trpcBody<Detail>(
      await trpcGet(api, "activities.get", { id: activity.id }, bearer(member.token)),
    );
    expect(memberView.viewer?.role).toBe("member");
    expect(memberView.viewer?.joined).toBe(true);
    expect(memberView.viewer?.conversation_id).not.toBeNull();

    const strangerView = await trpcBody<Detail>(
      await trpcGet(api, "activities.get", { id: activity.id }, bearer(stranger.token)),
    );
    expect(strangerView.viewer?.role).toBe("none");
    expect(strangerView.viewer?.joined).toBe(false);
    expect(strangerView.viewer?.can_join).toBe(false);
    expect(strangerView.viewer?.conversation_id).toBeNull();
  });

  it("locations: validation/city_not_open, archived referenced readability, and open_activity_count consistency", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("audit-locations-host@example.com");
    const member = await createBearerUser("audit-locations-member@example.com");

    const emptyCity = await trpcGet(api, "locations.list", { cityId: "" });
    expect(emptyCity.status).toBe(400);
    expect(trpcProblem(await readTrpc(emptyCity))?.code).toBe("validation_failed");

    const province = await testEnv.DB.prepare(
      "SELECT id FROM region WHERE level = 'province' LIMIT 1",
    ).first<{ id: string }>();
    const nonCity = await trpcGet(api, "locations.list", { cityId: province!.id });
    expect(nonCity.status).toBe(404);
    expect(trpcProblem(await readTrpc(nonCity))?.code).toBe("city_not_open");

    const open = await publishOk(host, catalog.locationId);
    const full = await publishOk(host, catalog.locationId, { capacity: 2 });
    expect((await action(member, full.id, "join", { plan_revision: 1 })).status).toBe(200);
    const cancelled = await publishOk(host, catalog.locationId);
    expect((await action(host, cancelled.id, "cancel")).status).toBe(200);
    const confirmed = await publishOk(host, catalog.locationId);
    expect((await action(host, confirmed.id, "confirm", { plan_revision: 1 })).status).toBe(200);

    const locationDetail = await trpcBody<{ open_activity_count: number }>(
      await trpcGet(api, "locations.get", { id: catalog.locationId }),
    );
    expect(locationDetail.open_activity_count).toBe(1);
    const listed = await trpcBody<{
      items: { id: string; open_activity_count: number }[];
      next_cursor: string | null;
    }>(await trpcGet(api, "locations.list", { cityId: catalog.cityId }));
    expect(listed.items.find((l) => l.id === catalog.locationId)?.open_activity_count).toBe(1);
    expect(listed.next_cursor).toBeNull();

    const openActivities = await trpcBody<{ items: { id: string }[]; next_cursor: string | null }>(
      await trpcGet(api, "activities.list", { locationId: catalog.locationId }),
    );
    expect(openActivities.items.map((a) => a.id)).toEqual([open.id]);
    expect(openActivities.next_cursor).toBeNull();

    // Archived location still referenced by an activity: readable by id, absent from list.
    const referenced = await publishOk(host, catalog.secondLocationId);
    expect(referenced.lifecycle).toBe("pending_confirmation");
    await testEnv.DB.prepare("UPDATE location SET status = 'archived' WHERE id = ?")
      .bind(catalog.secondLocationId)
      .run();
    const archivedDetail = await trpcGet(api, "locations.get", { id: catalog.secondLocationId });
    expect(archivedDetail.status).toBe(200);
    const archivedList = await trpcBody<{ items: { id: string }[] }>(
      await trpcGet(api, "locations.list", { cityId: catalog.cityId }),
    );
    expect(archivedList.items.some((l) => l.id === catalog.secondLocationId)).toBe(false);
  });
});
