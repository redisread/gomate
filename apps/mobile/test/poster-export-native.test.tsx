import { expect, test } from "nsh/test";
import { openDeterministic as open } from "../test-fixtures";

/**
 * Native export host matrix (#64), run offline against injected fake deps:
 * capabilities per platform, photo album save and filename sanitization,
 * share sheet over `${dataDir}/exports`, clipboard copy, error mapping and
 * size limits.
 */

const FIXTURE = "./fixtures/poster-export-native-showcase.tsx";

interface ShowcaseOutput {
  done: boolean;
  total: number;
  failures: { name: string; error: string }[];
}

test("native poster export host handles every platform, file name and failure", async () => {
  const app = await open(FIXTURE, { platform: "ios" });
  await app.waitUntil(() => app.texts().some((text) => text.includes('"done":true')));
  const raw = app.texts().find((text) => text.includes('"done":true'));
  const parsed = JSON.parse(raw ?? "{}") as ShowcaseOutput;
  expect(parsed.done).toBe(true);
  expect(parsed.total).toBe(8);
  expect(parsed.failures).toEqual([]);
});
