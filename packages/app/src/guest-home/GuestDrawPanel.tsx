/**
 * Guest home draw panel: the empty deck, the drawn place result, place
 * loading/error/empty states and the loading and empty states around them.
 */

import { Text, View, type Motion, type ViewRef, type ViewStyle } from "nsh";
import type { GuestColorPalette } from "../appearance/appearance";
import {
  warmActivePrimary as ACTIVE_PRIMARY,
  warmFocusRing as FOCUS_RING,
  warmHoverPrimary as HOVER_PRIMARY,
  WARM_PRESSABLE as PRESSABLE,
  WARM_SHADOW_CARD as SHADOW_CARD,
  WARM_SHADOW_PRIMARY as SHADOW_PRIMARY,
} from "../appearance/warm-ui";
import type { LocationPublic } from "../core/types";
import { GuestResultCard, GuestRetryButton } from "./GuestCards";
import { CompassIllustration, ShuffleIcon } from "./guest-icons";

export interface GuestDrawPanelProps {
  narrow: boolean;
  colors: () => GuestColorPalette;
  cityName: () => string;
  places: () => LocationPublic[];
  placesLoading: () => boolean;
  placesError: () => string | null;
  drawn: () => LocationPublic | null;
  drawnK: () => number;
  deckWidth: () => number;
  resultCoverHeight: () => number;
  motionStyle: Motion["style"];
  setAgainRef: (node: ViewRef | null) => void;
  drawDisabled: () => boolean;
  onDraw: () => void;
  onDrawWithFocus: () => void;
  onRetryPlaces: () => void;
  onOpenPlace: (id: string) => void;
}

export function GuestDrawPanel(props: GuestDrawPanelProps) {
  const C = props.colors;
  const wide = !props.narrow;

  function backCardStyle(
    width: number,
    color: string,
    transform: string,
    opacity: number,
  ): ViewStyle {
    return {
      position: "absolute",
      top: 8,
      left: "50%",
      marginLeft: -width / 2,
      width,
      height: 252,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: C().line,
      backgroundColor: color,
      opacity,
      transform,
    };
  }

  function emptyDeck() {
    const width = props.deckWidth();
    return (
      <View style={{ position: "relative", paddingTop: 8, paddingBottom: 12 }}>
        <View
          style={backCardStyle(
            width,
            C().deckBack1,
            "rotate(-7deg) translate(-22px, 8px) scale(0.94)",
            0.92,
          )}
        />
        <View
          style={[
            backCardStyle(
              width,
              C().deckBack2,
              "rotate(6deg) translate(22px, 6px) scale(0.94)",
              0.86,
            ),
            { zIndex: 1 },
          ]}
        />
        <View
          testID="guest-deck"
          style={{
            position: "relative",
            width,
            minHeight: 252,
            alignSelf: "center",
            zIndex: 2,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: C().line,
            backgroundColor: C().card,
            boxShadow: SHADOW_CARD,
            paddingTop: 18,
            paddingBottom: 18,
            paddingHorizontal: props.narrow ? 20 : 24,
            alignItems: "center",
          }}
        >
          <CompassIllustration colors={C()} />
          <Text
            style={{
              marginTop: 10,
              fontSize: props.narrow ? 21 : 22,
              fontWeight: 800,
              letterSpacing: -0.21,
              color: C().ink,
              textAlign: "center",
            }}
          >
            会遇见怎样的风景？
          </Text>
          <If when={!props.placesLoading() && props.places().length > 0}>
            <Text
              style={{
                marginTop: 8,
                maxWidth: 216,
                alignSelf: "center",
                fontSize: 13,
                lineHeight: 21.5,
                color: C().muted,
                textAlign: "center",
              }}
            >
              {`从${props.cityName()}的 ${props.places().length} 个好去处里随机抽一签，不看热度，全凭缘分。`}
            </Text>
          </If>
          <View
            testID="guest-draw-button"
            role="button"
            disabled={props.drawDisabled()}
            accessibilityState={{ disabled: props.drawDisabled() }}
            onPress={props.onDrawWithFocus}
            style={{
              ...PRESSABLE,
              marginTop: 14,
              width: "100%",
              height: 52,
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
            <ShuffleIcon color={props.placesLoading() ? C().ink2 : C().amberText} />
            <Text style={{ fontSize: 16, fontWeight: 700, color: C().amberText }}>
              {props.placesLoading() ? "正在加载地点…" : "帮我选个地方"}
            </Text>
          </View>
        </View>
      </View>
    );
  }

  function resultCard() {
    return (
      <If when={props.drawn()}>
        {(place: () => LocationPublic) => (
          <GuestResultCard
            place={place}
            wide={wide}
            coverHeight={props.resultCoverHeight}
            colors={props.colors}
            cityName={props.cityName}
            drawnK={props.drawnK}
            drawDisabled={props.drawDisabled}
            motionStyle={props.motionStyle}
            setAgainRef={props.setAgainRef}
            onDraw={props.onDraw}
            onOpenPlace={props.onOpenPlace}
          />
        )}
      </If>
    );
  }

  return (
    <View
      testID="guest-draw"
      style={{
        position: "relative",
        marginTop: wide ? 0 : 20,
        backgroundColor: C().bgSoft,
        borderWidth: 1,
        borderColor: C().line,
        borderRadius: wide ? 26 : 22,
        padding: wide ? 20 : 16,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          marginBottom: wide ? 14 : 12,
          paddingHorizontal: wide ? 4 : 0,
        }}
      >
        <Text
          testID="guest-draw-title"
          role="header"
          accessibilityLevel={2}
          style={{
            fontSize: wide ? 18 : 17,
            fontWeight: 800,
            letterSpacing: -0.18,
            color: C().ink,
          }}
        >
          下一站，交给一点偶然
        </Text>
        <If when={!props.placesLoading() && props.placesError() === null}>
          <Text
            testID="guest-draw-count"
            style={{ fontSize: wide ? 12.5 : 12, color: C().muted, flexShrink: 0 }}
          >
            {`${props.cityName()} · ${props.places().length} 个地点`}
          </Text>
        </If>
      </View>

      <If when={props.placesError() !== null}>
        <View style={{ alignItems: "flex-start", gap: 12, paddingVertical: 8 }}>
          <Text testID="guest-places-error" style={{ fontSize: 14, color: C().pinkInk }}>
            {props.placesError() ?? ""}
          </Text>
          <GuestRetryButton
            testID="guest-places-retry"
            colors={props.colors}
            onPress={props.onRetryPlaces}
          />
        </View>
      </If>

      <If when={props.placesError() === null}>
        <If when={props.drawn() !== null}>{resultCard()}</If>
        <If when={props.drawn() === null}>
          <If when={props.placesLoading() || props.places().length > 0}>
            {emptyDeck()}
            <Text
              style={{
                marginTop: wide ? 12 : 14,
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
          </If>
          <If when={!props.placesLoading() && props.places().length === 0}>
            <Text
              testID="guest-places-empty"
              style={{
                paddingVertical: 20,
                fontSize: 14,
                lineHeight: 1.7,
                color: C().muted,
                textAlign: "center",
              }}
            >
              {`${props.cityName()}的新地点还在踩点整理中，过几天再来看看吧。`}
            </Text>
          </If>
        </If>
      </If>
    </View>
  );
}
