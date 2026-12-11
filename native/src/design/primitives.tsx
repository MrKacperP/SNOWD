import * as Haptics from "expo-haptics";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type GestureResponderEvent, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { GlassSurface, useGlassForeground, useOnGlass, type GlassAppearance } from "./glass";
import { useAccessibilityText, useMotion, useTheme } from "./theme";
import { concentric, continuous, elevation as depth, motion, radius, size, space, textScaleCap, typeScale, type ColorRoles, type ElevationLevel, type TypeRole } from "./tokens";

/* The SNOWD primitives. Content primitives are solid; only bars and floating controls are glass. */

export type SymbolName = SymbolViewProps["name"];

/** An SF Symbol (Material fallback is handled by expo-symbols). */
export function Icon({ name, size: s = 20, color, weight = "semibold" }: { name: SymbolName; size?: number; color?: string; weight?: "regular" | "medium" | "semibold" | "bold" }) {
  const { color: c } = useTheme();
  return <SymbolView name={name} size={s} tintColor={color || c.text} weight={weight} />;
}

/** Text in a type-scale role and a colour role. Scales with the system text size. */
export function Txt({ variant = "body", color = "text", style, ...props }: Omit<TextProps, "role"> & { variant?: TypeRole; color?: keyof ColorRoles }) {
  const { color: c } = useTheme();
  return <Text style={[typeScale[variant] as TextStyle, { color: c[color] }, style]} {...props} />;
}

type Haptic = "selection" | "light" | "medium" | "none";
const buzz = (kind: Haptic) => {
  if (kind === "selection") void Haptics.selectionAsync();
  else if (kind === "light") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  else if (kind === "medium") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
};

export type PressableScaleProps = Omit<PressableProps, "style" | "children"> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** How far it sinks while pressed. */
  depthScale?: number;
  haptic?: Haptic;
};

/**
 * Anything tappable that isn't a plain row: sinks under the finger and springs back, with a tap of
 * haptics. Under Reduce Motion it dims instead of moving.
 */
export function PressableScale({ children, style, depthScale = motion.pressScale, haptic = "selection", onPressIn, onPressOut, onPress, disabled, ...props }: PressableScaleProps) {
  const { reduce, spring, timing } = useMotion();
  const pressed = useSharedValue(0);
  const animated = useAnimatedStyle(() => (reduce ? { opacity: 1 - pressed.value * (1 - motion.pressOpacity) } : { transform: [{ scale: 1 - pressed.value * (1 - depthScale) }] }));
  // Sizing belongs on the outer pressable, so tiles in a row share the width (and height) evenly.
  const flat = StyleSheet.flatten(style) || {};
  const outer: ViewStyle = { flex: flat.flex, flexGrow: flat.flexGrow, flexShrink: flat.flexShrink, flexBasis: flat.flexBasis, width: flat.width, alignSelf: flat.alignSelf };
  const to = (v: 0 | 1) => {
    const s = spring("snappy");
    pressed.value = s ? withSpring(v, s) : withTiming(v, timing("instant"));
  };
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      style={outer}
      onPressIn={(e) => {
        to(1);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(0);
        onPressOut?.(e);
      }}
      onPress={(e) => {
        buzz(haptic);
        onPress?.(e);
      }}
      {...props}
    >
      <Animated.View style={[style, { flexGrow: flat.flex || flat.flexGrow ? 1 : undefined }, animated, disabled && { opacity: 0.5 }]}>{children}</Animated.View>
    </Pressable>
  );
}

/* ───────────────────────────── Surfaces ───────────────────────────── */

export type SurfaceTone = "default" | "secondary" | "accent" | "success" | "warning" | "danger";

const toneFill = (c: ColorRoles, tone: SurfaceTone) =>
  ({
    default: { backgroundColor: c.surface, borderColor: c.border },
    secondary: { backgroundColor: c.surfaceSecondary, borderColor: c.separator },
    accent: { backgroundColor: c.accentSoft, borderColor: c.accentBorder },
    success: { backgroundColor: c.successSoft, borderColor: c.successSoft },
    warning: { backgroundColor: c.warningSoft, borderColor: c.warningSoft },
    danger: { backgroundColor: c.dangerSoft, borderColor: c.dangerSoft },
  })[tone];

export type SurfaceProps = { children?: ReactNode; tone?: SurfaceTone; elevation?: ElevationLevel; radius?: number; padded?: boolean; style?: StyleProp<ViewStyle> };

/** A solid content surface: cards, sheets, grouped lists. Never glass. */
export function Surface({ children, tone = "default", elevation = "level1", radius: r = radius.lg, padded = true, style }: SurfaceProps) {
  const { color } = useTheme();
  return <View style={[styles.surface, { borderRadius: r }, continuous, toneFill(color, tone), depth[elevation], padded && styles.padded, style]}>{children}</View>;
}

/** A Surface you can tap. The whole card is one button, so give it an accessibilityLabel. */
export function Card({ children, onPress, accessibilityLabel, accessibilityHint, tone, elevation, style }: SurfaceProps & { onPress?: () => void; accessibilityLabel?: string; accessibilityHint?: string }) {
  if (!onPress) return <Surface tone={tone} elevation={elevation} style={style}>{children}</Surface>;
  return (
    <PressableScale depthScale={0.985} accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint} onPress={onPress} style={{ alignSelf: "stretch" }}>
      <Surface tone={tone} elevation={elevation} style={style}>{children}</Surface>
    </PressableScale>
  );
}

/* ───────────────────────────── Buttons ───────────────────────────── */

export type ButtonVariant = "primary" | "secondary" | "tinted" | "glass" | "ghost" | "danger" | "dark";
export type ButtonSize = "sm" | "md" | "lg";

const buttonColors = (c: ColorRoles, variant: ButtonVariant, glassFg: string) =>
  ({
    primary: { bg: c.accent, fg: c.textOnAccent, border: c.accent },
    dark: { bg: c.text, fg: c.surface, border: c.text },
    secondary: { bg: c.surface, fg: c.text, border: c.borderStrong },
    tinted: { bg: c.accentSoft, fg: c.accentText, border: c.accentBorder },
    glass: { bg: "transparent", fg: glassFg, border: "transparent" },
    ghost: { bg: "transparent", fg: c.accentText, border: "transparent" },
    danger: { bg: c.surface, fg: c.danger, border: c.dangerSoft },
  })[variant];

const buttonHeight = { sm: size.controlSmall, md: size.control, lg: size.controlLarge };

export type ButtonProps = {
  title: string;
  onPress?: (event: GestureResponderEvent) => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: SymbolName;
  loading?: boolean;
  disabled?: boolean;
  /** For `variant="glass"`: what the glass floats over. */
  appearance?: GlassAppearance;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  accessibilityLabel?: string;
};

/**
 * The button. `primary` is the one main action on a screen; `glass` is for buttons floating over
 * content (map, photos, the header). At least 44pt tall, and it grows with larger text.
 */
export function Button({ title, onPress, variant = "primary", size: s = "md", icon, loading, disabled, appearance = "light", style, accessibilityHint, accessibilityLabel }: ButtonProps) {
  const { color } = useTheme();
  const glassFg = appearance === "dark" ? color.textOnBrand : color.text;
  const v = buttonColors(color, variant, glassFg);
  const off = !!(disabled || loading);
  const r = s === "sm" ? radius.sm : radius.md;
  const content = loading ? (
    <ActivityIndicator color={v.fg} />
  ) : (
    <>
      {icon ? <Icon name={icon} size={s === "sm" ? 15 : 18} color={v.fg} weight="bold" /> : null}
      <Text style={[s === "sm" ? typeScale.buttonSmall : typeScale.button, { color: v.fg, textAlign: "center", flexShrink: 1 }]} maxFontSizeMultiplier={textScaleCap.display}>
        {title}
      </Text>
    </>
  );
  const box: ViewStyle = { minHeight: buttonHeight[s], borderRadius: variant === "glass" ? radius.pill : r, paddingHorizontal: s === "sm" ? space.lg : space.xl };
  // Sizing in `style` (flex, width) applies to the whole button; the rest (padding, colour) to its face.
  const flat = StyleSheet.flatten(style) || {};
  const layout: ViewStyle = { flex: flat.flex, flexGrow: flat.flexGrow, flexShrink: flat.flexShrink, flexBasis: flat.flexBasis, width: flat.width, alignSelf: flat.alignSelf };
  const face: ViewStyle = { ...flat, flex: undefined, flexBasis: undefined, flexShrink: undefined, alignSelf: undefined, flexGrow: flat.flex || flat.flexGrow ? 1 : undefined };
  return (
    <PressableScale
      haptic="light"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={layout}
    >
      {variant === "glass" ? (
        <GlassSurface interactive appearance={appearance} radius={radius.pill} style={[styles.button, box, face]}>
          {content}
        </GlassSurface>
      ) : (
        <View style={[styles.button, box, continuous, { backgroundColor: v.bg, borderColor: v.border }, variant === "primary" && !off && styles.primaryGlow, face]}>{content}</View>
      )}
    </PressableScale>
  );
}

/**
 * A round icon-only button (back, close, notifications). Always needs a spoken `label`.
 * `glass` (default) floats over content; `tinted` sits inside a card; `plain` sits on glass already.
 */
export function IconButton({ icon, label, onPress, variant = "glass", appearance = "light", size: s = size.iconButton, dot, iconColor }: { icon: SymbolName; label: string; onPress: () => void; variant?: "glass" | "tinted" | "plain"; appearance?: GlassAppearance; size?: number; /** Shows a small beak-orange dot (unread). Say so in `label` too. */ dot?: boolean; iconColor?: string }) {
  const { color } = useTheme();
  const onGlass = useOnGlass();
  const fg = iconColor || (variant === "tinted" ? color.accentText : (appearance === "dark" || onGlass === "dark") ? color.textOnBrand : color.text);
  const inner = (
    <>
      <Icon name={icon} size={Math.round(s * 0.43)} color={fg} />
      {dot ? <View style={[styles.dot, { backgroundColor: color.highlight, borderColor: appearance === "dark" ? color.brandMid : color.surface }]} /> : null}
    </>
  );
  const box: ViewStyle = { width: s, height: s, borderRadius: s / 2, alignItems: "center", justifyContent: "center" };
  return (
    <PressableScale haptic="light" accessibilityLabel={label} onPress={onPress} hitSlop={Math.max(0, (size.tap - s) / 2)}>
      {variant === "glass" && !onGlass ? (
        <GlassSurface interactive appearance={appearance} style={box}>{inner}</GlassSurface>
      ) : (
        <View style={[box, variant === "tinted" && { backgroundColor: color.accentSoft }]}>{inner}</View>
      )}
    </PressableScale>
  );
}

/* ───────────────────────────── Lists ───────────────────────────── */

/** A grouped list section, like iOS Settings: an optional heading, a solid rounded group, a footnote. */
export function ListGroup({ children, header, footer, action, style }: { children: ReactNode; header?: string; footer?: string; /** Shown at the end of the heading row (e.g. an "Edit" link). */ action?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ gap: space.sm }, style]}>
      {header ? <SectionHeader title={header} action={action} /> : null}
      <Surface padded={false} elevation="level0" radius={radius.lg} style={{ overflow: "hidden" }}>
        {children}
      </Surface>
      {footer ? (
        <Txt variant="footnote" color="textSecondary" style={{ paddingHorizontal: space.lg }}>
          {footer}
        </Txt>
      ) : null}
    </View>
  );
}

export type ListRowProps = {
  title: string;
  icon?: SymbolName;
  /** Icon colour; the icon sits on a soft tile of the same hue. */
  iconTint?: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  /** Red title and icon, for Sign out / Delete. */
  destructive?: boolean;
  /** Use the accent for the title (a row that is itself an action). */
  accent?: boolean;
  /** No divider under the last row of a group. */
  last?: boolean;
  trailing?: ReactNode;
};

/** One row in a ListGroup: icon tile, title (and subtitle), value, chevron when it opens something. */
export function ListRow({ title, icon, iconTint, subtitle, value, onPress, destructive, accent, last, trailing }: ListRowProps) {
  const { color } = useTheme();
  // At the accessibility sizes the value moves under the title (stacked), and nothing is cut off.
  const stacked = useAccessibilityText();
  const tint = destructive ? color.danger : accent ? color.accentText : iconTint || color.accentText;
  const titleColor = destructive ? color.danger : accent ? color.accentText : color.text;
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={[title, subtitle, value].filter(Boolean).join(", ")}
      onPress={
        onPress
          ? () => {
              void Haptics.selectionAsync();
              onPress();
            }
          : undefined
      }
      disabled={!onPress}
      style={({ pressed }) => [styles.row, stacked && { alignItems: "flex-start" }, pressed && { backgroundColor: color.surfaceSecondary }]}
    >
      {icon ? (
        <View style={[styles.rowIcon, continuous, stacked && { marginTop: space.md }, { backgroundColor: destructive ? color.dangerSoft : color.accentSoft }]}>
          <Icon name={icon} size={16} color={tint} />
        </View>
      ) : null}
      <View style={[styles.rowBody, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.separator }]}>
        <View style={{ flex: 1, gap: 1 }}>
          <Txt variant="body" style={{ color: titleColor }} numberOfLines={stacked ? undefined : 2}>
            {title}
          </Txt>
          {subtitle ? <Txt variant="footnote" color="textSecondary">{subtitle}</Txt> : null}
          {value && stacked ? <Txt variant="callout" color="textSecondary">{value}</Txt> : null}
        </View>
        {value && !stacked ? (
          <Txt variant="callout" color="textSecondary" style={{ maxWidth: "55%", textAlign: "right" }} numberOfLines={1}>
            {value}
          </Txt>
        ) : null}
        {trailing}
        {onPress ? <Icon name="chevron.right" size={13} color={color.textSecondary} /> : null}
      </View>
    </Pressable>
  );
}

/** The small-capitals heading over a group, with an optional action that keeps a 44pt target. */
export function SectionHeader({ title, action, onAction, actionLabel }: { title: string; action?: ReactNode | string; onAction?: () => void; actionLabel?: string }) {
  const { color } = useTheme();
  return (
    <View style={styles.sectionRow}>
      {/* An all-caps label: it stops at the display cap so it never outgrows the titles under it. */}
      <Txt accessibilityRole="header" variant="overline" color="textSecondary" style={{ flex: 1 }} maxFontSizeMultiplier={textScaleCap.display}>
        {title}
      </Txt>
      {typeof action === "string" && onAction ? (
        <Pressable accessibilityRole="button" accessibilityLabel={actionLabel || action} hitSlop={10} onPress={onAction} style={({ pressed }) => [styles.sectionAction, pressed && { opacity: 0.6 }]}>
          <Txt variant="subheadStrong" style={{ color: color.accentText }}>{action}</Txt>
        </Pressable>
      ) : (
        action
      )}
    </View>
  );
}

/* ───────────────────────────── Bars ───────────────────────────── */

/**
 * The title row of a modal sheet: Cancel on the leading side, the title centred, an optional
 * trailing action. Plain, not glass: on iOS 26 the sheet itself is already glass.
 */
export function SheetHeader({ title, onCancel, cancelLabel = "Cancel", trailing }: { title: string; onCancel?: () => void; cancelLabel?: string; trailing?: ReactNode }) {
  const { color } = useTheme();
  return (
    <View style={styles.sheetHeader}>
      {/* A small grabber says "this is a sheet you can pull down". */}
      <View style={[styles.grabber, { backgroundColor: color.borderStrong }]} />
      <View style={styles.sheetRow}>
        <View style={styles.sheetSide}>
          {onCancel ? (
            <Pressable accessibilityRole="button" accessibilityLabel={cancelLabel} hitSlop={10} onPress={onCancel} style={styles.sheetButton}>
              <Txt variant="body" style={{ color: color.accentText }} maxFontSizeMultiplier={textScaleCap.chrome}>
                {cancelLabel}
              </Txt>
            </Pressable>
          ) : null}
        </View>
        <Txt accessibilityRole="header" variant="headline" style={{ flexShrink: 1, textAlign: "center" }} numberOfLines={1} maxFontSizeMultiplier={textScaleCap.chrome}>
          {title}
        </Txt>
        <View style={[styles.sheetSide, { alignItems: "flex-end" }]}>{trailing}</View>
      </View>
    </View>
  );
}

/**
 * The glass dock at the bottom of a screen that holds its main action, floating above the
 * content (job detail, the request sheet). Pass the safe-area bottom inset.
 * The dock grows with large text and error notices, so pad the scroll content by the height
 * `onHeight` reports rather than a fixed number, or the last content hides under the dock.
 */
export function BottomBar({ children, bottomInset = 0, style, onHeight }: { children: ReactNode; bottomInset?: number; style?: StyleProp<ViewStyle>; /** Called with the dock's full height (safe area included) whenever it changes. */ onHeight?: (height: number) => void }) {
  return (
    <View pointerEvents="box-none" onLayout={onHeight ? (e) => onHeight(Math.ceil(e.nativeEvent.layout.height)) : undefined} style={[styles.bottomBarWrap, { paddingBottom: Math.max(bottomInset, space.md) }, style]}>
      <GlassSurface radius={radius.sheet} style={styles.bottomBar}>
        {children}
      </GlassSurface>
    </View>
  );
}

/* ───────────────────────────── Badges & chips ───────────────────────────── */

/**
 * One row of chips or day tiles that scrolls sideways. It bleeds to the screen edges (pass the
 * parent's side padding as `inset`), so chips run off the edge of the screen, which reads as
 * "scroll for more", instead of being cut off hard at the content margin. The first and last
 * chip still line up with the content around it.
 */
export function ChipStrip({ children, inset = space.lg }: { children: ReactNode; inset?: number }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -inset, flexGrow: 0 }} contentContainerStyle={{ gap: space.sm, paddingHorizontal: inset }}>
      {children}
    </ScrollView>
  );
}

/**
 * The look of a selected choice (chip, tile, day, option card): pale blue fill, accent outline, accent
 * text. Pair it with a check. Solid accent is reserved for the screen's main action button.
 */
export const selectedStyle = (c: ColorRoles): ViewStyle => ({ backgroundColor: c.accentSoft, borderColor: c.accent });

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger" | "highlight";

const badgeColors = (c: ColorRoles, tone: BadgeTone) =>
  ({
    neutral: { bg: c.surfaceSecondary, fg: c.textSecondary },
    accent: { bg: c.accentSoft, fg: c.accentText },
    success: { bg: c.successSoft, fg: c.success },
    warning: { bg: c.warningSoft, fg: c.warning },
    danger: { bg: c.dangerSoft, fg: c.danger },
    highlight: { bg: c.highlightSoft, fg: c.highlightText },
  })[tone];

/** A small status label. Add an `icon` when the colour carries meaning, so colour is never the only cue. */
export function Badge({ label, tone = "neutral", icon }: { label: string; tone?: BadgeTone; icon?: SymbolName }) {
  const { color } = useTheme();
  const c = badgeColors(color, tone);
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
      {icon ? <Icon name={icon} size={12} color={c.fg} weight="bold" /> : null}
      <Txt variant="caption" style={{ color: c.fg, fontSize: 13 }} maxFontSizeMultiplier={textScaleCap.display}>
        {label}
      </Txt>
    </View>
  );
}

/**
 * A choice you can toggle (filters, services, times). Selected is pale blue with an accent outline
 * and a check (solid blue is reserved for the main action button), and VoiceOver hears "selected". On glass it drops its outline for a faint neutral wash.
 */
export function Chip({ label, selected, onPress, icon, accessibilityLabel }: { label: string; selected?: boolean; onPress?: () => void; icon?: SymbolName; accessibilityLabel?: string }) {
  const { color } = useTheme();
  const onGlass = useOnGlass();
  const glassFg = onGlass === "dark" ? color.textOnBrand : color.text;
  const fg = selected ? color.accentText : onGlass ? glassFg : color.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ selected: !!selected }}
      hitSlop={{ top: 2, bottom: 2 }}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress?.();
      }}
      style={({ pressed }) => [
        styles.chip,
        continuous,
        selected ? selectedStyle(color) : onGlass ? styles.chipOnGlass : { backgroundColor: color.surface, borderColor: color.borderStrong },
        pressed && { opacity: 0.75 },
      ]}
    >
      {/* Selected shows a check as well as the pale blue, so the state is never colour-only. */}
      {selected ? <Icon name="checkmark" size={13} color={fg} weight="bold" /> : icon ? <Icon name={icon} size={14} color={fg} /> : null}
      <Text style={[typeScale.subheadStrong, { color: fg }]} maxFontSizeMultiplier={textScaleCap.display}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Two to four mutually exclusive views (List / Map). Draws as one capsule; the selected segment is
 * a raised white thumb. Put it on a GlassSurface when it floats over content; there its track is the
 * same neutral wash as a chip, so the idle segment still reads as part of a control.
 */
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string; icon?: SymbolName; accessibilityLabel?: string }[]; value: T; onChange: (next: T) => void }) {
  const { color } = useTheme();
  const onGlass = useOnGlass();
  const idle = onGlass === "dark" ? color.textOnBrand : color.text;
  return (
    <View accessibilityRole="tablist" style={[styles.segment, onGlass ? styles.chipOnGlass : { backgroundColor: color.surfaceSecondary }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.accessibilityLabel || o.label}
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => {
              if (on) return;
              void Haptics.selectionAsync();
              onChange(o.value);
            }}
            style={[styles.segmentItem, on && [styles.segmentThumb, { backgroundColor: color.surface }]]}
          >
            {o.icon ? <Icon name={o.icon} size={14} color={on ? color.accentText : idle} /> : null}
            <Text style={[typeScale.subheadStrong, { color: on ? color.text : idle }]} maxFontSizeMultiplier={textScaleCap.chrome}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ───────────────────────────── Empty state ───────────────────────────── */

/** Nothing here yet: an icon, a heading that says what's missing, one line on what to do, one action. */
export function EmptyState({ icon, title, body, action }: { icon: SymbolName; title: string; body?: string; action?: ReactNode }) {
  const { color } = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, continuous, { backgroundColor: color.accentSoft }]}>
        <Icon name={icon} size={28} color={color.accentText} />
      </View>
      <Txt accessibilityRole="header" variant="title3" style={{ textAlign: "center" }}>
        {title}
      </Txt>
      {body ? (
        <Txt variant="callout" color="textSecondary" style={{ textAlign: "center" }}>
          {body}
        </Txt>
      ) : null}
      {action ? <View style={{ marginTop: space.sm, alignSelf: "stretch" }}>{action}</View> : null}
    </View>
  );
}

/** Used by a glass bar's children that need the bar's own text colour. */
export { useGlassForeground };

const styles = StyleSheet.create({
  surface: { borderWidth: StyleSheet.hairlineWidth, gap: space.md },
  padded: { padding: space.lg },
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm, paddingVertical: 10, borderWidth: 1 },
  primaryGlow: { boxShadow: "0px 6px 16px rgba(35,80,255,0.22)" },
  dot: { position: "absolute", top: 9, right: 10, width: 10, height: 10, borderRadius: 5, borderWidth: 1.5 },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingLeft: space.lg, minHeight: 52 },
  rowIcon: { width: 30, height: 30, borderRadius: concentric(radius.sm, 2), alignItems: "center", justifyContent: "center" },
  rowBody: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.md, paddingRight: space.lg, minHeight: 52 },
  sectionRow: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.xs, minHeight: 28 },
  sectionAction: { minHeight: size.tap, justifyContent: "center", paddingLeft: space.sm, marginVertical: -8 },
  sheetHeader: { alignItems: "center", paddingTop: space.sm, paddingHorizontal: space.lg },
  grabber: { width: 36, height: 5, borderRadius: 3, opacity: 0.6 },
  sheetRow: { flexDirection: "row", alignItems: "center", minHeight: 52, alignSelf: "stretch" },
  sheetSide: { flex: 1, minWidth: 72 },
  sheetButton: { minHeight: size.tap, justifyContent: "center", alignSelf: "flex-start" },
  bottomBarWrap: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: space.md },
  bottomBar: { padding: space.md, gap: space.sm },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, minHeight: 24 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, minHeight: 40, borderRadius: radius.pill, borderWidth: 1 },
  // On glass a chip is a faint neutral wash, not another opaque layer.
  chipOnGlass: { backgroundColor: "rgba(120,130,140,0.14)", borderColor: "transparent" },
  segment: { flexDirection: "row", alignSelf: "flex-start", padding: 4, gap: 4, borderRadius: radius.pill },
  // iOS-style thumb: the picked segment is a raised white pill, not a blue one (blue is for the main action).
  segmentThumb: { ...depth.level1 },
  segmentItem: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: space.lg, minHeight: 36, borderRadius: radius.pill },
  empty: { alignItems: "center", paddingVertical: space.huge, paddingHorizontal: space.xxl, gap: space.md },
  emptyIcon: { width: 64, height: 64, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
});
