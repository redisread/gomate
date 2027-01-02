import { Scroll, Text, View } from "nsh";
import { Input } from "nsh/base";
import {
  changedFieldLabels,
  validateActivityDraft,
  type ActivityDraft,
  type DraftError,
  type ValidDraft,
} from "../core/activity-form";
import { activityDateLine, activityTimeRange } from "../core/format";
import { ACTIVITY_TYPES, EDIT_COPY, PUBLISH_COPY, activityTypeLabel } from "../core/messages";
import type { ActivityTimeDraft } from "../core/activity-time-picker";
import type { Route, RouteInput } from "../navigation/routes";
import type { ActivityDetail, Tag } from "../core/types";
import { ActivityTimeField } from "./ActivityTimeField";
import { CalendarIcon, CheckIcon, ChevronRightIcon, ClockIcon, PinIcon, UsersIcon } from "./icons";

export interface DraftAccessors extends ActivityTimeDraft {
  title: () => string;
  setTitle: (value: string) => void;
  locationLabel: () => string;
  locationsError: () => string | null;
  capacity: () => string;
  setCapacity: (value: string) => void;
  type: () => string;
  setType: (value: string) => void;
  tags: () => Tag[];
  tagIds: () => string[];
  toggleTag: (id: string) => void;
  multiStop: () => boolean;
  setMultiStop: (value: boolean) => void;
  description: () => string;
  setDescription: (value: string) => void;
  onOpenLocationPicker: () => void;
}

export interface PublishScreenProps {
  draft: DraftAccessors;
  signedIn: () => boolean;
  navigate: (input: RouteInput) => void;
  currentDraft: () => ActivityDraft;
  step: () => "form" | "review" | "done";
  busy: () => boolean;
  error: () => DraftError | null;
  result: () => ActivityDetail | null;
  onNextStep: () => void;
  onSubmit: () => void;
  onBackToForm: () => void;
  now: () => number;
  narrow: () => boolean;
}

export interface EditScreenProps {
  draft: DraftAccessors;
  signedIn: () => boolean;
  navigate: (input: RouteInput) => void;
  route: () => Route;
  editId: () => string | null;
  original: () => ActivityDetail | null;
  loading: () => boolean;
  loadError: () => string | null;
  step: () => "form" | "review";
  busy: () => boolean;
  error: () => DraftError | null;
  errorReload: () => boolean;
  keyLocked: () => boolean;
  currentDraft: () => ActivityDraft;
  onNextStep: () => void;
  onSubmit: () => void;
  onReload: () => void;
  onStepForm: () => void;
  onBackToForm: () => void;
  now: () => number;
  narrow: () => boolean;
}

function StepBar(props: { current: 1 | 2; secondLabel: string }) {
  const stepTwoActive = props.current === 2;
  return (
    <View class="flex-row items-center gap-2 rounded-full border border-border bg-card px-3 py-2 shadow-card">
      <View class="flex-row items-center gap-2">
        <View
          class={
            !stepTwoActive
              ? "h-6 w-6 items-center justify-center rounded-full bg-primary"
              : "h-6 w-6 items-center justify-center rounded-full bg-(--green-soft)"
          }
        >
          <If when={!stepTwoActive}>
            <Text class="text-xs font-extrabold text-primary-foreground">1</Text>
          </If>
          <If when={stepTwoActive}>
            <CheckIcon />
          </If>
        </View>
        <Text
          class={
            !stepTwoActive
              ? "text-xs font-bold text-foreground"
              : "text-xs font-medium text-muted-foreground"
          }
        >
          填写信息
        </Text>
      </View>
      <View
        class={
          stepTwoActive
            ? "h-0.5 flex-1 rounded-full bg-(--amber-line)"
            : "h-0.5 flex-1 rounded-full bg-border"
        }
      />
      <View class="flex-row items-center gap-2">
        <View
          class={
            stepTwoActive
              ? "h-6 w-6 items-center justify-center rounded-full bg-primary"
              : "h-6 w-6 items-center justify-center rounded-full bg-muted"
          }
        >
          <Text
            class={
              stepTwoActive
                ? "text-xs font-extrabold text-primary-foreground"
                : "text-xs font-bold text-muted-foreground"
            }
          >
            2
          </Text>
        </View>
        <Text
          class={
            stepTwoActive
              ? "text-xs font-bold text-foreground"
              : "text-xs font-medium text-muted-foreground"
          }
        >
          {props.secondLabel}
        </Text>
      </View>
    </View>
  );
}

function loginGate(
  navigate: (input: RouteInput) => void,
  title: string,
  prompt: string,
  nextPath: string,
) {
  return (
    <View class="gap-4 rounded-(--radius-card) border border-border bg-card p-6 shadow-card">
      <Text
        role="header"
        accessibilityLevel={1}
        class="text-2xl font-extrabold tracking-tight text-foreground"
      >
        {title}
      </Text>
      <Text class="text-sm leading-relaxed text-muted-foreground">{prompt}</Text>
      <View
        testID="require-login"
        role="button"
        onPress={() => navigate({ name: "login", next: nextPath, mode: "sign-in" })}
        class="min-h-12 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
      >
        <Text class="text-base font-bold text-primary-foreground">登录</Text>
      </View>
    </View>
  );
}

function draftScheduleText(draft: DraftAccessors): string {
  return `${draft.startDate()} ${draft.startTime()} — ${draft.endDate()} ${draft.endTime()}`;
}

function draftTagNames(draft: DraftAccessors, ids: string[]): string {
  const names = draft
    .tags()
    .filter((tag) => ids.includes(tag.id))
    .map((tag) => tag.name);
  return names.length > 0 ? names.join("、") : "未选标签";
}

function MultiStopSwitch(props: {
  prefix: "publish" | "edit";
  value: () => boolean;
  onToggle: () => void;
}) {
  return (
    <View
      testID={`${props.prefix}-multi-stop`}
      role="button"
      accessibilityState={{ selected: props.value() }}
      onPress={props.onToggle}
      class={
        props.value()
          ? "min-h-12 flex-row items-center justify-between gap-3 rounded-(--radius-field) border border-(--amber-line) bg-(--amber-soft) px-3.5 py-2.5 active:opacity-85"
          : "min-h-12 flex-row items-center justify-between gap-3 rounded-(--radius-field) border border-border bg-muted/40 px-3.5 py-2.5 active:opacity-85"
      }
    >
      <View class="min-w-0 flex-1 gap-0.5">
        <Text class="text-sm font-bold text-foreground">{PUBLISH_COPY.multiStopLabel}</Text>
        <Text class="text-xs leading-snug text-muted-foreground">{PUBLISH_COPY.multiStopHint}</Text>
      </View>
      <View
        class={
          props.value()
            ? "h-7 w-12 shrink-0 justify-center rounded-full bg-primary p-0.5"
            : "h-7 w-12 shrink-0 justify-center rounded-full bg-border p-0.5"
        }
      >
        <View
          class="h-6 w-6 rounded-full bg-card shadow-card"
          style={{
            transform: props.value() ? "translateX(20px)" : "translateX(0px)",
          }}
        />
      </View>
    </View>
  );
}

function draftFields(
  draft: DraftAccessors,
  prefix: "publish" | "edit",
  keyLocked: boolean,
  narrow: () => boolean,
  now: () => number,
  timezone: string,
) {
  return (
    <View class="gap-4">
      {/* Group 1: 时间与地点 */}
      <View class="gap-3.5 rounded-(--radius-card) border border-border bg-card p-4 shadow-card">
        <View class="flex-row items-center gap-2 border-b border-(--line-2) pb-2.5">
          <CalendarIcon />
          <Text class="text-sm font-extrabold text-foreground">时间与地点</Text>
        </View>

        <View class="gap-1.5">
          <Text class="text-xs font-bold text-(--ink-2)">{PUBLISH_COPY.titleLabel}</Text>
          <Input
            testID={`${prefix}-title`}
            value={draft.title()}
            onChange={(e) => draft.setTitle(e.value)}
            placeholder={PUBLISH_COPY.titlePlaceholder}
            class="h-11 w-full rounded-(--radius-field) border border-(--input) bg-card px-3.5 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
          />
        </View>

        <View class="gap-1.5">
          <Text class="text-xs font-bold text-(--ink-2)">
            {keyLocked ? EDIT_COPY.lockedLocationLabel : PUBLISH_COPY.locationLabel}
          </Text>
          <If when={keyLocked}>
            <View class="min-h-11 flex-row items-center gap-2 rounded-(--radius-field) border border-border bg-muted px-3.5 py-2">
              <PinIcon />
              <Text testID={`${prefix}-location`} class="text-sm font-medium text-foreground">
                {draft.locationLabel()}
              </Text>
            </View>
          </If>
          <If when={!keyLocked}>
            <View
              testID={`${prefix}-location`}
              role="button"
              onPress={draft.onOpenLocationPicker}
              class="min-h-11 flex-row items-center justify-between gap-2 rounded-(--radius-field) border border-(--input) bg-card px-3.5 py-2 active:bg-(--amber-soft)"
            >
              <View class="min-w-0 flex-1 flex-row items-center gap-2">
                <PinIcon />
                <Text
                  style={{ flex: 1, minWidth: 0, numberOfLines: 1, textOverflow: "ellipsis" }}
                  class="text-sm font-medium text-foreground"
                >
                  {draft.locationLabel()}
                </Text>
              </View>
              <ChevronRightIcon />
            </View>
          </If>
          <If when={draft.locationsError() !== null}>
            <Text testID={`${prefix}-locations-error`} class="text-xs text-destructive">
              {draft.locationsError() ?? ""}
            </Text>
          </If>
        </View>

        <If when={keyLocked}>
          <View class="gap-1.5">
            <Text class="text-xs font-bold text-(--ink-2)">{EDIT_COPY.lockedScheduleLabel}</Text>
            <View class="min-h-11 flex-row items-center gap-2 rounded-(--radius-field) border border-border bg-muted px-3.5 py-2">
              <ClockIcon />
              <Text testID={`${prefix}-schedule`} class="text-sm font-medium text-foreground">
                {draftScheduleText(draft)}
              </Text>
            </View>
          </View>
        </If>
        <If when={!keyLocked}>
          <ActivityTimeField
            draft={draft}
            prefix={prefix}
            narrow={narrow}
            now={now}
            timezone={timezone}
          />
        </If>
      </View>

      {/* Group 2: 玩法与规模 */}
      <View class="gap-3.5 rounded-(--radius-card) border border-border bg-card p-4 shadow-card">
        <View class="flex-row items-center gap-2 border-b border-(--line-2) pb-2.5">
          <UsersIcon />
          <Text class="text-sm font-extrabold text-foreground">玩法与规模</Text>
        </View>

        <View class="gap-1.5">
          <Text class="text-xs font-bold text-(--ink-2)">{PUBLISH_COPY.capacityLabel}</Text>
          <Input
            testID={`${prefix}-capacity`}
            value={draft.capacity()}
            onChange={(e) => draft.setCapacity(e.value)}
            placeholder={PUBLISH_COPY.capacityPlaceholder}
            keyboardType="number-pad"
            class="h-11 w-full rounded-(--radius-field) border border-(--input) bg-card px-3.5 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
          />
        </View>

        <View class="gap-2">
          <View class="flex-row items-center justify-between">
            <Text class="text-xs font-bold text-(--ink-2)">{PUBLISH_COPY.typeLabel}</Text>
            <Text class="text-xs text-muted-foreground">{PUBLISH_COPY.typeSingle}</Text>
          </View>
          <View class="flex-row flex-wrap gap-2">
            <Each of={ACTIVITY_TYPES} key={(entry) => entry.value}>
              {(entry) => (
                <View
                  testID={`${prefix}-type-${entry().value}`}
                  role="button"
                  accessibilityState={{ selected: draft.type() === entry().value }}
                  onPress={() => draft.setType(entry().value)}
                  class={
                    draft.type() === entry().value
                      ? "min-h-10 items-center justify-center rounded-(--radius-chip) border border-(--amber-line) bg-(--amber-soft) px-3.5 py-2"
                      : "min-h-10 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-3.5 py-2 active:bg-(--amber-soft)"
                  }
                >
                  <Text
                    class={
                      draft.type() === entry().value
                        ? "text-sm font-bold text-(--amber-ink)"
                        : "text-sm text-(--ink-2)"
                    }
                  >
                    {entry().label}
                  </Text>
                </View>
              )}
            </Each>
          </View>
        </View>

        <View class="gap-2">
          <Text class="text-xs text-muted-foreground">{PUBLISH_COPY.tagsMulti}</Text>
          <If when={draft.tags().length === 0}>
            <Text testID={`${prefix}-tags-empty`} class="text-xs text-muted-foreground">
              {PUBLISH_COPY.tagsEmpty}
            </Text>
          </If>
          <View class="flex-row flex-wrap gap-2">
            <Each of={draft.tags()} key={(entry) => entry.id}>
              {(entry) => (
                <View
                  testID={`${prefix}-tag-${entry().id}`}
                  role="button"
                  accessibilityState={{ selected: draft.tagIds().includes(entry().id) }}
                  onPress={() => draft.toggleTag(entry().id)}
                  class={
                    draft.tagIds().includes(entry().id)
                      ? "min-h-9 items-center justify-center rounded-(--radius-chip) border border-(--amber-line) bg-(--amber-soft) px-3.5 py-1.5"
                      : "min-h-9 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-3.5 py-1.5 active:bg-(--amber-soft)"
                  }
                >
                  <Text
                    class={
                      draft.tagIds().includes(entry().id)
                        ? "text-xs font-bold text-(--amber-ink)"
                        : "text-xs font-medium text-(--ink-2)"
                    }
                  >
                    {entry().name}
                  </Text>
                </View>
              )}
            </Each>
          </View>
        </View>

        <MultiStopSwitch
          prefix={prefix}
          value={draft.multiStop}
          onToggle={() => draft.setMultiStop(!draft.multiStop())}
        />
      </View>

      {/* Group 3: 活动说明 */}
      <View class="gap-2.5 rounded-(--radius-card) border border-border bg-card p-4 shadow-card">
        <Text class="text-sm font-extrabold text-foreground">{PUBLISH_COPY.descriptionLabel}</Text>
        <Input
          testID={`${prefix}-description`}
          value={draft.description()}
          onChange={(e) => draft.setDescription(e.value)}
          placeholder={PUBLISH_COPY.descriptionPlaceholder}
          multiline={true}
          class="min-h-28 w-full rounded-(--radius-field) border border-(--input) bg-card px-3.5 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
        />
      </View>
    </View>
  );
}

function draftSummaryCard(
  draft: DraftAccessors,
  prefix: string,
  value: ValidDraft,
  timezone: string,
  nowMs: number,
) {
  return (
    <View
      testID={`${prefix}-summary`}
      class="gap-3.5 rounded-(--radius-card) border border-border bg-card p-5 shadow-card"
    >
      <View class="gap-1 border-b border-(--line-2) pb-3">
        <Text testID={`${prefix}-summary-title`} class="text-lg font-extrabold text-foreground">
          {value.title}
        </Text>
        <View class="flex-row flex-wrap items-center gap-2">
          <View class="rounded-(--radius-chip) bg-(--amber-soft) px-2.5 py-0.5">
            <Text testID={`${prefix}-summary-type`} class="text-xs font-bold text-(--amber-ink)">
              {`主要玩法　${activityTypeLabel(value.type)}`}
            </Text>
          </View>
          <If when={value.is_multi_stop}>
            <View class="rounded-(--radius-chip) bg-muted px-2.5 py-0.5">
              <Text
                testID={`${prefix}-summary-multi-stop`}
                class="text-xs font-medium text-muted-foreground"
              >
                {PUBLISH_COPY.multiStopLabel}
              </Text>
            </View>
          </If>
        </View>
      </View>

      <View class="gap-2.5">
        <View class="flex-row items-center gap-2.5">
          <CalendarIcon />
          <Text testID={`${prefix}-summary-date`} class="text-sm font-medium text-foreground">
            {activityDateLine(value.starts_at, timezone, nowMs)}
          </Text>
        </View>
        <View class="flex-row items-center gap-2.5">
          <ClockIcon />
          <Text testID={`${prefix}-summary-time`} class="text-sm font-bold text-foreground">
            {activityTimeRange(value.starts_at, value.ends_at, timezone)}
          </Text>
        </View>
        <View class="flex-row items-center gap-2.5">
          <PinIcon />
          <Text testID={`${prefix}-summary-location`} class="text-sm text-foreground">
            {`主地点　${draft.locationLabel()}`}
          </Text>
        </View>
        <View class="flex-row items-center gap-2.5">
          <UsersIcon />
          <Text testID={`${prefix}-summary-capacity`} class="text-sm text-foreground">
            {`计划人数 ${value.capacity} 人`}
          </Text>
        </View>
      </View>

      <View class="gap-1.5 border-t border-(--line-2) pt-3">
        <Text testID={`${prefix}-summary-tags`} class="text-xs text-muted-foreground">
          {`标签　${draftTagNames(draft, value.tag_ids)}`}
        </Text>
        <Text
          testID={`${prefix}-summary-description`}
          class="text-sm leading-relaxed text-foreground"
        >
          {value.description.length > 0 ? value.description : PUBLISH_COPY.noDescription}
        </Text>
      </View>
    </View>
  );
}

function draftErrorBlock(
  prefix: string,
  error: DraftError | null,
  withReload: boolean,
  errorReload: () => boolean,
  onReload?: () => void,
) {
  return (
    <If when={error !== null}>
      <View
        testID={`${prefix}-error`}
        class="gap-1.5 rounded-(--radius-card) border border-destructive bg-card p-3.5 shadow-card"
      >
        <Text class="text-sm font-bold text-destructive">{error?.title ?? ""}</Text>
        <If when={(error?.hint ?? "").length > 0}>
          <Text class="text-xs leading-relaxed text-muted-foreground">{error?.hint ?? ""}</Text>
        </If>
        <If when={withReload && errorReload()}>
          <View
            testID={`${prefix}-reload`}
            role="button"
            onPress={() => {
              onReload?.();
            }}
            class="mt-1 min-h-10 self-start items-center justify-center rounded-(--radius-chip) border border-border bg-card px-4 py-1.5 active:bg-(--amber-soft)"
          >
            <Text class="text-xs font-semibold text-(--ink-2)">{EDIT_COPY.reload}</Text>
          </View>
        </If>
      </View>
    </If>
  );
}

export function PublishScreen(props: PublishScreenProps) {
  function publishContent() {
    if (!props.signedIn()) {
      return loginGate(
        props.navigate,
        PUBLISH_COPY.loginTitle,
        PUBLISH_COPY.loginPrompt,
        "/activities/new",
      );
    }
    if (props.step() === "done") return publishSuccessContent();
    if (props.step() === "review") return publishReviewContent();
    return publishFormContent();
  }

  function publishFormContent() {
    return (
      <View class="gap-4">
        <View class="gap-1">
          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            {PUBLISH_COPY.formEyebrow}
          </Text>
          <Text
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {PUBLISH_COPY.formTitle}
          </Text>
        </View>
        <StepBar current={1} secondLabel="确认发布" />
        {draftFields(props.draft, "publish", false, props.narrow, props.now, "Asia/Shanghai")}
        {draftErrorBlock("publish", props.error(), false, () => false)}
        <View class="gap-2.5 pt-1">
          <View
            testID="publish-next"
            role="button"
            accessibilityState={{ disabled: props.busy() }}
            onPress={props.onNextStep}
            class="min-h-12 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">{PUBLISH_COPY.next}</Text>
          </View>
          <View
            testID="publish-cancel"
            role="button"
            onPress={() => props.navigate({ name: "trips" })}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border border-border bg-card px-5 py-2.5 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{PUBLISH_COPY.cancel}</Text>
          </View>
        </View>
      </View>
    );
  }

  function publishReviewContent() {
    const checked = validateActivityDraft(props.currentDraft(), "Asia/Shanghai");
    if (!checked.ok) return publishFormContent();
    return (
      <View class="gap-4">
        <View class="gap-1">
          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            {PUBLISH_COPY.reviewEyebrow}
          </Text>
          <Text
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {PUBLISH_COPY.reviewTitle}
          </Text>
        </View>
        <StepBar current={2} secondLabel="确认发布" />
        {draftSummaryCard(props.draft, "publish", checked.value, "Asia/Shanghai", props.now())}
        <View class="gap-1 rounded-(--radius-field) border border-(--amber-line) bg-(--amber-soft) px-3.5 py-2.5">
          <Text testID="publish-review-note" class="text-xs leading-relaxed text-(--amber-ink)">
            {PUBLISH_COPY.reviewNote}
          </Text>
          <Text class="text-xs text-(--ink-2)">{PUBLISH_COPY.reviewPublishNote}</Text>
          <Text testID="publish-unpublished" class="text-xs text-muted-foreground">
            {PUBLISH_COPY.unpublished}
          </Text>
        </View>
        {draftErrorBlock("publish", props.error(), false, () => false)}
        <View class="gap-2.5 pt-1">
          <View
            testID="publish-submit"
            role="button"
            accessibilityState={{ disabled: props.busy() }}
            onPress={props.onSubmit}
            class="min-h-12 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {props.busy() ? PUBLISH_COPY.submitting : PUBLISH_COPY.submit}
            </Text>
          </View>
          <View
            testID="publish-back"
            role="button"
            onPress={props.onBackToForm}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border border-border bg-card px-5 py-2.5 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{PUBLISH_COPY.back}</Text>
          </View>
        </View>
      </View>
    );
  }

  function publishSuccessContent() {
    const created = props.result();
    const timezone = created?.timezone || "Asia/Shanghai";
    return (
      <View class="gap-4">
        <View class="items-center gap-3 rounded-(--radius-card) border border-border bg-card px-5 py-7 shadow-card">
          <View class="h-14 w-14 items-center justify-center rounded-full bg-(--green-soft)">
            <CheckIcon />
          </View>
          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            {PUBLISH_COPY.successEyebrow}
          </Text>
          <Text
            testID="publish-success-title"
            role="header"
            accessibilityLevel={1}
            class="text-center text-2xl font-extrabold tracking-tight text-foreground"
          >
            {PUBLISH_COPY.successTitle}
          </Text>
          <Text
            testID="publish-success-body"
            class="max-w-[340px] text-center text-sm leading-relaxed text-muted-foreground"
          >
            {PUBLISH_COPY.successBody}
          </Text>
        </View>

        <View
          testID="publish-success-summary"
          class="gap-2.5 rounded-(--radius-card) border border-border bg-card p-4 shadow-card"
        >
          <Text class="text-base font-extrabold text-foreground">{created?.title ?? ""}</Text>
          <View class="flex-row items-center gap-2">
            <CalendarIcon />
            <Text class="text-sm text-foreground">
              {activityDateLine(created?.starts_at ?? "", timezone, props.now())}
            </Text>
          </View>
          <View class="flex-row items-center gap-2">
            <ClockIcon />
            <Text class="text-sm font-bold text-foreground">
              {activityTimeRange(created?.starts_at ?? "", created?.ends_at ?? "", timezone)}
            </Text>
          </View>
          <View class="flex-row items-center gap-2">
            <PinIcon />
            <Text class="text-sm text-foreground">
              {`主地点　${created?.primary_location.name ?? ""}`}
            </Text>
          </View>
        </View>

        <View class="gap-2.5 pt-1">
          <View
            testID="publish-manage"
            role="button"
            onPress={() => {
              const id = props.result()?.id;
              if (id) props.navigate({ name: "activity", id });
            }}
            class="min-h-12 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">{PUBLISH_COPY.manage}</Text>
          </View>
          <View
            testID="publish-view"
            role="button"
            onPress={() => {
              const id = props.result()?.id;
              if (id) props.navigate({ name: "activity", id });
            }}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border border-border bg-card px-5 py-2.5 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{PUBLISH_COPY.viewPublic}</Text>
          </View>
        </View>
      </View>
    );
  }

  return (
    <Scroll testID="publish-scroll" class="flex-1" contentClass="p-4 pb-10">
      <View class="w-full max-w-[600px] self-center gap-4">{publishContent()}</View>
    </Scroll>
  );
}

export function EditScreen(props: EditScreenProps) {
  function editContent() {
    const cur = props.route();
    const id = props.editId() ?? (cur.name === "activity_edit" ? cur.id : null);
    if (!props.signedIn()) {
      return loginGate(
        props.navigate,
        EDIT_COPY.loginTitle,
        EDIT_COPY.loginPrompt,
        id !== null ? `/activities/${encodeURIComponent(id)}/edit` : "/trips",
      );
    }
    if (props.loading()) {
      return (
        <View class="items-center rounded-(--radius-card) border border-border bg-card p-6 shadow-card">
          <Text testID="edit-loading" class="text-sm text-muted-foreground">
            {EDIT_COPY.loading}
          </Text>
        </View>
      );
    }
    if (props.loadError() !== null) {
      return (
        <View class="gap-3 rounded-(--radius-card) border border-border bg-card p-5 shadow-card">
          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            {EDIT_COPY.eyebrow}
          </Text>
          <Text
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {EDIT_COPY.title}
          </Text>
          <Text testID="edit-load-error" class="text-sm text-destructive">
            {props.loadError() ?? ""}
          </Text>
          <View
            testID="edit-back-activity"
            role="button"
            onPress={() => {
              if (id !== null) props.navigate({ name: "activity", id });
              else props.navigate({ name: "trips" });
            }}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border border-border bg-card px-5 py-2.5 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{EDIT_COPY.backToActivity}</Text>
          </View>
        </View>
      );
    }
    if (props.step() === "review") return editReviewContent();
    const original = props.original();
    return (
      <View class="gap-4">
        <View class="gap-1">
          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            {EDIT_COPY.eyebrow}
          </Text>
          <Text
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {EDIT_COPY.title}
          </Text>
        </View>
        <StepBar current={1} secondLabel="确认修改" />
        <If when={props.keyLocked()}>
          <View class="rounded-(--radius-field) border border-(--amber-line) bg-(--amber-soft) px-3.5 py-2.5">
            <Text testID="edit-locked-note" class="text-xs font-medium text-(--amber-ink)">
              {EDIT_COPY.lockedHint}
            </Text>
          </View>
        </If>
        {draftFields(
          props.draft,
          "edit",
          props.keyLocked(),
          props.narrow,
          props.now,
          original?.timezone || "Asia/Shanghai",
        )}
        {draftErrorBlock("edit", props.error(), true, props.errorReload, props.onReload)}
        <View class="gap-2.5 pt-1">
          <View
            testID="edit-next"
            role="button"
            accessibilityState={{ disabled: props.busy() }}
            onPress={props.onNextStep}
            class="min-h-12 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">{EDIT_COPY.next}</Text>
          </View>
          <View
            testID="edit-cancel"
            role="button"
            onPress={() => {
              if (original !== null) props.navigate({ name: "activity", id: original.id });
              else props.navigate({ name: "trips" });
            }}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border border-border bg-card px-5 py-2.5 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{EDIT_COPY.cancel}</Text>
          </View>
        </View>
      </View>
    );
  }

  function editReviewContent() {
    const original = props.original();
    if (original === null) {
      return (
        <View class="items-center rounded-(--radius-card) border border-border bg-card p-6 shadow-card">
          <Text testID="edit-loading" class="text-sm text-muted-foreground">
            {EDIT_COPY.loading}
          </Text>
        </View>
      );
    }
    const timezone = original.timezone || "Asia/Shanghai";
    const checked = validateActivityDraft(props.currentDraft(), timezone);
    if (!checked.ok) {
      return (
        <View class="gap-4">
          {draftErrorBlock("edit", checked.error, false, props.errorReload, props.onReload)}
          <View
            testID="edit-back"
            role="button"
            onPress={props.onStepForm}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border border-border bg-card px-5 py-2.5 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{EDIT_COPY.back}</Text>
          </View>
        </View>
      );
    }
    const value = checked.value;
    const labels = changedFieldLabels(original, value);
    const descriptionChanged = value.description !== original.description;
    return (
      <View class="gap-4">
        <View class="gap-1">
          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            {EDIT_COPY.reviewEyebrow}
          </Text>
          <Text
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {EDIT_COPY.reviewTitle}
          </Text>
        </View>
        <StepBar current={2} secondLabel="确认修改" />
        <View
          testID="edit-diff"
          class="gap-2.5 rounded-(--radius-card) border border-(--amber-line) bg-(--amber-soft) p-4 shadow-card"
        >
          <Text class="text-sm font-extrabold text-foreground">
            {`${EDIT_COPY.changedPrefix}${labels.join("、")}`}
          </Text>
          <View class="flex-row flex-wrap gap-1.5">
            <Each of={labels} key={(label) => label}>
              {(label) => (
                <View class="rounded-(--radius-chip) border border-(--amber-line) bg-card px-2.5 py-0.5">
                  <Text class="text-xs font-bold text-(--amber-ink)">{label()}</Text>
                </View>
              )}
            </Each>
          </View>
          <Text class="text-xs text-muted-foreground">{EDIT_COPY.unchangedNote}</Text>
        </View>

        <If when={descriptionChanged}>
          <View class="gap-2 rounded-(--radius-card) border border-border bg-card p-4 shadow-card">
            <View class="gap-1 rounded-(--radius-field) bg-muted p-3">
              <Text class="text-xs font-semibold text-muted-foreground">
                {EDIT_COPY.originalDescription}
              </Text>
              <Text testID="edit-old-description" class="text-sm leading-relaxed text-foreground">
                {original.description.length > 0
                  ? original.description
                  : PUBLISH_COPY.noDescription}
              </Text>
            </View>
            <View class="gap-1 rounded-(--radius-field) border border-(--amber-line) bg-(--amber-soft) p-3">
              <Text class="text-xs font-bold text-(--amber-ink)">{EDIT_COPY.newDescription}</Text>
              <Text testID="edit-new-description" class="text-sm leading-relaxed text-foreground">
                {value.description.length > 0 ? value.description : PUBLISH_COPY.noDescription}
              </Text>
            </View>
          </View>
        </If>

        <View class="gap-2 rounded-(--radius-card) border border-border bg-card p-4 shadow-card">
          <Text testID="edit-review-title" class="text-sm font-bold text-foreground">
            {`活动标题　${value.title}`}
          </Text>
          <View class="flex-row items-center gap-2">
            <CalendarIcon />
            <Text class="text-xs text-muted-foreground">
              {`${activityDateLine(value.starts_at, timezone, props.now())}　${activityTimeRange(value.starts_at, value.ends_at, timezone)}`}
            </Text>
          </View>
          <View class="flex-row items-center gap-2">
            <UsersIcon />
            <Text class="text-xs text-muted-foreground">
              {`计划人数 ${value.capacity} 人　·　${props.draft.locationLabel()}`}
            </Text>
          </View>
        </View>

        {draftErrorBlock("edit", props.error(), true, props.errorReload, props.onReload)}
        <View class="gap-2.5 pt-1">
          <View
            testID="edit-save"
            role="button"
            accessibilityState={{ disabled: props.busy() }}
            onPress={props.onSubmit}
            class="min-h-12 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {props.busy() ? EDIT_COPY.saving : EDIT_COPY.save}
            </Text>
          </View>
          <View
            testID="edit-back"
            role="button"
            onPress={props.onBackToForm}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border border-border bg-card px-5 py-2.5 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{EDIT_COPY.back}</Text>
          </View>
          <View
            testID="edit-discard"
            role="button"
            onPress={() => props.navigate({ name: "activity", id: original.id })}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border border-border bg-card px-5 py-2.5 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{EDIT_COPY.discard}</Text>
          </View>
        </View>
      </View>
    );
  }

  return (
    <Scroll testID="edit-scroll" class="flex-1" contentClass="p-4 pb-10">
      <View class="w-full max-w-[600px] self-center gap-4">{editContent()}</View>
    </Scroll>
  );
}
