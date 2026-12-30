import { expect, test } from "nsh/test";
import { GUEST_COLORS } from "@gomate/app/guest-home";
import themeFile from "../../../packages/app/theme.json";
import mobileConfig from "../../mobile/nsh.json";
import webConfig from "../nsh.json";

/**
 * Anti-drift checks for docs/design/warm-theme.md §3.4 / §8: the guest home
 * palette stays identical to packages/app/theme.json, and the Web/Mobile app
 * manifests point at the same theme with the same Tailwind shadows.
 * `GUEST_COLORS.focus` is deliberately outside the theme token set.
 */

interface ThemeFile {
  cssVars?: {
    theme?: Record<string, string>;
    light?: Record<string, string>;
  };
}

interface NshConfig {
  icon?: string;
  appearance?: string;
  theme?: string;
  tailwind?: {
    shadow?: Record<string, string>;
  };
}

const GUEST_TO_THEME: Record<string, string | null> = {
  bg: "background",
  bgSoft: "secondary",
  card: "card",
  ink: "foreground",
  ink2: "ink-2",
  muted: "muted-foreground",
  line: "border",
  line2: "line-2",
  amber: "primary",
  amberText: "primary-foreground",
  amberDeep: "amber-deep",
  amberSoft: "amber-soft",
  amberBorder: "amber-border",
  amberInk: "amber-ink",
  pink: "pink",
  pinkInk: "pink-ink",
  green: "green",
  greenSoft: "green-soft",
  deckBack1: "deck-1",
  deckBack2: "deck-2",
  focus: null,
};

const EXPECTED_SHADOW: Record<string, string> = {
  card: "0 16px 26px -20px rgba(15,35,55,0.32)",
  lift: "0 18px 30px -22px rgba(15,35,55,0.30)",
  amber: "0 8px 18px -8px rgba(15,35,55,0.35)",
  panel: "0 20px 36px -28px rgba(15,35,55,0.32)",
};

test("GUEST_COLORS matches the mapped light theme tokens", () => {
  const theme = themeFile as ThemeFile;
  const light = theme.cssVars?.light ?? {};
  const guest = GUEST_COLORS as Record<string, string>;
  const mapped = Object.keys(GUEST_TO_THEME);
  expect(Object.keys(guest).sort()).toEqual(mapped.sort());
  for (const key of mapped) {
    const token = GUEST_TO_THEME[key];
    if (token === null) continue;
    expect(light[token]).toBeDefined();
    expect(guest[key]?.toLowerCase()).toBe((light[token] ?? "").toLowerCase());
  }
  expect(GUEST_COLORS.focus).toBe("#D69C2A");
});

test("Web and Mobile manifests share the same theme path and Tailwind shadows", () => {
  const web = webConfig as NshConfig;
  const mobile = mobileConfig as NshConfig;
  for (const config of [web, mobile]) {
    expect(config.theme).toBe("../../packages/app/theme.json");
    expect(config.tailwind?.shadow).toEqual(EXPECTED_SHADOW);
  }
  expect(mobile.tailwind?.shadow).toEqual(web.tailwind?.shadow);
});

test("web manifest follows the system appearance and ships the GoMate icon", () => {
  const web = webConfig as NshConfig;
  expect(web.icon).toBe("icon.png");
  // No forced `appearance`: the first frame follows the system scheme, then
  // the runtime applies the user's saved light/dark preference (#60).
  expect(web.appearance).toBeUndefined();
});
