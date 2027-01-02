import { Text, View } from "nsh";
import { BrandMark } from "../appearance/warm-ui";
import type { Accessor } from "./access";

const prompts = {
  trips: {
    heading: "我的行程",
    title: "你的周末行程，都在这儿",
    description: "登录后，参加过和发起的活动都会在这里等你。",
  },
  messages: {
    heading: "消息",
    title: "同行者的消息都在这里",
    description: "加入活动后，大家的消息会在这里碰头。",
  },
};

type GuestPromptKind = keyof typeof prompts | "me";

export function GuestTabPrompt(props: {
  kind: GuestPromptKind;
  cityName?: Accessor<string>;
  onLogin: () => void;
  onDiscover: () => void;
  onOpenCityDialog?: () => void;
  onOpenSettings?: () => void;
  onOpenAbout?: () => void;
}) {
  const profile = props.kind === "me";
  if (profile) {
    return (
      <View testID="guest-me" class="w-full gap-4">
        <View
          testID="guest-me-login-card"
          class="gap-4 rounded-(--radius-card) border border-border bg-card p-4 shadow-card"
          style={{ position: "relative" }}
        >
          <View class="flex-row items-center gap-3">
            <View class="h-14 w-14 flex-none items-center justify-center rounded-full bg-(--amber-soft)">
              <BrandMark size={32} />
            </View>
            <View class="min-w-0 flex-1 gap-1">
              <Text
                role="header"
                accessibilityLevel={1}
                class="text-xl font-extrabold leading-tight tracking-tight text-foreground"
              >
                登录 GoMate
              </Text>
              <Text class="text-sm leading-[1.5] text-muted-foreground">
                登录后可报名活动、参与同行群聊。
              </Text>
            </View>
          </View>
          <View
            testID="require-login"
            role="button"
            onPress={props.onLogin}
            class="min-h-12 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">登录 / 注册</Text>
          </View>
        </View>
        <View
          testID="guest-me-settings-card"
          class="overflow-hidden rounded-(--radius-card) border border-border bg-card shadow-card"
        >
          <View
            testID="me-city-row"
            role="button"
            onPress={props.onOpenCityDialog}
            class="min-h-[52px] flex-row items-center justify-between gap-3 px-4 py-3.5 active:bg-(--amber-soft)"
          >
            <Text class="text-[15px] text-foreground">当前城市</Text>
            <Text testID="me-city-value" class="text-[15px] text-(--ink-2)">
              {`${props.cityName?.() ?? ""} ▾`}
            </Text>
          </View>
          <View
            testID="me-settings-row"
            role="button"
            onPress={props.onOpenSettings}
            class="min-h-[52px] flex-row items-center justify-between gap-3 border-t border-(--line-2) px-4 py-3.5 active:bg-(--amber-soft)"
          >
            <Text class="text-[15px] text-foreground">设置</Text>
            <Text class="text-base text-muted-foreground">›</Text>
          </View>
          <View
            testID="me-about-row"
            role="button"
            onPress={props.onOpenAbout}
            class="min-h-[52px] flex-row items-center justify-between gap-3 border-t border-(--line-2) px-4 py-3.5 active:bg-(--amber-soft)"
          >
            <Text class="text-[15px] text-foreground">关于 GoMate</Text>
            <Text class="text-base text-muted-foreground">›</Text>
          </View>
        </View>
      </View>
    );
  }
  const prompt = prompts[props.kind as keyof typeof prompts];
  return (
    <View testID={`guest-${props.kind}`} class="items-center gap-4 py-5">
      <Text
        role="header"
        accessibilityLevel={1}
        class="self-start text-2xl font-extrabold text-foreground"
      >
        {prompt.heading}
      </Text>
      <View class="h-[76px] w-[76px] items-center justify-center rounded-full bg-(--amber-soft)">
        <Text class="text-3xl">{props.kind === "trips" ? "🗓️" : "💬"}</Text>
      </View>
      <View class="items-center gap-2 px-3">
        <Text
          role="header"
          accessibilityLevel={2}
          class="text-center text-[21px] font-extrabold text-foreground"
        >
          {prompt.title}
        </Text>
        <Text class="text-center text-sm leading-[1.5] text-(--ink-2)">{prompt.description}</Text>
      </View>
      <View class="w-full max-w-[360px] gap-3">
        <View
          testID="require-login"
          role="button"
          onPress={props.onLogin}
          class="min-h-12 items-center justify-center rounded-(--radius-chip) bg-primary px-5 shadow-amber active:bg-(--amber-deep)"
        >
          <Text class="text-base font-bold text-primary-foreground">登录 / 注册</Text>
        </View>
        <View
          testID="guest-go-discover"
          role="button"
          onPress={props.onDiscover}
          class="min-h-11 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-5 active:bg-(--amber-soft)"
        >
          <Text class="text-sm font-bold text-foreground">去发现看看</Text>
        </View>
      </View>
    </View>
  );
}
