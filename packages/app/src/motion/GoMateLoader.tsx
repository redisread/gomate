import { createMotion, effect, reduceMotion, Text, View } from "nsh";

export interface GoMateLoaderProps {
  testID?: string;
  label?: string;
  hint?: string;
  compact?: boolean;
  class?: string;
}

const DOT_STAGGER_MS = 140;
const DOT_CYCLE_MS = 920;
const PULSE_CYCLE_MS = 1400;

function usePulseStyle(active: () => boolean) {
  const pulse = createMotion();
  effect(() => {
    const enabled = active() && !reduceMotion();
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (!enabled) {
        pulse.reset();
        return;
      }
      void pulse.play({
        duration: PULSE_CYCLE_MS,
        iterations: "infinite",
        frameRate: 30,
        keyframes: [
          { opacity: 0.58, easing: "easeInOut" },
          { opacity: 0.94, easing: "easeInOut" },
          { opacity: 0.58 },
        ],
      });
    });
    return () => {
      cancelled = true;
      queueMicrotask(() => {
        pulse.stop();
      });
    };
  });
  return pulse.style;
}

function useWaveDots(count: number, travelY: number, cycleMs: number) {
  const motions = Array.from({ length: count }, () => createMotion());
  effect(() => {
    const reduced = reduceMotion();
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (reduced) {
        for (const motion of motions) motion.reset();
        return;
      }
      motions.forEach((motion, index) => {
        void motion.play({
          duration: cycleMs,
          delay: index * DOT_STAGGER_MS,
          iterations: "infinite",
          frameRate: 60,
          keyframes: [
            { opacity: 0.45, translateY: 0, easing: "easeInOut" },
            { opacity: 1, translateY: -travelY, easing: "easeInOut" },
            { opacity: 0.55, translateY: 0, easing: "easeInOut" },
            { opacity: 0.45, translateY: 0 },
          ],
        });
      });
    });
    return () => {
      cancelled = true;
      queueMicrotask(() => {
        for (const motion of motions) motion.stop();
      });
    };
  });
  return motions;
}

/**
 * Warm brand loading indicator: three sunlit bouncing dots with a contextual
 * short label. Animates only transform and opacity, and stays calm when
 * reduceMotion() is enabled.
 */
export function GoMateLoader(props: GoMateLoaderProps) {
  const label = props.label ?? "加载中…";
  const compact = props.compact === true;
  const dots = useWaveDots(3, compact ? 3 : 6, DOT_CYCLE_MS);
  const dotSize = compact ? "h-1.5 w-1.5" : "h-2.5 w-2.5";

  return (
    <View
      testID={props.testID}
      role="status"
      accessibilityLabel={label}
      class={
        props.class ??
        (compact
          ? "flex-row items-center justify-center gap-2"
          : "items-center justify-center gap-3 py-6")
      }
    >
      <View
        class={
          compact
            ? "flex-row items-center gap-1"
            : "flex-row items-center gap-2 rounded-(--radius-chip) bg-(--amber-soft) px-4 py-2.5"
        }
      >
        <View class={`${dotSize} rounded-full bg-primary`} style={dots[0]?.style} />
        <View class={`${dotSize} rounded-full bg-(--ink-2)`} style={dots[1]?.style} />
        <View class={`${dotSize} rounded-full bg-primary`} style={dots[2]?.style} />
      </View>
      <Text
        class={
          compact
            ? "text-sm font-semibold text-muted-foreground"
            : "text-sm font-medium text-muted-foreground"
        }
      >
        {label}
      </Text>
      {props.hint !== undefined && props.hint.length > 0 && (
        <Text class="text-xs text-muted-foreground">{props.hint}</Text>
      )}
    </View>
  );
}

export interface InlineLoaderProps {
  testID?: string;
  label?: string;
}

/** Compact inline loader for list footer "load more" buttons. */
export function InlineLoader(props: InlineLoaderProps) {
  const label = props.label ?? "加载中…";
  const dots = useWaveDots(3, 2.5, 760);

  return (
    <View
      testID={props.testID}
      role="status"
      accessibilityLabel={label}
      class="flex-row items-center justify-center gap-2"
    >
      <View class="flex-row items-center gap-1">
        <View class="h-1.5 w-1.5 rounded-full bg-primary opacity-80" style={dots[0]?.style} />
        <View class="h-1.5 w-1.5 rounded-full bg-(--ink-2) opacity-80" style={dots[1]?.style} />
        <View class="h-1.5 w-1.5 rounded-full bg-primary opacity-80" style={dots[2]?.style} />
      </View>
      <Text class="text-sm font-semibold text-(--ink-2)">{label}</Text>
    </View>
  );
}

export interface CardSkeletonListProps {
  testID?: string;
  label?: string;
  count?: number;
  variant?: "activity" | "place";
}

/**
 * Softly breathing warm skeleton cards matching Activity/Place card geometry to
 * minimize layout shift while data loads.
 */
export function CardSkeletonList(props: CardSkeletonListProps) {
  const count = props.count ?? 3;
  const variant = props.variant ?? "activity";
  const label = props.label ?? "加载中…";
  const pulseStyle = usePulseStyle(() => true);
  const items = Array.from({ length: count }, (_, i) => i);

  return (
    <View
      testID={props.testID}
      role="status"
      accessibilityLabel={label}
      class="gap-3"
      style={pulseStyle}
    >
      {items.map(() => (
        <View class="overflow-hidden rounded-(--radius-card) border border-border bg-card p-3.5 gap-3">
          <View class="flex-row items-center gap-3">
            <View
              class={
                variant === "place"
                  ? "h-20 w-20 rounded-(--radius-field) bg-muted"
                  : "h-16 w-20 rounded-(--radius-field) bg-muted"
              }
            />
            <View class="flex-1 gap-2">
              <View class="h-4 w-3/4 rounded-full bg-muted" />
              <View class="h-3 w-1/2 rounded-full bg-muted" />
              <View class="flex-row gap-1.5 pt-0.5">
                <View class="h-5 w-14 rounded-(--radius-chip) bg-(--amber-soft)" />
                <View class="h-5 w-12 rounded-(--radius-chip) bg-muted" />
              </View>
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

export interface DetailSkeletonProps {
  testID?: string;
  label?: string;
  variant?: "activity" | "notice";
}

/** Softly breathing warm skeleton for Activity / Notice detail screens. */
export function DetailSkeleton(props: DetailSkeletonProps) {
  const variant = props.variant ?? "activity";
  const label = props.label ?? "加载中…";
  const pulseStyle = usePulseStyle(() => true);

  return (
    <View
      testID={props.testID}
      role="status"
      accessibilityLabel={label}
      class="gap-4"
      style={pulseStyle}
    >
      {variant === "activity" && <View class="h-44 w-full rounded-(--radius-card) bg-muted" />}
      <View class="gap-2.5">
        <View class="h-6 w-4/5 rounded-full bg-muted" />
        <View class="h-4 w-2/5 rounded-full bg-muted" />
      </View>
      <View class="gap-2 rounded-(--radius-card) border border-border bg-card p-4">
        <View class="h-3.5 w-full rounded-full bg-muted" />
        <View class="h-3.5 w-11/12 rounded-full bg-muted" />
        <View class="h-3.5 w-3/4 rounded-full bg-muted" />
      </View>
    </View>
  );
}
