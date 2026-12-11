import { Platform, type TextStyle, type ViewStyle } from "react-native";

/*
 * SNOWD design tokens: the one source of truth for colour, type, spacing, shape, depth and motion.
 * Screens use the *roles* (`useTheme().color.text`, `space.lg`…), never the raw palette, so a value
 * can change here once and the whole app follows. See native/DESIGN-SYSTEM.md.
 */

/* ───────────────────────────── Palette (raw values) ───────────────────────────── */

/**
 * Raw colours. Blue comes from the wordmark and app icon, navy ink and beak orange from the logo.
 * Do not use these in screens: pick a role from `lightColors` / `darkColors` instead.
 */
export const palette = {
  white: "#ffffff",
  // SNOWD blue: the wordmark is blue400, the accent everyone taps is blue500.
  blue25: "#f5f8ff",
  blue50: "#eef2ff",
  blue100: "#eaf1ff",
  blue150: "#d6defe",
  blue200: "#d6e3ff",
  blue300: "#8fb6ff",
  blue400: "#4d7cff",
  blue500: "#2350ff",
  blue600: "#1a3fd6",
  blue700: "#1530b8",
  blue900: "#0b1a6b",
  indigo500: "#4f3df5",
  // Navy ink from the logo, and its greys.
  ink900: "#112b3b",
  ink700: "#294653",
  ink500: "#526873",
  ink450: "#5c6d77",
  ink300: "#7e8f99",
  ink200: "#c3ced6",
  ink150: "#d8e2e6",
  ink100: "#e3e9ef",
  ink50: "#f0f4f8",
  ink25: "#f6f8fb",
  // The penguin's beak: a warm highlight, never body text (use beak700 for text).
  beak50: "#fff0e6",
  beak200: "#ffd9bf",
  beak400: "#ff8b45",
  beak700: "#b3500e",
  green50: "#e6f4ef",
  green500: "#22c55e",
  green700: "#18765a",
  gold50: "#fff3df",
  gold700: "#9a5100",
  red50: "#fdecea",
  red700: "#b42318",
  // Night (dark appearance).
  night950: "#0a1016",
  night900: "#121a22",
  night850: "#1a242e",
  night800: "#223040",
  night750: "#2a3846",
  night500: "#5d7182",
  frost: "#eef3f7",
  frost2: "#a7b6c2",
  frost3: "#8b9daa",
} as const;

/* ───────────────────────────── Colour roles ───────────────────────────── */

/**
 * What a colour is *for*. Every text role reaches 4.5:1 on `background`, `surface` and
 * `surfaceSecondary`; `borderStrong` (outlines of things you type in or tap) reaches 3:1 on
 * `surface`, `background`, `surfaceSecondary` and `chrome`, since chips, fields and day tiles sit
 * straight on the page as often as on a card. Ratios are listed in DESIGN-SYSTEM.md.
 */
export type ColorRoles = {
  /** The page behind everything. */
  background: string;
  /** Cards, sheets, list groups: content sits on this. */
  surface: string;
  /** Pressed rows, inset wells, the track of a progress bar. */
  surfaceSecondary: string;
  text: string;
  textSecondary: string;
  /** Placeholders, captions, metadata. Still 4.5:1. */
  textTertiary: string;
  /** Text and icons on an `accent` fill. */
  textOnAccent: string;
  /** Text on the SNOWD blue header band. */
  textOnBrand: string;
  textOnBrandSecondary: string;
  /** Hairlines between rows. Decorative only. */
  separator: string;
  /** Card and group outlines. Decorative only. */
  border: string;
  /** Outlines that identify a control (fields, unselected chips): 3:1. */
  borderStrong: string;
  accent: string;
  accentPressed: string;
  accentSoft: string;
  accentBorder: string;
  /** Accent used as text or an icon on a light surface (links, "Edit"). */
  accentText: string;
  /** Beak orange: unread dots, badges, sparing highlights. Not for text. */
  highlight: string;
  highlightSoft: string;
  highlightText: string;
  /** Count badges (unread) with white text: 5.2:1. */
  badge: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  /** The solid stand-in for glass (Android, older iOS without blur, Reduce Transparency). */
  chrome: string;
  chromeBorder: string;
  /** Dims content under a modal or sheet. */
  scrim: string;
  /** Brand header band, top to bottom. */
  brandDeep: string;
  brandMid: string;
  brandEnd: string;
};

export const lightColors: ColorRoles = {
  background: palette.ink25,
  surface: palette.white,
  surfaceSecondary: palette.ink50,
  text: palette.ink900,
  textSecondary: palette.ink500,
  textTertiary: palette.ink450,
  textOnAccent: palette.white,
  textOnBrand: palette.white,
  textOnBrandSecondary: "#dbe6ff",
  separator: palette.ink100,
  border: palette.ink150,
  borderStrong: palette.ink300,
  accent: palette.blue500,
  accentPressed: palette.blue600,
  accentSoft: palette.blue50,
  accentBorder: palette.blue150,
  accentText: palette.blue500,
  highlight: palette.beak400,
  highlightSoft: palette.beak50,
  highlightText: palette.beak700,
  badge: "#c2410c",
  success: palette.green700,
  successSoft: palette.green50,
  warning: palette.gold700,
  warningSoft: palette.gold50,
  danger: palette.red700,
  dangerSoft: palette.red50,
  chrome: "#f8fafd",
  chromeBorder: "rgba(17,43,59,0.10)",
  scrim: "rgba(8,18,28,0.45)",
  brandDeep: palette.blue900,
  brandMid: palette.blue700,
  brandEnd: palette.indigo500,
};

/**
 * Dark roles. Defined and contrast-checked so new components can be built for both, but the app
 * still ships light only (app.json `userInterfaceStyle: "light"`) until every screen reads roles
 * from `useTheme()` instead of the legacy constants. See DESIGN-SYSTEM.md → Dark mode.
 */
export const darkColors: ColorRoles = {
  background: palette.night950,
  surface: palette.night900,
  surfaceSecondary: palette.night850,
  text: palette.frost,
  textSecondary: palette.frost2,
  textTertiary: palette.frost3,
  textOnAccent: palette.white,
  textOnBrand: palette.white,
  textOnBrandSecondary: "#dbe6ff",
  separator: palette.night800,
  border: palette.night750,
  borderStrong: palette.night500,
  accent: "#2f58f5",
  accentPressed: "#2448d8",
  accentSoft: "#162252",
  accentBorder: "#26387a",
  accentText: "#7d9dff",
  highlight: palette.beak400,
  highlightSoft: "#3a2212",
  highlightText: "#ffa36b",
  badge: "#c2410c",
  success: "#4ccf8f",
  successSoft: "#0f2b20",
  warning: "#f2a33a",
  warningSoft: "#2e2008",
  danger: "#ff7a6e",
  dangerSoft: "#3a1512",
  chrome: "#151e27",
  chromeBorder: "rgba(255,255,255,0.08)",
  scrim: "rgba(0,0,0,0.6)",
  brandDeep: "#070f3d",
  brandMid: palette.blue900,
  brandEnd: "#2a2190",
};

/* ───────────────────────────── Typography ───────────────────────────── */

/** Space Grotesk for headings, Instrument Sans for everything else (loaded in app/_layout). */
export const fontFamily = {
  display: "SpaceGrotesk_700Bold",
  displaySemi: "SpaceGrotesk_600SemiBold",
  regular: "InstrumentSans_400Regular",
  medium: "InstrumentSans_500Medium",
  semibold: "InstrumentSans_600SemiBold",
  bold: "InstrumentSans_700Bold",
  /** SF Rounded for big numbers (prices, counts) on iOS. */
  rounded: Platform.select({ ios: "ui-rounded", default: undefined }),
} as const;

/**
 * The type scale, on Apple's Dynamic Type sizes at the default ("Large") setting. Text scales with
 * the system text size; nothing here fixes a height, so layouts must wrap rather than clip.
 * Weight lives in the font family, so no `fontWeight` (which would fake-bold a custom face).
 */
export const typeScale = {
  largeTitle: { fontFamily: fontFamily.display, fontSize: 34, lineHeight: 41, letterSpacing: -0.8 },
  title1: { fontFamily: fontFamily.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  title2: { fontFamily: fontFamily.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  title3: { fontFamily: fontFamily.displaySemi, fontSize: 20, lineHeight: 25, letterSpacing: -0.2 },
  headline: { fontFamily: fontFamily.semibold, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: fontFamily.regular, fontSize: 17, lineHeight: 24 },
  bodyStrong: { fontFamily: fontFamily.semibold, fontSize: 17, lineHeight: 24 },
  callout: { fontFamily: fontFamily.regular, fontSize: 16, lineHeight: 21 },
  subhead: { fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 20 },
  subheadStrong: { fontFamily: fontFamily.semibold, fontSize: 15, lineHeight: 20 },
  footnote: { fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fontFamily.medium, fontSize: 12, lineHeight: 16 },
  /** Small capitals over a group ("PERSONAL DETAILS"). */
  overline: { fontFamily: fontFamily.semibold, fontSize: 13, lineHeight: 16, letterSpacing: 0.6, textTransform: "uppercase" },
  /** Prices and counts: tabular so digits don't jiggle as they change. */
  metric: { fontFamily: fontFamily.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.6, fontVariant: ["tabular-nums"] },
  metricSmall: { fontFamily: fontFamily.display, fontSize: 22, lineHeight: 27, letterSpacing: -0.4, fontVariant: ["tabular-nums"] },
  button: { fontFamily: fontFamily.semibold, fontSize: 17, lineHeight: 22 },
  buttonSmall: { fontFamily: fontFamily.semibold, fontSize: 15, lineHeight: 20 },
} satisfies Record<string, TextStyle>;

export type TypeRole = keyof typeof typeScale;

/**
 * Upper limits on text growth, for chrome only (bars, tab labels, pills on glass) where a line
 * can't wrap. Content text is never capped. Pass as `maxFontSizeMultiplier`.
 */
export const textScaleCap = { chrome: 1.4, display: 1.6 } as const;

/* ───────────────────────────── Space, size, shape ───────────────────────────── */

/** 4-point spacing scale. */
export const space = { none: 0, xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32, huge: 40 } as const;

/** Sizes that are rules, not taste. */
export const size = {
  /** Smallest tap target (Apple HIG), in points. */
  tap: 44,
  controlSmall: 44,
  control: 50,
  controlLarge: 56,
  iconButton: 44,
  /** Side padding of a screen. */
  gutter: 16,
} as const;

/** Corner radii. Pair with `continuous` so iOS draws Apple's squircle corners. */
export const radius = { xs: 8, sm: 12, md: 16, lg: 22, xl: 28, sheet: 34, pill: 999 } as const;

/** iOS continuous ("squircle") corners; ignored elsewhere. */
export const continuous: ViewStyle = { borderCurve: "continuous" };

/**
 * Liquid Glass shapes are concentric: an inner shape's radius is the outer radius minus the gap
 * between them, so the curves stay parallel.
 */
export const concentric = (outerRadius: number, inset: number) => Math.max(outerRadius - inset, radius.xs);

/* ───────────────────────────── Elevation ───────────────────────────── */

/**
 * Depth for content surfaces. Glass carries its own depth, so never add these to glass.
 * level0: flat (grouped lists) · level1: cards · level2: floating content (map cards) · level3: overlays.
 */
export const elevation = {
  level0: {},
  level1: { boxShadow: "0px 1px 2px rgba(11,31,51,0.05), 0px 4px 14px rgba(20,48,140,0.05)" },
  level2: { boxShadow: "0px 2px 6px rgba(11,31,51,0.07), 0px 12px 28px rgba(20,48,140,0.12)" },
  level3: { boxShadow: "0px 4px 12px rgba(11,26,107,0.10), 0px 24px 48px rgba(11,26,107,0.20)" },
} satisfies Record<string, ViewStyle>;

export type ElevationLevel = keyof typeof elevation;

/* ───────────────────────────── Motion ───────────────────────────── */

/** Cubic-bezier control points; pass to Reanimated's `Easing.bezier(...)`. */
export type Bezier = readonly [number, number, number, number];

/**
 * Durations (ms), easings and springs. Under Reduce Motion, movement is replaced by a quick
 * cross-fade (`useMotion()` does this for you): no scaling, sliding, bouncing or parallax.
 */
export const motion = {
  duration: { instant: 90, fast: 150, standard: 240, emphasized: 360, slow: 500 },
  easing: {
    standard: [0.2, 0, 0, 1],
    decelerate: [0, 0, 0, 1],
    accelerate: [0.3, 0, 1, 1],
  } satisfies Record<string, Bezier>,
  spring: {
    /** Presses and toggles. */
    snappy: { damping: 20, stiffness: 420, mass: 1 },
    /** Cards settling, sheets. */
    gentle: { damping: 18, stiffness: 220, mass: 1 },
    /** Celebrations only. */
    bouncy: { damping: 12, stiffness: 260, mass: 1 },
  },
  /** How far a pressed control sinks. */
  pressScale: 0.97,
  /** What a pressed control dims to under Reduce Motion instead. */
  pressOpacity: 0.7,
} as const;

/* ───────────────────────────── Glass ───────────────────────────── */

/** Settings for the glass controls layer and its fallbacks (see design/glass.tsx). */
export const glass = {
  /** expo-blur fallback on iOS before 26. */
  blur: { light: "systemChromeMaterialLight", dark: "systemChromeMaterialDark", intensity: 90 },
  /** A faint brand tint for a glass element that is the primary control (e.g. the active segment). */
  brandTint: "rgba(35,80,255,0.55)",
  /** Hairline on blurred/solid fallbacks, so they still separate from what's behind. */
  hairline: { light: "rgba(255,255,255,0.65)", dark: "rgba(255,255,255,0.14)" },
} as const;
