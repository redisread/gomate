/**
 * Host runtime injected by the mobile native shell (iOS / Android).
 *
 * On the Web no runtime is set: requests go to the page's own origin with the
 * session cookie (`api.ts` keeps that path unchanged). A native host passes an
 * `AppRuntime` to `GoMateApp` so the same shared UI calls the public API
 * origin with a bearer access token, rotates the refresh token on 401, maps
 * sign-in/sign-out/verification-email onto the native flows, and builds share
 * links against the public Web origin.
 */

export interface SessionUser {
  id: string;
  email?: string | null;
  name?: string | null;
  nickname?: string | null;
  image?: string | null;
}

export interface AppRuntime {
  /** Origin of the public API (`https://…/v1/...`). */
  apiBase: string;
  /** Origin of the public Web app (share links, not API requests). */
  webBase: string;
  /** The opaque access token held in memory, or null when signed out. */
  accessToken(): string | null;
  /**
   * Rotates the refresh token and returns the new access token, or null when
   * no refresh is possible. Concurrent callers share one rotation.
   */
  refreshAccessToken(): Promise<string | null>;
  /** Called when a 401 could not be recovered: the host drops to signed out. */
  onUnauthorized(): void;
  /**
   * Lets the shared app reset itself to the guest state when the native host
   * ends the session on its own (refresh failure). Returns the unsubscribe.
   */
  onSessionExpired?(listener: () => void): () => void;
  /** Current account in the Web session shape, or null when signed out. */
  getSession(): Promise<SessionUser | null>;
  /**
   * Signs in with email + password. Rejects with an `ApiError` carrying the
   * server's stable `code`/`status` (or a transport error on network failure);
   * a rejected attempt leaves the session state unchanged.
   */
  signInWithPassword(email: string, password: string): Promise<void>;
  /** Registers with email + password and signs in; same errors as sign-in. */
  signUpWithPassword(email: string, password: string): Promise<void>;
  /** Native sign-out: revoke tokens, delete the keychain entry. */
  signOut(): Promise<void>;
  /** Sends the verification email to the signed-in user. */
  sendVerificationEmail(): Promise<void>;
}

let active: AppRuntime | null = null;

export function setAppRuntime(runtime: AppRuntime | null): void {
  active = runtime;
}

export function appRuntime(): AppRuntime | null {
  return active;
}
