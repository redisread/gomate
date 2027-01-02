import { createMotion, effect, reduceMotion, View } from "nsh";
import type { Route } from "../navigation/routes";
import {
  classifyRouteTransition,
  consumeGestureNavigation,
  routeTransitionKey,
  transitionSpecFor,
} from "./transition";

export interface RouteTransitionProps {
  route: () => Route;
  children: ReturnType<typeof View> | (() => ReturnType<typeof View>);
}

/**
 * Lightweight GPU-only (transform + opacity) route entrance wrapper.
 * - Tab switches: gentle fade + translateY 8px -> 0 (200ms)
 * - Subpage push: translateX 20px -> 0 + fade (220ms)
 * - Subpage pop: translateX -12px -> 0 + fade (220ms)
 * Respects reduceMotion() and skips re-animating after narrow swipe gestures.
 */
export function RouteTransition(props: RouteTransitionProps) {
  const motion = createMotion();
  let prevRoute: Route | null = null;
  let prevKey: string | null = null;

  effect(() => {
    const next = props.route();
    const nextKey = routeTransitionKey(next);
    const kind = classifyRouteTransition(prevRoute, next);
    const keyChanged = prevKey !== null && prevKey !== nextKey;

    prevRoute = next;
    prevKey = nextKey;

    if (!keyChanged) return;

    const gestureDriven = consumeGestureNavigation();
    const spec = gestureDriven ? null : transitionSpecFor(kind, reduceMotion());
    let cancelled = false;

    queueMicrotask(() => {
      if (cancelled) return;
      if (spec === null) {
        motion.reset();
        return;
      }
      void motion.play({
        duration: spec.duration,
        keyframes: spec.keyframes,
      });
    });

    return () => {
      cancelled = true;
      queueMicrotask(() => {
        motion.stop();
      });
    };
  });

  return (
    <View testID="route-transition" class="flex-1" style={motion.style}>
      {typeof props.children === "function" ? props.children() : props.children}
    </View>
  );
}
