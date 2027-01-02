import { expect, test } from "nsh/test";
import { GUEST_COLORS } from "@gomate/app/guest-home";
import { guestColorsForTheme } from "@gomate/app/appearance";
import { THEME_TOKENS, themeTokens } from "@gomate/app/appearance";
import themeFile from "../../../packages/app/theme.json";

interface ThemeFile {
  cssVars?: {
    theme?: Record<string, string>;
    light?: Record<string, string>;
    dark?: Record<string, string>;
  };
}

const base = themeFile as ThemeFile;

test("the warm token tables match the shared theme file", () => {
  const tokens = themeTokens("warm");
  expect(THEME_TOKENS.warm).toEqual(tokens);
  expect(tokens.cssVars.theme).toEqual(base.cssVars?.theme);
  expect(tokens.cssVars.light).toEqual(base.cssVars?.light);
  expect(Object.keys(tokens.cssVars.dark).sort()).toEqual(Object.keys(tokens.cssVars.light).sort());
});

test("warm tokens provide the same key set in both modes", () => {
  const tokens = themeTokens("warm").cssVars;
  expect(Object.keys(tokens.light).sort()).toEqual(Object.keys(tokens.dark).sort());
  expect(Object.keys(tokens.light).length).toBe(34);
});

test("guest colors derive from the warm light and dark token tables", () => {
  expect(guestColorsForTheme("warm")).toEqual(GUEST_COLORS);
  const dark = guestColorsForTheme("warm", "dark");
  expect(dark.bg).toBe(THEME_TOKENS.warm.cssVars.dark.background);
  expect(dark.card).toBe(THEME_TOKENS.warm.cssVars.dark.card);
  expect(dark.amber).toBe(THEME_TOKENS.warm.cssVars.dark.primary);
});
