import { Text, View } from "nsh";
import type { AppearanceMode } from "./appearance";

export interface AppearancePageProps {
  mode: AppearanceMode;
  syncError: string | null;
  onBack: () => void;
  onSelectMode: (mode: AppearanceMode) => void;
}

interface ModeOption {
  id: AppearanceMode;
  label: string;
}

const MODE_OPTIONS: readonly ModeOption[] = [
  { id: "system", label: "跟随系统" },
  { id: "light", label: "浅色" },
  { id: "dark", label: "深色" },
];

function ModeOptionView(props: {
  option: ModeOption;
  selected: boolean;
  onSelect: (mode: AppearanceMode) => void;
}) {
  return (
    <View
      testID={`appearance-mode-${props.option.id}`}
      role="radio"
      accessibilityLabel={props.option.label}
      accessibilityState={{ selected: props.selected, checked: props.selected }}
      onPress={() => props.onSelect(props.option.id)}
      class={
        props.selected
          ? "min-h-[48px] flex-1 items-center justify-center rounded-(--radius-chip) bg-primary px-2 py-2 active:opacity-90"
          : "min-h-[48px] flex-1 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-2 py-2 active:bg-(--amber-soft)"
      }
    >
      <Text
        class={
          props.selected
            ? "text-[14px] font-bold text-primary-foreground"
            : "text-[14px] font-semibold text-(--ink-2)"
        }
      >
        {props.option.label}
      </Text>
    </View>
  );
}

export function AppearancePage(props: AppearancePageProps) {
  return (
    <View testID="appearance-page" class="w-full max-w-[560px] self-center gap-4">
      <View
        testID="appearance-back"
        role="button"
        onPress={props.onBack}
        class="min-h-11 self-start justify-center px-1"
      >
        <Text class="text-sm text-muted-foreground">‹ 返回</Text>
      </View>

      <View class="gap-1 px-1">
        <Text testID="appearance-breadcrumb" class="text-xs text-muted-foreground">
          设置 › 外观
        </Text>
        <Text
          testID="appearance-title"
          role="header"
          accessibilityLevel={1}
          class="text-2xl font-extrabold tracking-tight text-foreground"
        >
          外观
        </Text>
      </View>

      <View
        testID="appearance-mode-card"
        class="overflow-hidden rounded-(--radius-card) border border-border bg-card shadow-card"
      >
        <View class="gap-1 border-b border-(--line-2) px-4 pb-2 pt-4">
          <Text class="text-[13px] font-bold text-(--ink-2)">深浅色</Text>
        </View>
        <View
          testID="appearance-mode-group"
          role="radiogroup"
          accessibilityLabel="深浅色"
          class="flex-row gap-2 p-4"
        >
          <Each of={MODE_OPTIONS} key={(option) => option.id}>
            {(entry) => {
              const option = entry();
              return (
                <ModeOptionView
                  option={option}
                  selected={props.mode === option.id}
                  onSelect={props.onSelectMode}
                />
              );
            }}
          </Each>
        </View>
        <View class="border-t border-(--line-2) px-4 py-3">
          <Text class="text-[13px] leading-snug text-muted-foreground">
            选「跟随系统」，就会跟着手机或电脑的日夜模式自动切换。
          </Text>
        </View>
      </View>

      <If when={props.syncError !== null}>
        <Text testID="appearance-sync-hint" class="px-1 text-[13px] leading-snug text-destructive">
          {`暂时没同步到云端，已先在这台设备上生效：${props.syncError ?? ""}`}
        </Text>
      </If>
    </View>
  );
}
