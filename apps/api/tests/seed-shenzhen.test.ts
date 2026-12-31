/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import { testEnv, trpcGet } from "./helpers";

const SEED_CITY_ID = "a2636593-1472-4b0d-b439-5cdf4bc3c7c0";

async function applySeed(): Promise<void> {
  const migration = testEnv.TEST_MIGRATIONS.find((m) => m.name.includes("0002_seed_shenzhen"));
  if (!migration) throw new Error("0002_seed_shenzhen.sql migration not found");
  const db = testEnv.DB;
  await db.batch(migration.queries.map((query) => db.prepare(query)));
}

interface LocationItem {
  id: string;
  region_id: string;
  name: string;
  description: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  suitable_activity_types: string[];
  images: string[];
  open_activity_count: number;
}

describe("Shenzhen seed migration", () => {
  it("seeds the region hierarchy, four published locations and three tags", async () => {
    await applySeed();

    const regions = await testEnv.DB.prepare(
      `SELECT id, name, parent_id, country_code, level, timezone, center_latitude, center_longitude,
              service_enabled, is_hot
         FROM region ORDER BY level`,
    ).all<{
      id: string;
      name: string;
      parent_id: string | null;
      country_code: string;
      level: string;
      timezone: string | null;
      center_latitude: number | null;
      center_longitude: number | null;
      service_enabled: number;
      is_hot: number;
    }>();
    const byLevel = new Map((regions.results ?? []).map((r) => [r.level, r]));
    expect(regions.results).toHaveLength(3);
    expect(byLevel.get("country")).toMatchObject({
      name: "中国",
      parent_id: null,
      country_code: "CN",
      service_enabled: 0,
    });
    expect(byLevel.get("province")).toMatchObject({
      name: "广东省",
      parent_id: byLevel.get("country")?.id,
      country_code: "CN",
      service_enabled: 0,
    });
    expect(byLevel.get("city")).toMatchObject({
      id: SEED_CITY_ID,
      name: "深圳市",
      parent_id: byLevel.get("province")?.id,
      country_code: "CN",
      timezone: "Asia/Shanghai",
      center_latitude: 22.5431,
      center_longitude: 114.0579,
      service_enabled: 1,
      is_hot: 1,
    });

    const locations = await testEnv.DB.prepare(
      `SELECT name, description, address, latitude, longitude, suitable_activity_types, images,
              status, first_published_at, region_id
         FROM location ORDER BY name`,
    ).all<{
      name: string;
      description: string;
      address: string | null;
      latitude: number | null;
      longitude: number | null;
      suitable_activity_types: string;
      images: string;
      status: string;
      first_published_at: number | null;
      region_id: string;
    }>();
    expect(locations.results).toHaveLength(4);
    for (const row of locations.results ?? []) {
      expect(row.status).toBe("published");
      expect(row.first_published_at).not.toBeNull();
      expect(row.region_id).toBe(SEED_CITY_ID);
      expect(JSON.parse(row.suitable_activity_types)).toEqual(["citywalk"]);
      expect(JSON.parse(row.images)).toEqual([]);
      expect(row.description.length).toBeGreaterThan(0);
      expect(row.address).toMatch(/^深圳市/);
    }
    const textOnly = locations.results?.find((r) => r.name === "中心书城旧书摊");
    expect(textOnly?.latitude).toBeNull();
    expect(textOnly?.longitude).toBeNull();
    expect(
      locations.results?.filter((r) => r.latitude != null && r.longitude != null),
    ).toHaveLength(3);

    const tags = await testEnv.DB.prepare("SELECT name FROM tag ORDER BY name").all<{
      name: string;
    }>();
    expect((tags.results ?? []).map((t) => t.name)).toEqual(["看日落", "老城漫步", "适合初次参加"]);

    const links = await testEnv.DB.prepare(
      `SELECT l.name AS location, t.name AS tag
         FROM location_tag lt JOIN location l ON l.id = lt.location_id JOIN tag t ON t.id = lt.tag_id
        ORDER BY l.name, t.name`,
    ).all<{ location: string; tag: string }>();
    expect(links.results).toHaveLength(6);
    expect(links.results).toContainEqual({ location: "深圳湾公园", tag: "看日落" });
    expect(links.results).toContainEqual({ location: "南头古城", tag: "老城漫步" });
    expect(links.results).toContainEqual({ location: "大鹏所城", tag: "看日落" });
    expect(links.results?.some((l) => l.location === "中心书城旧书摊")).toBe(false);
  });

  it("is idempotent and serves the seed through public reads", async () => {
    await applySeed();
    await applySeed();

    const counts = await testEnv.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM region) AS regions,
              (SELECT COUNT(*) FROM location) AS locations,
              (SELECT COUNT(*) FROM tag) AS tags,
              (SELECT COUNT(*) FROM location_tag) AS links`,
    ).first<{ regions: number; locations: number; tags: number; links: number }>();
    expect(counts).toEqual({ regions: 3, locations: 4, tags: 3, links: 6 });

    const cities = await trpcGet("catalog.cities", null);
    expect(cities.status).toBe(200);
    expect(await cities.json()).toEqual({ items: [{ id: SEED_CITY_ID, name: "深圳市" }] });

    const tags = await trpcGet("catalog.tags", null);
    expect(tags.status).toBe(200);
    const tagItems = ((await tags.json()) as { items: { id: string; name: string }[] }).items;
    expect(tagItems.map((t) => t.name)).toEqual(["看日落", "老城漫步", "适合初次参加"]);

    const listed = await trpcGet("locations.list", { cityId: SEED_CITY_ID });
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as { items: LocationItem[] };
    expect(body.items).toHaveLength(4);
    expect(body.items.map((l) => l.name).sort()).toEqual(
      ["中心书城旧书摊", "南头古城", "大鹏所城", "深圳湾公园"].sort(),
    );
    for (const item of body.items) {
      expect(item.region_id).toBe(SEED_CITY_ID);
      expect(item.open_activity_count).toBe(0);
      expect(item.images).toEqual([]);
      expect(typeof item.latitude === "number" || item.latitude === null).toBe(true);
      expect(typeof item.longitude === "number" || item.longitude === null).toBe(true);
    }
    const waterfront = body.items.find((l) => l.name === "深圳湾公园")!;
    expect(waterfront.latitude).toBe(22.486);
    expect(waterfront.longitude).toBe(113.9455);
    const bookStall = body.items.find((l) => l.name === "中心书城旧书摊")!;
    expect(bookStall.latitude).toBeNull();
    expect(bookStall.longitude).toBeNull();

    const sunsetTag = tagItems.find((t) => t.name === "看日落")!;
    const sunset = await trpcGet("locations.list", {
      cityId: SEED_CITY_ID,
      tagIds: [sunsetTag.id],
    });
    expect(sunset.status).toBe(200);
    const sunsetItems = ((await sunset.json()) as { items: LocationItem[] }).items;
    expect(sunsetItems.map((l) => l.name).sort()).toEqual(["大鹏所城", "深圳湾公园"].sort());

    const detail = await trpcGet("locations.get", { id: bookStall.id });
    expect(detail.status).toBe(200);
    expect(await detail.json()).toEqual(bookStall);

    const waterfrontDetail = await trpcGet("locations.get", { id: waterfront.id });
    expect(waterfrontDetail.status).toBe(200);
    expect(await waterfrontDetail.json()).toEqual(waterfront);
  });
});
