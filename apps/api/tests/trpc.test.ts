/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import {
  api,
  bearer,
  cookieHeader,
  createBearerUser,
  jsonRequest,
  seedCatalog,
  signUpWeb,
  testEnv,
  web,
} from "./helpers";

function trpcUrl(procedure: string, input: unknown): string {
  const encoded = encodeURIComponent(JSON.stringify({ 0: input }));
  return `/v1/trpc/${procedure}?batch=1&input=${encoded}`;
}

function trpcMutationUrl(procedure: string): string {
  return `/v1/trpc/${procedure}?batch=1`;
}

function trpcMutation(procedure: string, input: unknown, token: string): Promise<Response> {
  return api(trpcMutationUrl(procedure), {
    method: "POST",
    headers: { ...bearer(token), "content-type": "application/json" },
    body: JSON.stringify({ 0: input }),
  });
}

interface TrpcBatchItem {
  result?: { data?: unknown };
  error?: unknown;
}

async function readBatch(response: Response): Promise<TrpcBatchItem> {
  const body = (await response.json()) as TrpcBatchItem[];
  return body[0] ?? {};
}

function futureIso(hours: number): string {
  return new Date(Date.now() + hours * 3600_000).toISOString();
}

describe("tRPC transport boundary", () => {
  it("serves me.get with native bearer and returns a request id in errors", async () => {
    const user = await createBearerUser("trpc-native@example.com", "Native User");
    const requestId = "req_trpc_native";
    const response = await api(`${trpcUrl("me.get", null)}&x_request_id=ignored`, {
      headers: { ...bearer(user.token), "x-request-id": requestId },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBe(requestId);
    const body = await readBatch(response);
    expect((body.result?.data as { user_id?: string }).user_id).toBe(user.userId);

    const unauthenticated = await api(trpcUrl("me.get", null), {
      headers: { "x-request-id": "req_trpc_unauthenticated" },
    });
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get("x-request-id")).toBe("req_trpc_unauthenticated");
    const errorBatch = await readBatch(unauthenticated);
    const error = errorBatch.error as { data?: { code?: string; requestId?: string } };
    expect(error.data?.code).toBe("unauthenticated");
    expect(error.data?.requestId).toBe("req_trpc_unauthenticated");
    expect((error.data as { stack?: string }).stack).toBeUndefined();

    const invalidInput = await api(
      trpcUrl("activities.list", { cityId: "city-1", tagIds: [], limit: 0, cursor: null }),
      { headers: { "x-request-id": "req_trpc_bad_input" } },
    );
    expect(invalidInput.status).toBe(400);
    expect(invalidInput.headers.get("x-request-id")).toBe("req_trpc_bad_input");
    const invalidInputBody = await readBatch(invalidInput);
    const invalidInputError = invalidInputBody.error as {
      data?: { code?: string; requestId?: string };
    };
    expect(invalidInputError.data?.code).toBe("validation_failed");
    expect(invalidInputError.data?.requestId).toBe("req_trpc_bad_input");

    const unknownProcedure = await api(trpcUrl("missing.procedure", null), {
      headers: { "x-request-id": "req_trpc_missing" },
    });
    expect(unknownProcedure.status).toBe(404);
    expect(unknownProcedure.headers.get("x-request-id")).toBe("req_trpc_missing");
    const unknownProcedureBody = await readBatch(unknownProcedure);
    const unknownProcedureError = unknownProcedureBody.error as {
      data?: { code?: string; requestId?: string };
    };
    expect(unknownProcedureError.data?.code).toBe("not_found");
    expect(unknownProcedureError.data?.requestId).toBe("req_trpc_missing");
  });

  it("preserves account_inactive for native bearer sessions", async () => {
    const user = await createBearerUser("trpc-inactive@example.com", "Inactive User");
    await testEnv.DB.prepare("UPDATE users SET status = 'suspended' WHERE id = ?")
      .bind(user.userId)
      .run();

    const response = await api(trpcUrl("me.get", null), {
      headers: { ...bearer(user.token), "x-request-id": "req_trpc_inactive" },
    });
    expect(response.status).toBe(403);
    expect(response.headers.get("x-request-id")).toBe("req_trpc_inactive");
    const body = (await response.json()) as { code?: string; request_id?: string };
    expect(body.code).toBe("account_inactive");
    expect(body.request_id).toBe("req_trpc_inactive");
  });

  it("serves me.get through the WebEntry cookie boundary", async () => {
    const user = await signUpWeb("trpc-web@example.com", "correct-horse-battery", "Web User");
    const encoded = encodeURIComponent(JSON.stringify({ 0: null }));
    const response = await web(`/v1/trpc/me.get?batch=1&input=${encoded}`, {
      headers: { cookie: cookieHeader(user.cookieJar) },
    });
    expect(response.status).toBe(200);
    const body = await readBatch(response);
    expect((body.result?.data as { user_id?: string }).user_id).toBe(user.userId);
  });

  it("rejects Web tRPC mutations without the app Origin or from another Origin", async () => {
    const body = JSON.stringify({
      0: {
        requestKey: "trpc-origin-check",
        title: "Origin check",
        description: "",
        primaryLocationId: "missing-location",
        type: "citywalk",
        tagIds: [],
        startsAt: futureIso(48),
        endsAt: futureIso(50),
        capacity: 3,
        isMultiStop: false,
      },
    });
    const missingOrigin = await web("/v1/trpc/activities.publish?batch=1", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    expect(missingOrigin.status).toBe(403);
    expect(((await missingOrigin.json()) as { code?: string }).code).toBe("origin_not_allowed");

    const crossOrigin = await web("/v1/trpc/activities.publish?batch=1", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.gomate.test" },
      body,
    });
    expect(crossOrigin.status).toBe(403);
    expect(((await crossOrigin.json()) as { code?: string }).code).toBe("origin_not_allowed");
  });

  it("serves the public catalog, location, and activity read procedures", async () => {
    const { cityId, locationId } = await seedCatalog();
    const host = await createBearerUser("trpc-public-reads@example.com", "Public Read Host");
    const published = await api(
      "/v1/trpc/activities.list",
      jsonRequest(
        {
          request_key: "trpc-public-read-activity",
          title: "公开读活动",
          description: "公开读测试",
          primary_location_id: locationId,
          type: "citywalk",
          tag_ids: [],
          starts_at: futureIso(48),
          ends_at: futureIso(50),
          capacity: 3,
          is_multi_stop: false,
        },
        bearer(host.token),
      ),
    );
    expect(published.status).toBe(200);
    const activityId = ((await published.json()) as { id: string }).id;

    const cities = await api(trpcUrl("catalog.cities", null));
    expect(cities.status).toBe(200);
    expect(((await readBatch(cities)).result?.data as { items: { id: string }[] }).items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: cityId })]),
    );

    const tags = await api(trpcUrl("catalog.tags", null));
    expect(tags.status).toBe(200);
    expect(((await readBatch(tags)).result?.data as { items: unknown[] }).items).toBeInstanceOf(
      Array,
    );

    const locations = await api(
      trpcUrl("locations.list", { cityId, tagIds: [], hasOpen: true, limit: 20, cursor: null }),
    );
    expect(locations.status).toBe(200);
    expect(
      ((await readBatch(locations)).result?.data as { items: { id: string }[] }).items,
    ).toEqual(expect.arrayContaining([expect.objectContaining({ id: locationId })]));

    const location = await api(trpcUrl("locations.get", { id: locationId }));
    expect(location.status).toBe(200);
    expect(((await readBatch(location)).result?.data as { id: string }).id).toBe(locationId);

    const anonymousActivity = await api(trpcUrl("activities.get", { id: activityId }));
    expect(anonymousActivity.status).toBe(200);
    const anonymousBody = (await readBatch(anonymousActivity)).result?.data as {
      id: string;
      viewer: { role?: string; can_edit?: boolean } | null;
    };
    expect(anonymousBody.id).toBe(activityId);
    expect(anonymousBody.viewer).toBeNull();

    const bearerActivity = await api(trpcUrl("activities.get", { id: activityId }), {
      headers: bearer(host.token),
    });
    expect(bearerActivity.status).toBe(200);
    const bearerBody = (await readBatch(bearerActivity)).result?.data as {
      id: string;
      viewer: { role?: string; can_edit?: boolean } | null;
    };
    expect(bearerBody.id).toBe(activityId);
    expect(bearerBody.viewer?.role).toBe("host");
    expect(bearerBody.viewer?.can_edit).toBe(true);

    const missingLocation = await api(trpcUrl("locations.get", { id: "missing-location" }));
    expect(missingLocation.status).toBe(404);
    expect(
      (await readBatch(missingLocation).then((item) => item.error as { data?: { code?: string } }))
        .data?.code,
    ).toBe("not_found");
    const missingActivity = await api(trpcUrl("activities.get", { id: "missing-activity" }));
    expect(missingActivity.status).toBe(404);
    expect(
      (await readBatch(missingActivity).then((item) => item.error as { data?: { code?: string } }))
        .data?.code,
    ).toBe("not_found");
  });

  it("serves the complete activities domain through tRPC with auth and business errors preserved", async () => {
    const { locationId } = await seedCatalog();
    const host = await createBearerUser("trpc-activity-host@example.com", "Activity Host");
    const member = await createBearerUser("trpc-activity-member@example.com", "Activity Member");
    const startsAt = futureIso(48);
    const endsAt = futureIso(50);

    const published = await trpcMutation(
      "activities.publish",
      {
        requestKey: "trpc-activity-domain",
        title: "tRPC 活动域",
        description: "活动域迁移测试",
        primaryLocationId: locationId,
        type: "citywalk",
        tagIds: [],
        startsAt,
        endsAt,
        capacity: 3,
        isMultiStop: false,
      },
      host.token,
    );
    expect(published.status).toBe(200);
    const publishedBody = (await readBatch(published)).result?.data as {
      id: string;
      plan_revision: number;
      title: string;
    };
    expect(publishedBody.title).toBe("tRPC 活动域");

    const replayed = await trpcMutation(
      "activities.publish",
      {
        requestKey: "trpc-activity-domain",
        title: "tRPC 活动域",
        description: "活动域迁移测试",
        primaryLocationId: locationId,
        type: "citywalk",
        tagIds: [],
        startsAt,
        endsAt,
        capacity: 3,
        isMultiStop: false,
      },
      host.token,
    );
    expect(replayed.status).toBe(200);
    expect(((await readBatch(replayed)).result?.data as { id: string }).id).toBe(publishedBody.id);

    const activityId = publishedBody.id;
    const hosted = await api(
      trpcUrl("activities.myList", {
        role: "hosted",
        when: "upcoming",
        limit: 20,
        cursor: null,
      }),
      { headers: bearer(host.token) },
    );
    expect(hosted.status).toBe(200);
    expect(((await readBatch(hosted)).result?.data as { items: { id: string }[] }).items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: activityId })]),
    );

    const hostMembers = await api(trpcUrl("activities.members", { id: activityId }), {
      headers: bearer(host.token),
    });
    expect(hostMembers.status).toBe(200);
    expect(
      ((await readBatch(hostMembers)).result?.data as { items: { user_id: string }[] }).items,
    ).toEqual(expect.arrayContaining([expect.objectContaining({ user_id: host.userId })]));

    const stalePatch = await trpcMutation(
      "activities.patch",
      { id: activityId, planRevision: publishedBody.plan_revision + 1, title: "过期编辑" },
      host.token,
    );
    expect(stalePatch.status).toBe(409);
    const staleError = (await readBatch(stalePatch)).error as {
      data?: { code?: string; stack?: string };
    };
    expect(staleError.data?.code).toBe("plan_changed");
    expect(staleError.data?.stack).toBeUndefined();

    const patched = await trpcMutation(
      "activities.patch",
      { id: activityId, planRevision: publishedBody.plan_revision, title: "tRPC 活动域（已编辑）" },
      host.token,
    );
    expect(patched.status).toBe(200);
    expect(((await readBatch(patched)).result?.data as { title: string }).title).toBe(
      "tRPC 活动域（已编辑）",
    );

    const joined = await trpcMutation(
      "activities.join",
      { id: activityId, planRevision: 1 },
      member.token,
    );
    expect(joined.status).toBe(200);
    expect(
      ((await readBatch(joined)).result?.data as { viewer?: { role?: string } }).viewer?.role,
    ).toBe("member");

    const memberView = await api(trpcUrl("activities.members", { id: activityId }), {
      headers: bearer(member.token),
    });
    expect(
      ((await readBatch(memberView)).result?.data as { items: { user_id: string }[] }).items,
    ).toEqual(expect.arrayContaining([expect.objectContaining({ user_id: member.userId })]));

    const left = await trpcMutation("activities.leave", { id: activityId }, member.token);
    expect(left.status).toBe(200);
    expect(
      ((await readBatch(left)).result?.data as { viewer?: { role?: string } }).viewer?.role,
    ).toBe("former_member");

    const rejoined = await trpcMutation(
      "activities.join",
      { id: activityId, planRevision: 1 },
      member.token,
    );
    expect(rejoined.status).toBe(200);

    const removed = await trpcMutation(
      "activities.removeMember",
      { id: activityId, userId: member.userId },
      host.token,
    );
    expect(
      (await readBatch(removed)).result?.data as { removed: boolean; user_id: string },
    ).toEqual({
      removed: true,
      user_id: member.userId,
    });

    const confirmed = await trpcMutation(
      "activities.confirm",
      { id: activityId, planRevision: 1 },
      host.token,
    );
    expect(confirmed.status).toBe(200);
    expect(((await readBatch(confirmed)).result?.data as { lifecycle: string }).lifecycle).toBe(
      "confirmed",
    );

    const cancelled = await trpcMutation("activities.cancel", { id: activityId }, host.token);
    expect(cancelled.status).toBe(200);
    expect(((await readBatch(cancelled)).result?.data as { lifecycle: string }).lifecycle).toBe(
      "cancelled",
    );

    const anonymous = await api(trpcUrl("activities.myList", { limit: 20, cursor: null }));
    expect(anonymous.status).toBe(401);
    expect(
      (await readBatch(anonymous).then((item) => item.error as { data?: { code?: string } })).data
        ?.code,
    ).toBe("unauthenticated");
  });

  it("keeps cursor pagination on activities.list", async () => {
    const { cityId, locationId } = await seedCatalog();
    const host = await createBearerUser("trpc-activities@example.com", "Activity Host");
    for (const [index, offset] of [48, 72].entries()) {
      const response = await api(
        "/v1/trpc/activities.list",
        jsonRequest(
          {
            request_key: `trpc-activity-${index}`,
            title: `活动 ${index}`,
            description: "测试活动",
            primary_location_id: locationId,
            type: "citywalk",
            tag_ids: [],
            starts_at: futureIso(offset),
            ends_at: futureIso(offset + 2),
            capacity: 3,
            is_multi_stop: false,
          },
          bearer(host.token),
        ),
      );
      expect(response.status).toBe(200);
    }

    const invalid = await api(
      trpcUrl("activities.list", { cityId: "missing-city", tagIds: [], limit: 1, cursor: null }),
      { headers: { "x-request-id": "req_trpc_city_missing" } },
    );
    expect(invalid.status).toBe(404);
    expect(invalid.headers.get("x-request-id")).toBe("req_trpc_city_missing");
    const invalidBody = await readBatch(invalid);
    const invalidError = invalidBody.error as { data?: { code?: string; requestId?: string } };
    expect(invalidError.data?.code).toBe("city_not_open");
    expect(invalidError.data?.requestId).toBe("req_trpc_city_missing");

    const first = await api(
      trpcUrl("activities.list", { cityId, tagIds: [], limit: 1, cursor: null }),
    );
    expect(first.status).toBe(200);
    const firstBody = await readBatch(first);
    const firstPage = firstBody.result?.data as { items: unknown[]; next_cursor: string | null };
    expect(firstPage.items).toHaveLength(1);
    expect(firstPage.next_cursor).not.toBeNull();

    const second = await api(
      trpcUrl("activities.list", {
        cityId,
        tagIds: [],
        limit: 1,
        cursor: firstPage.next_cursor,
      }),
    );
    expect(second.status).toBe(200);
    const secondBody = await readBatch(second);
    const secondPage = secondBody.result?.data as { items: unknown[]; next_cursor: string | null };
    expect(secondPage.items).toHaveLength(1);
    expect(secondPage.next_cursor).toBeNull();
  });
});
