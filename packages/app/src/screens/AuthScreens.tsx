import { Input } from "nsh/base";
import { Text, View } from "nsh";
import { activityListTime } from "../core/format";
import { ACTION_COPY, PHASE2_COPY } from "../core/messages";
import { parseRoute, type Route } from "../navigation/routes";
import type { ActivityPublic } from "../core/types";
import { BrandMark } from "../appearance/warm-ui";
import type { Accessor, SignalBox } from "./access";

export type VerifyPhase = "loading" | "success" | "expired" | "invalid" | "missing" | "network";
export type ResetPhase = "missing" | "form" | "success" | "expired" | "invalid";

export interface VerifyEmailScreenProps {
  phase: Accessor<VerifyPhase>;
  route: Accessor<Route>;
  onGoLogin: () => void;
  onRetryVerify: (token: string | null) => void;
}

export interface ResetPasswordScreenProps {
  phase: Accessor<ResetPhase>;
  resetPasswordValue: SignalBox<string>;
  resetConfirmValue: SignalBox<string>;
  resetBusy: Accessor<boolean>;
  resetError: SignalBox<string | null>;
  onGoLogin: () => void;
  onSubmitReset: () => void;
}

export interface LoginScreenProps {
  route: Accessor<Route>;
  cityName: Accessor<string>;
  email: SignalBox<string>;
  password: SignalBox<string>;
  loginMode: SignalBox<"sign-in" | "sign-up">;
  loginError: SignalBox<string | null>;
  loginBusy: Accessor<boolean>;
  loginSummary: Accessor<ActivityPublic | null>;
  onSubmitLogin: () => void;
  onBackToActivity: (nextPath: string) => void;
}

export function VerifyEmailScreen(props: VerifyEmailScreenProps) {
  const phase = () => props.phase();
  return (
    <View testID="verify-page" class="w-full max-w-[420px] self-center gap-4 px-5 pb-8 pt-24">
      <View
        class="gap-4 rounded-(--radius-panel) border border-border bg-card p-6 shadow-card"
        style={{ position: "relative" }}
      >
        <View class="flex-row items-center gap-2">
          <BrandMark size={28} />
          <Text class="text-base font-extrabold tracking-tight text-foreground">GoMate</Text>
        </View>
        <If when={phase() === "loading"}>
          <Text
            testID="verify-loading"
            role="header"
            accessibilityLevel={1}
            class="text-xl font-extrabold tracking-tight text-muted-foreground"
          >
            {PHASE2_COPY.verifyPending}
          </Text>
        </If>
        <If when={phase() === "success"}>
          <View class="gap-1 rounded-(--radius-field) bg-(--green-soft) p-4">
            <Text
              testID="verify-success-title"
              role="header"
              accessibilityLevel={1}
              class="text-2xl font-extrabold tracking-tight text-(--green)"
            >
              {PHASE2_COPY.verifySuccessTitle}
            </Text>
            <Text testID="verify-success-body" class="text-base text-(--green)">
              {PHASE2_COPY.verifySuccessBody}
            </Text>
          </View>
          <View
            testID="verify-back-login"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {PHASE2_COPY.verifyBackLogin}
            </Text>
          </View>
        </If>
        <If when={phase() === "expired"}>
          <Text
            testID="verify-expired-title"
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {PHASE2_COPY.verifyExpiredTitle}
          </Text>
          <Text testID="verify-expired-body" class="text-base text-muted-foreground">
            {PHASE2_COPY.verifyExpiredBody}
          </Text>
          <View
            testID="verify-reobtain"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {PHASE2_COPY.resetRequestAgain}
            </Text>
          </View>
          <View
            testID="verify-back-login"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
          >
            <Text class="text-base font-semibold text-(--ink-2)">
              {PHASE2_COPY.verifyBackLogin}
            </Text>
          </View>
        </If>
        <If when={phase() === "invalid"}>
          <Text
            testID="verify-invalid-title"
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {PHASE2_COPY.verifyInvalidTitle}
          </Text>
          <Text testID="verify-invalid-body" class="text-base text-muted-foreground">
            {PHASE2_COPY.verifyInvalidBody}
          </Text>
          <View
            testID="verify-reobtain"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {PHASE2_COPY.resetRequestAgain}
            </Text>
          </View>
          <View
            testID="verify-back-login"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
          >
            <Text class="text-base font-semibold text-(--ink-2)">
              {PHASE2_COPY.verifyBackLogin}
            </Text>
          </View>
        </If>
        <If when={phase() === "missing"}>
          <Text
            testID="verify-missing-title"
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {PHASE2_COPY.verifyMissingTitle}
          </Text>
          <Text testID="verify-missing-body" class="text-base text-muted-foreground">
            {PHASE2_COPY.verifyMissingBody}
          </Text>
          <View
            testID="verify-back-login"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {PHASE2_COPY.verifyBackLogin}
            </Text>
          </View>
        </If>
        <If when={phase() === "network"}>
          <Text
            testID="verify-network-title"
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            暂时无法验证邮箱
          </Text>
          <Text testID="verify-network-body" class="text-base text-muted-foreground">
            网络异常，请稍后重试。
          </Text>
          <View
            testID="verify-retry"
            role="button"
            onPress={() => {
              const cur = props.route();
              if (cur.name === "verify_email") props.onRetryVerify(cur.token);
            }}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">{PHASE2_COPY.retry}</Text>
          </View>
          <View
            testID="verify-back-login"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
          >
            <Text class="text-base font-semibold text-(--ink-2)">
              {PHASE2_COPY.verifyBackLogin}
            </Text>
          </View>
        </If>
      </View>
    </View>
  );
}

export function ResetPasswordScreen(props: ResetPasswordScreenProps) {
  const phase = () => props.phase();
  const resetPasswordValue = props.resetPasswordValue;
  const resetConfirmValue = props.resetConfirmValue;
  const resetError = props.resetError;
  const resetBusy = () => props.resetBusy();
  const submitResetPassword = () => props.onSubmitReset();
  return (
    <View testID="reset-page" class="w-full max-w-[420px] self-center gap-4 px-5 pb-8 pt-24">
      <View class="gap-4 rounded-(--radius-panel) border border-border bg-card p-6 shadow-card">
        <View class="flex-row items-center gap-2">
          <BrandMark size={28} />
          <Text class="text-base font-extrabold tracking-tight text-foreground">GoMate</Text>
        </View>
        <If when={phase() === "missing"}>
          <Text
            testID="reset-missing-title"
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {PHASE2_COPY.resetMissingTitle}
          </Text>
          <Text testID="reset-missing-body" class="text-base text-muted-foreground">
            {PHASE2_COPY.resetMissingBody}
          </Text>
          <View
            testID="reset-back-login"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {PHASE2_COPY.resetBackLogin}
            </Text>
          </View>
        </If>
        <If when={phase() === "form"}>
          <Text
            testID="reset-title"
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {PHASE2_COPY.resetTitle}
          </Text>
          <Text class="text-base text-muted-foreground">{PHASE2_COPY.resetSubtitle}</Text>
          <View class="gap-1">
            <Text class="text-sm font-semibold text-(--ink-2)">
              {PHASE2_COPY.resetPasswordLabel}
            </Text>
            <Input
              testID="reset-password"
              value={resetPasswordValue()}
              onChange={(e) => {
                resetPasswordValue.set(e.value);
                if (resetError() !== null) resetError.set(null);
              }}
              placeholder={PHASE2_COPY.resetPasswordPlaceholder}
              masked={true}
              autoComplete="new-password"
              class="h-11 w-full rounded-(--radius-field) border border-(--input) bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
            />
          </View>
          <View class="gap-1">
            <Text class="text-sm font-semibold text-(--ink-2)">
              {PHASE2_COPY.resetConfirmLabel}
            </Text>
            <Input
              testID="reset-confirm"
              value={resetConfirmValue()}
              onChange={(e) => {
                resetConfirmValue.set(e.value);
                if (resetError() !== null) resetError.set(null);
              }}
              placeholder={PHASE2_COPY.resetConfirmPlaceholder}
              masked={true}
              autoComplete="new-password"
              onSubmit={() => {
                void submitResetPassword();
              }}
              class="h-11 w-full rounded-(--radius-field) border border-(--input) bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
            />
          </View>
          <If when={resetError() !== null}>
            <Text testID="reset-error" class="text-sm text-destructive">
              {resetError() ?? ""}
            </Text>
          </If>
          <View
            testID="reset-submit"
            role="button"
            accessibilityState={{ disabled: resetBusy() }}
            onPress={() => {
              void submitResetPassword();
            }}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {resetBusy() ? PHASE2_COPY.resetSubmitting : PHASE2_COPY.resetSubmit}
            </Text>
          </View>
          <View
            testID="reset-back-login"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
          >
            <Text class="text-base font-semibold text-(--ink-2)">{PHASE2_COPY.resetBackLogin}</Text>
          </View>
        </If>
        <If when={phase() === "success"}>
          <View class="gap-1 rounded-(--radius-field) bg-(--green-soft) p-4">
            <Text
              testID="reset-success-title"
              role="header"
              accessibilityLevel={1}
              class="text-2xl font-extrabold tracking-tight text-(--green)"
            >
              {PHASE2_COPY.resetSuccessTitle}
            </Text>
            <Text testID="reset-success-body" class="text-base text-(--green)">
              {PHASE2_COPY.resetSuccessBody}
            </Text>
          </View>
          <View
            testID="reset-back-login"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {PHASE2_COPY.resetBackLogin}
            </Text>
          </View>
        </If>
        <If when={phase() === "expired"}>
          <Text
            testID="reset-expired-title"
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {PHASE2_COPY.resetExpiredTitle}
          </Text>
          <Text testID="reset-expired-body" class="text-base text-muted-foreground">
            {PHASE2_COPY.resetExpiredBody}
          </Text>
          <View
            testID="reset-reobtain"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {PHASE2_COPY.resetRequestAgain}
            </Text>
          </View>
          <View
            testID="reset-back-login"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
          >
            <Text class="text-base font-semibold text-(--ink-2)">{PHASE2_COPY.resetBackLogin}</Text>
          </View>
        </If>
        <If when={phase() === "invalid"}>
          <Text
            testID="reset-invalid-title"
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {PHASE2_COPY.resetInvalidTitle}
          </Text>
          <Text testID="reset-invalid-body" class="text-base text-muted-foreground">
            {PHASE2_COPY.resetInvalidBody}
          </Text>
          <View
            testID="reset-reobtain"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {PHASE2_COPY.resetRequestAgain}
            </Text>
          </View>
          <View
            testID="reset-back-login"
            role="button"
            onPress={props.onGoLogin}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
          >
            <Text class="text-base font-semibold text-(--ink-2)">{PHASE2_COPY.resetBackLogin}</Text>
          </View>
        </If>
      </View>
    </View>
  );
}

export function LoginScreen(props: LoginScreenProps) {
  const cur = () => props.route();
  const next = () => {
    const current = cur();
    return current.name === "login" ? current.next : "/";
  };
  const targetRoute = () => parseRoute(next());
  const targetActivity = () => {
    const target = targetRoute();
    return target !== null && target.name === "activity";
  };
  const summary = () => props.loginSummary();
  const email = props.email;
  const password = props.password;
  const loginMode = props.loginMode;
  const loginError = props.loginError;
  const loginBusy = () => props.loginBusy();
  const submitLogin = () => props.onSubmitLogin();
  const cityName = () => props.cityName();
  return (
    <View testID="login-page" class="w-full max-w-[420px] self-center flex-1 gap-4 p-5">
      <View
        class="gap-4 rounded-(--radius-panel) border border-border bg-card p-6 shadow-card"
        style={{ position: "relative" }}
      >
        <View class="flex-row items-center gap-2">
          <BrandMark size={28} />
          <Text class="text-base font-extrabold tracking-tight text-foreground">GoMate</Text>
        </View>

        <View class="gap-3">
          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            {targetActivity() ? "登录后直接回到刚才那场活动" : "登录 / 注册"}
          </Text>
          <Text
            testID="login-title"
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {loginMode() === "sign-up"
              ? targetActivity()
                ? "注册后，回到这场活动"
                : "注册 GoMate"
              : targetActivity()
                ? "登录后，回到这场活动"
                : "登录 GoMate"}
          </Text>
          <If when={targetActivity() && summary() !== null}>
            <View
              testID="login-activity-summary"
              class="gap-1 rounded-(--radius-field) bg-muted p-4"
            >
              <Text testID="login-activity-title" class="text-base font-bold text-foreground">
                {summary()?.title ?? ""}
              </Text>
              <Text class="text-sm text-muted-foreground">
                {`${activityListTime(summary()?.starts_at ?? "", summary()?.timezone ?? "Asia/Shanghai")} · ${cityName()}`}
              </Text>
            </View>
          </If>
          <Text class="text-sm text-muted-foreground">
            {targetActivity() ? ACTION_COPY.loginReturnSubtitle : ACTION_COPY.loginPlainSubtitle}
          </Text>
          <Input
            testID="email"
            value={email()}
            onChange={(e) => email.set(e.value)}
            placeholder="邮箱"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            class="h-11 w-full rounded-(--radius-field) border border-(--input) bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
          />
          <Input
            testID="password"
            value={password()}
            onChange={(e) => password.set(e.value)}
            placeholder="密码"
            masked={true}
            autoComplete={loginMode() === "sign-up" ? "new-password" : "current-password"}
            onSubmit={() => {
              void submitLogin();
            }}
            class="h-11 w-full rounded-(--radius-field) border border-(--input) bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
          />
          <If when={loginError() !== null}>
            <Text testID="login-error" class="text-base text-destructive">
              {loginError() ?? ""}
            </Text>
          </If>
          <View
            testID="sign-in"
            role="button"
            accessibilityState={{ disabled: loginBusy() }}
            onPress={() => {
              void submitLogin();
            }}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {loginBusy()
                ? loginMode() === "sign-up"
                  ? "注册中…"
                  : "登录中…"
                : loginMode() === "sign-up"
                  ? "注册"
                  : targetActivity()
                    ? ACTION_COPY.loginContinue
                    : "登录"}
            </Text>
          </View>
          <View
            testID="toggle-auth-mode"
            role="button"
            onPress={() => {
              loginError.set(null);
              loginMode.set(loginMode() === "sign-in" ? "sign-up" : "sign-in");
            }}
            class="self-start py-2"
          >
            <Text class="text-sm font-semibold text-(--amber-ink) underline underline-offset-2">
              {loginMode() === "sign-in" ? "还没有账号？注册" : "已有账号？登录"}
            </Text>
          </View>
          <View
            testID="back-to-activity"
            role="button"
            onPress={() => props.onBackToActivity(next())}
            class="px-2 py-2"
          >
            <Text class="text-sm text-muted-foreground underline">
              {targetActivity() ? ACTION_COPY.loginCancelBack : ACTION_COPY.loginBack}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}
