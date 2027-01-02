/**
 * Guest home cards: hot activity row, hot place row, the drawn place result
 * card and the shared retry pill. Shared by the narrow and wide layouts.
 */

import { Text, View, type Motion, type ViewRef, type ViewStyle } from "nsh";
import type { GuestColorPalette } from "../appearance/appearance";
import {
  PlaceCover,
  warmActivePrimary as ACTIVE_PRIMARY,
  warmFocusRing as FOCUS_RING,
  warmHoverPrimary as HOVER_PRIMARY,
  WARM_PRESSABLE as PRESSABLE,
  WARM_SHADOW_ACTIVITY_WIDE as SHADOW_ACTIVITY_WIDE,
  WARM_SHADOW_PLACE as SHADOW_PLACE,
  WARM_SHADOW_PRIMARY as SHADOW_PRIMARY,
} from "../appearance/warm-ui";
import { activityListTime } from "../core/format";
import { activityTypeLabel, hostCredit, spotsLabel } from "../core/messages";
import type { ActivityPublic, LocationPublic } from "../core/types";
import { ArrowRightIcon, PinDot, ShuffleIcon } from "./guest-icons";
import { guestPlaceDescription, hexToRgba, splitGuestDescription } from "./guest-home";

function splitActivityTime(item: ActivityPublic): { day: string; time: string } {
  const text = activityListTime(item.starts_at, item.timezone);
  const space = text.indexOf(" ");
  if (space < 0) return { day: text, time: "" };
  return { day: text.slice(0, space), time: text.slice(space + 1) };
}

function placeTypeLabels(place: LocationPublic): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const type of place.suitable_activity_types ?? []) {
    const label = activityTypeLabel(type);
    if (seen.has(label)) continue;
    seen.add(label);
    labels.push(label);
    if (labels.length >= 2) break;
  }
  return labels;
}

function placeCountText(place: LocationPublic): string {
  return place.open_activity_count > 0
    ? `${place.open_activity_count} 个活动可加入`
    : "暂无活动，先去踩个点";
}

export interface GuestActivityRowProps {
  item: ActivityPublic;
  index: number;
  last: boolean;
  wide: boolean;
  colors: () => GuestColorPalette;
  onOpen: (id: string) => void;
}

export function GuestActivityRow(props: GuestActivityRowProps) {
  const C = props.colors;
  const item = props.item;
  const wide = props.wide;
  const { day, time } = splitActivityTime(item);
  const meta = `${item.primary_location.name} · ${hostCredit(item.host.nickname)}`;
  const rowStyle: ViewStyle = wide
    ? {
        ...PRESSABLE,
        flexDirection: "row",
        alignItems: "center",
        gap: 18,
        backgroundColor: props.index === 0 ? C().bgSoft : C().card,
        borderWidth: 1,
        borderColor: props.index === 0 ? C().amberBorder : C().line,
        borderRadius: 18,
        paddingVertical: 16,
        paddingHorizontal: 20,
        boxShadow: SHADOW_ACTIVITY_WIDE,
      }
    : {
        ...PRESSABLE,
        flexDirection: "row",
        gap: 14,
        paddingVertical: 14,
        paddingHorizontal: 8,
        marginHorizontal: -8,
        borderBottomWidth: props.last ? 0 : 1,
        borderBottomColor: C().line,
      };
  return (
    <View
      testID={`guest-activity-${item.id}`}
      role="button"
      onPress={() => props.onOpen(item.id)}
      style={rowStyle}
      hoverStyle={
        wide
          ? { backgroundColor: C().card, borderColor: C().amberBorder }
          : { backgroundColor: C().amberSoft, borderRadius: 14 }
      }
      activeStyle={{ opacity: 0.82 }}
      focusVisibleStyle={FOCUS_RING()}
    >
      <View style={{ width: wide ? 84 : 76, flexShrink: 0, paddingTop: wide ? 0 : 2 }}>
        <Text style={{ fontSize: wide ? 16 : 15, fontWeight: 800, color: C().ink }}>{day}</Text>
        <Text
          style={{
            marginTop: 2,
            fontSize: wide ? 13.5 : 13,
            fontWeight: 600,
            color: C().ink2,
          }}
        >
          {time}
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{
            fontSize: wide ? 19 : 17.5,
            fontWeight: 800,
            letterSpacing: wide ? -0.19 : -0.175,
            lineHeight: wide ? 25 : 24,
            color: C().ink,
          }}
        >
          {item.title}
        </Text>
        <Text style={{ marginTop: 4, fontSize: wide ? 13.5 : 13, color: C().muted }}>{meta}</Text>
        <View
          style={{
            marginTop: wide ? 8 : 9,
            alignSelf: "flex-start",
            height: 26,
            paddingHorizontal: 10,
            borderRadius: 999,
            backgroundColor: C().pink,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: 600, color: C().pinkInk }}>
            {spotsLabel(item.going_count, item.capacity, item.spots_left)}
          </Text>
        </View>
      </View>
    </View>
  );
}

export interface GuestPlaceRowProps {
  item: LocationPublic;
  last: boolean;
  wide: boolean;
  colors: () => GuestColorPalette;
  onOpen: (id: string) => void;
}

export function GuestPlaceRow(props: GuestPlaceRowProps) {
  const C = props.colors;
  const item = props.item;
  const wide = props.wide;
  const countText = placeCountText(item);
  const hasOpen = item.open_activity_count > 0;
  const rowStyle: ViewStyle = wide
    ? {
        ...PRESSABLE,
        flexDirection: "row",
        alignItems: "center",
        gap: 16,
        paddingVertical: 14,
        borderBottomWidth: props.last ? 0 : 1,
        borderBottomColor: C().line2,
      }
    : {
        ...PRESSABLE,
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        paddingVertical: 14,
        paddingHorizontal: 8,
        marginHorizontal: -8,
        borderBottomWidth: props.last ? 0 : 1,
        borderBottomColor: C().line,
      };
  return (
    <View
      testID={`guest-place-${item.id}`}
      role="button"
      onPress={() => props.onOpen(item.id)}
      style={rowStyle}
      hoverStyle={
        wide
          ? { backgroundColor: C().card, borderRadius: 12 }
          : { backgroundColor: C().amberSoft, borderRadius: 14 }
      }
      activeStyle={{ opacity: 0.82 }}
      focusVisibleStyle={FOCUS_RING()}
    >
      <View style={{ flexShrink: 0 }}>
        <PlaceCover
          place={item}
          style={
            wide
              ? { width: 108, height: 78, borderWidth: 1, borderColor: C().line }
              : { width: 92, height: 68, borderWidth: 1, borderColor: C().line }
          }
          monogramSize={wide ? 44 : 38}
          decorSize={wide ? 58 : 50}
          radius={12}
          compact={true}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{
            fontSize: wide ? 18 : 17,
            fontWeight: 800,
            lineHeight: wide ? 24 : 23,
            color: C().ink,
          }}
        >
          {item.name}
        </Text>
        <Text
          style={{
            marginTop: 3,
            fontSize: wide ? 13 : 12.5,
            lineHeight: wide ? 19.5 : 18.75,
            color: C().muted,
          }}
        >
          {guestPlaceDescription(item.description)}
        </Text>
        <Text
          style={{
            marginTop: 6,
            fontSize: wide ? 12.5 : 12,
            fontWeight: hasOpen ? 700 : 600,
            color: hasOpen ? C().amberInk : C().muted,
          }}
        >
          {countText}
        </Text>
      </View>
      <View
        style={{
          width: wide ? 32 : 30,
          height: wide ? 32 : 30,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: C().line,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <ArrowRightIcon color={C().ink2} />
      </View>
    </View>
  );
}

export interface GuestResultCardProps {
  place: () => LocationPublic;
  wide: boolean;
  coverHeight: () => number;
  colors: () => GuestColorPalette;
  cityName: () => string;
  drawnK: () => number;
  drawDisabled: () => boolean;
  motionStyle: Motion["style"];
  setAgainRef: (node: ViewRef | null) => void;
  onDraw: () => void;
  onOpenPlace: (id: string) => void;
}

export function GuestResultCard(props: GuestResultCardProps) {
  const C = props.colors;
  const wide = props.wide;
  const place = props.place;
  const coverHeightValue = () => props.coverHeight();
  const parts = () => splitGuestDescription(place().description);
  return (
    <View>
      <View style={[{ marginTop: 14 }, props.motionStyle]}>
        <View style={{ position: "relative" }}>
          <View
            style={{
              position: "absolute",
              top: -14,
              left: 16,
              right: 16,
              height: 28,
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              backgroundColor: C().deckBack1,
              zIndex: 0,
            }}
          />
          <View
            testID="guest-result-card"
            accessibilityLiveRegion="polite"
            style={{
              position: "relative",
              zIndex: 1,
              backgroundColor: C().card,
              borderWidth: 1,
              borderColor: C().line,
              borderRadius: wide ? 22 : 18,
              overflow: "hidden",
              boxShadow: SHADOW_PLACE,
              flexDirection: "column",
              alignItems: "stretch",
            }}
          >
            <View style={{ position: "relative", flexShrink: 0 }}>
              <PlaceCover
                place={place()}
                testID="guest-result-cover"
                style={{ width: "100%", height: coverHeightValue() }}
                monogramSize={Math.round(coverHeightValue() * 0.5)}
                decorSize={Math.round(coverHeightValue() * 0.6)}
                radius={0}
              />
              <View
                style={{
                  position: "absolute",
                  left: 14,
                  top: 14,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 11,
                  paddingVertical: 5,
                  borderRadius: 999,
                  backgroundColor: hexToRgba(C().card, 0.92),
                }}
              >
                <PinDot colors={C()} />
                <Text style={{ fontSize: 12, fontWeight: 700, color: C().ink2 }}>
                  {props.cityName()}
                </Text>
              </View>
            </View>
            <View
              style={{
                paddingTop: wide ? 16 : 14,
                paddingBottom: 16,
                paddingHorizontal: wide ? 20 : 16,
                backgroundColor: C().card,
              }}
            >
              <Text
                testID="guest-result-name"
                role="header"
                accessibilityLevel={2}
                style={{
                  fontSize: wide ? 28 : 24,
                  fontWeight: 800,
                  letterSpacing: wide ? -0.42 : -0.26,
                  lineHeight: wide ? 34 : 30,
                  color: C().ink,
                }}
              >
                {place().name}
              </Text>
              <If when={parts().tagline}>
                {(tagline) => (
                  <Text
                    testID="guest-result-tagline"
                    style={{
                      marginTop: wide ? 3 : 2,
                      fontSize: wide ? 14 : 13.5,
                      fontWeight: 600,
                      lineHeight: wide ? 20 : 19,
                      color: C().ink2,
                    }}
                  >
                    {tagline()}
                  </Text>
                )}
              </If>
              <Text
                testID="guest-result-desc"
                style={{
                  marginTop: parts().tagline !== null ? 5 : 6,
                  fontSize: wide ? 15 : 14,
                  fontWeight: 400,
                  lineHeight: wide ? 23 : 22.5,
                  color: C().ink2,
                  numberOfLines: 2,
                  textOverflow: "ellipsis",
                }}
              >
                {parts().desc}
              </Text>
              <View
                style={{
                  marginTop: 10,
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <View
                  testID="guest-result-count"
                  role="button"
                  hitSlop={8}
                  onPress={() => props.onOpenPlace(place().id)}
                  style={{
                    ...PRESSABLE,
                    height: 26,
                    paddingHorizontal: 10,
                    borderRadius: 999,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor:
                      place().open_activity_count > 0 ? C().amberSoft : "transparent",
                    borderWidth: place().open_activity_count > 0 ? 0 : 1,
                    borderColor: C().line,
                  }}
                  hoverStyle={{ opacity: 0.78 }}
                  activeStyle={{ opacity: 0.65 }}
                  focusVisibleStyle={FOCUS_RING()}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: place().open_activity_count > 0 ? C().amberInk : C().muted,
                    }}
                  >
                    {placeCountText(place())}
                  </Text>
                </View>
                <Each of={placeTypeLabels(place())} key={(entry) => entry}>
                  {(label) => (
                    <View
                      style={{
                        height: 26,
                        paddingHorizontal: 10,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: C().line,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: "transparent",
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: 600, color: C().ink2 }}>
                        {label()}
                      </Text>
                    </View>
                  )}
                </Each>
              </View>
              <View
                style={{
                  marginTop: 12,
                  flexDirection: "row",
                  gap: 10,
                }}
              >
                <View
                  testID="guest-result-view"
                  role="button"
                  onPress={() => props.onOpenPlace(place().id)}
                  style={{
                    ...PRESSABLE,
                    flex: wide ? 1.2 : 1.45,
                    height: 44,
                    paddingHorizontal: 8,
                    borderRadius: 999,
                    backgroundColor: C().amber,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    boxShadow: SHADOW_PRIMARY,
                  }}
                  hoverStyle={HOVER_PRIMARY()}
                  activeStyle={ACTIVE_PRIMARY()}
                  focusVisibleStyle={FOCUS_RING()}
                >
                  <Text
                    style={{
                      fontSize: wide ? 13.5 : 14,
                      fontWeight: 700,
                      color: C().amberText,
                    }}
                  >
                    查看地点
                  </Text>
                  <ArrowRightIcon color={C().amberText} />
                </View>
                <View
                  testID="guest-result-again"
                  ref={(node) => {
                    props.setAgainRef(node);
                  }}
                  role="button"
                  disabled={props.drawDisabled()}
                  accessibilityState={{ disabled: props.drawDisabled() }}
                  onPress={props.onDraw}
                  style={{
                    ...PRESSABLE,
                    flex: 1,
                    height: 44,
                    paddingHorizontal: 8,
                    borderRadius: 999,
                    borderWidth: 1.5,
                    borderColor: C().line,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    backgroundColor: "transparent",
                  }}
                  hoverStyle={{ backgroundColor: C().amberSoft }}
                  activeStyle={{ opacity: 0.72 }}
                  focusVisibleStyle={FOCUS_RING()}
                  disabledStyle={{ opacity: 0.5 }}
                >
                  <ShuffleIcon color={C().ink2} />
                  <Text
                    style={{
                      fontSize: wide ? 13.5 : 14,
                      fontWeight: 700,
                      color: C().ink,
                    }}
                  >
                    再抽一个
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </View>
      </View>
      <Text
        testID="guest-fair"
        style={{
          marginTop: wide ? 12 : 10,
          fontSize: wide ? 12.5 : 12,
          lineHeight: 19,
          color: C().muted,
          textAlign: "center",
        }}
      >
        {props.drawnK() > 0
          ? `每个地方机会均等，不拼热度 · 已避开刚抽过的 ${props.drawnK()} 个`
          : "每个地方机会均等，不拼热度"}
      </Text>
    </View>
  );
}

export interface GuestRetryButtonProps {
  testID: string;
  colors: () => GuestColorPalette;
  onPress: () => void;
}

export function GuestRetryButton(props: GuestRetryButtonProps) {
  const C = props.colors;
  return (
    <View
      testID={props.testID}
      role="button"
      hitSlop={6}
      onPress={props.onPress}
      style={{
        ...PRESSABLE,
        height: 36,
        paddingHorizontal: 16,
        borderRadius: 999,
        borderWidth: 1.5,
        borderColor: C().line,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "transparent",
      }}
      hoverStyle={{ backgroundColor: C().amberSoft }}
      activeStyle={{ opacity: 0.72 }}
      focusVisibleStyle={FOCUS_RING()}
    >
      <Text style={{ fontSize: 13, fontWeight: 700, color: C().ink }}>重试</Text>
    </View>
  );
}
