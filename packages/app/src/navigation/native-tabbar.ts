/**
 * iOS native bottom tab bar (#92 prototype): pure decisions shared by the
 * narrow shell and its tests. `ShellScreen` maps the data here onto
 * `nsh/mobile`'s `TabBar` / `Icon` only on real iOS hosts; the Web and
 * headless test hosts keep the self-drawn `bottom-nav`.
 */

import type { Route } from "./routes";
import { TABS, type TabKey } from "./tabs";

export interface TabIconNames {
  icon: string;
  selectedIcon?: string;
}

/** SF Symbol names for each tab, following the tab's meaning. */
export const NATIVE_TAB_ICONS: Record<TabKey, TabIconNames> = {
  discover: { icon: "map", selectedIcon: "map.fill" },
  places: { icon: "mappin.and.ellipse", selectedIcon: "mappin.circle.fill" },
  trips: { icon: "calendar", selectedIcon: "calendar.circle.fill" },
  messages: { icon: "bubble.left", selectedIcon: "bubble.left.fill" },
  me: { icon: "person", selectedIcon: "person.fill" },
};

/** Index of a tab in `TABS` (the `TabBar`'s `selectedIndex`). */
export function tabIndexFor(key: TabKey): number {
  const index = TABS.findIndex((tab) => tab.key === key);
  return index < 0 ? 0 : index;
}

/** Badge text for the messages tab: the unread total, capped at `99+`; `null` hides it. */
export function messagesBadge(total: number): string | null {
  if (!Number.isFinite(total) || total <= 0) return null;
  return total > 99 ? "99+" : String(Math.trunc(total));
}

/**
 * Whether a route is one of the five tab roots the native bar belongs to.
 * Pushed pages (place, activity, edit/publish, conversation, notices,
 * appearance, ask host) hide the bar and show the page full height.
 */
const TAB_ROOT_ROUTES: ReadonlySet<Route["name"]> = new Set<Route["name"]>([
  "discover",
  "places",
  "trips",
  "messages",
  "me",
]);

export function isTabRootRoute(route: Route): boolean {
  return TAB_ROOT_ROUTES.has(route.name);
}

/**
 * Whether the narrow shell should render the native `TabBar` here.
 *
 * Only real iOS hosts render it: Web and headless hosts keep the self-drawn
 * tab bar, and `nsh test`'s headless runner reports itself as iOS with
 * version `0.0` while its `TabBar` draws nothing. Keeping the self-drawn bar
 * there keeps the existing Web/headless tests and testIDs unchanged.
 */
export function shouldUseNativeTabBar(
  platform: { os: string; version: string },
  available: boolean,
): boolean {
  return platform.os === "ios" && available && platform.version !== "0.0";
}
