import { expect, test } from "nsh/test";
import {
  APPEARANCE_STORAGE_KEY,
  DEFAULT_APPEARANCE,
  persistCachedAppearance,
  readCachedAppearance,
  writeCachedAppearance,
  type AppearancePreference,
} from "@gomate/app/appearance";
import {
  clearUserPreferences,
  getJsonPreference,
  getPreference,
  PREFERENCE_KEYS,
  PREFERENCE_PREFIX,
  preferenceKey,
  removePreference,
  resolvePreferenceStorage,
  setJsonPreference,
  setPreference,
  type PreferenceStorage,
} from "@gomate/app/core";

function memoryStorage(initial: Record<string, string> = {}): PreferenceStorage & {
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
    removeItem(key: string): void {
      delete data[key];
    },
  };
}

const brokenStorage: PreferenceStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("quota");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

test("preferenceKey keeps every key in the gm: namespace", () => {
  expect(preferenceKey("city-id")).toBe("gm:city-id");
  expect(preferenceKey("gm:city-id")).toBe("gm:city-id");
  expect(PREFERENCE_KEYS.appearance).toBe("gm:appearance");
  expect(PREFERENCE_KEYS.cityId).toBe("gm:city-id");
  expect(PREFERENCE_KEYS.guestRecentPlaces).toBe("gm:guest-recent-places");
  expect(PREFERENCE_KEYS.appearance.startsWith(PREFERENCE_PREFIX)).toBe(true);
});

test("get/set/remove read and write raw strings through the preference layer", () => {
  const storage = memoryStorage();
  expect(getPreference("city-id", { storage })).toBe(null);
  expect(setPreference("city-id", "city-sz", { storage })).toBe(true);
  expect(storage.data["gm:city-id"]).toBe("city-sz");
  expect(getPreference("city-id", { storage })).toBe("city-sz");
  expect(getPreference("gm:city-id", { storage })).toBe("city-sz");
  expect(removePreference("city-id", { storage })).toBe(true);
  expect(getPreference("city-id", { storage })).toBe(null);
  expect("gm:city-id" in storage.data).toBe(false);

  // Empty values read as missing.
  storage.setItem("gm:city-id", "");
  expect(getPreference("city-id", { storage })).toBe(null);

  // A storage without removeItem is cleared by writing an empty value.
  const noRemove: PreferenceStorage = {
    getItem: (key) => storage.getItem(key),
    setItem: (key, value) => storage.setItem(key, value),
  };
  setPreference("city-id", "city-gz", { storage: noRemove });
  expect(removePreference("city-id", { storage: noRemove })).toBe(true);
  expect(getPreference("city-id", { storage })).toBe(null);
});

test("storage failures (private mode / quota / blocked) are swallowed", () => {
  expect(getPreference("city-id", { storage: brokenStorage })).toBe(null);
  expect(setPreference("city-id", "city-sz", { storage: brokenStorage })).toBe(false);
  expect(removePreference("city-id", { storage: brokenStorage })).toBe(false);
  expect(getPreference("city-id", { storage: null })).toBe(null);
  expect(setPreference("city-id", "city-sz", { storage: null })).toBe(false);
  expect(removePreference("city-id", { storage: null })).toBe(false);
});

test("resolving host localStorage never throws when access is blocked", () => {
  const scope = globalThis as Record<string, unknown>;
  const descriptor = Object.getOwnPropertyDescriptor(scope, "localStorage");
  try {
    Object.defineProperty(scope, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError");
      },
    });
    expect(resolvePreferenceStorage("local")).toBe(null);
    expect(getPreference("city-id")).toBe(null);
    expect(() => setPreference("city-id", "city-sz")).not.toThrow();
    expect(() => removePreference("city-id")).not.toThrow();
  } finally {
    if (descriptor === undefined) delete scope["localStorage"];
    else Object.defineProperty(scope, "localStorage", descriptor);
  }
});

test("JSON preferences tolerate corrupt values and failed serialization", () => {
  const storage = memoryStorage({ "gm:broken": "{not json" });
  const decode = (value: unknown): Record<string, unknown> | null =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  expect(getJsonPreference("broken", decode, { storage })).toBe(null);
  expect(getJsonPreference("missing", decode, { storage })).toBe(null);
  expect(getJsonPreference("broken", decode, { storage: brokenStorage })).toBe(null);

  expect(setJsonPreference("payload", { a: 1 }, { storage })).toBe(true);
  expect(storage.data["gm:payload"]).toBe(JSON.stringify({ a: 1 }));
  expect(getJsonPreference("payload", decode, { storage })).toEqual({ a: 1 });

  // Rejected shape.
  expect(getJsonPreference("payload", () => null, { storage })).toBe(null);
  // Circular values cannot be serialized and do not throw.
  const circular: Record<string, unknown> = {};
  circular["self"] = circular;
  expect(setJsonPreference("circular", circular, { storage })).toBe(false);
  expect(setJsonPreference("payload", { a: 2 }, { storage: brokenStorage })).toBe(false);
});

test("clearUserPreferences removes user-scoped keys but keeps device preferences", () => {
  const storage = memoryStorage({
    "gm:appearance": JSON.stringify({ mode: "dark" }),
    "gm:city-id": "city-sz",
    "gm:cache:cities:v1": '{"schemaVersion":1}',
    "gm:guest-recent-places": '["loc-1"]',
  });
  clearUserPreferences({ storage });
  expect(storage.data["gm:city-id"]).toBeUndefined();
  expect(storage.data["gm:appearance"]).toBeDefined();
  expect(storage.data["gm:cache:cities:v1"]).toBeDefined();
  expect(storage.data["gm:guest-recent-places"]).toBeDefined();
  // Cleaning twice or against a broken storage is safe.
  expect(() => clearUserPreferences({ storage })).not.toThrow();
  expect(() => clearUserPreferences({ storage: brokenStorage })).not.toThrow();
});

test("appearance preference normalizes its legacy gm:appearance storage", () => {
  const legacy = memoryStorage({
    [APPEARANCE_STORAGE_KEY]: JSON.stringify({ old_key: true, mode: "dark" }),
  });
  expect(readCachedAppearance(legacy)).toEqual({ mode: "dark" });
  const next: AppearancePreference = { mode: "light" };
  writeCachedAppearance(next, legacy);
  expect(legacy.data[APPEARANCE_STORAGE_KEY]).toBe(JSON.stringify({ mode: "light" }));
  expect(readCachedAppearance(brokenStorage)).toEqual(DEFAULT_APPEARANCE);
  expect(() => writeCachedAppearance(next, brokenStorage)).not.toThrow();
  expect(() => persistCachedAppearance(next)).not.toThrow();
});
