/**
 * About page (`/about`, docs/design/about.md): a public, static page reachable
 * from the wide guest-home footer and by direct link. It adapts to narrow and
 */

import {
  host,
  platform,
  safeArea,
  signal,
  openUrl,
  reduceMotion,
  Scroll,
  Text,
  View,
  type ScrollRef,
  type ViewStyle,
} from "nsh";
import type { GuestColorPalette } from "../appearance/appearance";
import { GUEST_COLORS } from "../guest-home/guest-home";
import {
  BrandMark,
  warmActivePrimary as ACTIVE_PRIMARY,
  warmFocusRing as FOCUS_RING,
  warmHoverPrimary as HOVER_PRIMARY,
  IconBar,
  WARM_PRESSABLE as PRESSABLE,
  WARM_SHADOW_CARD as SHADOW_CARD,
  WARM_SHADOW_PRIMARY as SHADOW_PRIMARY,
} from "../appearance/warm-ui";

export interface AboutPageProps {
  narrow: () => boolean;
  signedIn?: () => boolean;
  /** Theme-derived palette (defaults to the warm light palette). */
  colors?: () => GuestColorPalette;
  onBackHome: () => void;
  onLogin: () => void;
  onRegister: () => void;
}

type AboutIconName =
  "compass" | "users" | "check" | "eye" | "heart" | "shield" | "alert" | "mail" | "up" | "left";

/**
 * Draws the 24-unit line icons with rounded bars and bordered circles so all
 * platforms render them without image or SVG dependencies.
 */
function aboutIconShape(name: AboutIconName, color: string) {
  const bar = (x1: number, y1: number, x2: number, y2: number, thickness = 2) => (
    <IconBar color={color} thickness={thickness} x1={x1} y1={y1} x2={x2} y2={y2} />
  );
  switch (name) {
    case "compass":
      return (
        <View style={{ position: "absolute", left: 0, top: 0, width: 24, height: 24 }}>
          <View
            style={{
              position: "absolute",
              left: 3,
              top: 3,
              width: 18,
              height: 18,
              borderRadius: 9,
              borderWidth: 2,
              borderColor: color,
            }}
          />
          {bar(15.5, 8.5, 12.5, 13.5)}
          {bar(12.5, 13.5, 8.5, 15.5)}
          {bar(8.5, 15.5, 11.5, 10.5)}
          {bar(11.5, 10.5, 15.5, 8.5)}
        </View>
      );
    case "users":
      return (
        <View style={{ position: "absolute", left: 0, top: 0, width: 24, height: 24 }}>
          <View
            style={{
              position: "absolute",
              left: 5,
              top: 3,
              width: 8,
              height: 8,
              borderRadius: 4,
              borderWidth: 2,
              borderColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              left: 1,
              top: 14,
              width: 16,
              height: 8,
              borderTopLeftRadius: 8,
              borderTopRightRadius: 8,
              borderWidth: 2,
              borderBottomWidth: 0,
              borderColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              left: 15,
              top: 2.8,
              width: 5.6,
              height: 5.6,
              borderRadius: 2.8,
              borderWidth: 2,
              borderColor: color,
            }}
          />
          {bar(17.5, 15, 21, 16)}
          {bar(21, 16, 21, 20.5)}
        </View>
      );
    case "check":
      return (
        <View style={{ position: "absolute", left: 0, top: 0, width: 24, height: 24 }}>
          <View
            style={{
              position: "absolute",
              left: 3.5,
              top: 4.5,
              width: 15.5,
              height: 16,
              borderRadius: 3,
              borderWidth: 2,
              borderColor: color,
            }}
          />
          {bar(8, 11.5, 11, 14.5)}
          {bar(11, 14.5, 19.5, 5.5)}
        </View>
      );
    case "eye":
      return (
        <View style={{ position: "absolute", left: 0, top: 0, width: 24, height: 24 }}>
          <View
            style={{
              position: "absolute",
              left: 1.5,
              top: 6,
              width: 21,
              height: 12,
              borderRadius: 6,
              borderWidth: 2,
              borderColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              left: 8.5,
              top: 8.5,
              width: 7,
              height: 7,
              borderRadius: 3.5,
              borderWidth: 2,
              borderColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              left: 11,
              top: 11,
              width: 2,
              height: 2,
              borderRadius: 1,
              backgroundColor: color,
            }}
          />
        </View>
      );
    case "heart":
      return (
        <View style={{ position: "absolute", left: 0, top: 0, width: 24, height: 24 }}>
          {bar(12, 20.2, 4.5, 13.2)}
          {bar(4.5, 13.2, 2.8, 9.2)}
          {bar(2.8, 9.2, 3.8, 5.8)}
          {bar(3.8, 5.8, 6.8, 4.4)}
          {bar(6.8, 4.4, 9.6, 5.8)}
          {bar(9.6, 5.8, 12, 8.8)}
          {bar(12, 20.2, 19.5, 13.2)}
          {bar(19.5, 13.2, 21.2, 9.2)}
          {bar(21.2, 9.2, 20.2, 5.8)}
          {bar(20.2, 5.8, 17.2, 4.4)}
          {bar(17.2, 4.4, 14.4, 5.8)}
          {bar(14.4, 5.8, 12, 8.8)}
        </View>
      );
    case "shield":
      return (
        <View style={{ position: "absolute", left: 0, top: 0, width: 24, height: 24 }}>
          {bar(12, 2.8, 20, 5.8)}
          {bar(20, 5.8, 20, 12)}
          {bar(20, 12, 17.2, 17.8)}
          {bar(17.2, 17.8, 12, 21.2)}
          {bar(12, 21.2, 6.8, 17.8)}
          {bar(6.8, 17.8, 4, 12)}
          {bar(4, 12, 4, 5.8)}
          {bar(4, 5.8, 12, 2.8)}
          {bar(8.5, 12, 11, 14.5)}
          {bar(11, 14.5, 15.5, 9.5)}
        </View>
      );
    case "alert":
      return (
        <View style={{ position: "absolute", left: 0, top: 0, width: 24, height: 24 }}>
          {bar(12, 3.2, 21.4, 20)}
          {bar(21.4, 20, 2.6, 20)}
          {bar(2.6, 20, 12, 3.2)}
          {bar(12, 9, 12, 13.5)}
          <View
            style={{
              position: "absolute",
              left: 10.9,
              top: 15.9,
              width: 2.2,
              height: 2.2,
              borderRadius: 1.1,
              backgroundColor: color,
            }}
          />
        </View>
      );
    case "mail":
      return (
        <View style={{ position: "absolute", left: 0, top: 0, width: 24, height: 24 }}>
          <View
            style={{
              position: "absolute",
              left: 2.5,
              top: 4.5,
              width: 19,
              height: 15,
              borderRadius: 2.5,
              borderWidth: 2,
              borderColor: color,
            }}
          />
          {bar(3.5, 7.2, 12, 13.2)}
          {bar(12, 13.2, 20.5, 7.2)}
        </View>
      );
    case "up":
      return (
        <View style={{ position: "absolute", left: 0, top: 0, width: 24, height: 24 }}>
          {bar(12, 19, 12, 5)}
          {bar(5, 12, 12, 5)}
          {bar(19, 12, 12, 5)}
        </View>
      );
    case "left":
      return (
        <View style={{ position: "absolute", left: 0, top: 0, width: 24, height: 24 }}>
          {bar(19, 12, 5, 12)}
          {bar(12, 19, 5, 12)}
          {bar(12, 5, 5, 12)}
        </View>
      );
  }
}

function AboutIcon(props: { name: AboutIconName; size: number; color: string }) {
  return (
    <View
      style={{
        width: props.size,
        height: props.size,
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <View
        style={{
          width: 24,
          height: 24,
          position: "relative",
          transform: `scale(${props.size / 24})`,
        }}
      >
        {aboutIconShape(props.name, props.color)}
      </View>
    </View>
  );
}

const STEP_TITLES = ["发现地点", "发起或加入活动", "和同行者一起出发"];
const STEP_BODIES = [
  "先看看城里和周边有哪些值得去的地方。",
  "选一场合适的活动加入，也可以自己发起。",
  "把集合安排说清楚，和合拍的人一起出发。",
];

const ABOUT_EMAIL = "hi@gomate.live";

async function copyTextToClipboard(text: string): Promise<boolean> {
  const nav = (
    globalThis as { navigator?: { clipboard?: { writeText?: (v: string) => Promise<void> } } }
  ).navigator;
  if (typeof nav?.clipboard?.writeText === "function") {
    try {
      await nav.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below.
    }
  }
  const doc = (
    globalThis as {
      document?: {
        createElement?: (tag: string) => {
          value: string;
          style: Record<string, string>;
          setAttribute: (k: string, v: string) => void;
          select: () => void;
        };
        body?: { appendChild: (el: unknown) => void; removeChild: (el: unknown) => void };
        execCommand?: (cmd: string) => boolean;
      };
    }
  ).document;
  if (
    typeof doc?.createElement === "function" &&
    doc.body &&
    typeof doc.execCommand === "function"
  ) {
    const input = doc.createElement("textarea");
    input.value = text;
    input.setAttribute("readonly", "true");
    input.style.position = "fixed";
    input.style.opacity = "0";
    doc.body.appendChild(input);
    try {
      input.select();
      return doc.execCommand("copy");
    } catch {
      return false;
    } finally {
      doc.body.removeChild(input);
    }
  }
  return false;
}

export function AboutPage(props: AboutPageProps) {
  const C = (): GuestColorPalette => props.colors?.() ?? GUEST_COLORS;
  const wide = (): boolean => !props.narrow();
  const topInset = (): number => (wide() ? 0 : Math.max(0, safeArea().top));
  const bottomInset = (): number => (wide() ? 0 : Math.max(0, safeArea().bottom));
  const copied = signal(false);
  let copyTimer: ReturnType<typeof setTimeout> | null = null;
  let scrollRef: ScrollRef | null = null;

  function scrollToTop(): void {
    scrollRef?.scrollTo({ y: 0, animated: !reduceMotion() });
  }

  async function handleCopyEmail(): Promise<void> {
    const ok = await copyTextToClipboard(ABOUT_EMAIL);
    if (!ok) {
      void openUrl(`mailto:${ABOUT_EMAIL}`);
      return;
    }
    copied.set(true);
    if (copyTimer !== null) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copied.set(false);
      copyTimer = null;
    }, 2000);
  }

  function containerStyle(): ViewStyle {
    if (wide()) {
      return {
        width: "100%",
        maxWidth: 1180,
        alignSelf: "center",
        paddingHorizontal: 24,
      };
    }
    return { width: "100%", paddingHorizontal: 20 };
  }

  function topbar() {
    const isWide = wide();
    if (!isWide) {
      return (
        <View
          testID="about-topbar"
          style={{
            width: "100%",
            paddingTop: topInset(),
            backgroundColor: C().bg,
            borderBottomWidth: 1,
            borderBottomColor: C().line,
          }}
        >
          <View
            style={{
              width: "100%",
              height: 56,
              paddingHorizontal: 10,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <View
              testID="about-back-home"
              role="button"
              accessibilityLabel="返回"
              onPress={props.onBackHome}
              style={{
                ...PRESSABLE,
                minWidth: 68,
                height: 44,
                paddingHorizontal: 10,
                borderRadius: 999,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
              }}
              activeStyle={{ opacity: 0.72, backgroundColor: C().amberSoft }}
              focusVisibleStyle={FOCUS_RING()}
            >
              <AboutIcon name="left" size={16} color={C().ink2} />
              <Text style={{ fontSize: 14.5, fontWeight: 700, color: C().ink2 }}>返回</Text>
            </View>
            <Text
              testID="about-nav-title"
              style={{
                fontSize: 16.5,
                fontWeight: 800,
                letterSpacing: -0.2,
                color: C().ink,
              }}
            >
              关于 GoMate
            </Text>
            <If when={props.signedIn?.() !== true}>
              <View
                testID="about-login"
                role="button"
                onPress={props.onLogin}
                style={{
                  ...PRESSABLE,
                  minWidth: 64,
                  height: 36,
                  paddingHorizontal: 14,
                  borderRadius: 999,
                  backgroundColor: C().amber,
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: SHADOW_PRIMARY,
                }}
                activeStyle={ACTIVE_PRIMARY()}
                focusVisibleStyle={FOCUS_RING()}
              >
                <Text style={{ fontSize: 13.5, fontWeight: 700, color: C().amberText }}>登录</Text>
              </View>
            </If>
            <If when={props.signedIn?.() === true}>
              <View style={{ width: 68, height: 44 }} />
            </If>
          </View>
        </View>
      );
    }
    return (
      <View
        testID="about-topbar"
        style={{
          width: "100%",
          backgroundColor: C().bg,
        }}
      >
        <View
          style={{
            ...containerStyle(),
            height: 78,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <View
            testID="about-brand-home"
            role="button"
            onPress={props.onBackHome}
            style={{
              ...PRESSABLE,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              borderRadius: 999,
            }}
            activeStyle={{ opacity: 0.72 }}
            focusVisibleStyle={FOCUS_RING()}
          >
            <BrandMark size={38} />
            <Text
              style={{
                fontSize: 26,
                fontWeight: 800,
                letterSpacing: -0.4,
                color: C().ink,
              }}
            >
              GoMate
            </Text>
            <View
              testID="about-topbar-tag"
              style={{
                marginLeft: 6,
                height: 28,
                paddingHorizontal: 12,
                borderRadius: 999,
                backgroundColor: C().amberSoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: 700, color: C().amberInk }}>关于我们</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              testID="about-back-home"
              role="button"
              onPress={props.onBackHome}
              style={{
                ...PRESSABLE,
                height: 44,
                paddingHorizontal: 14,
                borderRadius: 999,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
              }}
              hoverStyle={{ backgroundColor: C().amberSoft }}
              activeStyle={{ opacity: 0.75 }}
              focusVisibleStyle={FOCUS_RING()}
            >
              <AboutIcon name="left" size={16} color={C().ink2} />
              <Text style={{ fontSize: 15, fontWeight: 700, color: C().ink2 }}>返回首页</Text>
            </View>
            <If when={props.signedIn?.() !== true}>
              <View
                testID="about-login"
                role="button"
                onPress={props.onLogin}
                style={{
                  ...PRESSABLE,
                  height: 44,
                  paddingHorizontal: 10,
                  borderRadius: 999,
                  alignItems: "center",
                  justifyContent: "center",
                }}
                hoverStyle={{ backgroundColor: C().amberSoft }}
                activeStyle={{ opacity: 0.75 }}
                focusVisibleStyle={FOCUS_RING()}
              >
                <Text style={{ fontSize: 15, fontWeight: 700, color: C().ink }}>登录</Text>
              </View>
              <View
                testID="about-register"
                role="button"
                onPress={props.onRegister}
                style={{
                  ...PRESSABLE,
                  height: 44,
                  paddingHorizontal: 22,
                  borderRadius: 999,
                  backgroundColor: C().amber,
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: SHADOW_PRIMARY,
                }}
                hoverStyle={HOVER_PRIMARY()}
                activeStyle={ACTIVE_PRIMARY()}
                focusVisibleStyle={FOCUS_RING()}
              >
                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: 700,
                    color: C().amberText,
                  }}
                >
                  注册
                </Text>
              </View>
            </If>
          </View>
        </View>
      </View>
    );
  }

  function sectionHead(kicker: string, title: string, sub?: string) {
    const isWide = wide();
    return (
      <View>
        <Text style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1.2, color: C().amberInk }}>
          {kicker}
        </Text>
        <Text
          role="header"
          accessibilityLevel={2}
          style={{
            marginTop: 8,
            fontSize: isWide ? 30 : 24,
            lineHeight: isWide ? 40 : 33,
            fontWeight: 800,
            letterSpacing: -0.5,
            color: C().ink,
          }}
        >
          {title}
        </Text>
        <If when={sub !== undefined}>
          <Text
            style={{
              marginTop: 10,
              fontSize: isWide ? 15.5 : 14,
              lineHeight: isWide ? 26 : 23,
              color: C().ink2,
              maxWidth: 640,
            }}
          >
            {sub ?? ""}
          </Text>
        </If>
      </View>
    );
  }

  function cardStyle(): ViewStyle {
    const isWide = wide();
    return {
      backgroundColor: C().card,
      borderWidth: 1,
      borderColor: C().line,
      borderRadius: 22,
      paddingTop: isWide ? 24 : 20,
      paddingHorizontal: isWide ? 24 : 18,
      paddingBottom: isWide ? 26 : 20,
      boxShadow: SHADOW_CARD,
      flex: isWide ? 1 : undefined,
      minWidth: 0,
    };
  }

  function cardTitle(text: string) {
    return (
      <Text
        role="header"
        accessibilityLevel={3}
        style={{
          marginTop: 14,
          fontSize: wide() ? 18 : 16.5,
          fontWeight: 800,
          letterSpacing: -0.2,
          color: C().ink,
        }}
      >
        {text}
      </Text>
    );
  }

  function cardBody(text: string) {
    return (
      <Text
        style={{
          marginTop: 8,
          fontSize: wide() ? 14.5 : 14,
          lineHeight: wide() ? 25.5 : 24.5,
          color: C().ink2,
        }}
      >
        {text}
      </Text>
    );
  }

  function gridStyle(): ViewStyle {
    const isWide = wide();
    return {
      flexDirection: isWide ? "row" : "column",
      alignItems: "stretch",
      gap: isWide ? 16 : 12,
      marginTop: isWide ? 24 : 18,
    };
  }

  function stepCard(index: number) {
    const isWide = wide();
    if (!isWide) {
      return (
        <View
          testID={`about-step-${index + 1}`}
          style={{
            backgroundColor: C().card,
            borderWidth: 1,
            borderColor: C().line,
            borderRadius: 18,
            paddingVertical: 14,
            paddingHorizontal: 16,
            boxShadow: SHADOW_CARD,
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 12,
          }}
        >
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 999,
              backgroundColor: C().amberSoft,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              marginTop: 2,
            }}
          >
            <Text style={{ fontSize: 14.5, fontWeight: 800, color: C().amberInk }}>
              {String(index + 1)}
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              role="header"
              accessibilityLevel={3}
              style={{
                fontSize: 16,
                fontWeight: 800,
                letterSpacing: -0.2,
                color: C().ink,
              }}
            >
              {STEP_TITLES[index] ?? ""}
            </Text>
            <Text
              style={{
                marginTop: 4,
                fontSize: 13.5,
                lineHeight: 21,
                color: C().ink2,
              }}
            >
              {STEP_BODIES[index] ?? ""}
            </Text>
          </View>
        </View>
      );
    }
    return (
      <View testID={`about-step-${index + 1}`} style={cardStyle()}>
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 999,
            backgroundColor: C().amberSoft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: 15, fontWeight: 800, color: C().amberInk }}>
            {String(index + 1)}
          </Text>
        </View>
        {cardTitle(STEP_TITLES[index] ?? "")}
        {cardBody(STEP_BODIES[index] ?? "")}
      </View>
    );
  }

  function hero() {
    const isWide = wide();
    return (
      <View style={{ paddingTop: isWide ? 52 : 22, paddingBottom: isWide ? 12 : 4 }}>
        <View
          style={{
            height: 32,
            paddingHorizontal: 12,
            borderRadius: 999,
            backgroundColor: C().amberSoft,
            alignSelf: "flex-start",
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <BrandMark size={18} />
          <Text style={{ fontSize: 13, fontWeight: 700, color: C().amberInk }}>地点组队平台</Text>
        </View>
        <Text
          testID="about-hero-title"
          role="header"
          accessibilityLevel={1}
          style={{
            marginTop: isWide ? 20 : 14,
            fontSize: isWide ? 56 : 30,
            lineHeight: isWide ? 68 : 38,
            fontWeight: 800,
            letterSpacing: isWide ? -1.2 : -0.5,
            color: C().ink,
          }}
        >
          {"让想去的地方，\n"}
          <Text style={{ color: C().amberDeep }}>变成一起出发。</Text>
        </Text>
        <Text
          style={{
            marginTop: isWide ? 22 : 12,
            fontSize: isWide ? 18 : 14.5,
            lineHeight: isWide ? 32 : 24,
            color: C().ink2,
            maxWidth: isWide ? 640 : undefined,
          }}
        >
          GoMate 是一个地点组队平台，把值得去的地方、明确的安排和合拍的同行者放在一起。
        </Text>
      </View>
    );
  }

  function howItWorks() {
    return (
      <View style={{ marginTop: wide() ? 64 : 30 }}>
        {sectionHead("如何开始", "三步，把周末安排上")}
        <View style={gridStyle()}>
          {stepCard(0)}
          {stepCard(1)}
          {stepCard(2)}
        </View>
      </View>
    );
  }

  function keepInTouch() {
    const isWide = wide();
    return (
      <View style={{ marginTop: isWide ? 56 : 28 }}>
        <View
          testID="about-contact"
          style={{
            backgroundColor: C().amberSoft,
            borderWidth: 1,
            borderColor: C().amberBorder,
            borderRadius: isWide ? 28 : 20,
            paddingTop: isWide ? 38 : 20,
            paddingHorizontal: isWide ? 40 : 18,
            paddingBottom: isWide ? 40 : 18,
            flexDirection: isWide ? "row" : "column",
            alignItems: isWide ? "center" : "stretch",
            justifyContent: "space-between",
            gap: isWide ? 32 : 14,
          }}
        >
          <View style={{ flex: isWide ? 1 : undefined, minWidth: 0 }}>
            <Text
              style={{
                fontSize: 13,
                fontWeight: 800,
                letterSpacing: 0.4,
                color: C().amberInk,
              }}
            >
              联系我们
            </Text>
            <Text
              role="header"
              accessibilityLevel={2}
              style={{
                marginTop: 6,
                fontSize: isWide ? 28 : 20,
                fontWeight: 800,
                letterSpacing: -0.4,
                color: C().ink,
              }}
            >
              一起把出发变得更简单
            </Text>
            <Text
              style={{
                marginTop: 8,
                fontSize: isWide ? 15.5 : 14,
                lineHeight: isWide ? 27 : 23,
                color: C().ink2,
                maxWidth: isWide ? 600 : undefined,
              }}
            >
              产品反馈、地点纠错或合作建议，欢迎来信。
            </Text>
            <Text
              style={{
                marginTop: 6,
                fontSize: isWide ? 13.5 : 12.5,
                lineHeight: isWide ? 22 : 20,
                color: C().muted,
                maxWidth: isWide ? 600 : undefined,
              }}
            >
              GoMate
              提供地点与约伴工具，不是旅行社或救援服务。出发前请自行核实天气、交通和场地情况。
            </Text>
          </View>
          <View
            style={{
              flexDirection: isWide ? "row" : "column",
              alignItems: isWide ? "center" : "stretch",
              gap: 10,
              flexShrink: 0,
            }}
          >
            <View
              testID="about-email"
              role="button"
              accessibilityLabel={`复制邮箱 ${ABOUT_EMAIL}`}
              onPress={() => {
                void handleCopyEmail();
              }}
              style={{
                ...PRESSABLE,
                height: isWide ? 52 : 48,
                paddingHorizontal: 22,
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
            >
              <AboutIcon name="mail" size={isWide ? 18 : 17} color={C().amberText} />
              <Text
                style={{
                  fontSize: isWide ? 15.5 : 15,
                  fontWeight: 700,
                  color: C().amberText,
                }}
              >
                {copied() ? "已复制邮箱 ✓" : ABOUT_EMAIL}
              </Text>
            </View>
            <View
              testID="about-email-mailto"
              role="button"
              accessibilityLabel={`写邮件给 ${ABOUT_EMAIL}`}
              onPress={() => {
                void openUrl(`mailto:${ABOUT_EMAIL}`);
              }}
              style={{
                ...PRESSABLE,
                height: isWide ? 52 : 44,
                paddingHorizontal: 18,
                borderRadius: 999,
                backgroundColor: C().card,
                borderWidth: 1,
                borderColor: C().amberBorder,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
              }}
              hoverStyle={{ opacity: 0.9 }}
              activeStyle={{ opacity: 0.72 }}
              focusVisibleStyle={FOCUS_RING()}
            >
              <Text style={{ fontSize: 14, fontWeight: 700, color: C().amberInk }}>写邮件</Text>
            </View>
          </View>
        </View>
      </View>
    );
  }

  const buildLabel = signal("");
  if (platform.os === "web") {
    // NSH runs in an isolated context. Only the browser host can read the shell.
    void host
      .call("web.build", {})
      .then((result) => {
        if (typeof result === "string") buildLabel.set(result);
      })
      .catch(() => {});
  }

  function footer() {
    const isWide = wide();
    return (
      <View
        style={{
          marginTop: isWide ? 56 : 30,
          paddingTop: isWide ? 20 : 16,
          paddingBottom: (isWide ? 44 : 28) + bottomInset(),
          borderTopWidth: 1,
          borderTopColor: C().line,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <View style={{ flexShrink: 1, gap: 6 }}>
          <Text
            testID="about-footer-copy"
            style={{ fontSize: 12.5, color: C().muted, letterSpacing: 0.2 }}
          >
            © 2027 GoMate 版权所有
          </Text>
          <If when={buildLabel() !== ""}>
            <View
              style={{
                alignSelf: "flex-start",
                paddingHorizontal: 10,
                paddingVertical: 3,
                borderRadius: 999,
                backgroundColor: C().card,
                borderWidth: 1,
                borderColor: C().line,
              }}
            >
              <Text testID="about-web-version" style={{ color: C().muted, fontSize: 11.5 }}>
                {buildLabel()}
              </Text>
            </View>
          </If>
        </View>
        <View
          testID="about-back-to-top"
          role="button"
          onPress={scrollToTop}
          style={{
            ...PRESSABLE,
            minHeight: 44,
            paddingHorizontal: 14,
            borderRadius: 999,
            backgroundColor: C().card,
            borderWidth: 1,
            borderColor: C().line,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 5,
            flexShrink: 0,
          }}
          hoverStyle={{ backgroundColor: C().amberSoft }}
          activeStyle={{ opacity: 0.72 }}
          focusVisibleStyle={FOCUS_RING()}
        >
          <Text
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: C().amberInk,
            }}
          >
            回到顶部
          </Text>
          <AboutIcon name="up" size={14} color={C().amberInk} />
        </View>
      </View>
    );
  }

  return (
    <View testID="about-page" style={{ position: "relative", flex: 1, backgroundColor: C().bg }}>
      {topbar()}
      <Scroll
        testID="about-scroll"
        ref={(node) => {
          scrollRef = node;
        }}
        style={{ flex: 1 }}
      >
        <View style={containerStyle()}>
          {hero()}
          {howItWorks()}
          {keepInTouch()}
          {footer()}
        </View>
      </Scroll>
    </View>
  );
}
