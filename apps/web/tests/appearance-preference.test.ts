import { expect, test } from "nsh/test";
import {
  APPEARANCE_STORAGE_KEY,
  DEFAULT_APPEARANCE,
  normalizeAppearance,
  readCachedAppearance,
  resolveAppearance,
  sameAppearance,
  writeCachedAppearance,
  type AppearancePreference,
  type AppearanceStorage,
} from "@gomate/app/appearance";

function memoryStorage(initial: Record<string, string> = {}): AppearanceStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem(key: string): string | null {
      return key in data ? data[key]! : null;
    },
    setItem(key: string, value: string): void {
      data[key] = value;
    },
  };
}

test("normalizeAppearance accepts only the three display modes", () => {
  expect(normalizeAppearance(null)).toEqual(DEFAULT_APPEARANCE);
  expect(normalizeAppearance("light")).toEqual(DEFAULT_APPEARANCE);
  expect(normalizeAppearance([1, 2])).toEqual(DEFAULT_APPEARANCE);
  expect(normalizeAppearance({})).toEqual(DEFAULT_APPEARANCE);
  expect(normalizeAppearance({ mode: "light", old_key: true })).toEqual({ mode: "light" });
  expect(normalizeAppearance({ mode: "dark" })).toEqual({ mode: "dark" });
  expect(normalizeAppearance({ mode: "neon" })).toEqual(DEFAULT_APPEARANCE);
});

test("sameAppearance compares the selected mode", () => {
  expect(sameAppearance(DEFAULT_APPEARANCE, { ...DEFAULT_APPEARANCE })).toBe(true);
  expect(sameAppearance(DEFAULT_APPEARANCE, { mode: "dark" })).toBe(false);
});

test("cached preference round-trips in storage and normalizes legacy values", () => {
  const storage = memoryStorage();
  expect(readCachedAppearance(storage)).toEqual(DEFAULT_APPEARANCE);
  const next: AppearancePreference = { mode: "dark" };
  writeCachedAppearance(next, storage);
  expect(storage.data[APPEARANCE_STORAGE_KEY]).toBe(JSON.stringify(next));
  expect(readCachedAppearance(storage)).toEqual(next);

  const corrupt = memoryStorage({ [APPEARANCE_STORAGE_KEY]: "{not json" });
  expect(readCachedAppearance(corrupt)).toEqual(DEFAULT_APPEARANCE);
  const legacy = memoryStorage({
    [APPEARANCE_STORAGE_KEY]: JSON.stringify({ mode: "invalid", old_key: true }),
  });
  expect(readCachedAppearance(legacy)).toEqual(DEFAULT_APPEARANCE);
  expect(readCachedAppearance(null)).toEqual(DEFAULT_APPEARANCE);
});

test("resolveAppearance always uses the warm palette and preserves the mode", () => {
  expect(resolveAppearance({ preference: { mode: "dark" } })).toEqual({
    themeId: "warm",
    mode: "dark",
  });
  expect(resolveAppearance({ preference: { mode: "light" } })).toEqual({
    themeId: "warm",
    mode: "light",
  });
});
