import {
  Easing,
  PanResponder,
  platform,
  windowSize,
  type GestureResponderEvent,
  type PanActivation,
  type TouchProps,
} from "nsh";
import {
  decideNarrowSwipe,
  GESTURE_TAB_ORDER,
  passesSwipeCommit,
  swipeDragOffset,
} from "./narrow-gestures";
import { markGestureNavigation } from "../motion/transition";
import { routeToPath, type Route } from "./routes";
import type { TabKey } from "../navigation/tabs";

type AnimatedValue = ReturnType<typeof import("nsh").createAnimatedValue>;
type SwipeLatch = "idle" | "rejected" | "claimed";

export interface NarrowGestureControllerOptions {
  route: () => Route;
  dragX: AnimatedValue;
  gesturesAllowed: () => boolean;
  overlayOpen: () => boolean;
  backAction: (route: Route) => (() => void) | null;
  pressTab: (tab: TabKey) => void;
}

export function narrowPanActivationFor(input: {
  platformVersion: string;
  gesturesAllowed: boolean;
  overlayOpen: boolean;
  tabIndex: number;
  canEdgeBack: boolean;
}): PanActivation | undefined {
  if (input.platformVersion === "0.0") return undefined;
  if (!input.gesturesAllowed || input.overlayOpen) return undefined;
  if (input.tabIndex >= 0) return { activeOffsetX: 12, failOffsetY: 10 };
  if (input.canEdgeBack) {
    return { activeOffsetX: 12, failOffsetY: 10, direction: "right", edge: "left" };
  }
  return undefined;
}

export function createNarrowGestureController(options: NarrowGestureControllerOptions) {
  const swipe: {
    startX: number;
    startY: number;
    started: boolean;
    lastX: number;
    lastY: number;
    lastTime: number;
    vx: number;
    latch: SwipeLatch;
    kind: "tab" | "back" | null;
    tab: TabKey | null;
    startPath: string;
    token: number;
  } = {
    startX: 0,
    startY: 0,
    started: false,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    vx: 0,
    latch: "idle",
    kind: null,
    tab: null,
    startPath: "",
    token: 0,
  };

  function tabIndex(route: Route): number {
    if (
      route.name !== "discover" &&
      route.name !== "places" &&
      route.name !== "trips" &&
      route.name !== "messages" &&
      route.name !== "me"
    ) {
      return -1;
    }
    return GESTURE_TAB_ORDER.indexOf(route.name as (typeof GESTURE_TAB_ORDER)[number]);
  }

  function width(): number {
    const value = windowSize().width;
    return value > 0 ? value : 390;
  }

  function sample(event: GestureResponderEvent, release = false): void {
    const dt = event.timestamp - swipe.lastTime;
    if (dt <= 0) return;
    const instant = ((event.pageX - swipe.lastX) / dt) * 1000;
    if (release) {
      if (dt > 60) swipe.vx = swipe.vx * 0.2 + instant * 0.8;
      return;
    }
    swipe.vx = swipe.vx * 0.35 + instant * 0.65;
    swipe.lastX = event.pageX;
    swipe.lastY = event.pageY;
    swipe.lastTime = event.timestamp;
  }

  function rebound(): void {
    swipe.kind = null;
    swipe.tab = null;
    void options.dragX.timing(0, { duration: 180, easing: Easing.out(Easing.cubic) });
  }

  async function finish(args: {
    kind: "tab" | "back";
    tab: TabKey | null;
    dx: number;
    vx: number;
    width: number;
    startPath: string;
    token: number;
  }): Promise<void> {
    const unchanged = (): boolean =>
      swipe.token === args.token && routeToPath(options.route()) === args.startPath;
    const commit =
      passesSwipeCommit({ dx: args.dx, vx: args.vx, width: args.width }) &&
      (args.kind === "tab" ? args.dx !== 0 : args.dx > 0);
    if (!commit || !unchanged()) {
      await options.dragX.timing(0, { duration: 180, easing: Easing.out(Easing.cubic) });
      return;
    }
    const leftward = args.dx < 0;
    const out = leftward ? -args.width : args.width;
    const slid = await options.dragX.timing(out, {
      duration: 160,
      easing: Easing.in(Easing.cubic),
    });
    if (!slid.finished || !unchanged()) {
      if (swipe.token === args.token) {
        await options.dragX.timing(0, { duration: 120, easing: Easing.out(Easing.cubic) });
      }
      return;
    }
    const cur = options.route();
    markGestureNavigation();
    if (args.kind === "tab" && args.tab !== null) options.pressTab(args.tab);
    else if (args.kind === "back") options.backAction(cur)?.();
    if (swipe.token !== args.token) return;
    options.dragX.set(leftward ? args.width * 0.18 : -args.width * 0.18);
    await options.dragX.timing(0, { duration: 180, easing: Easing.out(Easing.cubic) });
  }

  function touchStart(event: GestureResponderEvent): void {
    if (event.touches.length > 1) {
      const wasClaimed = swipe.latch === "claimed";
      swipe.latch = "rejected";
      swipe.kind = null;
      swipe.tab = null;
      swipe.started = false;
      if (wasClaimed) {
        swipe.token++;
        void options.dragX.stop();
        void options.dragX.timing(0, { duration: 180, easing: Easing.out(Easing.cubic) });
      }
      return;
    }
    swipe.startX = event.pageX;
    swipe.startY = event.pageY;
    swipe.started = true;
    swipe.lastX = event.pageX;
    swipe.lastY = event.pageY;
    swipe.lastTime = event.timestamp;
    swipe.vx = 0;
    swipe.latch = "idle";
    swipe.kind = null;
    swipe.tab = null;
  }

  function panActivation(): PanActivation | undefined {
    const cur = options.route();
    return narrowPanActivationFor({
      platformVersion: platform.version,
      gesturesAllowed: options.gesturesAllowed(),
      overlayOpen: options.overlayOpen(),
      tabIndex: tabIndex(cur),
      canEdgeBack: options.backAction(cur) !== null,
    });
  }

  const responder = PanResponder.create({
    onStartShouldSetPanResponderCapture: () => false,
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: () => false,
    onMoveShouldSetPanResponder: (event, gesture) => {
      if (swipe.latch !== "idle") return false;
      if (!options.gesturesAllowed() || options.overlayOpen() || event.touches.length !== 1) {
        swipe.latch = "rejected";
        return false;
      }
      const startX = swipe.started ? swipe.startX : event.pageX - gesture.dx;
      const startY = swipe.started ? swipe.startY : event.pageY - gesture.dy;
      const cur = options.route();
      const decision = decideNarrowSwipe({
        startX,
        dx: event.pageX - startX,
        dy: event.pageY - startY,
        tabIndex: tabIndex(cur),
        canEdgeBack: options.backAction(cur) !== null,
      });
      if (decision.status === "undecided") return false;
      if (decision.status === "rejected") {
        swipe.latch = "rejected";
        return false;
      }
      swipe.latch = "claimed";
      swipe.kind = decision.status;
      swipe.tab = decision.status === "tab" ? (decision.tab as TabKey) : null;
      swipe.startPath = routeToPath(cur);
      swipe.startX = startX;
      swipe.startY = startY;
      swipe.started = true;
      swipe.lastX = event.pageX;
      swipe.lastY = event.pageY;
      swipe.lastTime = event.timestamp;
      swipe.vx = 0;
      swipe.token++;
      return true;
    },
    onPanResponderGrant: (event) => {
      if (swipe.latch === "idle") {
        const cur = options.route();
        const startX = swipe.started ? swipe.startX : event.pageX;
        const startY = swipe.started ? swipe.startY : event.pageY;
        const decision = decideNarrowSwipe({
          startX,
          dx: event.pageX - startX,
          dy: event.pageY - startY,
          tabIndex: tabIndex(cur),
          canEdgeBack: options.backAction(cur) !== null,
        });
        if (decision.status === "tab" || decision.status === "back") {
          swipe.latch = "claimed";
          swipe.kind = decision.status;
          swipe.tab = decision.status === "tab" ? (decision.tab as TabKey) : null;
          swipe.startPath = routeToPath(cur);
          swipe.startX = startX;
          swipe.startY = startY;
          swipe.started = true;
          swipe.lastX = event.pageX;
          swipe.lastY = event.pageY;
          swipe.lastTime = event.timestamp;
          swipe.vx = 0;
          swipe.token++;
        } else {
          swipe.latch = "rejected";
        }
      }
      if (swipe.latch !== "claimed") return;
      void options.dragX.stop();
      options.dragX.set(swipeDragOffset(event.pageX - swipe.startX, width()));
    },
    onPanResponderMove: (event) => {
      if (swipe.latch !== "claimed") return;
      sample(event);
      options.dragX.set(swipeDragOffset(event.pageX - swipe.startX, width()));
    },
    onPanResponderRelease: (event) => {
      if (swipe.latch !== "claimed") return;
      sample(event, true);
      const dx = event.pageX - swipe.startX;
      const vx = swipe.vx;
      const kind = swipe.kind;
      const tab = swipe.tab;
      swipe.latch = "rejected";
      swipe.kind = null;
      swipe.tab = null;
      if (kind === null) {
        rebound();
        return;
      }
      void finish({
        kind,
        tab,
        dx,
        vx,
        width: width(),
        startPath: swipe.startPath,
        token: swipe.token,
      });
    },
    onPanResponderReject: () => {
      swipe.latch = "rejected";
      swipe.kind = null;
      swipe.tab = null;
    },
    onPanResponderTerminate: () => {
      if (swipe.latch !== "claimed") return;
      rebound();
    },
    onPanResponderTerminationRequest: () => swipe.latch !== "claimed",
  });

  return {
    panActivation,
    handlers: { ...responder.panHandlers, onTouchStartCapture: touchStart } as TouchProps,
  };
}
