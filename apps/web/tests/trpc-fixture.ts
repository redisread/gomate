function restPath(procedure: string, input: Record<string, unknown>): string {
  if (procedure === "catalog.cities") return "/v1/cities";
  if (procedure === "catalog.tags") return "/v1/tags";
  if (procedure === "me.get") return "/v1/me";
  if (procedure === "activities.get")
    return `/v1/activities/${encodeURIComponent(String(input.id))}`;
  if (procedure === "locations.get") return `/v1/locations/${encodeURIComponent(String(input.id))}`;
  const query = new URLSearchParams();
  for (const [key, value] of [
    ["city_id", input.cityId],
    ["location_id", input.locationId],
    ["q", input.q],
    ["type", input.type],
  ] as const) {
    if (typeof value === "string" && value.length > 0) query.set(key, value);
  }
  if (Array.isArray(input.tagIds) && input.tagIds.length > 0)
    query.set("tag_ids", input.tagIds.join(","));
  if (input.hasOpen === true) query.set("has_open", "1");
  if (typeof input.cursor === "string") query.set("cursor", input.cursor);
  if (typeof input.limit === "number") query.set("limit", String(input.limit));
  const path = procedure === "activities.list" ? "/v1/activities" : "/v1/locations";
  const suffix = query.toString();
  return suffix.length > 0 ? `${path}?${suffix}` : path;
}

const globalState = globalThis as typeof globalThis & { __gomateTrpcFixtureFetch?: boolean };
if (!globalState.__gomateTrpcFixtureFetch) {
  const originalFetch = globalState.fetch.bind(globalState);
  globalState.__gomateTrpcFixtureFetch = true;
  globalState.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/v1/trpc/")) return originalFetch(input, init);
    const procedures = (url.pathname.split("/v1/trpc/")[1] ?? "").split(",");
    const encoded = url.searchParams.get("input");
    const inputs = encoded ? (JSON.parse(encoded) as Record<string, { json?: unknown }>) : {};
    const results: unknown[] = [];
    for (const [index, procedure] of procedures.entries()) {
      const inputEntry = inputs[String(index)] ?? (procedures.length === 1 ? inputs : undefined);
      const inputValue =
        inputEntry && typeof inputEntry === "object" && "json" in inputEntry
          ? inputEntry.json
          : (inputEntry ?? {});
      const response = await originalFetch(
        new URL(restPath(procedure, inputValue as Record<string, unknown>), url.origin),
        {
          method: "GET",
          headers: request.headers,
          credentials: init?.credentials,
        },
      );
      const body = await response.text();
      if (!response.ok)
        return new Response(body, { status: response.status, headers: response.headers });
      results.push({ result: { data: JSON.parse(body) } });
    }
    return new Response(JSON.stringify(results), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
}
