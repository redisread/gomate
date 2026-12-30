import assert from "node:assert/strict";
import test from "node:test";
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
