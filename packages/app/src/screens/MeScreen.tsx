import { Dialog, Input } from "nsh/base";
import { Scroll, Text, View } from "nsh";
import { accountAvatarUrl } from "../profile/avatar";
import type { WebSession } from "../app/api";
import { ME_COPY } from "../core/messages";
import type { RouteInput } from "../navigation/routes";
import type { MeStore } from "../stores";
import { UserAvatar } from "../appearance/warm-ui";
import type { Accessor } from "./access";
import { screenDialogSnow, screenSnowCap, type SnowDecorationProps } from "./decorations";
import { GearIcon, InfoIcon, LogoutIcon, MailIcon, PinIcon, CloseIcon, PencilIcon } from "./icons";

export interface MeScreenProps extends SnowDecorationProps {
  store: MeStore;
  session: Accessor<WebSession["user"] | null>;
  narrow: Accessor<boolean>;
  accountNickname: Accessor<string>;
  accountInitial: Accessor<string>;
  cityName: Accessor<string>;
  avatarDefaultUrl: (seed: string) => string;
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
  const profileAvatarPreview = () => store.avatarPreview(props.avatarDefaultUrl);
  const profileAvatarResetVisible = () => store.avatarResetVisible();
  const profileSaveDisabled = () => store.saveDisabled();
  const hasDecoration = props.hasDecoration;
  const snowCap = (testID: string, thickness = 9, mounds: 2 | 3 | 4 = 2) =>
    screenSnowCap(props.hasDecoration, testID, thickness, mounds);
  const dialogSnow = () => screenDialogSnow(props.hasDecoration);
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
        class={
          wide
            ? "min-h-[46px] w-full flex-row items-center justify-center gap-1.5 rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2.5 active:bg-(--amber-soft)"
            : "min-h-11 flex-none flex-row items-center justify-center gap-1.5 rounded-(--radius-chip) border-[1.5px] border-border bg-card px-3.5 py-2 active:bg-(--amber-soft)"
        }
      >
        <PencilIcon />
        <Text
          class={
            wide
              ? "text-[15px] font-semibold text-(--ink-2)"
              : "text-sm font-semibold text-(--ink-2)"
          }
        >
          {ME_COPY.editEntry}
        </Text>
      </View>
    );
    if (wide) {
      return (
        <View
          testID="me-identity-card"
          class="gap-3.5 rounded-(--radius-card) border-[1.5px] border-(--amber-line) bg-card p-5 shadow-lift"
          style={{ position: "relative" }}
        >
          {snowCap("festive-snow-cap-me-header", 10, 3)}
          <View class="items-start gap-3">
            <UserAvatar
              userId={profile?.user_id ?? session()?.id ?? null}
              avatarUrl={accountAvatarUrl(profile, session()?.image)}
              name={name}
              initial={accountInitial()}
              sizeClass="h-[72px] w-[72px]"
              textClass="text-2xl font-bold text-primary-foreground"
              tone="self"
              hat={hasDecoration("santa_hat")}
              hatSize={34}
            />
            <View class="min-w-0 gap-1">
              <Text
                testID="me-nickname"
                role="header"
                accessibilityLevel={1}
                class="text-[22px] font-extrabold leading-tight tracking-tight text-foreground"
              >
                {name}
              </Text>
              <Text class="text-sm font-medium text-(--ink-2)">{cityName()}</Text>
            </View>
          </View>
          <Text testID="me-bio" class="text-sm leading-[1.55] text-muted-foreground">
            {bio}
          </Text>
          {editButton}
        </View>
      );
    }
    return (
      <View
        testID="me-identity-card"
        class="gap-3 rounded-(--radius-card) border-[1.5px] border-(--amber-line) bg-card p-4 shadow-lift"
        style={{ position: "relative" }}
      >
        {snowCap("festive-snow-cap-me-header", 9, 3)}
        <View class="flex-row items-center gap-3">
          <UserAvatar
            userId={profile?.user_id ?? session()?.id ?? null}
            avatarUrl={accountAvatarUrl(profile, session()?.image)}
            name={name}
            initial={accountInitial()}
            sizeClass="h-14 w-14"
            textClass="text-xl font-bold text-primary-foreground"
            tone="self"
            hat={hasDecoration("santa_hat")}
            hatSize={28}
          />
          <View class="min-w-0 flex-1 gap-1">
            <Text
              testID="me-nickname"
              role="header"
              accessibilityLevel={1}
              class="text-xl font-extrabold leading-tight tracking-tight text-foreground"
            >
              {name}
            </Text>
            <Text class="text-sm font-medium text-(--ink-2)">{cityName()}</Text>
          </View>
          {editButton}
        </View>
        <Text testID="me-bio" class="text-sm leading-[1.55] text-muted-foreground">
          {bio}
        </Text>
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
        class="overflow-hidden rounded-(--radius-card) border-[1.5px] border-(--amber-line) bg-card shadow-lift"
      >
        <View class="min-h-[64px] flex-row items-center gap-3 px-4 py-3">
          <View class="h-9 w-9 flex-none items-center justify-center rounded-(--radius-field) border border-(--amber-border) bg-(--amber-soft)">
            <MailIcon />
          </View>
          <View class="min-w-0 flex-1 gap-0.5">
            <Text class="text-sm font-semibold text-foreground">{ME_COPY.emailLabel}</Text>
            <Text testID="me-email" class="text-sm text-muted-foreground">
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
          <View class="gap-1 border-t border-(--amber-border) bg-(--amber-soft) px-4 py-3">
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
        <View
          testID="me-city-row"
          role="button"
          onPress={openCityDialog}
          class="min-h-[64px] flex-row items-center gap-3 border-t border-(--line-2) px-4 py-3 active:bg-(--amber-soft)"
        >
          <View class="h-9 w-9 flex-none items-center justify-center rounded-(--radius-field) border border-(--green-soft) bg-(--green-soft)">
            <PinIcon />
          </View>
          <View class="min-w-0 flex-1 gap-0.5">
            <Text class="text-sm font-semibold text-foreground">{ME_COPY.cityLabel}</Text>
            <Text class="text-xs text-muted-foreground">{ME_COPY.cityHint}</Text>
          </View>
          <Text
            testID="me-city-value"
            class="max-w-[42%] text-right text-sm font-medium text-(--ink-2)"
          >
            {`${cityName()} ▾`}
          </Text>
        </View>
        <View
          testID="me-settings-row"
          role="button"
          onPress={() => navigate({ name: "appearance" })}
          class="min-h-[64px] flex-row items-center gap-3 border-t border-(--line-2) px-4 py-3 active:bg-(--amber-soft)"
        >
          <View class="h-9 w-9 flex-none items-center justify-center rounded-(--radius-field) border border-(--amber-border) bg-(--amber-soft)">
            <GearIcon />
          </View>
          <View class="min-w-0 flex-1 gap-0.5">
            <Text class="text-sm font-semibold text-foreground">{ME_COPY.settingsLabel}</Text>
            <Text class="text-xs text-muted-foreground">{ME_COPY.settingsHint}</Text>
          </View>
          <Text class="text-xl leading-none text-muted-foreground">›</Text>
        </View>
        <View
          testID="me-about-row"
          role="button"
          onPress={() => navigate({ name: "about" })}
          class="min-h-[64px] flex-row items-center gap-3 border-t border-(--line-2) px-4 py-3 active:bg-(--amber-soft)"
        >
          <View class="h-9 w-9 flex-none items-center justify-center rounded-(--radius-field) border border-(--line-2) bg-(--muted)">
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
          class="min-h-[64px] flex-row items-center gap-3 border-t border-(--line-2) px-4 py-3 active:bg-(--pink)"
        >
          <View class="h-9 w-9 flex-none items-center justify-center rounded-(--radius-field) border border-(--pink) bg-(--pink)">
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

  function meAccountSection() {
    return (
      <View class="gap-2">
        <View class="flex-row items-end justify-between gap-3 px-1">
          <Text class="text-lg font-bold tracking-tight text-foreground">
            {ME_COPY.accountSectionTitle}
          </Text>
          <Text class="text-xs text-muted-foreground">{ME_COPY.accountSectionHint}</Text>
        </View>
        {meAccountCard()}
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
        <View testID="me-content" class="w-full gap-4">
          {meIdentityCard()}
          {meLoadState()}
          <If when={profile !== null}>{meAccountSection()}</If>
          <If when={profileError() !== null && !profileEditing()}>
            <Text testID="sign-out-error" class="text-sm text-destructive">
              {profileError() ?? ""}
            </Text>
          </If>
        </View>
      );
    }
    return (
      <View testID="me-content" class="w-full max-w-[820px] flex-row items-start gap-5 self-center">
        <View class="w-[264px] flex-none">{meIdentityCard()}</View>
        <View class="min-w-0 flex-1 gap-4">
          {meLoadState()}
          <If when={profile !== null}>{meAccountSection()}</If>
          <If when={profileError() !== null && !profileEditing()}>
            <Text testID="sign-out-error" class="text-sm text-destructive">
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
      <View class="gap-[18px]">
        <View testID="profile-avatar-editor" class="flex-row items-center gap-4">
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
                class="min-h-11 items-center justify-center"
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
                class="min-h-11 items-center justify-center"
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
            class="h-[46px] w-full rounded-(--radius-field) border border-(--input) bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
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
            class="h-[104px] w-full rounded-(--radius-field) border border-(--input) bg-card px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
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
          class="h-14 flex-row items-center border-b border-border bg-(--bg-soft) px-3"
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
        <Scroll testID="profile-edit-scroll" class="flex-1" contentClass="p-5">
          <View class="w-full gap-3">
            <View
              testID="profile-form"
              class="rounded-(--radius-card) border-[1.5px] border-(--amber-line) bg-card p-4 shadow-lift"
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
        class="mx-auto my-auto w-full max-w-[440px] gap-[18px] rounded-(--radius-panel) bg-card p-6 shadow-panel"
        backdropClass="bg-(--overlay)"
      >
        {dialogSnow()}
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
          class="gap-[18px] rounded-(--radius-card) border-[1.5px] border-(--amber-line) bg-card p-4 shadow-lift"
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
