import { Text, token, View } from "nsh";
import { activityListTime } from "../core/format";
import { activityCardStatus, hostCredit } from "../core/messages";
import type { ActivityPublic } from "../core/types";
import { PlaceCover } from "../appearance/warm-ui";

export function ActivityCard(props: {
  item: () => ActivityPublic;
  selected?: () => boolean;
  compact?: () => boolean;
  onPress: (id: string) => void;
}) {
  const item = (): ActivityPublic => props.item();
  const selected = (): boolean => props.selected?.() ?? false;
  const compact = (): boolean => props.compact?.() ?? false;
  const tone = (): "pink" | "amber" | "green" | "muted" => activityStatusTone(item());
  const coverImages = (): string[] => {
    const location = item().primary_location;
    return location.cover_image === null ? [] : [location.cover_image];
  };
  const pillBg = (): string => {
    if (tone() === "pink") return "bg-(--pink)";
    if (tone() === "amber") return "bg-(--amber-soft)";
    if (tone() === "green") return "bg-(--green-soft)";
    return "bg-muted";
  };
  const pillText = (): string => {
    if (tone() === "pink") return "text-(--pink-ink)";
    if (tone() === "amber") return "text-(--amber-ink)";
    if (tone() === "green") return "text-(--green)";
    return "text-muted-foreground";
  };
  const coverHeight = (): number => (compact() ? 112 : 120);

  return (
    <View
      testID={`activity-card-${item().id}`}
      role="button"
      accessibilityState={{ selected: selected() }}
      onPress={() => props.onPress(item().id)}
      class={
        selected()
          ? "gap-2 rounded-(--radius-card) border border-(--amber-line) bg-(--amber-soft) p-3 shadow-card active:opacity-90"
          : "gap-2 rounded-(--radius-card) border border-border bg-card p-3 shadow-card hover:border-(--amber-line) active:opacity-90"
      }
    >
      <View style={{ position: "relative", width: "100%" }}>
        <PlaceCover
          testID={`activity-cover-${item().id}`}
          place={{
            id: item().primary_location.id,
            name: item().primary_location.name,
            images: coverImages(),
          }}
          style={{
            width: "100%",
            height: coverHeight(),
            borderWidth: 1,
            borderColor: token("border"),
          }}
          monogramSize={56}
          decorSize={92}
          radius={14}
        />
        <View
          style={{ position: "absolute", top: 8, right: 8 }}
          class={`rounded-(--radius-chip) border border-border px-2.5 py-1 shadow-card ${pillBg()}`}
        >
          <Text
            testID={`activity-card-spots-${item().id}`}
            class={`text-xs font-semibold ${pillText()}`}
          >
            {activityCardStatus(item())}
          </Text>
        </View>
      </View>
      <View class="gap-1 px-0.5">
        <Text
          style={{ numberOfLines: 2, textOverflow: "ellipsis" }}
          class="text-base font-bold leading-snug text-foreground"
        >
          {item().title}
        </Text>
        <View class="min-w-0 flex-row items-center gap-1.5">
          <Text
            testID={`activity-card-time-${item().id}`}
            class="shrink-0 text-xs font-medium text-(--ink-2)"
          >
            {activityListTime(item().starts_at, item().timezone)}
          </Text>
          <Text class="shrink-0 text-xs text-muted-foreground">·</Text>
          <Text
            style={{ flex: 1, minWidth: 0, numberOfLines: 1, textOverflow: "ellipsis" }}
            class="text-xs text-muted-foreground"
          >
            {`${item().primary_location.name} · ${hostCredit(item().host.nickname)}`}
          </Text>
        </View>
      </View>
    </View>
  );
}

function activityStatusTone(item: ActivityPublic): "pink" | "amber" | "green" | "muted" {
  if (item.lifecycle !== "pending_confirmation") {
    return item.lifecycle === "confirmed" || item.lifecycle === "in_progress" ? "green" : "muted";
  }
  if (item.spots_left <= 0) return "amber";
  if (!item.recruitment_open) return "muted";
  return "pink";
}
