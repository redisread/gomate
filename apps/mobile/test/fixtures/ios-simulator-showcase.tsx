/**
 * Offline showcase fixture for `test/ios-simulator-screenshots.test.tsx`.
 *
 * Mounts the shared `GoMateApp` with a fake runtime so the screenshot test
 * never reaches real native modules, a live API, or D1. The test file
 * supplies fixed API responses through `open(..., { network })`; `host.params`
 * selects whether the fixture starts signed in or as a guest, and the fake
 * sign-in flips the in-memory session without touching the network.
 *
 * This entry only uses options a real `--target ios` run supports (no
 * `modules`, `width`/`height`, `url` or `host.handlers`), so the same file runs
 * headless and on the iOS Simulator.
 */

import { host, mount, safeArea, View } from "nsh";
import { GoMateApp } from "@gomate/app";

const ME = {
  id: "u-me",
  email: "linmo@example.com",
  name: "林默",
  nickname: "林默",
  appearance: { mode: "system" },
};

const ACCESS_TOKEN = "fixture-access-token";

function showcase() {
  const params = host.params as Record<string, unknown> | undefined;
  const mode = typeof params?.mode === "string" ? params.mode : "signedIn";
  // A manual clock can make simulator flows deterministic when requested.
  const fixedNow = typeof params?.now === "number" ? params.now : null;
  let signedIn = mode !== "guest";

  const runtime = {
    apiBase: "https://api.gomate.live",
    webBase: "https://gomate.live",
    accessToken: () => (signedIn ? ACCESS_TOKEN : null),
    refreshAccessToken: async () => (signedIn ? ACCESS_TOKEN : null),
    onUnauthorized: () => undefined,
    getSession: async () => (signedIn ? ME : null),
    signInWithPassword: async () => {
      signedIn = true;
    },
    signUpWithPassword: async () => {
      signedIn = true;
    },
    signOut: async () => {
      signedIn = false;
    },
    sendVerificationEmail: async () => undefined,
  };

  return (
    <View
      class="flex-1 bg-background"
      style={{
        paddingTop: safeArea().top,
        paddingBottom: safeArea().bottom,
        paddingLeft: safeArea().left,
        paddingRight: safeArea().right,
      }}
    >
      <GoMateApp runtime={runtime} now={fixedNow === null ? undefined : () => fixedNow} />
    </View>
  );
}

mount(showcase);
