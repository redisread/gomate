import { expectTypeOf, it } from "vitest";
import type { createDb } from "./index";

it("exposes D1 batches and omits interactive transactions", () => {
  type Database = ReturnType<typeof createDb>;
  expectTypeOf<Database>().toHaveProperty("batch");
  expectTypeOf<Database>().not.toHaveProperty("transaction");
});
