/**
 * Shared warm "周末号外" UI pieces (docs/design/warm-theme.md §3.4, §4.8):
 * the brand mark, the deterministic gradient place cover, and the shadow /
 * focus / press style constants shared by the guest home and the signed-in
 * app. Extracted from GuestHome so both surfaces render identically.
 */

import { Text, token, View, type ViewStyle } from "nsh";
import { Avatar, type AvatarStatus } from "nsh/base";
import { apiOrigin } from "../app/api";
import { avatarSrc } from "../profile/avatar";
import { SantaHat, SnowCap } from "./festive";
import { coverInitial, coverPalette, placeCoverSrc } from "../guest-home/guest-home";

export const WARM_SHADOW_PRIMARY = "0 8px 18px -8px rgba(15,35,55,0.35)";
export const WARM_SHADOW_CARD = "0 16px 26px -20px rgba(15,35,55,0.32)";
export const WARM_SHADOW_PLACE = "0 18px 30px -22px rgba(15,35,55,0.30)";
export const WARM_SHADOW_ACTIVITY_WIDE = "0 12px 22px -20px rgba(15,35,55,0.32)";

/**
 * Focus ring in the active theme (`amber-ink` keeps ≥3:1 on paper, card and
 * soft fills in every palette and both schemes). Built at render time so the
 * token follows theme/scheme switches.
 */
export function warmFocusRing(): ViewStyle {
  return {
    outlineWidth: 2,
    outlineColor: token("amber-ink"),
    outlineStyle: "solid",
    outlineOffset: 2,
  };
}

export const WARM_PRESSABLE: ViewStyle = {
  cursor: "pointer",
  transitionProperty: "all",
  transitionDuration: 140,
  transitionTimingFunction: "ease-out",
};

/** Primary-button hover/active tints derived from the active `primary` token. */
export function warmHoverPrimary(): ViewStyle {
  return { backgroundColor: token("primary"), opacity: 0.92 };
}

export function warmActivePrimary(): ViewStyle {
  return { backgroundColor: token("primary"), opacity: 0.85 * 0.9 };
}

/** A rounded line segment between two points in an icon's coordinate box. */
export function IconBar(props: {
  color: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness?: number;
}) {
  const { color, x1, y1, x2, y2 } = props;
  const thickness = props.thickness ?? 1.8;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.sqrt(dx * dx + dy * dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return (
    <View
      style={{
        position: "absolute",
        width: length,
        height: thickness,
        borderRadius: thickness / 2,
        backgroundColor: color,
        left: (x1 + x2) / 2 - length / 2,
        top: (y1 + y2) / 2 - thickness / 2,
        transform: `rotate(${angle}deg)`,
      }}
    />
  );
}

function BrandBuddy(props: {
  left: number;
  top: number;
  width: number;
  height: number;
  color: string;
  eyeColor: string;
  tilt: number;
}) {
  const eyeWidth = Math.max(1.4, props.width * 0.14);
  const eyeHeight = Math.max(1.8, props.height * 0.18);
  const eyeTop = props.height * 0.38;
  const eyeGap = props.width * 0.26;
  return (
    <View
      style={{
        position: "absolute",
        left: props.left,
        top: props.top,
        width: props.width,
        height: props.height,
        borderRadius: props.width / 2,
        backgroundColor: props.color,
        transform: `rotate(${props.tilt}deg)`,
      }}
    >
      <View
        style={{
          position: "absolute",
          left: props.width * 0.27,
          top: eyeTop,
          width: eyeWidth,
          height: eyeHeight,
          borderRadius: eyeWidth,
          backgroundColor: props.eyeColor,
        }}
      />
      <View
        style={{
          position: "absolute",
          left: props.width * 0.27 + eyeGap,
          top: eyeTop,
          width: eyeWidth,
          height: eyeHeight,
          borderRadius: eyeWidth,
          backgroundColor: props.eyeColor,
        }}
      />
      <View
        style={{
          position: "absolute",
          left: props.width * 0.36,
          top: props.height * 0.64,
          width: props.width * 0.3,
          height: Math.max(1.2, props.height * 0.12),
          borderRadius: props.height,
          backgroundColor: props.eyeColor,
          transform: "rotate(8deg)",
        }}
      />
    </View>
  );
}

export function BrandMark(props: { size: number; hat?: boolean; testID?: string }) {
  const scale = Math.min(1.9, Math.max(0.8, props.size / 34));
  const hatSize = Math.max(20, props.size * 0.72);
  return (
    <View
      testID={props.testID}
      style={{
        width: props.size,
        height: props.size,
        flexShrink: 0,
        borderRadius: props.size / 2,
        backgroundColor: token("primary"),
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View style={{ width: 20, height: 18, position: "relative", transform: `scale(${scale})` }}>
        <BrandBuddy
          left={1.5}
          top={3}
          width={11}
          height={14}
          color={token("amber-deep")}
          eyeColor={token("amber-ink")}
          tilt={3}
        />
        <BrandBuddy
          left={9}
          top={5.5}
          width={10}
          height={12.5}
          color={token("green")}
          eyeColor={token("primary-foreground")}
          tilt={-4}
        />
        <View
          style={{
            position: "absolute",
            left: 8.6,
            top: 0.2,
            width: 3.2,
            height: 3.2,
            borderRadius: 0.8,
            backgroundColor: token("secondary"),
            transform: "rotate(45deg)",
          }}
        />
      </View>
      <If when={props.hat === true}>
        <SantaHat
          testID="festive-hat-logo"
          size={hatSize}
          style={{ top: -hatSize * 0.46, right: -hatSize * 0.34 }}
        />
        <SnowCap
          testID="festive-snow-cap-brand"
          width={props.size * 0.72}
          thickness={Math.max(4, props.size * 0.16)}
          mounds={2}
          style={{ left: props.size * 0.14, top: -props.size * 0.16 }}
        />
      </If>
    </View>
  );
}

export interface UserAvatarProps {
  /** User id; seeds the default Doodles avatar when there is no `avatarUrl`. */
  userId?: string | null;
  /** `avatar_url` from the API; takes precedence over the generated default. */
  avatarUrl?: string | null;
  /** Person's display name (screen readers). */
  name: string;
  /** Initial shown while loading, on image failure, or without a user id. */
  initial: string;
  /** Tailwind size classes kept from the initial circle this replaces. */
  sizeClass: string;
  /** Tailwind text classes of the fallback initial. */
  textClass: string;
  /** `self` uses the primary tone (my account); `other` the muted tone. */
  tone?: "self" | "other";
  /** Reports the image loading state; tests use it to observe load/failure. */
  onStatusChange?: (event: { status: AvatarStatus }) => void;
  testID?: string;
  /** Renders a festive Santa hat tilted on the avatar (campaign decorations). */
  hat?: boolean;
  /** Point size of the avatar circle, used to scale the hat when `hat` is on. */
  hatSize?: number;
}

/**
 * User avatar: `avatar_url` or the API-generated Doodles SVG keyed by user id;
 * falls back to the warm initial circle when there is no user id or the image
 * fails to load.
 */
export function UserAvatar(props: UserAvatarProps) {
  const self = props.tone === "self";
  const hatSize = props.hatSize ?? 22;
  const avatar = (
    <Avatar
      testID={props.testID}
      // Inline (not a local `const`): NSH evaluates JSX props lazily, so the
      // avatar updates when `avatarUrl` changes (e.g. after saving a profile).
      src={avatarSrc(apiOrigin(), props.userId, props.avatarUrl)}
      name={props.name}
      class={`${props.sizeClass} shrink-0 rounded-full`}
      imageClass="rounded-full"
      fallbackClass={`items-center justify-center rounded-full ${self ? "bg-primary" : "bg-muted"}`}
      fallback={<Text class={props.textClass}>{props.initial}</Text>}
      onStatusChange={props.onStatusChange}
    />
  );
  return (
    <View style={{ position: "relative", flexShrink: 0 }}>
      {avatar}
      <If when={props.hat === true}>
        <SantaHat
          testID="festive-hat-avatar"
          size={hatSize}
          style={{ top: -hatSize * 0.4, right: -hatSize * 0.28 }}
        />
      </If>
    </View>
  );
}

export interface PlaceCoverPlace {
  id: string;
  name: string;
  images?: readonly string[] | null;
}

export interface PlaceCoverProps {
  place: PlaceCoverPlace | (() => PlaceCoverPlace);
  style?: ViewStyle;
  monogramSize: number;
  decorSize: number;
  radius: number;
  compact?: boolean;
  testID?: string;
  /** Reports the cover image loading state; tests use it to observe load/failure. */
  onStatusChange?: (event: { status: AvatarStatus }) => void;
}

/**
 * Deterministic gradient cover with a monogram initial (same as guest home).
 * When the place has an image (`images[0]`), the real cover is drawn over the
 * placeholder through `<Avatar>`; the placeholder stays visible while the
 * image loads and when it fails, and is the whole cover when there is none.
 */
export function PlaceCover(props: PlaceCoverProps) {
  const place = (): PlaceCoverPlace =>
    typeof props.place === "function" ? props.place() : props.place;
  const palette = () => coverPalette(place().id);
  const d = () => props.decorSize;
  const src = () => placeCoverSrc(place().images);
  return (
    <View
      testID={props.testID}
      style={[
        {
          position: "relative",
          overflow: "hidden",
          backgroundColor: palette().from,
          backgroundImage: `linear-gradient(135deg, ${palette().from}, ${palette().to})`,
          borderRadius: props.radius,
        },
        props.style,
      ]}
    >
      <View
        style={{
          position: "absolute",
          width: d(),
          height: d(),
          borderRadius: d() / 2,
          backgroundColor: palette().dot,
          opacity: 0.5,
          right: -d() * 0.18,
          top: -d() * 0.22,
        }}
      />
      <View
        style={{
          position: "absolute",
          width: d() * 0.62,
          height: d() * 0.62,
          borderRadius: d() * 0.31,
          backgroundColor: palette().glow,
          opacity: 0.38,
          left: -d() * 0.18,
          bottom: -d() * 0.2,
        }}
      />
      <View
        style={{
          position: "absolute",
          width: d() * 0.34,
          height: d() * 0.34,
          borderRadius: d() * 0.17,
          backgroundColor: palette().glow,
          opacity: 0.3,
          right: d() * 0.08,
          bottom: d() * 0.06,
        }}
      />
      <Text
        style={{
          numberOfLines: 1,
          position: "absolute",
          right: props.compact ? 4 : 12,
          bottom: props.compact ? -8 : -10,
          fontSize: props.monogramSize,
          fontWeight: 800,
          color: palette().ink,
          opacity: 0.22,
        }}
      >
        {coverInitial(place().name)}
      </Text>
      <If when={src() !== null}>
        <Each of={[src()!]} key={(url) => url}>
          {(url) => (
            <Avatar
              src={url()}
              name={place().name}
              accessibilityLabel={place().name}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
                borderRadius: props.radius,
              }}
              imageStyle={{ width: "100%", height: "100%", objectFit: "cover" }}
              fallbackStyle={{
                position: "absolute",
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
              }}
              fallback={<View />}
              onStatusChange={props.onStatusChange}
            />
          )}
        </Each>
      </If>
    </View>
  );
}
