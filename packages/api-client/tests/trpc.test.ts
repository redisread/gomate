import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, trpcErrorToApiError } from "../src/index";
import { createTrpcClient } from "../src/trpc";

const ME = {
  user_id: "user-1",
  name: "Test User",
  nickname: null,
  email: "test@example.com",
  email_verified: true,
  avatar_url: null,
  bio: null,
  gender: null,
  role: "user" as const,
  status: "active" as const,
  appearance: {
    theme: "warm" as const,
    mode: "system" as const,
    festive_decorations: true,
  },
  created_at: "2026-12-31T00:00:00.000Z",
};

test("reads the current native access token for every tRPC request", async () => {
  const requests: Request[] = [];
  let accessToken = "token-a";
  const client = createTrpcClient({
    origin: "https://api.gomate.test",
    getAccessToken: () => accessToken,
    fetch: async (input, init) => {
      requests.push(new Request(input, init));
      return new Response(JSON.stringify([{ result: { data: ME } }]), {
        headers: { "content-type": "application/json" },
      });
    },
  });

  await client.me.get.query();
  accessToken = "token-b";
  await client.me.get.query();

  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.headers.get("authorization"), "Bearer token-a");
  assert.equal(requests[1]?.headers.get("authorization"), "Bearer token-b");
});

test("maps tRPC errors to ApiError with status, request ID and Retry-After", async () => {
  const client = createTrpcClient({
    origin: "https://api.gomate.test",
    fetch: async () =>
      new Response(
        JSON.stringify([
          {
            error: {
              message: "Too many requests",
              code: -32004,
              data: {
                code: "rate_limited",
                httpStatus: 429,
                requestId: "req_trpc_rate",
                errors: [],
              },
            },
          },
        ]),
        {
          status: 429,
          headers: { "content-type": "application/json", "retry-after": "17" },
        },
      ),
  });

  let thrown: unknown;
  try {
    await client.me.get.query();
  } catch (error) {
    thrown = error;
  }
  const mapped = trpcErrorToApiError(thrown);
  assert.ok(mapped instanceof ApiError);
  assert.equal(mapped.code, "rate_limited");
  assert.equal(mapped.status, 429);
  assert.equal(mapped.problem?.request_id, "req_trpc_rate");
  assert.equal(mapped.retryAfter, 17);
});

test("maps a non-first batched tRPC error without reading responseJSON index zero", async () => {
  const client = createTrpcClient({
    origin: "https://api.gomate.test",
    fetch: async () =>
      new Response(
        JSON.stringify([
          { result: { data: { items: [] } } },
          {
            error: {
              message: "Too many requests",
              code: -32004,
              data: { code: "rate_limited", httpStatus: 429, requestId: "req_batch_1" },
            },
          },
        ]),
        {
          status: 429,
          headers: { "content-type": "application/json", "retry-after": "9" },
        },
      ),
  });

  let thrown: unknown;
  try {
    await Promise.all([client.catalog.cities.query(), client.me.get.query()]);
  } catch (error) {
    thrown = error;
  }
  const mapped = trpcErrorToApiError(thrown);
  assert.ok(mapped instanceof ApiError);
  assert.equal(mapped.code, "rate_limited");
  assert.equal(mapped.problem?.request_id, "req_batch_1");
  assert.equal(mapped.retryAfter, 9);
});
