import { BlurView } from "expo-blur";
import { GlassContainer, GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from "react-native";
import { useReduceTransparency, useTheme } from "./theme";
import { continuous, darkColors, elevation, glass, lightColors, radius as radii } from "./tokens";

/*
 * The glass controls layer. Apple's rule: Liquid Glass is for the navigation and controls that
 * float above content (bars, buttons, the tab bar), never for the content itself, and glass is
 * never stacked on glass. These components enforce the second rule and pick a fallback when real
 * Liquid Glass can't be drawn.
 */

/** How glass is drawn on this device right now. */
export type GlassMode = "liquid" | "blur" | "solid";

let liquid: boolean | undefined;
/** iOS 26+ with the Liquid Glass API present (some iOS 26 betas lacked it and crashed). */
function liquidGlassAvailable() {
  if (liquid !== undefined) return liquid;
  try {
    liquid = Platform.OS === "ios" && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    liquid = false;
  }
  return liquid;
}

/**
 * - "liquid": iOS 26+, the real thing (expo-glass-effect).
 * - "blur": older iOS, a system material blur (expo-blur).
 * - "solid": Android, and whenever Reduce Transparency is on: an opaque tinted surface.
 */
/* ── Dev-only override, to preview the fallbacks on an iOS 26 simulator ──
 * Settings → Appearance → Developer (only in development builds) can force every GlassSurface to
 * draw as "blur" (what iOS 18–25 users see) or "solid" (Android and Reduce Transparency). It is
 * in-memory only and ignored in release builds. The system tab bar is drawn by iOS and is not
 * affected. */
let devOverride: Exclude<GlassMode, "liquid"> | null = null;
const devListeners = new Set<() => void>();

/** Dev builds only: force the glass fallback ("blur" or "solid"), or pass null to go back to automatic. */
export function setGlassOverride(mode: Exclude<GlassMode, "liquid"> | null) {
  if (!__DEV__) return;
  devOverride = mode;
  devListeners.forEach((l) => l());
}

/** The current dev override (always null in release builds). */
export function useGlassOverride() {
  return useSyncExternalStore(
    (l) => {
      devListeners.add(l);
      return () => devListeners.delete(l);
    },
    () => (__DEV__ ? devOverride : null),
  );
}

export function useGlassMode(): GlassMode {
  const reduceTransparency = useReduceTransparency();
  const override = useGlassOverride();
  if (reduceTransparency) return "solid";
  if (override) return override;
  if (Platform.OS === "ios") return liquidGlassAvailable() ? "liquid" : "blur";
  return "solid";
}

/** "light" glass floats over light content (maps, the page); "dark" over the brand header or photos. */
export type GlassAppearance = "light" | "dark";

const GlassCtx = createContext<{ inside: boolean; appearance: GlassAppearance }>({ inside: false, appearance: "light" });

/** Whether this component is drawn on glass (so it must not add glass or an opaque card of its own). */
export function useOnGlass() {
  const { inside, appearance } = useContext(GlassCtx);
  return inside ? appearance : null;
}

/** The colour for text and icons placed directly on the surrounding glass. */
export function useGlassForeground() {
  const { appearance } = useContext(GlassCtx);
  const { color } = useTheme();
  return appearance === "dark" ? color.textOnBrand : color.text;
}

export type GlassSurfaceProps = ViewProps & {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** What's underneath; decides the glass tint, fallback colour and foreground. Default "light". */
  appearance?: GlassAppearance;
  /** "clear" only over rich media such as the map, and only with bold foreground. Default "regular". */
  variant?: "regular" | "clear";
  /** An opaque colour that tints the glass: reserve for the one primary control in a group. */
  tint?: string;
  /** Glass that reacts to touch (buttons). Set once; it can't change after mount. */
  interactive?: boolean;
  /** Corner radius. Default: a capsule. */
  radius?: number;
};

const solidFor = (appearance: GlassAppearance) => (appearance === "dark" ? lightColors.brandDeep : lightColors.chrome);
const DEV = process.env.NODE_ENV !== "production";
let warned = false;

/**
 * A piece of the controls layer: Liquid Glass on iOS 26+, a material blur on older iOS, and a solid
 * tinted surface on Android or with Reduce Transparency. Placed inside another GlassSurface it
 * draws no glass of its own (glass never stacks on glass).
 */
export function GlassSurface({ children, style, appearance = "light", variant = "regular", tint, interactive, radius = radii.pill, ...props }: GlassSurfaceProps) {
  const parent = useContext(GlassCtx);
  const mode = useGlassMode();
  const { scheme } = useTheme();
  const shape: ViewStyle = { borderRadius: radius, ...continuous };

  if (parent.inside) {
    if (DEV && !warned) {
      warned = true;
      console.warn("GlassSurface inside GlassSurface: drawing the inner one without glass. Use GlassGroup for neighbouring glass.");
    }
    return (
      <View style={[shape, tint ? { backgroundColor: tint } : null, style]} {...props}>
        {children}
      </View>
    );
  }

  const inner = <GlassCtx.Provider value={{ inside: true, appearance }}>{children}</GlassCtx.Provider>;

  if (mode === "liquid") {
    return (
      <GlassView glassEffectStyle={variant} tintColor={tint} isInteractive={interactive} colorScheme={appearance === "dark" || scheme === "dark" ? "dark" : "light"} style={[shape, style]} {...props}>
        {inner}
      </GlassView>
    );
  }

  const hairline = { borderWidth: StyleSheet.hairlineWidth, borderColor: appearance === "dark" ? glass.hairline.dark : scheme === "dark" ? darkColors.chromeBorder : lightColors.chromeBorder };

  if (mode === "blur") {
    return (
      <BlurView tint={appearance === "dark" || scheme === "dark" ? glass.blur.dark : glass.blur.light} intensity={glass.blur.intensity} style={[shape, styles.clip, hairline, style]} {...props}>
        {tint ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: 0.85 }]} /> : null}
        {inner}
      </BlurView>
    );
  }

  return (
    <View style={[shape, hairline, { backgroundColor: tint || (scheme === "dark" && appearance === "light" ? darkColors.chrome : solidFor(appearance)) }, appearance === "light" ? elevation.level1 : null, style]} {...props}>
      {inner}
    </View>
  );
}

/**
 * Neighbouring glass elements (a row of floating buttons). On iOS 26 they share one sampling
 * region and merge as they come within `spacing` points, as Apple's controls do.
 */
export function GlassGroup({ children, spacing = 12, style, ...props }: ViewProps & { children: ReactNode; spacing?: number; style?: StyleProp<ViewStyle> }) {
  const mode = useGlassMode();
  if (mode === "liquid") {
    return (
      <GlassContainer spacing={spacing} style={style} {...props}>
        {children}
      </GlassContainer>
    );
  }
  return (
    <View style={style} {...props}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
});
