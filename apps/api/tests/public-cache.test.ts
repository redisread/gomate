/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import {
  APP_ORIGIN,
  api,
  bearer,
  createBearerUser,
  jsonRequest,
  seedCatalog,
  uniqueIp,
  web,
} from "./helpers";
import { readTrpc, trpcData, trpcGet, trpcPost } from "./trpc-test-helpers";

function futureIso(hours: number): string {
  return new Date(Date.now() + hours * 3600_000).toISOString();
}

async function publishActivity(locationId: string): Promise<string> {
  const host = await createBearerUser("cache-host@example.com");
  const res = await trpcPost(
    api,
    "activities.publish",
    {
      requestKey: crypto.randomUUID(),
      title: "缓存策略测试活动",
      description: "",
      primaryLocationId: locationId,
      type: "citywalk",
      tagIds: [],
      startsAt: futureIso(48),
      endsAt: futureIso(51),
      capacity: 2,
      isMultiStop: false,
    },
    bearer(host.token),
  );
  expect(res.status).toBe(200);
  return trpcData<{ id: string }>(await readTrpc(res)).id;
}

describe("public read edge-cache headers", () => {
  it("marks the four viewer-independent public reads edge-cacheable but browser no-store", async () => {
    const catalog = await seedCatalog();
    const policies = [
      {
        procedure: "catalog.cities",
        input: null,
        edgeCacheControl: "public, max-age=300, stale-while-revalidate=300",
        tag: "cities",
      },
      {
        procedure: "catalog.tags",
        input: null,
        edgeCacheControl: "public, max-age=300, stale-while-revalidate=300",
        tag: "tags",
      },
      {
        procedure: "locations.list",
        input: { cityId: catalog.cityId },
        edgeCacheControl: "public, max-age=60, stale-while-revalidate=60",
        tag: "locations",
      },
      {
        procedure: "activities.list",
        input: { cityId: catalog.cityId },
        edgeCacheControl: "public, max-age=30, stale-while-revalidate=30",
        tag: "activities",
      },
    ];
    for (const [entry, request] of [
      ["public", api],
      ["web", web],
    ] as const) {
      for (const policy of policies) {
        const res = await trpcGet(request, policy.procedure, policy.input);
        expect(res.status, `${entry} ${policy.procedure}`).toBe(200);
        expect(res.headers.get("cache-control"), `${entry} ${policy.procedure}`).toBe("no-store");
        expect(
          res.headers.get("cloudflare-cdn-cache-control"),
          `${entry} ${policy.procedure}`,
        ).toBe(policy.edgeCacheControl);
        expect(res.headers.get("cache-tag"), `${entry} ${policy.procedure}`).toBe(policy.tag);
        expect(res.headers.get("set-cookie"), `${entry} ${policy.procedure}`).toBeNull();
      }
    }
  });

  it("keeps errors on cacheable paths and detail/private routes no-store", async () => {
    const catalog = await seedCatalog();
    const activityId = await publishActivity(catalog.locationId);

    const errors = [
      { procedure: "activities.list", input: null },
      { procedure: "activities.list", input: { cityId: "nope" } },
      { procedure: "activities.list", input: { cityId: catalog.cityId, limit: 999 } },
      { procedure: "locations.list", input: { cityId: "nope" } },
      { procedure: "locations.list", input: { cityId: catalog.cityId, limit: 999 } },
    ];
    for (const item of errors) {
      for (const request of [api, web]) {
        const res = await trpcGet(request, item.procedure, item.input);
        expect(res.status, item.procedure).toBeGreaterThanOrEqual(400);
        expect(res.headers.get("cache-control"), item.procedure).toBe("no-store");
        expect(res.headers.get("cloudflare-cdn-cache-control"), item.procedure).toBeNull();
        expect(res.headers.get("cache-tag"), item.procedure).toBeNull();
      }
    }

    const noStoreOk = [
      { procedure: "locations.get", input: { id: catalog.locationId } },
      { procedure: "activities.get", input: { id: activityId } },
    ];
    for (const item of noStoreOk) {
      for (const request of [api, web]) {
        const res = await trpcGet(request, item.procedure, item.input);
        expect(res.status, item.procedure).toBe(200);
        expect(res.headers.get("cache-control"), item.procedure).toBe("no-store");
        expect(res.headers.get("cloudflare-cdn-cache-control"), item.procedure).toBeNull();
        expect(res.headers.get("cache-tag"), item.procedure).toBeNull();
      }
    }

    const privateErrors = [
      { procedure: "locations.get", input: { id: "missing" } },
      { procedure: "activities.get", input: { id: "missing" } },
      { procedure: "me.get", input: null },
    ];
    for (const item of privateErrors) {
      for (const request of [api, web]) {
        const res = await trpcGet(request, item.procedure, item.input);
        expect(res.status, item.procedure).toBeGreaterThanOrEqual(400);
        expect(res.headers.get("cache-control"), item.procedure).toBe("no-store");
        expect(res.headers.get("cloudflare-cdn-cache-control"), item.procedure).toBeNull();
        expect(res.headers.get("cache-tag"), item.procedure).toBeNull();
      }
    }
  });

  it("never marks auth or cookie-setting responses cacheable", async () => {
    const session = await web("/v1/auth/get-session");
    expect(session.status).toBe(200);
    expect(session.headers.get("cache-control")).toBe("no-store");
    expect(session.headers.get("cloudflare-cdn-cache-control")).toBeNull();
    expect(session.headers.get("cache-tag")).toBeNull();

    const signUp = await web(
      "/v1/auth/sign-up/email",
      jsonRequest(
        { email: "cache-auth@example.com", password: "password123", name: "Cache Auth" },
        { origin: APP_ORIGIN, "cf-connecting-ip": uniqueIp() },
      ),
    );
    expect(signUp.status).toBe(200);
    expect(signUp.headers.getSetCookie().length).toBeGreaterThan(0);
    expect(signUp.headers.get("cache-control")).toBe("no-store");
    expect(signUp.headers.get("cloudflare-cdn-cache-control")).toBeNull();
    expect(signUp.headers.get("cache-tag")).toBeNull();
  });
});
