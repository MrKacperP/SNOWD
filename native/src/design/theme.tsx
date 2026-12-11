import { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, Platform, useColorScheme, useWindowDimensions } from "react-native";
import { Easing, useReducedMotion } from "react-native-reanimated";
import { darkColors, lightColors, motion, type Bezier, type ColorRoles } from "./tokens";

/**
 * Dark mode is designed (see `darkColors`) but switched off: most screens still read the legacy
 * light-only constants in lib/theme.ts, and app.json pins `userInterfaceStyle: "light"`. Flip this
 * (and app.json) only once the remaining screens use `useTheme()`.
 */
export const DARK_MODE_ENABLED = false;

export type Scheme = "light" | "dark";

/** The colour scheme the app is drawing in right now. */
export function useScheme(): Scheme {
  const system = useColorScheme();
  return DARK_MODE_ENABLED && system === "dark" ? "dark" : "light";
}

/** Colour roles for the current scheme, plus the scheme itself. */
export function useTheme(): { scheme: Scheme; color: ColorRoles } {
  const scheme = useScheme();
  return useMemo(() => ({ scheme, color: scheme === "dark" ? darkColors : lightColors }), [scheme]);
}

/**
 * True while "Reduce Transparency" is on (iOS Settings → Accessibility → Display & Text Size).
 * Glass then turns into a solid surface. Always false on Android, which has no such setting.
 */
export function useReduceTransparency() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    let live = true;
    void AccessibilityInfo.isReduceTransparencyEnabled()
      .then((value) => live && setOn(value))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceTransparencyChanged", setOn);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return on;
}

/** True while "Bold Text" is on (iOS), so thin custom text can step up a weight. */
export function useBoldText() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    let live = true;
    void AccessibilityInfo.isBoldTextEnabled()
      .then((value) => live && setOn(value))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener("boldTextChanged", setOn);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return on;
}

/**
 * True at the accessibility text sizes (iOS AX1 and up, where body text is about 1.65× its default
 * size; the same font scale on Android). Rows stack, side-by-side layouts become one column and
 * views that need room (maps) default to a list.
 */
export function useAccessibilityText() {
  const { fontScale } = useWindowDimensions();
  return fontScale >= ACCESSIBILITY_FONT_SCALE;
}

/** Font scale at which `useAccessibilityText()` turns on. iOS "Larger Text" XXXL is 1.35, AX1 about 1.65. */
export const ACCESSIBILITY_FONT_SCALE = 1.6;

const bezier = (b: Bezier) => Easing.bezier(b[0], b[1], b[2], b[3]);

/**
 * Motion tokens that already respect Reduce Motion. `timing()` gives Reanimated timing config;
 * `spring()` gives a spring config, or a short fade-friendly timing when motion is reduced.
 * Use `reduce` to skip transforms (scale, slide) and animate opacity instead.
 */
export function useMotion() {
  const reduce = useReducedMotion();
  return useMemo(
    () => ({
      reduce,
      timing: (duration: keyof typeof motion.duration = "standard", easing: keyof typeof motion.easing = "standard") => ({
        duration: reduce ? Math.min(motion.duration[duration], motion.duration.fast) : motion.duration[duration],
        easing: bezier(motion.easing[easing]),
      }),
      spring: (kind: keyof typeof motion.spring = "snappy") => (reduce ? null : motion.spring[kind]),
    }),
    [reduce],
  );
}
