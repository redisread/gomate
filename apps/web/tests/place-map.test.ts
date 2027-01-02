import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import { wgs84ToGcj02 } from "@gomate/app/places";
import {
  nativeMapUrl,
  placeExternalMapUrl,
  placeMapCoordinates,
  placeMapUrl,
  webMapFallbackUrl,
} from "@gomate/app/places";

const SHENZHEN = {
  name: "南头古城",
  address: "深圳市南山区南头古城",
  latitude: 22.543096,
  longitude: 114.057865,
};

test("WGS-84 coordinates outside mainland China are unchanged", () => {
  expect(wgs84ToGcj02(51.5074, -0.1278)).toEqual({ latitude: 51.5074, longitude: -0.1278 });
});

test("WGS-84 coordinates inside mainland China are converted to GCJ-02", () => {
  const converted = wgs84ToGcj02(SHENZHEN.latitude, SHENZHEN.longitude);
  expect(converted.latitude).not.toBe(SHENZHEN.latitude);
  expect(converted.longitude).not.toBe(SHENZHEN.longitude);
  expect(converted.latitude).toBeGreaterThan(22);
  expect(converted.latitude).toBeLessThan(23);
  expect(converted.longitude).toBeGreaterThan(114);
  expect(converted.longitude).toBeLessThan(115);
});

test("place map URL keeps WGS-84 coordinates and carries the requested theme", () => {
  const coordinates = placeMapCoordinates(SHENZHEN);
  const url = placeMapUrl(SHENZHEN, "https://gomate.live", "dark");
  expect(coordinates).toEqual({ latitude: SHENZHEN.latitude, longitude: SHENZHEN.longitude });
  expect(url).not.toBe(null);
  const parsed = new URL(url ?? "");
  expect(parsed.pathname).toBe("/map");
  expect(parsed.searchParams.get("name")).toBe(SHENZHEN.name);
  expect(parsed.searchParams.get("address")).toBe(SHENZHEN.address);
  expect(parsed.searchParams.get("lat")).toBe(SHENZHEN.latitude.toFixed(6));
  expect(parsed.searchParams.get("lng")).toBe(SHENZHEN.longitude.toFixed(6));
  expect(parsed.searchParams.get("theme")).toBe("dark");
});

test("places without both coordinates hide map links", () => {
  const withoutLatitude = { ...SHENZHEN, latitude: null };
  const withoutLongitude = { ...SHENZHEN, longitude: null };
  expect(placeMapCoordinates(withoutLatitude)).toBe(null);
  expect(placeMapCoordinates(withoutLongitude)).toBe(null);
  expect(placeMapUrl(withoutLatitude, "https://gomate.live")).toBe(null);
  expect(placeExternalMapUrl(withoutLongitude)).toBe(null);
});

test("native map URLs preserve coordinates and use the requested provider", () => {
  expect(nativeMapUrl("android", SHENZHEN)).toBe(
    `geo:${SHENZHEN.latitude},${SHENZHEN.longitude}?q=${encodeURIComponent(SHENZHEN.address)}`,
  );
  expect(nativeMapUrl("apple", SHENZHEN)).toContain("maps://?ll=22.543096,114.057865");
  const amap = new URL(nativeMapUrl("amap", SHENZHEN));
  const converted = wgs84ToGcj02(SHENZHEN.latitude, SHENZHEN.longitude);
  expect(amap.searchParams.get("lat")).toBe(converted.latitude.toFixed(6));
  expect(amap.searchParams.get("lon")).toBe(converted.longitude.toFixed(6));
  expect(amap.searchParams.get("dev")).toBe("0");
  expect(nativeMapUrl("amap", SHENZHEN)).toContain("iosamap://viewMap");
  expect(nativeMapUrl("baidu", SHENZHEN)).toContain("baidumap://map/marker");
});

test("native map URLs query an address when coordinates are unavailable", () => {
  const place = { ...SHENZHEN, latitude: null, longitude: null };
  const query = encodeURIComponent(SHENZHEN.address);
  expect(nativeMapUrl("android", place)).toBe(`geo:0,0?q=${query}`);
  expect(nativeMapUrl("apple", place)).toBe(`maps://?q=${query}`);
  const fallback = new URL(webMapFallbackUrl(place, "https://gomate.live"));
  expect(fallback.origin).toBe("https://uri.amap.com");
  expect(fallback.pathname).toBe("/search");
  expect(fallback.searchParams.get("keyword")).toBe(SHENZHEN.address);
});

test("external map action uses GCJ-02 coordinates with the AMap marker URL", () => {
  const url = placeExternalMapUrl(SHENZHEN);
  const converted = wgs84ToGcj02(SHENZHEN.latitude, SHENZHEN.longitude);
  expect(url).not.toBe(null);
  const parsed = new URL(url ?? "");
  expect(parsed.origin).toBe("https://uri.amap.com");
  expect(parsed.pathname).toBe("/marker");
  expect(parsed.searchParams.get("position")).toBe(
    `${converted.longitude.toFixed(6)},${converted.latitude.toFixed(6)}`,
  );
  expect(parsed.searchParams.get("name")).toBe(SHENZHEN.name);
  expect(parsed.searchParams.get("src")).toBe("gomate");
  expect(parsed.searchParams.get("coordinate")).toBe("gaode");
  expect(parsed.searchParams.get("callnative")).toBe("1");
});

test("Web PlaceDetail renders the map card and map action with complete coordinates", async () => {
  const app = await open("./component-test-entry.tsx", {
    platform: "web",
    width: 390,
    height: 844,
    host: { params: { component: "place-detail-map", withCoordinates: true } },
  });
  await app.waitFor("id:place-map-card");
  expect(app.shows("id:place-map")).toBe(true);
  expect(app.shows("id:place-open-map")).toBe(true);
});

test("iOS PlaceDetail shows only available native map providers", async () => {
  const app = await open("./component-test-entry.tsx", {
    platform: "web",
    width: 390,
    height: 844,
    host: { params: { component: "place-detail-map", withCoordinates: true, nativeMap: true } },
  });
  await app.press("id:place-open-map");
  await app.waitFor("id:place-map-chooser");
  expect(app.shows("id:place-map-provider-apple")).toBe(true);
  expect(app.shows("id:place-map-provider-amap")).toBe(true);
  expect(app.shows("id:place-map-provider-baidu")).toBe(false);
});

test("Native map failure keeps a visible fallback message", async () => {
  const app = await open("./component-test-entry.tsx", {
    platform: "web",
    width: 390,
    height: 844,
    host: {
      params: {
        component: "place-detail-map",
        withCoordinates: true,
        nativeMap: true,
        nativeMapFailure: true,
      },
    },
  });
  await app.press("id:place-open-map");
  await app.press("id:place-map-provider-apple");
  await app.waitFor("id:place-map-error");
  expect(app.shows("id:place-map-error")).toBe(true);
});

test("Mobile PlaceDetail keeps a native map action when coordinates are incomplete", async () => {
  const app = await open("./component-test-entry.tsx", {
    platform: "web",
    width: 390,
    height: 844,
    host: { params: { component: "place-detail-map", withCoordinates: false, nativeMap: true } },
  });
  await app.waitFor("id:place-map-card");
  expect(app.shows("id:place-map")).toBe(false);
  expect(app.shows("id:place-open-map")).toBe(true);
});

test("Web PlaceDetail omits the map card when coordinates are incomplete", async () => {
  const app = await open("./component-test-entry.tsx", {
    platform: "web",
    width: 390,
    height: 844,
    host: { params: { component: "place-detail-map", withCoordinates: false } },
  });
  expect(app.shows("id:place-map-card")).toBe(false);
  expect(app.shows("id:place-map")).toBe(false);
  expect(app.shows("id:place-open-map")).toBe(false);
});
