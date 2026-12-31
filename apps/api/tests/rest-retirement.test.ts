/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import { api, web } from "./helpers";

describe("retired business REST routes", () => {
  it("returns not_found for paths replaced by tRPC", async () => {
    const paths = [
      "/v1/cities",
      "/v1/tags",
      "/v1/locations",
      "/v1/locations/missing",
      "/v1/activities",
      "/v1/activities/missing",
      "/v1/me",
      "/v1/me/unread",
      "/v1/conversations",
      "/v1/messages/missing/report",
      "/v1/notices",
    ];
    for (const path of paths) {
      const response = await api(path);
      expect(response.status, path).toBe(404);
      expect(((await response.json()) as { code?: string }).code, path).toBe("not_found");
    }
  });

  it("does not expose retired business paths through the Web entry", async () => {
    for (const path of ["/v1/cities", "/v1/activities", "/v1/me", "/v1/notices"]) {
      const response = await web(path);
      expect(response.status, path).toBe(404);
      expect(((await response.json()) as { code?: string }).code, path).toBe("not_found");
    }
  });
});
