import { host, mount, signal, Text, View } from "nsh";
import { PlaceCover, UserAvatar } from "@gomate/app";
import { PlaceDetail } from "@gomate/app/place-detail";
import type { LocationPublic } from "@gomate/app/core";
import type { MapLauncherHost } from "@gomate/app/places";
import { applyAppearanceTheme } from "@gomate/app/appearance";
import { accountAvatarUrl } from "@gomate/app/profile";
import { BrandMark, warmHoverPrimary } from "@gomate/app";

/** Test-only entry: renders one standalone component probe selected by `host.params.component`. */
function testEntry() {
  const params = host.params as Record<string, unknown> | undefined;
  const component = typeof params?.component === "string" ? params.component : "avatar";
  if (component === "place-cover") {
    const id = typeof params?.id === "string" ? params.id : "loc-test";
    const name = typeof params?.name === "string" ? params.name : "大雁顶";
    const images = Array.isArray(params?.images) ? (params.images as string[]) : [];
    const status = signal("idle");
    return (
      <View>
        <PlaceCover
          testID="place-cover"
          place={{ id, name, images }}
          style={{ width: 318, height: 132 }}
          monogramSize={64}
          decorSize={104}
          radius={12}
          onStatusChange={(event) => status.set(event.status)}
        />
        <Text testID="cover-status">{status()}</Text>
      </View>
    );
  }
  if (component === "theme-probe") {
    applyAppearanceTheme("forest", "system");
    return (
      <View style={{ flex: 1 }}>
        <BrandMark testID="probe-brand" size={40} />
        <View testID="probe-hover" style={{ width: 40, height: 40, ...warmHoverPrimary() }} />
      </View>
    );
  }
  if (component === "place-detail-map") {
    const withCoordinates = params?.withCoordinates !== false;
    const nativeMap = params?.nativeMap === true;
    const mapLauncher: MapLauncherHost | null = nativeMap
      ? {
          os: "ios",
          availableProviders: async () => (params?.nativeMapNone ? [] : ["apple", "amap"]),
          open: async () => params?.nativeMapFailure !== true,
        }
      : null;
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
    return (
      <PlaceDetail
        split={() => false}
        showBack={() => false}
        notice={() => null}
        loading={() => false}
        error={() => null}
        place={() => place}
        activities={() => []}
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
    );
  }
  const userId = typeof params?.user_id === "string" ? params.user_id : null;
  const explicitAvatarUrl = typeof params?.avatar_url === "string" ? params.avatar_url : null;
  const sessionImage = typeof params?.session_image === "string" ? params.session_image : null;
  const profileLoaded = params?.profile_loaded !== false;
  const avatarUrl =
    params?.account_profile === true
      ? accountAvatarUrl(profileLoaded ? { avatar_url: explicitAvatarUrl } : null, sessionImage)
      : explicitAvatarUrl;
  const status = signal("idle");
  return (
    <View>
      <UserAvatar
        userId={userId}
        avatarUrl={avatarUrl}
        name="小满"
        initial="小"
        sizeClass="h-10 w-10"
        textClass="text-sm font-semibold text-foreground"
        onStatusChange={(event) => status.set(event.status)}
      />
      <Text testID="avatar-status">{status()}</Text>
    </View>
  );
}

mount(testEntry);
