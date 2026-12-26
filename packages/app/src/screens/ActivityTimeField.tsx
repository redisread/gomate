import { Scroll, signal, Text, View, windowSize } from "nsh";
import { Dialog, Input } from "nsh/base";
import {
  ACTIVITY_DURATION_OPTIONS,
  calendarDays,
  dateInputFromMs,
  dateInputLabel,
  durationForDraft,
  durationLabel,
  endForDuration,
  isValidDateInput,
  monthInput,
  monthLabel,
  nextMonth,
  previousMonth,
  weekendDateInput,
  type ActivityTimeDraft,
} from "../core/activity-time-picker";

interface ActivityTimeFieldProps {
  draft: ActivityTimeDraft;
  prefix: "publish" | "edit";
  narrow: () => boolean;
  now: () => number;
  timezone: string;
}

type PickerPanel = "date" | "time";

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

function timeSummary(
  date: string,
  time: string,
  endDate: string,
  endTime: string,
  minutes: number,
): string {
  if (date.length === 0 || time.length === 0) return "选择日期和开始时间";
  const end = endTime.length > 0 ? `${endDate !== date ? "次日 " : ""}${endTime}` : "待设置";
  return `${dateInputLabel(date)} ${time} · ${durationLabel(minutes)} · 预计 ${end}`;
}

interface DatePanelProps {
  prefix: "publish" | "edit";
  initialDate: string;
  minDate: string;
  timezone: string;
  now: () => number;
  onCancel: () => void;
  onNext: (date: string) => void;
}

function validateDate(date: string, minDate: string): string | null {
  if (!isValidDateInput(date)) return "请输入有效日期，格式为 YYYY-MM-DD";
  if (date < minDate) return "不能选择今天以前的日期";
  return null;
}

function ActivityDatePanel(props: DatePanelProps) {
  const selectedDate = signal(props.initialDate);
  const calendarMonth = signal(monthInput(props.initialDate));
  const dateError = signal(validateDate(props.initialDate, props.minDate));

  function selectDate(date: string): void {
    const error = validateDate(date, props.minDate);
    if (error !== null) {
      dateError.set(error);
      return;
    }
    selectedDate.set(date);
    calendarMonth.set(monthInput(date));
    dateError.set(null);
  }

  function updateDate(date: string): void {
    selectedDate.set(date);
    calendarMonth.set(monthInput(date));
    dateError.set(validateDate(date, props.minDate));
  }

  const days = () => calendarDays(calendarMonth());

  return (
    <View testID={`${props.prefix}-time-date-panel`} class="gap-4">
      <View class="gap-1">
        <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">第一步 · 选日期</Text>
        <Text role="header" accessibilityLevel={2} class="text-xl font-extrabold text-foreground">
          哪天出发？
        </Text>
        <Text class="text-sm text-muted-foreground">不能选择今天以前的日期。</Text>
      </View>
      <View class="flex-row gap-2">
        <View
          testID={`${props.prefix}-time-shortcut-today`}
          role="button"
          accessibilityState={{ selected: selectedDate() === props.minDate }}
          onPress={() => selectDate(props.minDate)}
          class="min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) border border-(--amber-line) bg-(--amber-soft) px-3 py-2"
        >
          <Text class="text-sm font-semibold text-(--amber-ink)">今天</Text>
        </View>
        <View
          testID={`${props.prefix}-time-shortcut-weekend`}
          role="button"
          accessibilityState={{
            selected: selectedDate() === weekendDateInput(props.now(), props.timezone),
          }}
          onPress={() => selectDate(weekendDateInput(props.now(), props.timezone))}
          class="min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-3 py-2"
        >
          <Text class="text-sm font-semibold text-(--ink-2)">本周末</Text>
        </View>
      </View>
      <Input
        testID={`${props.prefix}-start-date`}
        accessibilityLabel="开始日期"
        value={selectedDate()}
        onChange={(event) => updateDate(event.value)}
        placeholder="2026-12-12"
        class={
          dateError() === null
            ? "h-11 w-full rounded-(--radius-field) border border-(--input) bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
            : "h-11 w-full rounded-(--radius-field) border border-destructive bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
        }
      />
      <If when={dateError() !== null}>
        <Text testID={`${props.prefix}-time-date-error`} class="text-sm text-destructive">
          {dateError()}
        </Text>
      </If>
      <View class="gap-2">
        <View class="flex-row items-center justify-between">
          <Text
            testID={`${props.prefix}-time-calendar-title`}
            class="text-base font-bold text-foreground"
          >
            {monthLabel(calendarMonth())}
          </Text>
          <View class="flex-row gap-1">
            <View
              testID={`${props.prefix}-time-calendar-prev`}
              role="button"
              accessibilityLabel="上个月"
              accessibilityState={{ disabled: calendarMonth() <= monthInput(props.minDate) }}
              onPress={() => {
                const previous = previousMonth(calendarMonth());
                if (previous >= monthInput(props.minDate)) calendarMonth.set(previous);
              }}
              class="h-10 w-10 items-center justify-center rounded-full active:bg-(--amber-soft)"
            >
              <Text class="text-lg text-(--ink-2)">‹</Text>
            </View>
            <View
              testID={`${props.prefix}-time-calendar-next`}
              role="button"
              accessibilityLabel="下个月"
              onPress={() => calendarMonth.set(nextMonth(calendarMonth()))}
              class="h-10 w-10 items-center justify-center rounded-full active:bg-(--amber-soft)"
            >
              <Text class="text-lg text-(--ink-2)">›</Text>
            </View>
          </View>
        </View>
        <View class="flex-row">
          <Each of={WEEKDAYS} key={(weekday) => weekday}>
            {(weekday) => (
              <View class="h-8 flex-1 items-center justify-center">
                <Text class="text-xs font-semibold text-muted-foreground">{weekday()}</Text>
              </View>
            )}
          </Each>
        </View>
        <View class="flex-row flex-wrap">
          <Each of={days()} key={(entry) => entry.date}>
            {(entry) => {
              const day = entry();
              if (day.leading) return <View class="h-10 w-[14.2857%]" />;
              const disabled = day.date < props.minDate;
              const selected = day.date === selectedDate();
              return (
                <View
                  testID={`${props.prefix}-time-calendar-day-${day.date}`}
                  role="button"
                  accessibilityLabel={`${day.date}${disabled ? "，不可选" : ""}`}
                  accessibilityState={{ disabled, selected }}
                  onPress={() => selectDate(day.date)}
                  class={
                    selected
                      ? "h-10 w-[14.2857%] items-center justify-center rounded-full bg-primary"
                      : "h-10 w-[14.2857%] items-center justify-center rounded-full active:bg-(--amber-soft)"
                  }
                >
                  <Text
                    class={
                      disabled
                        ? "text-sm text-muted-foreground opacity-40"
                        : selected
                          ? "text-sm font-bold text-primary-foreground"
                          : "text-sm text-foreground"
                    }
                  >
                    {String(day.day)}
                  </Text>
                </View>
              );
            }}
          </Each>
        </View>
      </View>
      <View class="flex-row gap-2 border-t border-border pt-3">
        <View
          testID={`${props.prefix}-time-cancel`}
          role="button"
          onPress={props.onCancel}
          class="min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2"
        >
          <Text class="text-sm font-semibold text-(--ink-2)">取消</Text>
        </View>
        <View
          testID={`${props.prefix}-time-next`}
          role="button"
          accessibilityState={{ disabled: dateError() !== null }}
          onPress={() => {
            const error = validateDate(selectedDate(), props.minDate);
            dateError.set(error);
            if (error === null) props.onNext(selectedDate());
          }}
          class="min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) bg-primary px-4 py-2 shadow-amber"
        >
          <Text class="text-sm font-bold text-primary-foreground">下一步：选时间</Text>
        </View>
      </View>
    </View>
  );
}

interface TimePanelProps {
  prefix: "publish" | "edit";
  date: string;
  initialTime: string;
  initialDuration: number;
  timezone: string;
  onBack: (time: string, duration: number) => void;
  onDone: (time: string, duration: number) => void;
}

function ActivityTimePanel(props: TimePanelProps) {
  const startTime = signal(props.initialTime);
  const duration = signal(props.initialDuration);
  const customDuration = signal(String(props.initialDuration));
  const durationError = signal<string | null>(null);

  function setDuration(value: number): void {
    if (!Number.isFinite(value) || value < 0) return;
    const rounded = Math.round(value);
    duration.set(rounded);
    customDuration.set(String(rounded));
    durationError.set(null);
  }

  const end = () => endForDuration(props.date, startTime(), duration(), props.timezone);
  const crossesDay = () => {
    const value = end();
    return value !== null && value.date !== props.date;
  };

  return (
    <View testID={`${props.prefix}-time-time-panel`} class="gap-4">
      <View class="gap-1">
        <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">第二步 · 定安排</Text>
        <Text role="header" accessibilityLevel={2} class="text-xl font-extrabold text-foreground">
          几点出发，玩多久？
        </Text>
        <Text class="text-sm text-muted-foreground">结束时间会根据开始时间和时长即时重算。</Text>
      </View>
      <View class="gap-1">
        <Text class="text-sm font-semibold text-(--ink-2)">开始时间</Text>
        <Input
          testID={`${props.prefix}-start-time`}
          accessibilityLabel="开始时间"
          value={startTime()}
          onChange={(event) => startTime.set(event.value)}
          placeholder="16:30"
          class="h-11 w-full rounded-(--radius-field) border border-(--input) bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
        />
      </View>
      <View class="gap-2">
        <Text class="text-sm font-semibold text-(--ink-2)">活动时长</Text>
        <View class="flex-row flex-wrap gap-2">
          <Each of={ACTIVITY_DURATION_OPTIONS} key={(option) => option.minutes}>
            {(option) => {
              const selected = () => duration() === option().minutes;
              return (
                <View
                  testID={`${props.prefix}-duration-${option().minutes}`}
                  role="button"
                  accessibilityState={{ selected: selected() }}
                  onPress={() => setDuration(option().minutes)}
                  class={
                    selected()
                      ? "min-h-11 items-center justify-center rounded-(--radius-chip) bg-primary px-3 py-2"
                      : "min-h-11 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-3 py-2"
                  }
                >
                  <Text
                    class={
                      selected()
                        ? "text-sm font-semibold text-primary-foreground"
                        : "text-sm text-(--ink-2)"
                    }
                  >
                    {option().label}
                  </Text>
                </View>
              );
            }}
          </Each>
        </View>
        <Input
          testID={`${props.prefix}-duration-custom`}
          accessibilityLabel="自定义时长，单位分钟"
          value={customDuration()}
          onChange={(event) => {
            const input = event.value.trim();
            customDuration.set(event.value);
            const value = Number(input);
            if (/^\d+$/.test(input) && Number.isFinite(value)) {
              setDuration(value);
            } else {
              durationError.set("请输入有效的分钟数");
            }
          }}
          placeholder="自定义分钟数"
          keyboardType="number-pad"
          class={
            durationError() === null
              ? "h-11 w-full rounded-(--radius-field) border border-(--input) bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
              : "h-11 w-full rounded-(--radius-field) border border-destructive bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
          }
        />
        <If when={durationError() !== null}>
          <Text testID={`${props.prefix}-duration-error`} class="text-sm text-destructive">
            {durationError()}
          </Text>
        </If>
      </View>
      <View
        testID={`${props.prefix}-time-end-preview`}
        class="gap-1 rounded-(--radius-card) bg-(--amber-soft) p-4"
      >
        <Text class="text-xs font-semibold text-(--amber-ink)">预计结束</Text>
        <Text class="text-lg font-bold text-foreground">
          {end() === null
            ? "填写开始时间后显示"
            : `${crossesDay() ? "次日 " : ""}${end()?.time ?? ""}`}
        </Text>
        <Text class="text-sm text-muted-foreground">
          {end() === null ? "" : `${dateInputLabel(props.date)} · ${durationLabel(duration())}`}
        </Text>
      </View>
      <View class="flex-row gap-2 border-t border-border pt-3">
        <View
          testID={`${props.prefix}-time-back`}
          role="button"
          onPress={() => props.onBack(startTime(), duration())}
          class="min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2"
        >
          <Text class="text-sm font-semibold text-(--ink-2)">上一步</Text>
        </View>
        <View
          testID={`${props.prefix}-time-done`}
          role="button"
          accessibilityState={{
            disabled: end() === null || startTime().length === 0 || durationError() !== null,
          }}
          onPress={() => {
            if (end() !== null && startTime().length > 0 && durationError() === null)
              props.onDone(startTime(), duration());
          }}
          class="min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) bg-primary px-4 py-2 shadow-amber"
        >
          <Text class="text-sm font-bold text-primary-foreground">完成</Text>
        </View>
      </View>
    </View>
  );
}

export function ActivityTimeField(props: ActivityTimeFieldProps) {
  const panel = signal<PickerPanel>("date");
  const dialogOpen = signal(false);
  const dateSeed = signal("");
  const timeSeed = signal("");
  const durationSeed = signal(120);

  const minDate = () => dateInputFromMs(props.now(), props.timezone);
  const currentDuration = () =>
    durationForDraft(
      props.draft.startDate(),
      props.draft.startTime(),
      props.draft.endDate(),
      props.draft.endTime(),
      props.timezone,
    );
  const summary = () =>
    timeSummary(
      props.draft.startDate(),
      props.draft.startTime(),
      props.draft.endDate(),
      props.draft.endTime(),
      currentDuration(),
    );

  function openPicker(): void {
    const date = props.draft.startDate() || minDate();
    const time = props.draft.startTime() || "09:00";
    dateSeed.set(date);
    timeSeed.set(time);
    durationSeed.set(currentDuration());
    panel.set("date");
    dialogOpen.set(true);
  }

  function closePicker(): void {
    dialogOpen.set(false);
  }

  function commitTime(date: string, time: string, duration: number): void {
    const end = endForDuration(date, time, duration, props.timezone);
    if (end === null) return;
    props.draft.setStartDate(date);
    props.draft.setStartTime(time);
    props.draft.setEndDate(end.date);
    props.draft.setEndTime(end.time);
    closePicker();
  }

  return (
    <View class="gap-1">
      <Text class="text-sm font-semibold text-(--ink-2)">活动时间 *</Text>
      <View
        testID={`${props.prefix}-time-summary`}
        role="button"
        accessibilityLabel="编辑活动时间"
        onPress={openPicker}
        class="min-h-20 gap-1 rounded-(--radius-card) border border-(--input) bg-card p-4 active:bg-(--amber-soft)"
      >
        <Text class="text-xs font-semibold text-(--amber-ink)">活动时间</Text>
        <Text
          testID={`${props.prefix}-time-summary-value`}
          class="text-base font-bold text-foreground"
        >
          {summary()}
        </Text>
        <Text class="text-xs text-muted-foreground">点击修改日期、开始时间和活动时长</Text>
      </View>
      <If when={dialogOpen()}>
        <Dialog
          testID={`${props.prefix}-time-dialog`}
          open={true}
          role="dialog"
          accessibilityLabel="编辑活动时间"
          onOpenChange={(event) => {
            if (!event.open) closePicker();
          }}
          class={
            props.narrow()
              ? "mt-auto w-full flex-col gap-0 overflow-hidden rounded-t-(--radius-panel) bg-card shadow-panel"
              : "mx-auto my-auto w-full max-w-[520px] flex-col gap-0 overflow-hidden rounded-(--radius-panel) bg-card shadow-panel"
          }
          style={{
            height: Math.round(windowSize().height * (props.narrow() ? 0.88 : 0.9)),
            maxHeight: Math.round(windowSize().height * (props.narrow() ? 0.88 : 0.9)),
          }}
          backdropTestID={`${props.prefix}-time-backdrop`}
          backdropClass="bg-(--overlay)"
        >
          <View class="flex-1 overflow-hidden">
            <Scroll testID={`${props.prefix}-time-scroll`} class="flex-1" contentClass="gap-4 p-5">
              <View class="flex-row items-center justify-between">
                <Text
                  testID={`${props.prefix}-time-dialog-title`}
                  class="text-base font-bold text-foreground"
                >
                  编辑活动时间
                </Text>
                <View
                  testID={`${props.prefix}-time-close`}
                  role="button"
                  accessibilityLabel="关闭活动时间编辑"
                  onPress={closePicker}
                  class="h-10 w-10 items-center justify-center rounded-full active:bg-(--amber-soft)"
                >
                  <Text class="text-xl text-(--ink-2)">×</Text>
                </View>
              </View>
              <If when={panel() === "date"}>
                <ActivityDatePanel
                  prefix={props.prefix}
                  initialDate={dateSeed()}
                  minDate={minDate()}
                  timezone={props.timezone}
                  now={props.now}
                  onCancel={closePicker}
                  onNext={(date) => {
                    dateSeed.set(date);
                    panel.set("time");
                  }}
                />
              </If>
              <If when={panel() === "time"}>
                <ActivityTimePanel
                  prefix={props.prefix}
                  date={dateSeed()}
                  initialTime={timeSeed()}
                  initialDuration={durationSeed()}
                  timezone={props.timezone}
                  onBack={(time, duration) => {
                    timeSeed.set(time);
                    durationSeed.set(duration);
                    panel.set("date");
                  }}
                  onDone={(time, duration) => commitTime(dateSeed(), time, duration)}
                />
              </If>
            </Scroll>
          </View>
        </Dialog>
      </If>
    </View>
  );
}
