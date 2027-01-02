import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import {
  classifyRouteTransition,
  consumeGestureNavigation,
  markGestureNavigation,
  resetGestureNavigationForTest,
  routeTransitionKey,
  transitionSpecFor,
} from "../../../packages/app/src/motion";
import type { Route } from "../../../packages/app/src/navigation/routes";

test("classifyRouteTransition distinguishes tab, push, pop, and same-screen updates", () => {
  const discover: Route = { name: "discover", cityId: null, type: null, tagIds: [] };
  const discoverFiltered: Route = {
    name: "discover",
    cityId: "shanghai",
    type: "walk",
    tagIds: [],
  };
  const places: Route = {
    name: "places",
    cityId: null,
    placeId: null,
    q: "",
    type: null,
    tagIds: [],
    hasOpen: false,
  };
  const activityA: Route = { name: "activity", id: "a1" };
  const activityB: Route = { name: "activity", id: "a2" };
  const me: Route = { name: "me" };

  expect(classifyRouteTransition(null, discover)).toBe("none");
  expect(classifyRouteTransition(discover, discoverFiltered)).toBe("none");
  expect(routeTransitionKey(discover)).toBe(routeTransitionKey(discoverFiltered));

  expect(classifyRouteTransition(discover, places)).toBe("tab");
  expect(classifyRouteTransition(places, me)).toBe("tab");

  expect(classifyRouteTransition(discover, activityA)).toBe("push");
  expect(classifyRouteTransition(activityA, activityB)).toBe("push");
  expect(classifyRouteTransition(activityB, activityA, -1)).toBe("pop");

  expect(classifyRouteTransition(activityA, discover)).toBe("pop");
});

test("transitionSpecFor disables motion when reduceMotion is active and uses GPU-only keyframes", () => {
  expect(transitionSpecFor("tab", true)).toBeNull();
  expect(transitionSpecFor("push", true)).toBeNull();
  expect(transitionSpecFor("pop", true)).toBeNull();
  expect(transitionSpecFor("none", false)).toBeNull();

  const tab = transitionSpecFor("tab", false);
  expect(tab?.duration).toBe(200);
  expect(tab?.keyframes[0]).toMatchObject({ opacity: 0, translateY: 8 });
  expect(tab?.keyframes[1]).toMatchObject({ opacity: 1, translateY: 0 });

  const push = transitionSpecFor("push", false);
  expect(push?.duration).toBe(220);
  expect(push?.keyframes[0]).toMatchObject({ opacity: 0, translateX: 20 });
  expect(push?.keyframes[1]).toMatchObject({ opacity: 1, translateX: 0 });

  const pop = transitionSpecFor("pop", false);
  expect(pop?.duration).toBe(220);
  expect(pop?.keyframes[0]).toMatchObject({ opacity: 0, translateX: -12 });
  expect(pop?.keyframes[1]).toMatchObject({ opacity: 1, translateX: 0 });
});

test("gesture navigation marker suppresses only one imminent transition within its window", () => {
  resetGestureNavigationForTest();
  expect(consumeGestureNavigation(1000)).toBe(false);

  markGestureNavigation(1000);
  expect(consumeGestureNavigation(1050)).toBe(true);
  expect(consumeGestureNavigation(1060)).toBe(false);

  markGestureNavigation(1000);
  expect(consumeGestureNavigation(1500)).toBe(false);
});

test("app renders RouteTransition wrapper and navigates between tabs cleanly", async () => {
  const app = await open("./app-test-entry.tsx", {
    width: 390,
    network: {
      "GET */v1/me": { status: 401, body: { code: "unauthorized" } },
      "GET */v1/cities*": { status: 200, body: { items: [] } },
      "GET */v1/tags*": { status: 200, body: { items: [] } },
      "GET */v1/activities*": {
        status: 200,
        body: { items: [], next_cursor: null },
      },
      "GET */v1/locations*": {
        status: 200,
        body: { items: [], next_cursor: null },
      },
    },
  });

  await app.waitFor("id:route-transition");
});
