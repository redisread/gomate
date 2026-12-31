import { expect, test } from "nsh/test";
import { listActivities, listLocations } from "../../../packages/app/src/app/api";
import { setAppRuntime, type AppRuntime } from "../../../packages/app/src/app/runtime";

function runtime(overrides: Partial<AppRuntime> = {}): AppRuntime {
  return {
    apiBase: "https://api.gomate.live",
    webBase: "https://gomate.live",
    accessToken: () => "access-1",
    refreshAccessToken: async () => "access-2",
    onUnauthorized: () => undefined,
    getSession: async () => ({ id: "u-me" }),
    signInWithPassword: async () => undefined,
    signUpWithPassword: async () => undefined,
    signOut: async () => undefined,
    sendVerificationEmail: async () => undefined,
    ...overrides,
  };
}

function trpcErrorResponse(status = 401): Response {
  return new Response(
    JSON.stringify([
      {
        error: {
          message: "unauthenticated",
          code: -32001,
          data: { code: "unauthenticated", httpStatus: status, requestId: "req-trpc" },
        },
      },
    ]),
    { status, headers: { "content-type": "application/json" } },
  );
}

function trpcSuccessResponse(data: unknown = { items: [], next_cursor: null }): Response {
  return new Response(JSON.stringify([{ result: { data } }]), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

test("withRuntimeTrpcAuth refreshes once and retries a 401", async () => {
  let requests = 0;
  let refreshes = 0;
  const previous = globalThis.fetch;
  globalThis.fetch = (async () => {
    requests++;
    return requests === 1 ? trpcErrorResponse() : trpcSuccessResponse();
  }) as typeof fetch;
  setAppRuntime(
    runtime({
      refreshAccessToken: async () => {
        refreshes++;
        return "access-2";
      },
    }),
  );
  try {
    await expect(listActivities({ cityId: "city-sz", type: null })).resolves.toEqual({
      items: [],
      next_cursor: null,
    });
    expect(requests).toBe(2);
    expect(refreshes).toBe(1);
  } finally {
    globalThis.fetch = previous;
    setAppRuntime(null);
  }
});

test("withRuntimeTrpcAuth signs out when refresh fails or retry remains unauthorized", async () => {
  const previous = globalThis.fetch;
  for (const mode of ["refresh-fails", "retry-fails"] as const) {
    let requests = 0;
    let unauthorized = 0;
    globalThis.fetch = (async () => {
      requests++;
      return mode === "refresh-fails" || requests <= 2
        ? trpcErrorResponse()
        : trpcSuccessResponse();
    }) as typeof fetch;
    setAppRuntime(
      runtime({
        apiBase: `https://${mode}.test`,
        refreshAccessToken: async () => (mode === "refresh-fails" ? null : "access-2"),
        onUnauthorized: () => {
          unauthorized++;
        },
      }),
    );
    try {
      try {
        await listActivities({ cityId: "city-sz" });
        throw new Error("expected unauthenticated request to fail");
      } catch (error) {
        expect(error instanceof Error).toBe(true);
      }
      expect(unauthorized).toBe(1);
      expect(requests).toBe(mode === "refresh-fails" ? 1 : 2);
    } finally {
      setAppRuntime(null);
    }
  }
  globalThis.fetch = previous;
});

test("listActivities and listLocations omit empty and null optional filters", async () => {
  const previous = globalThis.fetch;
  const inputs: Record<string, unknown>[] = [];
  globalThis.fetch = (async (input) => {
    const url = new URL(String(input));
    const encoded = url.searchParams.get("input");
    if (encoded) {
      const parsed = JSON.parse(encoded) as Record<string, { json?: unknown }>;
      const entry = parsed["0"] ?? parsed;
      inputs.push(
        (entry && typeof entry === "object" && "json" in entry ? entry.json : entry) as Record<
          string,
          unknown
        >,
      );
    } else {
      inputs.push({});
    }
    return trpcSuccessResponse();
  }) as typeof fetch;
  setAppRuntime(runtime({ apiBase: "https://api-normalization.test" }));
  try {
    await listActivities({ cityId: "city-sz", type: null });
    await listLocations({ cityId: "city-sz", q: "", type: null });
    expect(inputs[0]).toEqual({
      cityId: "city-sz",
      tagIds: [],
      limit: 20,
      cursor: null,
    });
    expect(inputs[1]).toEqual({
      cityId: "city-sz",
      tagIds: [],
      hasOpen: false,
      limit: 20,
      cursor: null,
    });
  } finally {
    globalThis.fetch = previous;
    setAppRuntime(null);
  }
});
