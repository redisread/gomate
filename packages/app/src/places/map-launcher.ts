import type { LocationPublic } from "../core/types";
import { wgs84ToGcj02 } from "./geo";

export type NativeMapProvider = "android" | "apple" | "amap" | "baidu";

export interface MapLauncherHost {
  os: "ios" | "android";
  availableProviders: () => Promise<readonly NativeMapProvider[]>;
  open: (provider: NativeMapProvider, url: string) => Promise<boolean>;
}

export function mapProviderLabel(provider: NativeMapProvider): string {
  switch (provider) {
    case "android":
      return "系统地图选择器";
    case "apple":
      return "Apple 地图";
    case "amap":
      return "高德地图";
    case "baidu":
      return "百度地图";
  }
}

export function mapProviderAccessibilityLabel(provider: NativeMapProvider): string {
  return `打开${mapProviderLabel(provider)}`;
}

function encoded(value: string): string {
  return encodeURIComponent(value);
}

function placeQuery(place: Pick<LocationPublic, "name" | "address">): string {
  return place.address && place.address.length > 0 ? place.address : place.name;
}

export function nativeMapUrl(
  provider: NativeMapProvider,
  place: Pick<LocationPublic, "name" | "address" | "latitude" | "longitude">,
): string {
  const query = encoded(placeQuery(place));
  const lat =
    typeof place.latitude === "number" && Number.isFinite(place.latitude) ? place.latitude : null;
  const lng =
    typeof place.longitude === "number" && Number.isFinite(place.longitude)
      ? place.longitude
      : null;
  if (provider === "android") {
    if (lat !== null && lng !== null) return `geo:${lat},${lng}?q=${query}`;
    return `geo:0,0?q=${query}`;
  }
  if (provider === "apple") {
    if (lat !== null && lng !== null) return `maps://?ll=${lat},${lng}&q=${query}`;
    return `maps://?q=${query}`;
  }
  if (provider === "amap") {
    if (lat !== null && lng !== null) {
      const converted = wgs84ToGcj02(lat, lng);
      return `iosamap://viewMap?sourceApplication=gomate&poiname=${query}&lat=${converted.latitude.toFixed(6)}&lon=${converted.longitude.toFixed(6)}&dev=0`;
    }
    return `iosamap://keyword?sourceApplication=gomate&keywords=${query}`;
  }
  if (lat !== null && lng !== null) {
    return `baidumap://map/marker?location=${lat},${lng}&title=${encoded(place.name)}&content=${query}&coord_type=wgs84&src=gomate`;
  }
  return `baidumap://map/search?query=${query}&src=gomate`;
}

export function webMapFallbackUrl(
  place: Pick<LocationPublic, "name" | "address" | "latitude" | "longitude">,
  origin: string,
  theme: "light" | "dark" = "light",
): string {
  const hasCoordinates =
    typeof place.latitude === "number" &&
    Number.isFinite(place.latitude) &&
    typeof place.longitude === "number" &&
    Number.isFinite(place.longitude);
  if (!hasCoordinates) {
    const url = new URL("https://uri.amap.com/search");
    url.searchParams.set("keyword", placeQuery(place));
    url.searchParams.set("src", "gomate");
    return url.toString();
  }
  const base = origin.length > 0 ? origin : "https://gomate.live";
  const url = new URL("/map", base);
  const latitude = place.latitude as number;
  const longitude = place.longitude as number;
  url.searchParams.set("lat", latitude.toFixed(6));
  url.searchParams.set("lng", longitude.toFixed(6));
  url.searchParams.set("name", place.name);
  url.searchParams.set("theme", theme);
  if (place.address) url.searchParams.set("address", place.address);
  return url.toString();
}
