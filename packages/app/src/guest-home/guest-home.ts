/**
 * G01 / G01W guest home rules (docs/design/guest-home.md §5–§6):
 * pure place draw, hot-activity / hot-place ordering, pagination, recent
 * draws in sessionStorage, and the shared visual palette.
 */

import type { ActivityPublic, LocationPublic, Paged } from "../core/types";
import { guestColorsForTheme, type GuestColorPalette } from "../appearance/appearance";
import { PREFERENCE_KEYS, resolvePreferenceStorage } from "../core/preferences";

/**
 * Palette from the design's "周末号外" visual spec (§6), derived from the
 * warm light theme table (no second hard-coded colour list).
 */
export const GUEST_COLORS: GuestColorPalette = guestColorsForTheme("warm", "light");

/**
 * Blends a `#RRGGBB` colour with an alpha into `rgba(...)` (for translucent
 * chips and focus rings derived from the active palette). Non-hex input is
 * returned unchanged.
 */
export function hexToRgba(hex: string, alpha: number): string {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (match === null) return hex;
  const raw = match[1]!;
  const r = Number.parseInt(raw.slice(0, 2), 16);
  const g = Number.parseInt(raw.slice(2, 4), 16);
  const b = Number.parseInt(raw.slice(4, 6), 16);
  const a = Math.min(1, Math.max(0, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export const GUEST_RECENT_KEY = PREFERENCE_KEYS.guestRecentPlaces;
export const GUEST_RECENT_MAX = 10;
export const GUEST_PAGE_LIMIT = 50;
export const GUEST_MAX_PAGES = 20;

/** The session storage slice the recent-place record uses. */
export interface GuestRecentStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface GuestDrawResult {
  place: LocationPublic;
  /** How many pool places were skipped because they were drawn recently. */
  avoided: number;
  /** The recent-place list after recording the drawn place (newest last). */
  recent: string[];
}

/** Deduplicate keeping the newest occurrence last, capped at GUEST_RECENT_MAX. */
export function normalizeRecent(ids: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== "string" || raw.length === 0) continue;
    const found = out.indexOf(raw);
    if (found >= 0) out.splice(found, 1);
    out.push(raw);
  }
  return out.slice(-GUEST_RECENT_MAX);
}

function defaultStorage(): GuestRecentStorage | null {
  return resolvePreferenceStorage("session");
}

/**
 * Reads the recent ids from sessionStorage; `null` when storage is
 * unavailable or its content is corrupt, so the caller falls back to its
 * in-memory list.
 */
export function readRecent(storage: GuestRecentStorage | null = defaultStorage()): string[] | null {
  if (storage === null) return null;
  try {
    const raw = storage.getItem(GUEST_RECENT_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const ids: string[] = [];
    for (const entry of parsed) {
      if (typeof entry !== "string") return null;
      ids.push(entry);
    }
    return normalizeRecent(ids);
  } catch {
    return null;
  }
}

/** Writes the recent ids; failures (quota, privacy mode) are ignored. */
export function writeRecent(
  ids: readonly string[],
  storage: GuestRecentStorage | null = defaultStorage(),
): void {
  if (storage === null) return;
  try {
    storage.setItem(GUEST_RECENT_KEY, JSON.stringify(normalizeRecent(ids)));
  } catch {
    // The in-memory list still applies for this page session.
  }
}

/**
 * Draws one place from the city pool, equally likely among candidates.
 * Recent draws are avoided while any other place remains; once every place
 * was drawn recently the whole pool is used again and `avoided` is 0.
 * Returns null for an empty pool.
 */
export function drawPlace(
  pool: readonly LocationPublic[],
  recent: readonly string[],
  rng: () => number = Math.random,
): GuestDrawResult | null {
  if (pool.length === 0) return null;
  const recorded = normalizeRecent(recent);
  const recentSet = new Set(recorded);
  const eligible = pool.filter((place) => !recentSet.has(place.id));
  const candidates = eligible.length > 0 ? eligible : pool;
  const raw = rng();
  const value = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
  const index = Math.min(Math.floor(value * candidates.length), candidates.length - 1);
  const place = candidates[index]!;
  const avoided = pool.length - candidates.length;
  return { place, avoided, recent: normalizeRecent([...recorded, place.id]) };
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function timeValue(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : Number.MAX_SAFE_INTEGER;
}

/**
 * Hot activities for G01: going_count desc, starts_at asc, id asc; first
 * `limit` (default 3). Does not mutate the API-ordered pool.
 */
export function hotActivities(activities: readonly ActivityPublic[], limit = 3): ActivityPublic[] {
  return [...activities]
    .sort(
      (a, b) =>
        b.going_count - a.going_count ||
        timeValue(a.starts_at) - timeValue(b.starts_at) ||
        compareIds(a.id, b.id),
    )
    .slice(0, Math.max(0, limit));
}

/**
 * Hot places for G01: places with open activities first (open_activity_count
 * desc, API order on ties), then other places in API order to fill up to
 * `limit` (default 3). Does not mutate the API-ordered pool.
 */
export function hotPlaces(places: readonly LocationPublic[], limit = 3): LocationPublic[] {
  const cap = Math.max(0, limit);
  const ranked = places
    .map((place, index) => ({ place, index }))
    .filter((entry) => entry.place.open_activity_count > 0)
    .sort((a, b) => b.place.open_activity_count - a.place.open_activity_count || a.index - b.index);
  const chosen = ranked.slice(0, cap);
  const chosenIds = new Set(chosen.map((entry) => entry.place.id));
  if (chosen.length < cap) {
    for (let index = 0; index < places.length && chosen.length < cap; index++) {
      const place = places[index]!;
      if (chosenIds.has(place.id)) continue;
      chosenIds.add(place.id);
      chosen.push({ place, index });
    }
  }
  return chosen.map((entry) => entry.place);
}

/**
 * Reads every page of a public list endpoint (limit 50) up to
 * GUEST_MAX_PAGES pages, dropping duplicate ids across pages.
 */
export async function fetchAllPages<T extends { id: string }>(
  fetchPage: (cursor: string | null) => Promise<Paged<T>>,
  maxPages: number = GUEST_MAX_PAGES,
): Promise<T[]> {
  const items: T[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const result = await fetchPage(cursor);
    for (const item of result.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    const next = result.next_cursor;
    if (next === null || next.length === 0 || next === cursor) break;
    cursor = next;
  }
  return items;
}

export interface GuestCoverPalette {
  from: string;
  to: string;
  dot: string;
  glow: string;
  ink: string;
}

/** Warm deterministic cover gradients, picked by a hash of the place id. */
export const GUEST_COVER_PALETTES: readonly GuestCoverPalette[] = [
  { from: "#F4E6C8", to: "#E4C48A", dot: "#EAB54B", glow: "#FFFDF8", ink: "#5C4210" },
  { from: "#F6DDC7", to: "#E8B48F", dot: "#E98D6B", glow: "#FFF8EE", ink: "#6E3A1E" },
  { from: "#E4E9D5", to: "#C4D0A6", dot: "#8FA77A", glow: "#FBFDF4", ink: "#3F5236" },
  { from: "#D9EBEA", to: "#A7CCC6", dot: "#EAB54B", glow: "#FFFFFF", ink: "#2F5B55" },
  { from: "#EFE1D6", to: "#D9BFA9", dot: "#D69C2A", glow: "#FFF9F2", ink: "#5A4030" },
  { from: "#F3E7C4", to: "#DFC47F", dot: "#EAB54B", glow: "#FFFDF8", ink: "#5C4210" },
  { from: "#F4DAD3", to: "#E3B4A6", dot: "#EAB54B", glow: "#FFF7F4", ink: "#7A3326" },
];

/** FNV-1a 32-bit hash: stable for the same place id on every run. */
export function hashPlaceId(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function coverPalette(id: string): GuestCoverPalette {
  return GUEST_COVER_PALETTES[hashPlaceId(id) % GUEST_COVER_PALETTES.length]!;
}

/** First character of a place name for the cover monogram. */
export function coverInitial(name: string): string {
  const chars = Array.from(name.trim());
  return chars[0] ?? "?";
}

/**
 * First usable cover URL of a place's `images` (the cover), or `null` when the
 * place has none and the gradient + monogram placeholder stays.
 */
export function placeCoverSrc(images: readonly string[] | null | undefined): string | null {
  const first = images?.[0]?.trim() ?? "";
  return first.length > 0 ? first : null;
}

export interface GuestDescriptionParts {
  /** Short lead-in shown above the description body, or `null` when absent. */
  tagline: string | null;
  /** Description body only (never the tagline or route line). */
  desc: string;
}

/** Old API/cache entries can outlive the catalog cleanup. Keep other paragraphs intact. */
export function guestPlaceDescription(description: string): string {
  if (!description.includes("另有路线")) return description;
  return description
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("另有路线"))
    .join("\n")
    .trim();
}

export function splitGuestDescription(description: string): GuestDescriptionParts {
  const segments = guestPlaceDescription(description)
    .split(/\n+/)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
  const tagline =
    segments.length >= 2 && Array.from(segments[0]!).length <= 12 ? segments.shift()! : null;
  return { tagline, desc: segments.join("\n") };
}
