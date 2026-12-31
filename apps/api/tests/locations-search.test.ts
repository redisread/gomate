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

interface TagItem {
  id: string;
  name: string;
}

interface LocationItem {
  id: string;
  name: string;
  description: string;
  address: string | null;
  suitable_activity_types: string[];
  tags: TagItem[];
  open_activity_count: number;
}

interface ListResponse {
  items: LocationItem[];
  next_cursor: string | null;
}

interface Problem {
  code: string;
  status: number;
  errors?: { path: string; code: string }[];
}

async function insertLocation(
  cityId: string,
  input: {
    id: string;
    name: string;
    description?: string;
    address?: string | null;
    types?: string[];
    status?: string;
  },
): Promise<void> {
  await testEnv.DB.prepare(
    `INSERT INTO location (id, region_id, name, address, description, suitable_activity_types, images, status, first_published_at)
     VALUES (?, ?, ?, ?, ?, ?, '[]', ?, unixepoch() * 1000)`,
  )
    .bind(
      input.id,
      cityId,
      input.name,
      input.address ?? null,
      input.description ?? "",
      JSON.stringify(input.types ?? []),
      input.status ?? "published",
    )
    .run();
}

async function linkTag(locationId: string, tagId: string): Promise<void> {
  await testEnv.DB.prepare("INSERT INTO location_tag (location_id, tag_id) VALUES (?, ?)")
    .bind(locationId, tagId)
    .run();
}

function futureIso(hours: number): string {
  return new Date(Date.now() + hours * 3600_000).toISOString();
}

async function publish(
  host: BearerUser,
  locationId: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string }> {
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
  const res = await trpcPost(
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
  if (res.status !== 200) throw new Error(`publish failed ${res.status} ${await res.text()}`);
  return (await res.json()) as { id: string };
}

async function list(path: string): Promise<ListResponse> {
  const url = new URL(path, "https://api.gomate.test");
  const input = {
    ...(url.searchParams.get("city_id") ? { cityId: url.searchParams.get("city_id") } : {}),
    ...(url.searchParams.get("q") !== null ? { q: url.searchParams.get("q") } : {}),
    ...(url.searchParams.get("type") ? { type: url.searchParams.get("type") } : {}),
    ...(url.searchParams.has("tag_ids")
      ? { tagIds: url.searchParams.get("tag_ids")!.split(",").filter(Boolean) }
      : {}),
    ...(url.searchParams.has("has_open")
      ? {
          hasOpen:
            url.searchParams.get("has_open") === "1" ? true : url.searchParams.get("has_open"),
        }
      : {}),
    ...(url.searchParams.get("limit") ? { limit: Number(url.searchParams.get("limit")) } : {}),
    ...(url.searchParams.get("cursor")
      ? { cursor: url.searchParams.get("cursor") }
      : { cursor: null }),
  };
  const res = await trpcGet("locations.list", input);
  if (res.status !== 200) throw new Error(`list failed ${res.status} ${await res.text()}`);
  return (await res.json()) as ListResponse;
}

describe("GET /v1/trpc/locations.list search and filters", () => {
  it("q matches name, description and address substrings across multiple AND terms, case-insensitively", async () => {
    const catalog = await seedCatalog();
    await insertLocation(catalog.cityId, {
      id: "loc-a",
      name: "O'Reilly Coffee 咖啡",
      description: "Hand-poured 手冲与烘焙",
      address: "深圳市福田区 100% 街",
      types: ["food_and_drink"],
    });
    await insertLocation(catalog.cityId, {
      id: "loc-b",
      name: "foo_bar 书吧",
      description: "安静 reading 角落",
      address: "深圳市福田区",
      types: ["citywalk"],
    });

    const byName = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("咖啡")}`,
    );
    expect(byName.items.map((item) => item.id)).toEqual(["loc-a"]);

    const byDescription = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("老城漫步")}`,
    );
    expect(byDescription.items.map((item) => item.id)).toEqual([catalog.locationId]);

    const byAddress = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("南山区")}`,
    );
    expect(byAddress.items.map((item) => item.id)).toEqual(
      [catalog.locationId, catalog.secondLocationId].sort(),
    );

    // Multiple words are AND across fields: "咖啡 手冲" hits loc-a only; "咖啡 书吧" hits nothing.
    const multi = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("咖啡 手冲")}`,
    );
    expect(multi.items.map((item) => item.id)).toEqual(["loc-a"]);
    const none = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("咖啡 书吧")}`,
    );
    expect(none.items).toEqual([]);

    // ASCII case-insensitive.
    const lower = await list(`/v1/trpc/locations.list?city_id=${catalog.cityId}&q=reilly`);
    expect(lower.items.map((item) => item.id)).toEqual(["loc-a"]);
    const upper = await list(`/v1/trpc/locations.list?city_id=${catalog.cityId}&q=READING`);
    expect(upper.items.map((item) => item.id)).toEqual(["loc-b"]);

    // Single quote and LIKE wildcards are literal characters.
    const quote = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("O'Reilly")}`,
    );
    expect(quote.items.map((item) => item.id)).toEqual(["loc-a"]);
    const percent = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("100%")}`,
    );
    expect(percent.items.map((item) => item.id)).toEqual(["loc-a"]);
    const wildcardPercent = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("%")}`,
    );
    expect(wildcardPercent.items.map((item) => item.id)).toEqual(["loc-a"]);
    const underscore = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("foo_bar")}`,
    );
    expect(underscore.items.map((item) => item.id)).toEqual(["loc-b"]);
    const percentOnly = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("%")}`,
    );
    expect(percentOnly.items.some((item) => item.id === catalog.locationId)).toBe(false);
    const underscoreOnly = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("_")}`,
    );
    expect(underscoreOnly.items.map((item) => item.id)).toEqual(["loc-b"]);
  });

  it("validates q: empty/whitespace ignored, over-50 chars or over-5 terms rejected with 400", async () => {
    const catalog = await seedCatalog();
    const all = await list(`/v1/trpc/locations.list?city_id=${catalog.cityId}`);
    expect(all.items.map((item) => item.id)).toEqual(
      [catalog.locationId, catalog.secondLocationId].sort(),
    );

    for (const raw of ["", "   ", "\t\n"]) {
      const res = await list(
        `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent(raw)}`,
      );
      expect(res.items.map((item) => item.id)).toEqual(all.items.map((item) => item.id));
    }

    const long = await trpcGet("locations.list", { cityId: catalog.cityId, q: "a".repeat(51) });
    expect(long.status).toBe(400);
    const longBody = (await long.json()) as Problem;
    expect(longBody.code).toBe("validation_failed");
    expect(longBody.errors?.[0]?.path).toBe("query.q");

    const maxLen = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("a".repeat(50))}`,
    );
    expect(maxLen.items).toEqual([]);

    const sixTerms = await trpcGet("locations.list", {
      cityId: catalog.cityId,
      q: "一 二 三 四 五 六",
    });
    expect(sixTerms.status).toBe(400);
    const sixBody = (await sixTerms.json()) as Problem;
    expect(sixBody.code).toBe("validation_failed");
    expect(sixBody.errors?.[0]?.path).toBe("query.q");

    const fiveTerms = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("南 头 古 城 深圳市")}`,
    );
    expect(fiveTerms.items.map((item) => item.id)).toEqual([catalog.locationId]);

    // Empty terms from consecutive whitespace are ignored.
    const padded = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("  南头   古城  ")}`,
    );
    expect(padded.items.map((item) => item.id)).toEqual([catalog.locationId]);
  });

  it("type filters suitable_activity_types via json_each; other is empty and invalid values 400", async () => {
    const catalog = await seedCatalog();
    await insertLocation(catalog.cityId, {
      id: "loc-food",
      name: "咖啡街",
      types: ["food_and_drink", "citywalk"],
    });
    await insertLocation(catalog.cityId, {
      id: "loc-hike",
      name: "山顶步道",
      types: ["hiking"],
    });

    const citywalk = await list(`/v1/trpc/locations.list?city_id=${catalog.cityId}&type=citywalk`);
    expect(citywalk.items.map((item) => item.id)).toEqual(["loc-food"]);

    const food = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&type=food_and_drink`,
    );
    expect(food.items.map((item) => item.id)).toEqual(["loc-food"]);

    const hiking = await list(`/v1/trpc/locations.list?city_id=${catalog.cityId}&type=hiking`);
    expect(hiking.items.map((item) => item.id)).toEqual(["loc-hike"]);

    const travel = await list(`/v1/trpc/locations.list?city_id=${catalog.cityId}&type=travel`);
    expect(travel).toEqual({ items: [], next_cursor: null });

    const other = await list(`/v1/trpc/locations.list?city_id=${catalog.cityId}&type=other`);
    expect(other).toEqual({ items: [], next_cursor: null });

    const badType = await trpcGet("locations.list", { cityId: catalog.cityId, type: "bogus" });
    expect(badType.status).toBe(400);
    expect(((await badType.json()) as Problem).code).toBe("validation_failed");

    const badOpen = await trpcGet("locations.list", { cityId: catalog.cityId, hasOpen: "yes" });
    expect(badOpen.status).toBe(400);
    expect(((await badOpen.json()) as Problem).code).toBe("validation_failed");

    const emptyOpen = await trpcGet("locations.list", { cityId: catalog.cityId, hasOpen: "" });
    expect(emptyOpen.status).toBe(400);
    expect(((await emptyOpen.json()) as Problem).code).toBe("validation_failed");
  });

  it("has_open=1 keeps only locations with joinable public open activities", async () => {
    const catalog = await seedCatalog();
    const host = await createBearerUser("locations-open@example.com");
    const member = await createBearerUser("locations-open-member@example.com");
    await insertLocation(catalog.cityId, {
      id: "loc-closed",
      name: "只办已结束活动",
    });

    const open = await publish(host, catalog.locationId);
    await publish(host, catalog.secondLocationId, { capacity: 2 });
    const full = await publish(host, catalog.locationId, { capacity: 2 });
    const join = await trpcPost(
      "activities.join",
      { id: full.id, planRevision: 1 },
      { headers: bearer(member.token) },
    ).then(trpcResponse);
    expect(join.status).toBe(200);
    const cancelled = await publish(host, catalog.locationId);
    expect(
      (
        await trpcPost(
          "activities.cancel",
          { id: cancelled.id },
          { headers: bearer(host.token) },
        ).then(trpcResponse)
      ).status,
    ).toBe(200);
    const past = await publish(host, catalog.locationId);
    await testEnv.DB.prepare("UPDATE activity SET starts_at = ?, ends_at = ? WHERE id = ?")
      .bind(Date.now() - 3 * 3600_000, Date.now() - 2 * 3600_000, past.id)
      .run();

    const openOnly = await list(`/v1/trpc/locations.list?city_id=${catalog.cityId}&has_open=1`);
    expect(openOnly.items.map((item) => item.id)).toEqual(
      [catalog.locationId, catalog.secondLocationId].sort(),
    );
    const first = openOnly.items.find((item) => item.id === catalog.locationId);
    expect(first?.open_activity_count).toBe(1);
    expect(
      openOnly.items.find((item) => item.id === catalog.secondLocationId)?.open_activity_count,
    ).toBe(1);

    // Combined with other filters.
    const withType = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&has_open=1&type=citywalk`,
    );
    expect(withType.items).toEqual([]);
    const withQ = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&has_open=1&q=${encodeURIComponent("深圳湾")}`,
    );
    expect(withQ.items.map((item) => item.id)).toEqual([catalog.secondLocationId]);
    expect(open.id.length).toBeGreaterThan(0);
  });

  it("tag_ids applies AND with search/type/city filters and pagination keeps the full filter", async () => {
    const catalog = await seedCatalog();
    const thirdTagId = crypto.randomUUID();
    await testEnv.DB.prepare("INSERT INTO tag (id, name) VALUES (?, '咖啡')")
      .bind(thirdTagId)
      .run();
    for (const id of ["loc-1", "loc-2", "loc-3", "loc-4", "loc-5"]) {
      await insertLocation(catalog.cityId, {
        id,
        name: `地点 ${id}`,
        description: "测试分页",
        types: ["citywalk"],
      });
      await linkTag(id, catalog.tagId);
    }
    await linkTag("loc-1", catalog.tag2Id);
    await linkTag("loc-2", catalog.tag2Id);
    await linkTag("loc-3", catalog.tag2Id);
    await linkTag("loc-4", thirdTagId);

    const andTags = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("分页")}&type=citywalk&tag_ids=${catalog.tagId},${catalog.tag2Id}`,
    );
    expect(andTags.items.map((item) => item.id)).toEqual(["loc-1", "loc-2", "loc-3"]);
    expect(andTags.items.every((item) => item.tags.length >= 2)).toBe(true);

    const withCoffee = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&tag_ids=${catalog.tagId},${thirdTagId}`,
    );
    expect(withCoffee.items.map((item) => item.id)).toEqual(["loc-4"]);

    const deduped = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&tag_ids=${catalog.tagId},,${catalog.tagId}`,
    );
    expect(deduped.items.map((item) => item.id)).toEqual([
      "loc-1",
      "loc-2",
      "loc-3",
      "loc-4",
      "loc-5",
    ]);

    // Paginate two per page through the same filter until exhaustion.
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    for (;;) {
      const suffix: string = cursor !== null ? `&cursor=${encodeURIComponent(cursor)}` : "";
      const page: ListResponse = await list(
        `/v1/trpc/locations.list?city_id=${catalog.cityId}&tag_ids=${catalog.tagId}&limit=2${suffix}`,
      );
      pages += 1;
      seen.push(...page.items.map((item) => item.id));
      expect(page.items.every((item) => item.tags.some((tag) => tag.id === catalog.tagId))).toBe(
        true,
      );
      cursor = page.next_cursor;
      if (cursor === null) break;
      expect(pages).toBeLessThan(10);
    }
    expect(pages).toBe(3);
    expect(seen).toEqual(["loc-1", "loc-2", "loc-3", "loc-4", "loc-5"]);
    expect(new Set(seen).size).toBe(seen.length);

    // A different city must not leak matches.
    const provinceId = crypto.randomUUID();
    const otherCityId = crypto.randomUUID();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO region (id, parent_id, level, name, country_code) VALUES (?, NULL, 'province', '广东省2', 'CN')",
      ).bind(provinceId),
      testEnv.DB.prepare(
        "INSERT INTO region (id, parent_id, level, name, country_code, timezone, service_enabled) VALUES (?, ?, 'city', '广州市', 'CN', 'Asia/Shanghai', 1)",
      ).bind(otherCityId, provinceId),
    ]);
    await insertLocation(otherCityId, { id: "loc-gz", name: "地点 loc-gz" });
    await linkTag("loc-gz", catalog.tagId);
    const gz = await list(
      `/v1/trpc/locations.list?city_id=${otherCityId}&tag_ids=${catalog.tagId}&q=${encodeURIComponent("分页")}`,
    );
    expect(gz).toEqual({ items: [], next_cursor: null });
  });

  it("list and detail include tags sorted by name NOCASE then id, and no-match returns empty", async () => {
    const catalog = await seedCatalog();
    const alphaId = crypto.randomUUID();
    const zetaId = crypto.randomUUID();
    await testEnv.DB.batch([
      testEnv.DB.prepare("INSERT INTO tag (id, name) VALUES (?, 'Alpha')").bind(alphaId),
      testEnv.DB.prepare("INSERT INTO tag (id, name) VALUES (?, 'zeta')").bind(zetaId),
    ]);
    for (const tagId of [zetaId, catalog.tagId, alphaId, catalog.tag2Id]) {
      await linkTag(catalog.locationId, tagId);
    }
    for (const [index, tagId] of [catalog.tagId, catalog.tag2Id].entries()) {
      await linkTag(catalog.secondLocationId, tagId);
      expect(index).toBeLessThan(2);
    }

    const listed = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("南头古城")}&limit=1`,
    );
    expect(listed.items[0]?.tags).toEqual([
      { id: alphaId, name: "Alpha" },
      { id: zetaId, name: "zeta" },
      { id: catalog.tagId, name: "看日落" },
      { id: catalog.tag2Id, name: "老城漫步" },
    ]);
    expect(listed.items[0]?.tags.map((tag) => tag.name)).toEqual([
      "Alpha",
      "zeta",
      "看日落",
      "老城漫步",
    ]);

    const detailRes = await trpcGet("locations.get", { id: catalog.locationId });
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as LocationItem;
    expect(detail.tags).toEqual(listed.items[0]?.tags);

    const secondDetail = (await (
      await trpcGet("locations.get", { id: catalog.secondLocationId })
    ).json()) as LocationItem;
    expect(secondDetail.tags.map((tag) => tag.name)).toEqual(["看日落", "老城漫步"]);

    const empty = await list(
      `/v1/trpc/locations.list?city_id=${catalog.cityId}&q=${encodeURIComponent("不存在的地点")}`,
    );
    expect(empty).toEqual({ items: [], next_cursor: null });

    // An unknown city still fails before search filters apply.
    const unknownCity = await trpcGet("locations.list", { cityId: "nope", q: "南头" });
    expect(unknownCity.status).toBe(404);
    expect(((await unknownCity.json()) as Problem).code).toBe("city_not_open");
  });
});
