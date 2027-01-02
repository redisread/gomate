import { Dialog, Input } from "nsh/base";
import { Scroll, Text, View } from "nsh";
import { accountAvatarUrl } from "../profile/avatar";
import type { WebSession } from "../app/api";
import { ME_COPY } from "../core/messages";
import type { AppearanceMode } from "../appearance/appearance";
import type { RouteInput } from "../navigation/routes";
import { TABS } from "../navigation/tabs";
import type { MeStore } from "../stores";
import { UserAvatar } from "../appearance/warm-ui";
import type { Accessor } from "./access";
import { GearIcon, InfoIcon, LogoutIcon, MailIcon, PinIcon, CloseIcon, PencilIcon } from "./icons";

export interface MeScreenProps {
  store: MeStore;
  session: Accessor<WebSession["user"] | null>;
  narrow: Accessor<boolean>;
  accountNickname: Accessor<string>;
  accountInitial: Accessor<string>;
  cityName: Accessor<string>;
  avatarDefaultUrl: (seed: string) => string;
  appearanceMode?: Accessor<AppearanceMode>;
  onSelectAppearanceMode?: (mode: AppearanceMode) => void;
  navigate: (input: RouteInput) => void;
  onOpenProfileEdit: () => void;
  onOpenCityDialog: () => void;
  onRequestSignOut: () => void;
  onSendEmailVerification: () => void;
  onLoadMe: () => void;
  onPickProfileAvatar: () => void;
  onResetProfileAvatar: () => void;
  onRollProfileAvatar: () => void;
  onRequestCloseProfileEdit: () => void;
  onSaveProfile: () => void;
}

export function createMeViews(props: MeScreenProps) {
  const store = props.store;
  const me = () => store.profile();
  const meLoading = () => store.loading();
  const meError = () => store.error();
  const session = () => props.session();
  const narrow = () => props.narrow();
  const profileEditing = () => store.editing();
  const profileSaving = () => store.saving();
  const profileError = () => store.saveError();
  const profileAvatarPicking = () => store.avatarPicking();
  const profileAvatarGeneratedSeed = () => store.avatarGeneratedSeed();
  const profileDraftNickname = store.draftNickname;
  const profileDraftBio = store.draftBio;
  const emailNoteIsError = () => store.emailNoteIsError();
  const emailNoteText = () => store.emailNoteText();
  const verificationLinkDisabled = () => store.verificationLinkDisabled();
  const verificationLinkLabel = () => store.verificationLinkLabel();
  const accountNickname = () => props.accountNickname();
  const accountInitial = () => props.accountInitial();
  const cityName = () => props.cityName();
  const appearanceMode = props.appearanceMode;
  const selectAppearanceMode = props.onSelectAppearanceMode;
  const profileAvatarPreview = () => store.avatarPreview(props.avatarDefaultUrl);
  const profileAvatarResetVisible = () => store.avatarResetVisible();
  const profileSaveDisabled = () => store.saveDisabled();
  const navigate = props.navigate;
  const openProfileEdit = () => props.onOpenProfileEdit();
  const openCityDialog = () => props.onOpenCityDialog();
  const requestSignOut = () => props.onRequestSignOut();
  const sendEmailVerification = () => props.onSendEmailVerification();
  const loadMe = () => props.onLoadMe();
  const pickProfileAvatar = () => props.onPickProfileAvatar();
  const resetProfileAvatar = () => props.onResetProfileAvatar();
  const rollProfileAvatar = () => props.onRollProfileAvatar();
  const requestCloseProfileEdit = () => props.onRequestCloseProfileEdit();
  const saveProfile = () => props.onSaveProfile();

  function meIdentityCard() {
    const profile = me();
    const displayName =
      profile?.nickname ?? profile?.name ?? session()?.nickname ?? session()?.name ?? null;
    const name = displayName ?? accountNickname();
    const rawBio = (profile?.bio ?? "").trim();
    const bio = rawBio.length > 0 ? rawBio : ME_COPY.bioEmptyHint;
    const wide = !narrow();
    const editDisabled = profile === null || profileSaving();
    const editButton = (
      <View
        testID="me-edit-profile"
        role="button"
        accessibilityState={{ disabled: editDisabled }}
        onPress={() => {
          if (!editDisabled) openProfileEdit();
        }}
        class="min-h-11 flex-none flex-row items-center justify-center gap-1.5 rounded-(--radius-chip) border-[1.5px] border-border bg-card px-3.5 py-2 active:bg-(--amber-soft)"
      >
        <PencilIcon />
        <Text class="text-sm font-semibold text-(--ink-2)">{ME_COPY.editEntry}</Text>
      </View>
    );
    return (
      <View
        testID="me-identity-card"
        class={
          wide
            ? "overflow-hidden rounded-(--radius-panel) border border-(--amber-border) bg-transparent p-6"
            : "overflow-hidden rounded-(--radius-card) border border-(--amber-border) bg-transparent p-4"
        }
        style={{ position: "relative" }}
      >
        <View
          class={`${wide ? "absolute inset-x-0 top-0 h-32" : "absolute inset-x-0 top-0 h-28"} bg-(--amber-soft) opacity-70`}
        />
        <View class="relative gap-5">
          <View class="flex-row items-center gap-3">
            <UserAvatar
              userId={profile?.user_id ?? session()?.id ?? null}
              avatarUrl={accountAvatarUrl(profile, session()?.image)}
              name={name}
              initial={accountInitial()}
              sizeClass={wide ? "h-20 w-20" : "h-16 w-16"}
              textClass={
                wide
                  ? "text-3xl font-bold text-primary-foreground"
                  : "text-2xl font-bold text-primary-foreground"
              }
              tone="self"
            />
            <View class="min-w-0 flex-1 gap-1">
              <Text
                testID="me-nickname"
                role="header"
                accessibilityLevel={1}
                class={
                  wide
                    ? "text-[26px] font-extrabold leading-tight tracking-tight text-foreground"
                    : "text-xl font-extrabold leading-tight tracking-tight text-foreground"
                }
              >
                {name}
              </Text>
              <Text class="text-sm font-medium text-(--ink-2)">{cityName()}</Text>
            </View>
            {editButton}
          </View>
          <View
            testID="me-city-row"
            role="button"
            onPress={openCityDialog}
            class="min-h-11 flex-row items-center gap-2.5 self-start rounded-(--radius-chip) border border-(--amber-border) bg-card px-3.5 py-2 active:bg-(--amber-soft)"
          >
            <PinIcon />
            <Text class="text-xs font-semibold text-muted-foreground">{ME_COPY.cityLabel}</Text>
            <Text testID="me-city-value" class="text-sm font-semibold text-(--ink-2)">
              {`${cityName()} ▾`}
            </Text>
          </View>
          <Text testID="me-bio" class="max-w-[680px] text-sm leading-[1.6] text-muted-foreground">
            {bio}
          </Text>
        </View>
      </View>
    );
  }

  function meAccountCard() {
    const profile = me();
    if (profile === null) return null;
    const verified = profile.email_verified;
    return (
      <View
        testID="me-account-card"
        class="overflow-hidden rounded-(--radius-card) border border-border bg-card shadow-card"
      >
        <View class="min-h-[72px] flex-row items-center gap-3 px-4 py-3.5">
          <View class="h-10 w-10 flex-none items-center justify-center rounded-(--radius-field) bg-(--amber-soft)">
            <MailIcon />
          </View>
          <View class="min-w-0 flex-1 gap-0.5">
            <Text class="text-xs font-semibold text-muted-foreground">{ME_COPY.emailLabel}</Text>
            <Text testID="me-email" class="text-[15px] text-foreground">
              {profile.email}
            </Text>
          </View>
          <Text
            testID="me-email-status"
            class={
              verified
                ? "flex-none rounded-(--radius-chip) bg-(--green-soft) px-2.5 py-0.5 text-xs font-semibold leading-5 text-(--green)"
                : "flex-none rounded-(--radius-chip) border border-(--amber-border) bg-(--amber-soft) px-2.5 py-0.5 text-xs font-semibold leading-5 text-(--amber-ink)"
            }
          >
            {verified ? ME_COPY.verified : ME_COPY.unverified}
          </Text>
        </View>
        <If when={!verified}>
          <View class="gap-1 border-t border-(--line-2) bg-(--amber-soft) px-4 py-3.5">
            <Text
              testID="me-email-note"
              class={
                emailNoteIsError()
                  ? "text-[13px] leading-snug text-destructive"
                  : "text-[13px] leading-snug text-(--amber-ink)"
              }
            >
              {emailNoteText()}
            </Text>
            <View
              testID="me-send-verification"
              role="button"
              accessibilityState={{ disabled: verificationLinkDisabled() }}
              onPress={() => {
                if (!verificationLinkDisabled()) void sendEmailVerification();
              }}
              class="min-h-11 items-start justify-center self-start"
            >
              <Text
                class={
                  verificationLinkDisabled()
                    ? "text-sm font-semibold text-muted-foreground"
                    : "text-sm font-semibold text-(--amber-ink) underline underline-offset-2 active:text-(--amber-deep)"
                }
              >
                {verificationLinkLabel()}
              </Text>
            </View>
          </View>
        </If>
      </View>
    );
  }

  function meSettingsCard() {
    const mode = appearanceMode?.();
    const modeOptions: readonly { id: AppearanceMode; label: string }[] = [
      { id: "system", label: "跟随系统" },
      { id: "light", label: "浅色" },
      { id: "dark", label: "深色" },
    ];
    return (
      <View
        testID="me-settings-card"
        class="overflow-hidden rounded-(--radius-card) border border-border bg-card shadow-card"
      >
        <View
          testID="me-settings-row"
          role="button"
          onPress={() => navigate({ name: "appearance" })}
          class="min-h-[68px] flex-row items-center gap-3 px-4 py-3 active:bg-(--amber-soft)"
        >
          <View class="h-10 w-10 flex-none items-center justify-center rounded-(--radius-field) bg-(--amber-soft)">
            <GearIcon />
          </View>
          <View class="min-w-0 flex-1 gap-0.5">
            <Text class="text-sm font-semibold text-foreground">{ME_COPY.settingsLabel}</Text>
            <Text class="text-xs text-muted-foreground">{ME_COPY.settingsHint}</Text>
          </View>
          <Text class="text-xl leading-none text-muted-foreground">›</Text>
        </View>
        <If when={appearanceMode !== undefined && selectAppearanceMode !== undefined}>
          <View
            testID="me-appearance-mode-picker"
            class="gap-2 border-t border-(--line-2) px-4 py-3.5"
          >
            <Text class="text-xs font-semibold text-muted-foreground">{ME_COPY.settingsHint}</Text>
            <View
              testID="me-appearance-mode-group"
              role="radiogroup"
              accessibilityLabel={ME_COPY.settingsHint}
              class="flex-row gap-2"
            >
              <Each of={modeOptions} key={(option) => option.id}>
                {(entry) => {
                  const option = entry();
                  const selected = mode === option.id;
                  return (
                    <View
                      testID={`me-appearance-mode-${option.id}`}
                      role="radio"
                      accessibilityLabel={option.label}
                      accessibilityState={{ selected, checked: selected }}
                      onPress={() => selectAppearanceMode?.(option.id)}
                      class={
                        selected
                          ? "min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) bg-primary px-2 py-2 active:opacity-90"
                          : "min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-2 py-2 active:bg-(--amber-soft)"
                      }
                    >
                      <Text
                        class={
                          selected
                            ? "text-[13px] font-bold text-primary-foreground"
                            : "text-[13px] font-semibold text-(--ink-2)"
                        }
                      >
                        {option.label}
                      </Text>
                    </View>
                  );
                }}
              </Each>
            </View>
          </View>
        </If>
        <View
          testID="me-about-row"
          role="button"
          onPress={() => navigate({ name: "about" })}
          class="min-h-[68px] flex-row items-center gap-3 border-t border-(--line-2) px-4 py-3 active:bg-(--amber-soft)"
        >
          <View class="h-10 w-10 flex-none items-center justify-center rounded-(--radius-field) bg-(--muted)">
            <InfoIcon />
          </View>
          <View class="min-w-0 flex-1 gap-0.5">
            <Text class="text-sm font-semibold text-foreground">{ME_COPY.aboutLabel}</Text>
            <Text class="text-xs text-muted-foreground">{ME_COPY.aboutHint}</Text>
          </View>
          <Text class="text-xl leading-none text-muted-foreground">›</Text>
        </View>
        <View
          testID="sign-out"
          role="button"
          onPress={requestSignOut}
          class="min-h-[68px] flex-row items-center gap-3 border-t border-(--line-2) px-4 py-3 active:bg-(--pink)"
        >
          <View class="h-10 w-10 flex-none items-center justify-center rounded-(--radius-field) bg-(--pink)">
            <LogoutIcon />
          </View>
          <View class="min-w-0 flex-1 gap-0.5">
            <Text class="text-sm font-semibold text-destructive">{ME_COPY.signOut}</Text>
            <Text class="text-xs text-muted-foreground">{ME_COPY.signOutHint}</Text>
          </View>
          <Text class="text-xl leading-none text-muted-foreground">›</Text>
        </View>
      </View>
    );
  }

  function meQuickRoutes() {
    const quickRoutes = [
      {
        key: "discover",
        label: TABS[0]?.label ?? "发现",
        route: { name: "discover", cityId: null, type: null, tagIds: [] } as RouteInput,
      },
      {
        key: "places",
        label: TABS[1]?.label ?? "地点",
        route: { name: "places", cityId: null } as RouteInput,
      },
      {
        key: "trips",
        label: TABS[2]?.label ?? "行程",
        route: { name: "trips" } as RouteInput,
      },
      {
        key: "messages",
        label: TABS[3]?.label ?? "消息",
        route: { name: "messages" } as RouteInput,
      },
    ];
    const wide = !narrow();
    return (
      <View testID="me-quick-routes" class="gap-3">
        <Text class="px-1 text-lg font-bold tracking-tight text-foreground">常用入口</Text>
        <View class="flex-row flex-wrap gap-3">
          <Each of={quickRoutes} key={(item) => item.key}>
            {(entry) => {
              const item = entry();
              return (
                <View
                  testID={`me-quick-${item.key}`}
                  role="button"
                  onPress={() => navigate(item.route)}
                  class={
                    wide
                      ? "min-h-[72px] min-w-0 flex-1 flex-row items-center gap-2.5 rounded-(--radius-card) border border-border bg-card px-3.5 py-3 shadow-card active:bg-(--amber-soft)"
                      : "min-h-[72px] w-[48%] flex-none flex-row items-center gap-2.5 rounded-(--radius-card) border border-border bg-card px-3 py-3 shadow-card active:bg-(--amber-soft)"
                  }
                >
                  <View class="h-10 w-10 flex-none items-center justify-center rounded-(--radius-field) bg-(--amber-soft)">
                    <Text class="text-base font-extrabold text-(--amber-ink)">
                      {item.label.slice(0, 1)}
                    </Text>
                  </View>
                  <Text class="min-w-0 flex-1 text-sm font-bold text-foreground">{item.label}</Text>
                  <Text class="text-xl leading-none text-muted-foreground">›</Text>
                </View>
              );
            }}
          </Each>
        </View>
      </View>
    );
  }

  function meAccountSection() {
    const wide = !narrow();
    return (
      <View class={wide ? "flex-row items-start gap-4" : "gap-4"}>
        <View class={wide ? "min-w-0 flex-1 gap-2" : "gap-2"}>
          <View class="gap-1 px-1">
            <Text class="text-lg font-bold tracking-tight text-foreground">
              {ME_COPY.accountSectionTitle}
            </Text>
            <Text class="text-xs text-muted-foreground">{ME_COPY.accountSectionHint}</Text>
          </View>
          {meAccountCard()}
        </View>
        <View class={wide ? "min-w-0 flex-1 gap-2" : "gap-2"}>
          <Text class="px-1 text-lg font-bold tracking-tight text-foreground">
            {ME_COPY.settingsLabel}
          </Text>
          {meSettingsCard()}
        </View>
      </View>
    );
  }

  function meLoadState() {
    const profile = me();
    return (
      <>
        <If when={meLoading() && profile === null}>
          <Text testID="me-loading" class="text-base text-muted-foreground">
            {ME_COPY.loading}
          </Text>
        </If>
        <If when={meError() !== null && profile === null}>
          <View
            testID="me-error"
            class="gap-2 rounded-(--radius-field) border border-destructive bg-card p-4"
          >
            <Text class="text-base text-destructive">{meError() ?? ""}</Text>
            <View
              testID="me-retry"
              role="button"
              onPress={() => {
                void loadMe();
              }}
              class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
            >
              <Text class="text-sm font-semibold text-(--ink-2)">{ME_COPY.retry}</Text>
            </View>
          </View>
        </If>
      </>
    );
  }

  function meContent() {
    const profile = me();
    if (narrow()) {
      return (
        <View testID="me-content" class="w-full max-w-[640px] self-center gap-5">
          {meIdentityCard()}
          {meLoadState()}
          <If when={profile !== null}>{meQuickRoutes()}</If>
          <If when={profile !== null}>{meAccountSection()}</If>
          <If when={profileError() !== null && !profileEditing()}>
            <Text testID="sign-out-error" class="px-1 text-sm text-destructive">
              {profileError() ?? ""}
            </Text>
          </If>
        </View>
      );
    }
    return (
      <View testID="me-content" class="w-full max-w-[960px] flex-row items-start gap-5 self-center">
        <View class="w-[264px] flex-none gap-5">{meIdentityCard()}</View>
        <View class="min-w-0 flex-1 gap-5">
          {meLoadState()}
          <If when={profile !== null}>{meQuickRoutes()}</If>
          <If when={profile !== null}>{meAccountSection()}</If>
          <If when={profileError() !== null && !profileEditing()}>
            <Text testID="sign-out-error" class="px-1 text-sm text-destructive">
              {profileError() ?? ""}
            </Text>
          </If>
        </View>
      </View>
    );
  }

  function profileFormFields() {
    const avatarBusy = profileSaving() || profileAvatarPicking();
    return (
      <View class="gap-5">
        <View
          testID="profile-avatar-editor"
          class="flex-row items-center gap-4 rounded-(--radius-field) bg-(--bg-soft) p-3.5"
        >
          <UserAvatar
            testID="profile-avatar-preview"
            userId={me()?.user_id ?? session()?.id ?? null}
            avatarUrl={profileAvatarPreview()}
            name={accountNickname()}
            initial={accountInitial()}
            sizeClass="h-[72px] w-[72px]"
            textClass="text-2xl font-bold text-primary-foreground"
            tone="self"
          />
          <View class="min-w-0 flex-1 gap-0.5">
            <Text class="text-[13px] font-semibold text-(--ink-2)">{ME_COPY.avatarLabel}</Text>
            <View class="flex-row flex-wrap items-center gap-x-4">
              <View
                testID="profile-avatar-change"
                role="button"
                accessibilityState={{ disabled: avatarBusy }}
                onPress={() => {
                  if (!avatarBusy) void pickProfileAvatar();
                }}
                class="min-h-10 items-center justify-center rounded-(--radius-chip) border border-(--amber-border) bg-card px-3 active:bg-(--amber-soft)"
              >
                <Text
                  class={
                    avatarBusy
                      ? "text-sm font-semibold text-muted-foreground"
                      : "text-sm font-semibold text-(--amber-ink) active:text-(--amber-deep)"
                  }
                >
                  {profileAvatarPicking() ? ME_COPY.avatarPicking : ME_COPY.avatarChange}
                </Text>
              </View>
              <View
                testID="profile-avatar-random"
                role="button"
                accessibilityState={{ disabled: avatarBusy }}
                onPress={() => {
                  if (!avatarBusy) rollProfileAvatar();
                }}
                class="min-h-10 items-center justify-center rounded-(--radius-chip) border border-(--amber-border) bg-card px-3 active:bg-(--amber-soft)"
              >
                <Text
                  class={
                    avatarBusy
                      ? "text-sm font-semibold text-muted-foreground"
                      : "text-sm font-semibold text-(--amber-ink) active:text-(--amber-deep)"
                  }
                >
                  {profileAvatarGeneratedSeed() !== null
                    ? ME_COPY.avatarReroll
                    : ME_COPY.avatarRandom}
                </Text>
              </View>
            </View>
            <If when={profileAvatarResetVisible()}>
              <View
                testID="profile-avatar-reset"
                role="button"
                accessibilityState={{ disabled: avatarBusy }}
                onPress={() => {
                  if (!avatarBusy) resetProfileAvatar();
                }}
                class="min-h-9 items-center justify-center self-start"
              >
                <Text
                  class={
                    avatarBusy
                      ? "text-xs text-muted-foreground"
                      : "text-xs text-(--ink-2) underline underline-offset-2 active:text-(--amber-deep)"
                  }
                >
                  {ME_COPY.avatarReset}
                </Text>
              </View>
            </If>
            <Text class="text-xs leading-snug text-muted-foreground">{ME_COPY.avatarHint}</Text>
          </View>
        </View>
        <View class="gap-[7px]">
          <View class="flex-row items-baseline justify-between gap-3">
            <Text class="text-[13px] font-semibold text-(--ink-2)">{ME_COPY.nicknameLabel}</Text>
            <Text testID="profile-nickname-count" class="text-xs text-muted-foreground">
              {ME_COPY.nicknameCount(profileDraftNickname().length)}
            </Text>
          </View>
          <Input
            testID="profile-nickname"
            value={profileDraftNickname()}
            onChange={(e) => profileDraftNickname.set(e.value)}
            placeholder={ME_COPY.nicknamePlaceholder}
            class="h-[48px] w-full rounded-(--radius-field) border-[1.5px] border-(--input) bg-card px-3.5 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
          />
        </View>
        <View class="gap-[7px]">
          <View class="flex-row items-baseline justify-between gap-3">
            <Text class="text-[13px] font-semibold text-(--ink-2)">{ME_COPY.bioLabel}</Text>
            <Text testID="profile-bio-count" class="text-xs text-muted-foreground">
              {ME_COPY.bioCount(profileDraftBio().length)}
            </Text>
          </View>
          <Input
            testID="profile-bio"
            value={profileDraftBio()}
            onChange={(e) => profileDraftBio.set(e.value)}
            placeholder={ME_COPY.bioPlaceholder}
            multiline={true}
            class="h-[112px] w-full rounded-(--radius-field) border-[1.5px] border-(--input) bg-card px-3.5 py-2.5 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
          />
        </View>
        <If when={profileError() !== null}>
          <Text testID="profile-error" class="text-sm text-destructive">
            {profileError() ?? ""}
          </Text>
        </If>
      </View>
    );
  }

  function profileEditPage() {
    return (
      <View testID="profile-edit-page" class="flex-1 bg-background">
        <View
          testID="profile-edit-topbar"
          class="min-h-14 flex-row items-center border-b border-(--line-2) bg-transparent px-3"
        >
          <View class="flex flex-1 flex-row items-center">
            <View
              testID="profile-edit-cancel"
              role="button"
              accessibilityState={{ disabled: profileSaving() || profileAvatarPicking() }}
              onPress={requestCloseProfileEdit}
              class="min-h-11 items-center justify-center px-2.5 active:opacity-70"
            >
              <Text class="text-base font-medium text-(--ink-2)">{ME_COPY.cancel}</Text>
            </View>
          </View>
          <Text
            testID="profile-edit-title"
            role="header"
            accessibilityLevel={1}
            class="text-base font-bold text-foreground"
          >
            {ME_COPY.editPageTitle}
          </Text>
          <View class="flex-1 flex-row items-center justify-end">
            <View
              testID="profile-edit-save"
              role="button"
              accessibilityState={{ disabled: profileSaveDisabled() }}
              onPress={() => {
                if (!profileSaveDisabled()) void saveProfile();
              }}
              class={
                profileSaveDisabled()
                  ? "min-h-9 items-center justify-center rounded-(--radius-chip) bg-(--amber-soft) px-4 py-2"
                  : "min-h-9 items-center justify-center rounded-(--radius-chip) bg-primary px-4 py-2 shadow-amber active:bg-(--amber-deep)"
              }
            >
              <Text
                class={
                  profileSaveDisabled()
                    ? "text-sm font-bold text-(--muted-foreground)"
                    : "text-sm font-bold text-primary-foreground"
                }
              >
                {profileSaving() ? ME_COPY.saving : ME_COPY.save}
              </Text>
            </View>
          </View>
        </View>
        <Scroll testID="profile-edit-scroll" class="flex-1" contentClass="px-5 pb-8 pt-6">
          <View class="w-full max-w-[560px] gap-4 self-center">
            <View
              testID="profile-form"
              class="rounded-(--radius-panel) border border-border bg-card p-5 shadow-card"
            >
              {profileFormFields()}
            </View>
            <Text class="px-1 text-xs leading-normal text-muted-foreground">
              {ME_COPY.formNote}
            </Text>
          </View>
        </Scroll>
      </View>
    );
  }

  function profileEditDialog() {
    return (
      <Dialog
        testID="profile-edit-dialog"
        open={true}
        role="dialog"
        accessibilityLabel={ME_COPY.editEntry}
        onOpenChange={(event) => {
          if (!event.open) requestCloseProfileEdit();
        }}
        class="mx-auto my-auto w-full max-w-[440px] gap-5 rounded-(--radius-panel) border border-(--amber-border) bg-card p-5 shadow-panel"
        backdropClass="bg-(--overlay)"
      >
        <View class="flex-row items-center justify-between gap-3">
          <Text
            testID="profile-edit-title"
            role="header"
            accessibilityLevel={1}
            class="text-lg font-extrabold tracking-tight text-foreground"
          >
            {ME_COPY.editPageTitle}
          </Text>
          <View
            testID="profile-edit-close"
            role="button"
            accessibilityLabel={ME_COPY.close}
            onPress={requestCloseProfileEdit}
            class="h-11 w-11 items-center justify-center rounded-full active:bg-(--amber-soft)"
          >
            <CloseIcon />
          </View>
        </View>
        <View
          testID="profile-form"
          class="rounded-(--radius-card) border border-border bg-(--bg-soft) p-4"
        >
          {profileFormFields()}
        </View>
        <View class="flex-row justify-end gap-2.5">
          <View
            testID="profile-edit-cancel"
            role="button"
            accessibilityState={{ disabled: profileSaving() || profileAvatarPicking() }}
            onPress={requestCloseProfileEdit}
            class="min-h-11 items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-2.5 active:bg-(--amber-soft)"
          >
            <Text class="text-[15px] font-semibold text-(--ink-2)">{ME_COPY.cancel}</Text>
          </View>
          <View
            testID="profile-edit-save"
            role="button"
            accessibilityState={{ disabled: profileSaveDisabled() }}
            onPress={() => {
              if (!profileSaveDisabled()) void saveProfile();
            }}
            class={
              profileSaveDisabled()
                ? "min-h-11 items-center justify-center rounded-(--radius-chip) bg-(--amber-soft) px-6 py-2.5"
                : "min-h-11 items-center justify-center rounded-(--radius-chip) bg-primary px-6 py-2.5 shadow-amber active:bg-(--amber-deep)"
            }
          >
            <Text
              class={
                profileSaveDisabled()
                  ? "text-[15px] font-bold text-(--muted-foreground)"
                  : "text-[15px] font-bold text-primary-foreground"
              }
            >
              {profileSaving() ? ME_COPY.saving : ME_COPY.save}
            </Text>
          </View>
        </View>
      </Dialog>
    );
  }

  return { meContent, profileEditPage, profileEditDialog };
}

export function meContent(props: MeScreenProps) {
  return createMeViews(props).meContent();
}

export function profileEditPage(props: MeScreenProps) {
  return createMeViews(props).profileEditPage();
}

export function profileEditDialog(props: MeScreenProps) {
  return createMeViews(props).profileEditDialog();
}
