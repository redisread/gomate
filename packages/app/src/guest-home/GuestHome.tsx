/**
 * G01 / G01W guest home (docs/design/guest-home.md): the unauthenticated
 * `/` and `/discover` landing page. Warm "周末号外" styling, place draw,
 * hot activities / places, and the sign-in / sign-up entry points.
 */

import {
  createMotion,
  effect,
  reduceMotion,
  Scroll,
  signal,
  Text,
  View,
  type ScrollRef,
  type TextStyle,
  type ViewRef,
  type ViewStyle,
} from "nsh";
import type { GuestColorPalette } from "../appearance/appearance";
import type { FestiveDecoration } from "../appearance/appearance-campaigns";
import { SnowCap, SnowDrift } from "../appearance/festive";
import {
  warmActivePrimary as ACTIVE_PRIMARY,
  warmFocusRing as FOCUS_RING,
  warmHoverPrimary as HOVER_PRIMARY,
  WARM_PRESSABLE as PRESSABLE,
  WARM_SHADOW_CARD as SHADOW_CARD,
  WARM_SHADOW_PRIMARY as SHADOW_PRIMARY,
} from "../appearance/warm-ui";
import type { ActivityPublic, LocationPublic } from "../core/types";
import { GuestActivityRow, GuestPlaceRow, GuestRetryButton } from "./GuestCards";
import { GuestFooter, GuestJoinBanner, GuestTopbar } from "./GuestChrome";
import { GuestDrawPanel } from "./GuestDrawPanel";
import {
  GUEST_COLORS,
  hexToRgba,
  hotActivities as pickHotActivities,
  hotPlaces as pickHotPlaces,
} from "./guest-home";
import { ShuffleIcon } from "./guest-icons";

export interface GuestHomeProps {
  narrow: () => boolean;
  width: () => number;
  cityName: () => string;
  places: () => LocationPublic[];
  placesLoading: () => boolean;
  placesError: () => string | null;
  activities: () => ActivityPublic[];
  activitiesLoading: () => boolean;
  activitiesError: () => string | null;
  drawn: () => LocationPublic | null;
  drawnK: () => number;
  drawTick: () => number;
  expandedActivities: () => boolean;
  expandedPlaces: () => boolean;
  onOpenCity: () => void;
  onLogin: () => void;
  onRegister: () => void;
  onAbout: () => void;
  onRetryPlaces: () => void;
  onRetryActivities: () => void;
  onDraw: () => void;
  onToggleActivities: () => void;
  onTogglePlaces: () => void;
  onOpenPlace: (id: string) => void;
  onOpenActivity: (id: string) => void;
  /** Theme-derived palette (defaults to the warm GUEST_COLORS). */
  colors?: () => GuestColorPalette;
  /** Active festive decorations; empty or absent means none. */
  decorations?: () => readonly FestiveDecoration[];
  /** Whether a festive campaign is active (shows the bottom toggle). */
  festiveCampaign?: () => boolean;
  /** Whether festive decorations are currently enabled. */
  festiveOn?: () => boolean;
  onToggleFestive?: () => void;
}

export function GuestHome(props: GuestHomeProps) {
  const C = (): GuestColorPalette => props.colors?.() ?? GUEST_COLORS;
  const decorations = (): readonly FestiveDecoration[] => props.decorations?.() ?? [];
  const hasDecoration = (decoration: FestiveDecoration): boolean =>
    decorations().includes(decoration);
  const resultMotion = createMotion();
  const wantFocus = signal(false);
  let scrollRef: ScrollRef | null = null;
  let hotRef: ViewRef | null = null;
  let againRef: ViewRef | null = null;

  effect(() => {
    const tick = props.drawTick();
    if (tick <= 0 || props.drawn() === null) return;
    const shouldFocus = wantFocus();
    queueMicrotask(() => {
      if (!reduceMotion()) {
        void resultMotion.play({
          duration: 180,
          keyframes: [
            { opacity: 0, translateY: 10, easing: "easeOut" },
            { opacity: 1, translateY: 0 },
          ],
        });
      }
      if (shouldFocus) {
        wantFocus.set(false);
        againRef?.focus();
      }
    });
  });

  function scrollToHot(): void {
    hotRef?.reveal({ vertical: "start", animated: !reduceMotion() });
  }

  function scrollToTop(): void {
    scrollRef?.scrollTo({ y: 0, animated: !reduceMotion() });
  }

  function drawDisabled(): boolean {
    return props.placesLoading() || props.places().length === 0;
  }

  function drawWithFocus(): void {
    wantFocus.set(true);
    props.onDraw();
  }

  function isActivitiesExpanded(): boolean {
    return props.expandedActivities() && props.activities().length > 3;
  }

  function isPlacesExpanded(): boolean {
    return props.expandedPlaces() && props.places().length > 3;
  }

  // ---- Layout helpers ---------------------------------------------------

  function narrowContainerStyle(): ViewStyle {
    const width = props.width();
    return {
      width: "100%",
      alignSelf: "center",
      paddingHorizontal: 20,
      maxWidth: width >= 600 && width < 900 ? 560 : undefined,
    };
  }

  function wideContainerStyle(): ViewStyle {
    return {
      width: "100%",
      maxWidth: 1180,
      alignSelf: "center",
      paddingHorizontal: 24,
    };
  }

  // Wide hero columns: the copy column keeps up to 560px and yields width
  // first, so the draw panel never drops below 372px (a 330px deck plus the
  // panel's 20px padding and 1px border on each side) across the whole ≥900px
  // range instead of overflowing between 900px and ~1040px.
  function wideHeroLayout(): { left: number; gap: number; right: number } {
    const inner = Math.min(props.width(), 1180) - 48;
    const gap = 56;
    const left = Math.max(360, Math.min(560, inner - gap - 372));
    return { left, gap, right: inner - gap - left };
  }

  function drawPanelInnerWidth(): number {
    return wideHeroLayout().right - 42;
  }

  function deckCardWidth(): number {
    if (!props.narrow()) {
      // Leave room beside the deck for the two rotated back cards inside the
      // panel padding when the panel is at its 372px minimum.
      return Math.min(330, Math.max(216, drawPanelInnerWidth() - 48));
    }
    return Math.min(262, Math.max(216, props.width() - 76));
  }

  function resultCardWidth(wide: boolean): number {
    if (wide) return drawPanelInnerWidth();
    const width = props.width();
    const container = width >= 600 && width < 900 ? Math.min(width, 560) : width;
    return container - 40 - 34;
  }

  function resultCoverHeight(wide: boolean): number {
    return Math.round((resultCardWidth(wide) * 9) / 16);
  }

  // ---- Hero -------------------------------------------------------------

  function heroTitleStyle(): TextStyle {
    const wide = !props.narrow();
    if (!wide) {
      return {
        marginTop: 14,
        fontSize: 38,
        lineHeight: 44,
        fontWeight: 800,
        letterSpacing: -0.76,
        color: C().ink,
      };
    }
    // Both H1 lines are seven CJK glyphs: shrink the type with the copy column
    // so neither line breaks at the narrow end of the wide layout (900–960px).
    const { left } = wideHeroLayout();
    const fontSize = Math.min(62, Math.floor((left - 8) / 7));
    const scale = fontSize / 62;
    return {
      marginTop: 18,
      fontSize,
      lineHeight: Math.round(69 * scale),
      fontWeight: 800,
      letterSpacing: Math.round(-1.55 * scale * 100) / 100,
      color: C().ink,
    };
  }

  function heroCopy() {
    const wide = !props.narrow();
    return (
      <View style={{ paddingTop: wide ? 0 : 24 }}>
        <View
          style={{
            position: "relative",
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            alignSelf: "flex-start",
            height: 32,
            paddingHorizontal: 14,
            borderRadius: 999,
            backgroundColor: C().amberSoft,
          }}
        >
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: C().amberDeep,
              boxShadow: `0 0 0 4px ${hexToRgba(C().amber, 0.25)}`,
            }}
          />
          <Text style={{ fontSize: 13, fontWeight: 700, color: C().amberInk }}>
            {`周末号外 · ${props.cityName()}`}
          </Text>
          <If when={hasDecoration("snow")}>
            <SnowCap
              testID="festive-snow-cap-hero"
              thickness={5}
              mounds={2}
              style={{ left: 4, right: 4, top: -5 }}
            />
          </If>
        </View>
        <Text
          testID="guest-hero-title"
          role="header"
          accessibilityLevel={1}
          style={heroTitleStyle()}
        >
          {"还没想好去哪？\n"}
          <Text style={{ color: C().amberDeep }}>先挑个地方看看。</Text>
        </Text>
        <Text
          style={{
            marginTop: wide ? 18 : 12,
            fontSize: wide ? 17.5 : 15,
            lineHeight: wide ? 31.5 : 25.5,
            color: C().ink2,
            maxWidth: wide ? 500 : undefined,
          }}
        >
          把周末交给一点偶然：挑一个地点，看看那里正在发生的活动，再决定要不要一起去。
        </Text>
        <If when={props.drawn() !== null}>
          <View
            style={{
              marginTop: wide ? 26 : 20,
              flexDirection: "row",
              alignItems: "center",
              flexWrap: "wrap",
              gap: wide ? 18 : 14,
            }}
          >
            <View
              testID="guest-hero-draw"
              role="button"
              disabled={drawDisabled()}
              accessibilityState={{ disabled: drawDisabled() }}
              onPress={props.onDraw}
              style={{
                ...PRESSABLE,
                height: 52,
                paddingHorizontal: 26,
                borderRadius: 999,
                backgroundColor: C().amber,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                boxShadow: SHADOW_PRIMARY,
              }}
              hoverStyle={HOVER_PRIMARY()}
              activeStyle={ACTIVE_PRIMARY()}
              focusVisibleStyle={FOCUS_RING()}
              disabledStyle={{ opacity: 0.55, boxShadow: "none" }}
            >
              <ShuffleIcon color={C().amberText} />
              <Text style={{ fontSize: 16, fontWeight: 700, color: C().amberText }}>
                帮我选个地方
              </Text>
            </View>
            <View
              testID="guest-hero-hot-link"
              role="button"
              onPress={scrollToHot}
              style={{
                ...PRESSABLE,
                minHeight: 44,
                paddingHorizontal: 6,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 999,
              }}
              hoverStyle={{ backgroundColor: C().amberSoft }}
              activeStyle={{ opacity: 0.7 }}
              focusVisibleStyle={FOCUS_RING()}
            >
              <Text
                style={{
                  fontSize: wide ? 15 : 13.5,
                  fontWeight: 700,
                  color: C().amberInk,
                }}
              >
                先看看大家在去哪 ↓
              </Text>
            </View>
          </View>
        </If>
      </View>
    );
  }

  // ---- Draw panel -------------------------------------------------------

  function drawPanel(narrow: boolean) {
    const wide = !narrow;
    return (
      <GuestDrawPanel
        narrow={narrow}
        colors={C}
        hasDecoration={hasDecoration}
        cityName={props.cityName}
        places={props.places}
        placesLoading={props.placesLoading}
        placesError={props.placesError}
        drawn={props.drawn}
        drawnK={props.drawnK}
        deckWidth={deckCardWidth}
        resultCoverHeight={() => resultCoverHeight(wide)}
        motionStyle={resultMotion.style}
        setAgainRef={(node) => {
          againRef = node;
        }}
        drawDisabled={drawDisabled}
        onDraw={props.onDraw}
        onDrawWithFocus={drawWithFocus}
        onRetryPlaces={props.onRetryPlaces}
        onOpenPlace={props.onOpenPlace}
      />
    );
  }

  // ---- Hot activities ---------------------------------------------------

  function activitiesForDisplay(): ActivityPublic[] {
    const all = props.activities();
    return isActivitiesExpanded() ? all : pickHotActivities(all, 3);
  }

  function hotActivitiesSection() {
    const wide = !props.narrow();
    return (
      <View
        testID="guest-hot-activities"
        ref={(node) => {
          hotRef = node;
        }}
        style={{
          marginTop: props.narrow() ? 30 : 0,
          flex: 1,
          minWidth: 0,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <Text
            testID="guest-activities-title"
            role="header"
            accessibilityLevel={2}
            style={{
              fontSize: wide ? 26 : 24,
              fontWeight: 800,
              letterSpacing: wide ? -0.26 : -0.24,
              color: C().ink,
            }}
          >
            {isActivitiesExpanded() ? "全部活动" : "热门活动"}
          </Text>
          <If when={props.activities().length > 3}>
            <View
              testID="guest-activities-toggle"
              role="button"
              hitSlop={8}
              onPress={props.onToggleActivities}
              style={{
                ...PRESSABLE,
                minHeight: 44,
                paddingHorizontal: 4,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 999,
              }}
              hoverStyle={{ opacity: 0.7 }}
              activeStyle={{ opacity: 0.55 }}
              focusVisibleStyle={FOCUS_RING()}
            >
              <Text
                style={{
                  fontSize: wide ? 14 : 13.5,
                  fontWeight: 700,
                  color: C().amberInk,
                }}
              >
                {isActivitiesExpanded() ? "收起" : "全部活动 →"}
              </Text>
            </View>
          </If>
        </View>
        <If when={!isActivitiesExpanded()}>
          <Text
            style={{
              marginTop: 6,
              fontSize: wide ? 14 : 13.5,
              color: C().muted,
            }}
          >
            这几天大家报名最多的几场，都还空着位
          </Text>
        </If>

        <If when={props.activitiesLoading()}>
          <Text
            testID="guest-activities-loading"
            style={{ marginTop: 14, fontSize: 13.5, color: C().muted }}
          >
            加载中…
          </Text>
        </If>

        <If when={!props.activitiesLoading() && props.activitiesError() !== null}>
          <View style={{ marginTop: 14, alignItems: "flex-start", gap: 12 }}>
            <Text testID="guest-activities-error" style={{ fontSize: 14, color: C().pinkInk }}>
              {props.activitiesError() ?? ""}
            </Text>
            <GuestRetryButton
              testID="guest-activities-retry"
              colors={C}
              onPress={props.onRetryActivities}
            />
          </View>
        </If>

        <If
          when={
            !props.activitiesLoading() &&
            props.activitiesError() === null &&
            props.activities().length === 0
          }
        >
          <Text
            testID="guest-activities-empty"
            style={{
              marginTop: 14,
              fontSize: 14,
              lineHeight: 23.8,
              color: C().muted,
            }}
          >
            这几天暂时还没人攒局。先逛逛地点找找灵感，或者登录后你来当第一个发起人？
          </Text>
        </If>

        <If
          when={
            !props.activitiesLoading() &&
            props.activitiesError() === null &&
            props.activities().length > 0
          }
        >
          <View
            role="list"
            style={
              wide
                ? { marginTop: 16, gap: 12 }
                : { marginTop: 14, borderTopWidth: 1, borderTopColor: C().line }
            }
          >
            <Each of={activitiesForDisplay()} key={(entry) => entry.id}>
              {(entry, index) => {
                const item = entry();
                const list = activitiesForDisplay();
                return (
                  <GuestActivityRow
                    item={item}
                    index={index()}
                    last={index() === list.length - 1}
                    wide={wide}
                    colors={C}
                    onOpen={props.onOpenActivity}
                  />
                );
              }}
            </Each>
          </View>
        </If>
      </View>
    );
  }

  // ---- Hot places -------------------------------------------------------

  function placesForDisplay(): LocationPublic[] {
    const all = props.places();
    return isPlacesExpanded() ? all : pickHotPlaces(all, 3);
  }

  function hotPlacesSection() {
    const wide = !props.narrow();
    return (
      <View
        testID="guest-hot-places"
        style={{
          marginTop: props.narrow() ? 30 : 0,
          flex: 1,
          minWidth: 0,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <Text
            testID="guest-places-title"
            role="header"
            accessibilityLevel={2}
            style={{
              fontSize: wide ? 26 : 24,
              fontWeight: 800,
              letterSpacing: wide ? -0.26 : -0.24,
              color: C().ink,
            }}
          >
            {isPlacesExpanded() ? "全部地点" : "热门地点"}
          </Text>
          <If when={props.places().length > 3}>
            <View
              testID="guest-places-toggle"
              role="button"
              hitSlop={8}
              onPress={props.onTogglePlaces}
              style={{
                ...PRESSABLE,
                minHeight: 44,
                paddingHorizontal: 4,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 999,
              }}
              hoverStyle={{ opacity: 0.7 }}
              activeStyle={{ opacity: 0.55 }}
              focusVisibleStyle={FOCUS_RING()}
            >
              <Text
                style={{
                  fontSize: wide ? 14 : 13.5,
                  fontWeight: 700,
                  color: C().amberInk,
                }}
              >
                {isPlacesExpanded() ? "收起" : "全部地点 →"}
              </Text>
            </View>
          </If>
        </View>
        <If when={!isPlacesExpanded()}>
          <Text
            style={{
              marginTop: 6,
              fontSize: wide ? 14 : 13.5,
              color: C().muted,
            }}
          >
            最近最热闹、活动最多的好去处
          </Text>
        </If>

        <If when={props.placesLoading() && props.places().length === 0}>
          <Text
            testID="guest-places-list-loading"
            style={{ marginTop: 14, fontSize: 13.5, color: C().muted }}
          >
            加载中…
          </Text>
        </If>

        <If when={props.placesError() !== null}>
          <View style={{ marginTop: 14, alignItems: "flex-start", gap: 12 }}>
            <Text testID="guest-hot-places-error" style={{ fontSize: 14, color: C().pinkInk }}>
              {props.placesError() ?? ""}
            </Text>
            <GuestRetryButton
              testID="guest-hot-places-retry"
              colors={C}
              onPress={props.onRetryPlaces}
            />
          </View>
        </If>

        <If
          when={
            !props.placesLoading() && props.placesError() === null && props.places().length === 0
          }
        >
          <Text
            testID="guest-hot-places-empty"
            style={{ marginTop: 14, fontSize: 14, color: C().muted }}
          >
            这里还在等第一个宝藏地点
          </Text>
        </If>

        <If
          when={
            !(props.placesLoading() && props.places().length === 0) &&
            props.placesError() === null &&
            props.places().length > 0
          }
        >
          <View
            role="list"
            style={
              wide
                ? {
                    position: "relative",
                    marginTop: 16,
                    backgroundColor: C().card,
                    borderWidth: 1,
                    borderColor: C().line,
                    borderRadius: 18,
                    paddingHorizontal: 20,
                    paddingVertical: 4,
                    boxShadow: SHADOW_CARD,
                  }
                : {
                    position: "relative",
                    marginTop: 14,
                    borderTopWidth: 1,
                    borderTopColor: C().line,
                  }
            }
          >
            <If when={hasDecoration("snow")}>
              <SnowCap testID="festive-snow-cap-places" thickness={9} mounds={3} />
            </If>
            <Each of={placesForDisplay()} key={(entry) => entry.id}>
              {(entry, index) => {
                const item = entry();
                const list = placesForDisplay();
                return (
                  <GuestPlaceRow
                    item={item}
                    last={index() === list.length - 1}
                    wide={wide}
                    colors={C}
                    onOpen={props.onOpenPlace}
                  />
                );
              }}
            </Each>
          </View>
        </If>
      </View>
    );
  }

  // ---- Page -------------------------------------------------------------

  function guestLayout(narrow: boolean) {
    const wide = !narrow;
    return (
      <View testID={narrow ? "guest-home-narrow" : "guest-home-wide"} style={{ flex: 1 }}>
        <GuestTopbar
          narrow={narrow}
          colors={C}
          hasDecoration={hasDecoration}
          cityName={props.cityName}
          onOpenCity={props.onOpenCity}
          onLogin={props.onLogin}
          onRegister={props.onRegister}
          narrowContainerStyle={narrowContainerStyle}
          wideContainerStyle={wideContainerStyle}
        />
        <Scroll
          testID="guest-scroll"
          ref={(node) => {
            scrollRef = node;
          }}
          style={{ flex: 1 }}
        >
          <View style={narrow ? narrowContainerStyle() : wideContainerStyle()}>
            <If when={narrow}>
              {heroCopy()}
              {drawPanel(narrow)}
              {hotActivitiesSection()}
              {hotPlacesSection()}
            </If>
            <If when={wide}>
              <View
                style={{
                  paddingTop: 46,
                  paddingBottom: 40,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: wideHeroLayout().gap,
                }}
              >
                <View style={{ width: wideHeroLayout().left, flexShrink: 0 }}>{heroCopy()}</View>
                <View style={{ flex: 1, minWidth: 0 }}>{drawPanel(narrow)}</View>
              </View>
              <View
                style={{ marginTop: 12, flexDirection: "row", alignItems: "flex-start", gap: 48 }}
              >
                <View style={{ flex: 1.08, minWidth: 0 }}>{hotActivitiesSection()}</View>
                <View style={{ flex: 0.92, minWidth: 0 }}>{hotPlacesSection()}</View>
              </View>
            </If>
            <GuestJoinBanner
              narrow={narrow}
              colors={C}
              hasDecoration={hasDecoration}
              onLogin={props.onLogin}
              onRegister={props.onRegister}
            />
            <GuestFooter
              narrow={narrow}
              colors={C}
              onAbout={props.onAbout}
              onScrollToTop={scrollToTop}
              festiveCampaign={props.festiveCampaign}
              festiveOn={props.festiveOn}
              onToggleFestive={props.onToggleFestive}
            />
          </View>
        </Scroll>
      </View>
    );
  }

  return (
    <View testID="guest-home" style={{ position: "relative", flex: 1, backgroundColor: C().bg }}>
      <If when={props.narrow()}>{guestLayout(true)}</If>
      <If when={!props.narrow()}>{guestLayout(false)}</If>
      <If when={hasDecoration("snow")}>
        <SnowDrift testID="festive-snow-drift-guest" height={26} />
      </If>
    </View>
  );
}
