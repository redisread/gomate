import type { MotionFrame } from "nsh";
import type { Route } from "../navigation/routes";

export type RouteTransitionKind = "tab" | "push" | "pop" | "none";

export interface RouteTransitionSpec {
  duration: number;
  keyframes: MotionFrame[];
}

const ROOT_TAB_NAMES = new Set<Route["name"]>(["discover", "places", "trips", "messages", "me"]);

const GESTURE_SUPPRESS_WINDOW_MS = 180;
let lastGestureNavAt = -Infinity;

export function markGestureNavigation(now = Date.now()): void {
  lastGestureNavAt = now;
}

export function consumeGestureNavigation(now = Date.now()): boolean {
  const active =
    now - lastGestureNavAt >= 0 && now - lastGestureNavAt <= GESTURE_SUPPRESS_WINDOW_MS;
  lastGestureNavAt = -Infinity;
  return active;
}

export function resetGestureNavigationForTest(): void {
  lastGestureNavAt = -Infinity;
}

/**
 * Stable screen identity so query/filter updates within the same page do not
 * replay a slide transition.
 */
export function routeTransitionKey(route: Route): string {
  switch (route.name) {
    case "activity":
      return `activity:${route.id}`;
    case "place":
      return `place:${route.id}`;
    case "activity_edit":
      return `activity_edit:${route.id}`;
    case "conversation":
      return `conversation:${route.id}`;
    case "notice":
      return `notice:${route.id}`;
    case "ask_host":
      return `ask_host:${route.activityId}`;
    default:
      return route.name;
  }
}

export function classifyRouteTransition(
  prev: Route | null,
  next: Route,
  backDepthDelta = 0,
): RouteTransitionKind {
  if (prev === null) return "none";
  if (routeTransitionKey(prev) === routeTransitionKey(next)) return "none";

  const prevIsTab = ROOT_TAB_NAMES.has(prev.name);
  const nextIsTab = ROOT_TAB_NAMES.has(next.name);

  if (prevIsTab && nextIsTab) return "tab";
  if (nextIsTab && !prevIsTab) return "pop";
  if (backDepthDelta < 0) return "pop";
  return "push";
}

export function transitionSpecFor(
  kind: RouteTransitionKind,
  reduced: boolean,
): RouteTransitionSpec | null {
  if (reduced || kind === "none") return null;
  if (kind === "tab") {
    return {
      duration: 200,
      keyframes: [
        { opacity: 0, translateY: 8, easing: "easeOut" },
        { opacity: 1, translateY: 0 },
      ],
    };
  }
  if (kind === "pop") {
    return {
      duration: 220,
      keyframes: [
        { opacity: 0, translateX: -12, easing: "easeOut" },
        { opacity: 1, translateX: 0 },
      ],
    };
  }
  return {
    duration: 220,
    keyframes: [
      { opacity: 0, translateX: 20, easing: "easeOut" },
      { opacity: 1, translateX: 0 },
    ],
  };
}
