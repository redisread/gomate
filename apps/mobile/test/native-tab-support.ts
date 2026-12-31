import type { App } from "nsh/test";

/**
 * Shared driver for the bottom tab bar in the iOS tests (#92).
 *
 * On a real iOS host the narrow shell renders `nsh/mobile`'s native
 * `TabBar` (`UITabBar`): its items live in UIKit views that have no testIDs
 * and do not appear in the app's accessibility tree, so the simulator driver
 * taps the bar's layout at the tab's slot. Headless runs (and the Web
 * hosts) keep the self-drawn `bottom-nav`, whose items are `id:nav-<key>` with
 * `accessibilityState.selected`.
 */

export type TabKey = "discover" | "places" | "trips" | "messages" | "me";

const TAB_ORDER: readonly TabKey[] = ["discover", "places", "trips", "messages", "me"];

/** NSH 0.11 supports layoutTree() on iOS too. Only headless exposes work counts. */
export function isHeadless(app: App): boolean {
  try {
    app.workCounts();
    return true;
  } catch {
    return false;
  }
}

/**
 * The iOS 26+ Liquid Glass tab bar draws its capsule inset from the bar's
 * frame (measured 7.5% of the width on each side on the simulator), with the
 * five items spread evenly across the capsule.
 */
const CAPSULE_INSET = 0.075;

/**
 * Presses a bottom tab: headless presses `id:nav-<key>`; the real simulator
 * taps the native bar at the tab's slot inside the floating capsule.
 */
export async function pressTab(app: App, key: TabKey, headless: boolean): Promise<void> {
  if (headless) {
    await app.press(`id:nav-${key}`);
    return;
  }
  const index = TAB_ORDER.indexOf(key);
  const bar = app.layout("id:bottom-nav");
  if (bar === null || index < 0) {
    throw new Error("the bottom tab bar is not on screen");
  }
  const slot = CAPSULE_INSET + ((index + 0.5) * (1 - 2 * CAPSULE_INSET)) / TAB_ORDER.length;
  await app.press("id:bottom-nav", {
    position: { x: Math.round(bar.width * slot), y: Math.round(bar.height / 2) },
  });
}
