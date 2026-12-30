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
  web,
} from "./helpers";

function trpcUrl(procedure: string, input: unknown): string {
  const encoded = encodeURIComponent(JSON.stringify({ 0: input }));
  return `/v1/trpc/${procedure}?batch=1&input=${encoded}`;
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

  it("keeps cursor pagination on activities.list", async () => {
    const { cityId, locationId } = await seedCatalog();
    const host = await createBearerUser("trpc-activities@example.com", "Activity Host");
    for (const [index, offset] of [48, 72].entries()) {
      const response = await api(
        "/v1/activities",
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
      expect(response.status).toBe(201);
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
