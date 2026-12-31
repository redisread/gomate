/**
 * Appearance preference helpers: storage, normalization, festive resolution,
 * theme application and the guest-home palette derived from theme tokens.
 *
 * One preference shape is shared by `users.extra.appearance` (`me.get`/`me.patch` tRPC procedures),
 * the local cache and the UI: `{ theme, mode, festive_decorations }`.
 */

import { setColorScheme, setTheme } from "nsh";
import {
  APPEARANCE_CAMPAIGNS,
  activeAppearanceCampaign,
  nextAppearanceBoundary,
  type AppearanceCampaign,
  type FestiveDecoration,
} from "./appearance-campaigns";
import {
  getPreference,
  loadStoredPreference,
  resolvePreferenceStorage,
  setPreference,
  type PreferenceStorage,
} from "../core/preferences";
import { DEFAULT_THEME_ID, themeTokens, type AppearanceThemeId, type ThemeId } from "./themes";

export type AppearanceMode = "system" | "light" | "dark";
export type { AppearanceThemeId, ThemeId };

export interface AppearancePreference {
  theme: AppearanceThemeId;
  mode: AppearanceMode;
  festive_decorations: boolean;
}

export const DEFAULT_APPEARANCE: AppearancePreference = {
  theme: DEFAULT_THEME_ID,
  mode: "system",
  festive_decorations: true,
};

export const APPEARANCE_STORAGE_KEY = "gm:appearance";

const THEMES: readonly string[] = ["warm", "forest", "sea", "sakura"];
const MODES: readonly string[] = ["system", "light", "dark"];

/** Cleans any stored/returned value field by field, falling back to defaults. */
export function normalizeAppearance(raw: unknown): AppearancePreference {
  const record =
    raw !== null && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const theme = THEMES.includes(record["theme"] as string)
    ? (record["theme"] as AppearanceThemeId)
    : DEFAULT_APPEARANCE.theme;
  const mode = MODES.includes(record["mode"] as string)
    ? (record["mode"] as AppearanceMode)
    : DEFAULT_APPEARANCE.mode;
  const festive = record["festive_decorations"];
  return {
    theme,
    mode,
    festive_decorations:
      typeof festive === "boolean" ? festive : DEFAULT_APPEARANCE.festive_decorations,
  };
}

export function sameAppearance(a: AppearancePreference, b: AppearancePreference): boolean {
  return (
    a.theme === b.theme && a.mode === b.mode && a.festive_decorations === b.festive_decorations
  );
}

/** The Web Storage slice the appearance preference uses. */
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

/**
 * Reads the cache from the host's persistent storage (`nsh/storage`, available
 * on every platform and in headless tests); null when nothing is stored.
 */
export async function loadStoredAppearance(): Promise<AppearancePreference | null> {
  return parseStoredAppearance(await loadStoredPreference(APPEARANCE_STORAGE_KEY));
}

/**
 * Saves the preference through the preference repository: synchronously to
 * Web Storage when the host provides it (browser, native preload) and writes
 * through to `nsh/storage` for every platform.
 */
export function persistCachedAppearance(
  preference: AppearancePreference,
  storage: AppearanceStorage | null | undefined = undefined,
): void {
  setPreference(APPEARANCE_STORAGE_KEY, serializeAppearance(preference), { storage });
}

export interface ResolveAppearanceInput {
  now: number;
  preference?: AppearancePreference | null;
  reduceMotion?: boolean;
  campaigns?: readonly AppearanceCampaign[];
}

export interface ResolvedAppearance {
  /** Theme whose tokens are applied (festive skin or the user's own theme). */
  themeId: ThemeId;
  /** Stored light/dark preference (raw `system` | `light` | `dark`). */
  mode: AppearanceMode;
  /** Campaign in effect at `now`, whether or not decorations are enabled. */
  campaign: AppearanceCampaign | null;
  /** Decorations to render (empty when festive decorations are off). */
  decorations: FestiveDecoration[];
  /** Animated snow (false when reduced motion is on). */
  showSnow: boolean;
}

/**
 * Priority: an active campaign with `festive_decorations` on forces its palette
 * and decorations; turning decorations off withdraws both and returns to the
 * user's own theme; with no active campaign the user's theme applies.
 */
export function resolveAppearance(input: ResolveAppearanceInput): ResolvedAppearance {
  const preference = normalizeAppearance(input.preference ?? DEFAULT_APPEARANCE);
  const campaigns = input.campaigns ?? APPEARANCE_CAMPAIGNS;
  const campaign = activeAppearanceCampaign(input.now, campaigns);
  const festiveOn = campaign !== null && preference.festive_decorations;
  const themeId: ThemeId = festiveOn && campaign.config.palette ? campaign.skin : preference.theme;
  const decorations: FestiveDecoration[] = festiveOn ? [...campaign.config.decorations] : [];
  return {
    themeId,
    mode: preference.mode,
    campaign,
    decorations,
    showSnow: decorations.includes("snow") && input.reduceMotion !== true,
  };
}

/** Longest a single boundary timer waits before re-arming (clock jumps/sleep). */
export const APPEARANCE_TIMER_MAX_MS = 30 * 60 * 1000;

/**
 * Delay until the next appearance transition, capped at 30 minutes so the
 * timer re-checks the wall clock regularly; null when nothing is scheduled.
 */
export function appearanceTimerDelay(
  now: number = Date.now(),
  campaigns: readonly AppearanceCampaign[] = APPEARANCE_CAMPAIGNS,
): number | null {
  const boundary = nextAppearanceBoundary(now, campaigns);
  if (boundary === null) return null;
  const delta = boundary - now;
  if (delta <= 0) return 0;
  return Math.min(delta, APPEARANCE_TIMER_MAX_MS);
}

/**
 * The light/dark appearance actually shown: a fixed preference wins, `system`
 * follows NSH's reactive `colorScheme()`. Used for inline palettes that NSH's
 * token classes do not reach (guest home, startup screen).
 */
export function resolveColorScheme(
  mode: AppearanceMode,
  systemScheme: "light" | "dark",
): "light" | "dark" {
  return mode === "system" ? systemScheme : mode;
}

/**
 * Applies the complete token table for `themeId` and the user's raw `mode`
 * (`setColorScheme` receives the preference itself so `system` keeps
 * following the device). Falls back to the manifest theme when the framework
 * rejects a table.
 */
export function applyAppearanceTheme(themeId: ThemeId, mode: AppearanceMode = "system"): void {
  try {
    setTheme(themeTokens(themeId));
  } catch {
    try {
      setTheme(null);
    } catch {
      // Keep the theme the app was built with.
    }
  }
  try {
    setColorScheme(mode);
  } catch {
    // The host may not expose an appearance switch; the colours still apply.
  }
  syncWebThemeColorMeta(themeId);
}

interface ThemeColorMeta {
  setAttribute(name: string, value: string): void;
}

interface ThemeColorDocument {
  querySelectorAll(selector: string): ArrayLike<ThemeColorMeta>;
}

/**
 * Web only: keeps the two `prefers-color-scheme` theme-color metas in step
 * with the active theme's light/dark backgrounds. No-op without a document.
 */
export function syncWebThemeColorMeta(
  themeId: ThemeId,
  doc: ThemeColorDocument | null = defaultDocument(),
): void {
  if (doc === null) return;
  try {
    const tokens = themeTokens(themeId).cssVars;
    const light = tokens.light["background"];
    const dark = tokens.dark["background"];
    if (light !== undefined) {
      for (const meta of Array.from(
        doc.querySelectorAll('meta[name="theme-color"][media="(prefers-color-scheme: light)"]'),
      )) {
        meta.setAttribute("content", light);
      }
    }
    if (dark !== undefined) {
      for (const meta of Array.from(
        doc.querySelectorAll('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]'),
      )) {
        meta.setAttribute("content", dark);
      }
    }
  } catch {
    // Browser DOM quirks must never break theming.
  }
}

function defaultDocument(): ThemeColorDocument | null {
  try {
    const scope = globalThis as unknown as { document?: ThemeColorDocument };
    const doc = scope.document;
    if (!doc || typeof doc.querySelectorAll !== "function") return null;
    return doc;
  } catch {
    return null;
  }
}

/**
 * Web cold-start: applies the synchronously cached preference before the first
 * frame so a saved dark (or non-warm) theme does not flash warm paper while the
 * runtime effects run. No-op storage returns the defaults (warm + system).
 */
export function bootstrapAppearance(now: number = Date.now()): void {
  const preference = readCachedAppearance();
  const resolved = resolveAppearance({ now, preference });
  applyAppearanceTheme(resolved.themeId, preference.mode);
}

/** Restores the manifest theme (used when the app unmounts in tests/embeds). */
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

/**
 * The guest home's inline palette for a theme and resolved appearance
 * (`"light"` or `"dark"`): the same mapping its tests assert against the
 * warm light tokens, derived from the theme's table for that scheme.
 */
export function guestColorsForTheme(
  themeId: ThemeId,
  scheme: "light" | "dark" = "light",
): GuestColorPalette {
  const table = themeTokens(themeId).cssVars[scheme] ?? themeTokens(themeId).cssVars.light;
  const fallback = themeTokens("warm").cssVars.light;
  const out = {} as GuestColorPalette;
  for (const key of Object.keys(GUEST_TOKEN_MAP) as Array<keyof typeof GUEST_TOKEN_MAP>) {
    const token = GUEST_TOKEN_MAP[key];
    out[key] = table[token] ?? fallback[token] ?? "";
  }
  return out;
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** Beijing-time window end as "MM-DD HH:mm" (e.g. "12-25 23:59"). */
export function campaignEndLabel(campaign: AppearanceCampaign): string {
  const ms = Date.parse(campaign.endsAt);
  if (!Number.isFinite(ms)) return "";
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Shanghai",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const parts: Record<string, string> = {};
    for (const part of formatter.formatToParts(new Date(ms))) {
      if (part.type !== "literal") parts[part.type] = part.value;
    }
    month = Number(parts["month"]);
    day = Number(parts["day"]);
    hour = Number(parts["hour"]) % 24;
    minute = Number(parts["minute"]);
  } catch {
    // Fall through to the UTC+8 fallback below.
  }
  if (![month, day, hour, minute].every(Number.isFinite) || month === 0) {
    const shifted = new Date(ms + 480 * 60000);
    month = shifted.getUTCMonth() + 1;
    day = shifted.getUTCDate();
    hour = shifted.getUTCHours();
    minute = shifted.getUTCMinutes();
  }
  return `${pad(month)}-${pad(day)} ${pad(hour)}:${pad(minute)}`;
}
