/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import { api, bearer, seedCatalog, web } from "./helpers";

function batchUrl(procedures: string, input: Record<string, unknown>): string {
  return `/v1/trpc/${procedures}?batch=1&input=${encodeURIComponent(JSON.stringify(input))}`;
}

describe("anonymous tRPC PublicCache policy", () => {
  it("uses the minimum TTL and ordered deduplicated tags for public batches", async () => {
    const catalog = await seedCatalog();
    const response = await api(
      batchUrl("catalog.cities,activities.list,catalog.cities", {
        0: null,
        1: { cityId: catalog.cityId, tagIds: [], limit: 20, cursor: null },
        2: null,
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("cloudflare-cdn-cache-control")).toBe(
      "public, max-age=30, stale-while-revalidate=30",
    );
    expect(response.headers.get("cache-tag")).toBe("cities,activities");
  });

  it("bypasses cache for private, mixed, non-batch, and mutation requests", async () => {
    const input = encodeURIComponent(JSON.stringify({ 0: null }));
    const checks = [
      api(`/v1/trpc/catalog.cities?batch=1&input=${input}`, {
        headers: bearer("not-a-real-token"),
      }),
      api(
        `/v1/trpc/catalog.cities,me.get?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: null, 1: null }))}`,
      ),
      api(`/v1/trpc/catalog.cities?input=${input}`),
      api(`/v1/trpc/catalog.cities?batch=1`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ 0: null }),
      }),
      web(`/v1/trpc/catalog.cities?batch=1&input=${input}`, {
        headers: { cookie: "private-session=1" },
      }),
    ];
    for (const response of await Promise.all(checks)) {
      expect(response.headers.get("cloudflare-cdn-cache-control")).toBeNull();
      expect(response.headers.get("cache-tag")).toBeNull();
    }
  });
});
