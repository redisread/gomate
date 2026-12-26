import { mount, host, platform, signal, Text, View } from "nsh";
import { MapLauncher } from "gomate-native";
import { PlaceDetail } from "@gomate/app/place-detail";
import type { MapLauncherHost, NativeMapProvider } from "@gomate/app/places";
import type { ActivityPublic, LocationPublic } from "@gomate/app/core";

const params = host.params as Record<string, unknown> | undefined;
const withCoordinates = params?.withCoordinates !== false;
const place: LocationPublic = {
  id: "loc-map",
  region_id: "region-1",
  name: "南头古城",
  description: "街巷里是城墙遗迹、老屋和小店。",
  address: "深圳市南山区南头街道",
  latitude: withCoordinates ? 22.543096 : null,
  longitude: withCoordinates ? 114.057865 : null,
  suitable_activity_types: ["citywalk"],
  tags: [],
  images: [],
  open_activity_count: 0,
};
const emptyActivities: ActivityPublic[] = [];
const nativeProviders = signal("checking");
void MapLauncher.availableMaps()
  .then((providers) => nativeProviders.set((providers as readonly NativeMapProvider[]).join(",")))
  .catch(() => nativeProviders.set("unavailable"));
const mapLauncher: MapLauncherHost = {
  os: platform.os === "android" ? "android" : "ios",
  availableProviders: async () => {
    const providers = (await MapLauncher.availableMaps()) as readonly NativeMapProvider[];
    nativeProviders.set(providers.join(","));
    return providers;
  },
  open: (provider, url) => MapLauncher.open(provider, url),
};

mount(() => (
  <View>
    <Text testID="native-map-providers">{nativeProviders()}</Text>
    <PlaceDetail
      split={() => false}
      showBack={() => false}
      notice={() => null}
      loading={() => false}
      error={() => null}
      place={() => place}
      activities={() => emptyActivities}
      activitiesCursor={() => null}
      activitiesLoading={() => false}
      activitiesError={() => null}
      narrow={() => true}
      onBack={() => {}}
      narrowGuest={() => false}
      onShare={() => {}}
      onRetryPlace={() => {}}
      onRetryActivities={() => {}}
      onSeePlaces={() => {}}
      onSeeAll={() => {}}
      onLoadMoreActivities={() => {}}
      onPressActivity={() => {}}
      effectiveScheme={() => "light"}
      mapLauncher={mapLauncher}
    />
  </View>
));
