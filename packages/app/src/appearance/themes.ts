/** The single GoMate brand palette, available in light and dark modes. */

export type AppearanceThemeId = "warm";
export type ThemeId = "warm";

export interface ThemeTokens {
  cssVars: {
    theme: Record<string, string>;
    light: Record<string, string>;
    dark: Record<string, string>;
  };
}

export const DEFAULT_THEME_ID: AppearanceThemeId = "warm";

export const THEME_TOKENS: Record<ThemeId, ThemeTokens> = {
  warm: {
    cssVars: {
      theme: {
        radius: "16px",
        "radius-card": "20px",
        "radius-panel": "24px",
        "radius-field": "12px",
        "radius-chip": "999px",
      },
      light: {
        background: "#FBF4E5",
        foreground: "#211B13",
        card: "#FFFDF8",
        "card-foreground": "#211B13",
        popover: "#FFFDF8",
        "popover-foreground": "#211B13",
        primary: "#EAB54B",
        "primary-foreground": "#241A06",
        secondary: "#FDF8EE",
        "secondary-foreground": "#4A4033",
        muted: "#F8EBCF",
        "muted-foreground": "#6F6455",
        accent: "#F3E6C8",
        "accent-foreground": "#211B13",
        destructive: "#A8331F",
        "destructive-foreground": "#FFFDF8",
        border: "#E9DDC7",
        input: "#9E8A63",
        ring: "#A8720F",
        "amber-deep": "#D69C2A",
        "amber-line": "#B07A18",
        "amber-soft": "#F8EBCF",
        "amber-border": "#EFD9A8",
        "amber-ink": "#5C4210",
        "bg-soft": "#FDF8EE",
        "ink-2": "#4A4033",
        "line-2": "#F0E6D2",
        pink: "#F6CFC4",
        "pink-ink": "#8A2B1E",
        green: "#2F6B4F",
        "green-soft": "#DCEADF",
        "deck-1": "#EFE1C4",
        "deck-2": "#E9D9B6",
        overlay: "rgba(33, 27, 19, 0.45)",
      },
      dark: {
        background: "#1A1612",
        foreground: "#F5EDE0",
        card: "#241E17",
        "card-foreground": "#F5EDE0",
        popover: "#241E17",
        "popover-foreground": "#F5EDE0",
        primary: "#EAB54B",
        "primary-foreground": "#241A06",
        secondary: "#211B15",
        "secondary-foreground": "#D8CCB8",
        muted: "#2E2419",
        "muted-foreground": "#B5A791",
        accent: "#362A1D",
        "accent-foreground": "#F5EDE0",
        destructive: "#FF8A7A",
        "destructive-foreground": "#2A0B06",
        border: "#3D3126",
        input: "#8D7E68",
        ring: "#EAB54B",
        "amber-deep": "#C9952E",
        "amber-line": "#EAB54B",
        "amber-soft": "#2E2419",
        "amber-border": "#5C4626",
        "amber-ink": "#F2C766",
        "bg-soft": "#211B15",
        "ink-2": "#D8CCB8",
        "line-2": "#2E251C",
        pink: "#4B2B24",
        "pink-ink": "#FFC4B5",
        green: "#6FD39A",
        "green-soft": "#183A28",
        "deck-1": "#382C1E",
        "deck-2": "#433424",
        overlay: "rgba(8, 6, 4, 0.60)",
      },
    },
  },
};

export function themeTokens(_id: ThemeId): ThemeTokens {
  return THEME_TOKENS.warm;
}
