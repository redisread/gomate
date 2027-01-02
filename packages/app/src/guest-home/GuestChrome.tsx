/**
 * Guest home page chrome shared by the narrow and wide layouts: the top bar
 * (brand, city switch, sign-in entry points), the join banner and the footer.
 */

import { Text, View, type ViewStyle } from "nsh";
import type { GuestColorPalette } from "../appearance/appearance";
import {
  BrandMark,
  warmActivePrimary as ACTIVE_PRIMARY,
  warmFocusRing as FOCUS_RING,
  warmHoverPrimary as HOVER_PRIMARY,
  WARM_PRESSABLE as PRESSABLE,
  WARM_SHADOW_PRIMARY as SHADOW_PRIMARY,
} from "../appearance/warm-ui";
import { FooterArrowRightIcon, FooterArrowUpIcon } from "./guest-icons";

export interface GuestTopbarProps {
  narrow: boolean;
  colors: () => GuestColorPalette;
  cityName: () => string;
  onOpenCity: () => void;
  onLogin: () => void;
  onRegister: () => void;
  narrowContainerStyle: () => ViewStyle;
  wideContainerStyle: () => ViewStyle;
}

export function GuestTopbar(props: GuestTopbarProps) {
  const C = props.colors;
  const wide = !props.narrow;

  function cityButton(cityWide: boolean) {
    const wideStyle: ViewStyle = {
      ...PRESSABLE,
      height: 40,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      borderWidth: 1,
      borderColor: C().line,
      borderRadius: 999,
      backgroundColor: C().card,
    };
    const narrowStyle: ViewStyle = {
      ...PRESSABLE,
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 8,
      borderRadius: 999,
    };
    return (
      <View
        testID="city-switch"
        role="button"
        hitSlop={4}
        onPress={props.onOpenCity}
        style={[{ position: "relative" }, cityWide ? wideStyle : narrowStyle]}
        hoverStyle={{ backgroundColor: C().amberSoft }}
        activeStyle={{ opacity: 0.75 }}
        focusVisibleStyle={FOCUS_RING()}
      >
        <Text
          testID="city-name"
          style={{ fontSize: cityWide ? 15 : 14, fontWeight: 700, color: C().ink }}
        >
          {`${props.cityName()} ⌄`}
        </Text>
      </View>
    );
  }

  return (
    <View
      testID={wide ? "guest-topbar-wide" : "guest-topbar-narrow"}
      style={{
        position: "relative",
        width: "100%",
        borderBottomWidth: 1,
        borderBottomColor: C().line,
        backgroundColor: C().bg,
      }}
    >
      <View
        style={[
          wide ? props.wideContainerStyle() : props.narrowContainerStyle(),
          {
            height: wide ? 78 : 64,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          },
        ]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: wide ? 28 : 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <BrandMark size={wide ? 38 : 34} />
            <Text
              style={{
                fontSize: wide ? 26 : 20,
                fontWeight: 800,
                letterSpacing: wide ? -0.52 : -0.4,
                color: C().ink,
              }}
            >
              GoMate
            </Text>
          </View>
          {cityButton(wide)}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <If when={!wide}>
            <View
              testID="guest-login"
              role="button"
              hitSlop={6}
              onPress={props.onLogin}
              style={{
                ...PRESSABLE,
                height: 36,
                paddingHorizontal: 18,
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
              <Text style={{ fontSize: 14, fontWeight: 700, color: C().amberText }}>登录</Text>
            </View>
          </If>
          <If when={wide}>
            <View
              testID="guest-login"
              role="button"
              onPress={props.onLogin}
              style={{
                ...PRESSABLE,
                height: 44,
                paddingHorizontal: 14,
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
              testID="guest-register"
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
              <Text style={{ fontSize: 15, fontWeight: 700, color: C().amberText }}>注册</Text>
            </View>
          </If>
        </View>
      </View>
    </View>
  );
}

export interface GuestJoinBannerProps {
  narrow: boolean;
  colors: () => GuestColorPalette;
  onLogin: () => void;
  onRegister: () => void;
}

export function GuestJoinBanner(props: GuestJoinBannerProps) {
  const C = props.colors;
  const wide = !props.narrow;
  const buttonHeight = wide ? 52 : 44;
  const buttonFont = wide ? 16 : 14;
  return (
    <View
      testID="guest-join"
      style={[
        { position: "relative" },
        wide
          ? {
              marginTop: 44,
              backgroundColor: C().amberSoft,
              borderWidth: 1,
              borderColor: C().amberBorder,
              borderRadius: 26,
              paddingVertical: 30,
              paddingHorizontal: 36,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 32,
            }
          : {
              marginTop: 34,
              backgroundColor: C().amberSoft,
              borderWidth: 1,
              borderColor: C().amberBorder,
              borderRadius: 22,
              paddingTop: 22,
              paddingBottom: 18,
              paddingHorizontal: 18,
            },
      ]}
    >
      <View style={{ flexGrow: wide ? 1 : 0, flexShrink: 1, minWidth: 0 }}>
        <Text
          testID="guest-join-title"
          role="header"
          accessibilityLevel={2}
          style={{
            fontSize: wide ? 29 : 24,
            fontWeight: 800,
            letterSpacing: wide ? -0.435 : -0.24,
            color: C().ink,
          }}
        >
          准备出门了吗？
        </Text>
        <Text
          style={{
            marginTop: 8,
            fontSize: wide ? 15 : 14,
            lineHeight: wide ? 25.5 : 23.8,
            color: C().ink2,
            maxWidth: wide ? 640 : undefined,
          }}
        >
          登录后就能报名加入、发起自己的活动，并在活动群里和大家对齐安排。
        </Text>
      </View>
      <View
        style={{
          marginTop: wide ? 0 : 16,
          flexDirection: "row",
          gap: 10,
          flexShrink: 0,
        }}
      >
        <View
          testID="guest-join-login"
          role="button"
          onPress={props.onLogin}
          style={
            wide
              ? {
                  ...PRESSABLE,
                  height: buttonHeight,
                  paddingHorizontal: 28,
                  borderRadius: 999,
                  backgroundColor: C().amber,
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: SHADOW_PRIMARY,
                }
              : {
                  ...PRESSABLE,
                  flex: 1,
                  height: buttonHeight,
                  borderRadius: 999,
                  backgroundColor: C().amber,
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: SHADOW_PRIMARY,
                }
          }
          hoverStyle={HOVER_PRIMARY()}
          activeStyle={ACTIVE_PRIMARY()}
          focusVisibleStyle={FOCUS_RING()}
        >
          <Text style={{ fontSize: buttonFont, fontWeight: 700, color: C().amberText }}>登录</Text>
        </View>
        <View
          testID="guest-join-register"
          role="button"
          onPress={props.onRegister}
          style={
            wide
              ? {
                  ...PRESSABLE,
                  height: buttonHeight,
                  paddingHorizontal: 26,
                  borderRadius: 999,
                  borderWidth: 1.5,
                  borderColor: C().line,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "transparent",
                }
              : {
                  ...PRESSABLE,
                  flex: 1,
                  height: buttonHeight,
                  borderRadius: 999,
                  borderWidth: 1.5,
                  borderColor: C().line,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "transparent",
                }
          }
          hoverStyle={{ backgroundColor: C().amberSoft }}
          activeStyle={{ opacity: 0.72 }}
          focusVisibleStyle={FOCUS_RING()}
        >
          <Text style={{ fontSize: buttonFont, fontWeight: 700, color: C().ink }}>注册新账号</Text>
        </View>
      </View>
    </View>
  );
}

export interface GuestFooterProps {
  narrow: boolean;
  colors: () => GuestColorPalette;
  onAbout: () => void;
  onScrollToTop: () => void;
}

export function GuestFooter(props: GuestFooterProps) {
  const C = props.colors;
  const wide = !props.narrow;
  const pillBase: ViewStyle = {
    ...PRESSABLE,
    height: 44,
    paddingHorizontal: wide ? 18 : 14,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  };
  return (
    <View
      testID="guest-footer"
      style={{
        marginTop: wide ? 52 : 40,
        paddingTop: wide ? 34 : 26,
        paddingBottom: wide ? 44 : 40,
        paddingHorizontal: wide ? 4 : 2,
        borderTopWidth: 1,
        borderTopColor: C().line,
      }}
    >
      <View
        style={{
          flexDirection: wide ? "row" : "column",
          alignItems: wide ? "flex-end" : "flex-start",
          justifyContent: "space-between",
          gap: wide ? 24 : 0,
        }}
      >
        <View style={{ flexGrow: wide ? 1 : 0, flexShrink: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: wide ? 10 : 9 }}>
            <BrandMark testID="guest-footer-mark" size={wide ? 36 : 30} />
            <Text
              testID="guest-footer-brand"
              style={{
                fontSize: wide ? 22 : 19,
                fontWeight: 800,
                letterSpacing: -0.3,
                color: C().ink,
              }}
            >
              GoMate
            </Text>
          </View>
          <Text
            testID="guest-footer-slogan"
            style={{
              marginTop: wide ? 10 : 8,
              fontSize: wide ? 14.5 : 13.5,
              lineHeight: wide ? 24 : 22,
              color: C().ink2,
              letterSpacing: 0.1,
            }}
          >
            发现有趣的地方，找到同行的人。
          </Text>
        </View>
        <View
          style={{
            marginTop: wide ? 0 : 18,
            width: wide ? undefined : "100%",
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            flexShrink: 0,
          }}
        >
          <If when={wide}>
            <View
              testID="guest-about-link"
              role="button"
              onPress={props.onAbout}
              style={[
                pillBase,
                {
                  backgroundColor: "transparent",
                  borderWidth: 1,
                  borderColor: C().line,
                },
              ]}
              hoverStyle={{ backgroundColor: C().amberSoft }}
              activeStyle={{ opacity: 0.72 }}
              focusVisibleStyle={FOCUS_RING()}
            >
              <Text style={{ fontSize: 14, fontWeight: 700, color: C().ink2 }}>关于我们</Text>
              <FooterArrowRightIcon color={C().ink2} />
            </View>
          </If>
          <View
            testID="guest-back-to-top"
            role="button"
            onPress={props.onScrollToTop}
            style={[
              pillBase,
              {
                width: wide ? undefined : "100%",
                backgroundColor: C().amberSoft,
                borderWidth: 1,
                borderColor: C().amberBorder,
              },
            ]}
            hoverStyle={{ backgroundColor: C().amberBorder }}
            activeStyle={{ opacity: 0.72 }}
            focusVisibleStyle={FOCUS_RING()}
          >
            <Text style={{ fontSize: 14, fontWeight: 700, color: C().amberInk }}>回到顶部</Text>
            <FooterArrowUpIcon color={C().amberInk} />
          </View>
        </View>
      </View>
      <View
        style={{
          marginTop: wide ? 26 : 20,
          paddingTop: wide ? 16 : 14,
          borderTopWidth: 1,
          borderTopColor: C().line2,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text
          testID="guest-footer-copy"
          style={{ fontSize: 12.5, color: C().muted, letterSpacing: 0.2 }}
        >
          © 2026 GoMate 版权所有
        </Text>
      </View>
    </View>
  );
}
