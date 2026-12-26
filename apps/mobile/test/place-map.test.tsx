import { expect, test } from "nsh/test";
import { openDeterministic as open } from "../test-fixtures";

async function launch(withCoordinates: boolean) {
  return open("./fixtures/place-map-showcase.tsx", {
    platform: "ios",
    host: {
      params: {
        api_base: "https://gomate.live",
        withCoordinates,
      },
    },
  });
}

test("mobile PlaceDetail renders the map card and external map action when coordinates exist", async () => {
  const app = await launch(true);
  await app.waitFor("id:place-map-card");
  expect(app.shows("id:place-map")).toBe(true);
  expect(app.shows("id:place-open-map")).toBe(true);
});

test("iOS native map availability runs through the simulator module", async () => {
  const app = await launch(true);
  await app.waitFor("id:native-map-providers");
  expect(app.texts()).not.toContain("checking");
  await app.press("id:place-open-map");
});

test("mobile PlaceDetail keeps the native map action when coordinates are absent", async () => {
  const app = await launch(false);
  expect(app.shows("id:place-map-card")).toBe(true);
  expect(app.shows("id:place-map")).toBe(false);
  expect(app.shows("id:place-open-map")).toBe(true);
});
