/** Appearance preference storage and the warm light/dark theme application. */

import { setColorScheme, setTheme } from "nsh";
import {
  getPreference,
  loadStoredPreference,
  resolvePreferenceStorage,
  setPreference,
  type PreferenceStorage,
} from "../core/preferences";
import { themeTokens, type ThemeId } from "./themes";

export type AppearanceMode = "system" | "light" | "dark";
export type { AppearanceThemeId, ThemeId } from "./themes";

export interface AppearancePreference {
  mode: AppearanceMode;
}

export const DEFAULT_APPEARANCE: AppearancePreference = { mode: "system" };
export const APPEARANCE_STORAGE_KEY = "gm:appearance";

const MODES: readonly string[] = ["system", "light", "dark"];

/** Normalizes current and legacy values to the mode-only appearance contract. */
export function normalizeAppearance(raw: unknown): AppearancePreference {
  const record =
    raw !== null && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const mode = MODES.includes(record["mode"] as string)
    ? (record["mode"] as AppearanceMode)
    : DEFAULT_APPEARANCE.mode;
  return { mode };
}

export function sameAppearance(a: AppearancePreference, b: AppearancePreference): boolean {
  return a.mode === b.mode;
}

export type AppearanceStorage = PreferenceStorage;

function defaultStorage(): AppearanceStorage | null {
  return resolvePreferenceStorage("local");
}

export function serializeAppearance(preference: AppearancePreference): string {
  return JSON.stringify(normalizeAppearance(preference));
}

export function parseStoredAppearance(raw: string | null): AppearancePreference | null {
  if (raw === null || raw.length === 0) return null;
  try {
    return normalizeAppearance(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function readCachedAppearance(
  storage: AppearanceStorage | null = defaultStorage(),
): AppearancePreference {
  if (storage === null) return { ...DEFAULT_APPEARANCE };
  return (
    parseStoredAppearance(getPreference(APPEARANCE_STORAGE_KEY, { storage })) ?? {
      ...DEFAULT_APPEARANCE,
    }
  );
}

export function writeCachedAppearance(
  preference: AppearancePreference,
  storage: AppearanceStorage | null = defaultStorage(),
): void {
  if (storage === null) return;
  setPreference(APPEARANCE_STORAGE_KEY, serializeAppearance(preference), { storage });
}

export async function loadStoredAppearance(): Promise<AppearancePreference | null> {
  return parseStoredAppearance(await loadStoredPreference(APPEARANCE_STORAGE_KEY));
}

export function persistCachedAppearance(
  preference: AppearancePreference,
  storage: AppearanceStorage | null | undefined = undefined,
): void {
  setPreference(APPEARANCE_STORAGE_KEY, serializeAppearance(preference), { storage });
}

export interface ResolvedAppearance {
  themeId: ThemeId;
  mode: AppearanceMode;
}

export function resolveAppearance(input: {
  preference?: AppearancePreference | null;
}): ResolvedAppearance {
  const preference = normalizeAppearance(input.preference ?? DEFAULT_APPEARANCE);
  return { themeId: "warm", mode: preference.mode };
}

export function resolveColorScheme(
  mode: AppearanceMode,
  systemScheme: "light" | "dark",
): "light" | "dark" {
  return mode === "system" ? systemScheme : mode;
}

export function applyAppearanceTheme(
  _themeId: ThemeId = "warm",
  mode: AppearanceMode = "system",
): void {
  try {
    setTheme(themeTokens("warm"));
  } catch {
    try {
      setTheme(null);
    } catch {
      // Keep the theme supplied by the host.
    }
  }
  try {
    setColorScheme(mode);
  } catch {
    // The host may not expose an appearance switch.
  }
  syncWebThemeColorMeta();
}

interface ThemeColorMeta {
  setAttribute(name: string, value: string): void;
}

interface ThemeColorDocument {
  querySelectorAll(selector: string): ArrayLike<ThemeColorMeta>;
}

export function syncWebThemeColorMeta(doc: ThemeColorDocument | null = defaultDocument()): void {
  if (doc === null) return;
  try {
    const tokens = themeTokens("warm").cssVars;
    for (const [media, color] of [
      ["light", tokens.light["background"]],
      ["dark", tokens.dark["background"]],
    ] as const) {
      if (color === undefined) continue;
      for (const meta of Array.from(
        doc.querySelectorAll(`meta[name="theme-color"][media="(prefers-color-scheme: ${media})"]`),
      )) {
        meta.setAttribute("content", color);
      }
    }
  } catch {
    // Browser DOM quirks must never break appearance updates.
  }
}

function defaultDocument(): ThemeColorDocument | null {
  try {
    const scope = globalThis as unknown as { document?: ThemeColorDocument };
    const doc = scope.document;
    return doc && typeof doc.querySelectorAll === "function" ? doc : null;
  } catch {
    return null;
  }
}

export function bootstrapAppearance(): void {
  const preference = readCachedAppearance();
  applyAppearanceTheme("warm", preference.mode);
}

export function resetAppearanceTheme(): void {
  try {
    setTheme(null);
  } catch {
    // Nothing to restore.
  }
}

const GUEST_TOKEN_MAP = {
  bg: "background",
  bgSoft: "secondary",
  card: "card",
  ink: "foreground",
  ink2: "ink-2",
  muted: "muted-foreground",
  line: "border",
  line2: "line-2",
  amber: "primary",
  amberText: "primary-foreground",
  amberDeep: "amber-deep",
  amberSoft: "amber-soft",
  amberBorder: "amber-border",
  amberInk: "amber-ink",
  pink: "pink",
  pinkInk: "pink-ink",
  green: "green",
  greenSoft: "green-soft",
  deckBack1: "deck-1",
  deckBack2: "deck-2",
  focus: "amber-deep",
} as const;

export type GuestColorPalette = { -readonly [K in keyof typeof GUEST_TOKEN_MAP]: string };

export function guestColorsForTheme(
  _themeId: ThemeId = "warm",
  scheme: "light" | "dark" = "light",
): GuestColorPalette {
  const table = themeTokens("warm").cssVars[scheme];
  const out = {} as GuestColorPalette;
  for (const key of Object.keys(GUEST_TOKEN_MAP) as Array<keyof typeof GUEST_TOKEN_MAP>) {
    out[key] = table[GUEST_TOKEN_MAP[key]] ?? "";
  }
  return out;
}
