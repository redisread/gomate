import { expect, test } from "nsh/test";
import {
  isTabRootRoute,
  messagesBadge,
  NATIVE_TAB_ICONS,
  shouldUseNativeTabBar,
  tabIndexFor,
} from "@gomate/app/navigation";
import type { Route } from "@gomate/app/navigation";

test("tabIndexFor follows the tab order used by the native TabBar", () => {
  expect(tabIndexFor("discover")).toBe(0);
  expect(tabIndexFor("places")).toBe(1);
  expect(tabIndexFor("trips")).toBe(2);
  expect(tabIndexFor("messages")).toBe(3);
  expect(tabIndexFor("me")).toBe(4);
});

test("messagesBadge mirrors the self-drawn badge: hidden at 0, capped at 99+", () => {
  expect(messagesBadge(0)).toBe(null);
  expect(messagesBadge(-1)).toBe(null);
  expect(messagesBadge(Number.NaN)).toBe(null);
  expect(messagesBadge(1)).toBe("1");
  expect(messagesBadge(99)).toBe("99");
  expect(messagesBadge(100)).toBe("99+");
  expect(messagesBadge(1234)).toBe("99+");
});

test("isTabRootRoute shows the bar on the five tab roots and hides it on pushed pages", () => {
  const roots: Route[] = [
    { name: "discover", cityId: null, type: null, tagIds: [] },
    { name: "places", cityId: null, q: "", type: null, tagIds: [], hasOpen: false, placeId: null },
    { name: "trips" },
    { name: "messages" },
    { name: "me" },
  ];
  for (const route of roots) expect(isTabRootRoute(route)).toBe(true);
  const pushed: Route[] = [
    { name: "place", id: "loc-1" },
    { name: "activity", id: "act-1" },
    { name: "activity_edit", id: "act-1" },
    { name: "ask_host", activityId: "act-1" },
    { name: "publish" },
    { name: "conversation", id: "c-1" },
    { name: "notices" },
    { name: "notice", id: "n-1" },
    { name: "appearance" },
  ];
  for (const route of pushed) expect(isTabRootRoute(route)).toBe(false);
});

test("shouldUseNativeTabBar is true only on real iOS hosts", () => {
  expect(shouldUseNativeTabBar({ os: "ios", version: "27.0" }, true)).toBe(true);
  expect(shouldUseNativeTabBar({ os: "ios", version: "26.0" }, true)).toBe(true);
  // Headless `nsh test` reports iOS/version 0.0: keep the self-drawn bar there.
  expect(shouldUseNativeTabBar({ os: "ios", version: "0.0" }, true)).toBe(false);
  expect(shouldUseNativeTabBar({ os: "ios", version: "27.0" }, false)).toBe(false);
  expect(shouldUseNativeTabBar({ os: "android", version: "35" }, true)).toBe(false);
  expect(shouldUseNativeTabBar({ os: "web", version: "0.0" }, false)).toBe(false);
});

test("every tab has an SF Symbol for both states", () => {
  for (const key of ["discover", "places", "trips", "messages", "me"] as const) {
    const icons = NATIVE_TAB_ICONS[key];
    expect(icons.icon.length > 0).toBe(true);
    expect(icons.selectedIcon !== undefined && icons.selectedIcon.length > 0).toBe(true);
  }
});
