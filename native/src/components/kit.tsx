import * as Haptics from "expo-haptics";
import type { SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Button, PressableScale, Surface as DSSurface, type ButtonVariant } from "~/design";
import { brand, corner, font, gap, statusTone, tap } from "~/lib/theme";
import { Icon } from "./ui";

type SymbolName = SymbolViewProps["name"];

/* Dashboard building blocks. New code: use the design system in ~/design, which these now draw with. */

/**
 * A pressable that sinks gently under the finger and springs back, with a tap of haptics.
 * Under Reduce Motion it dims instead of scaling. (The design system's PressableScale.)
 */
export const ScalePress = PressableScale;

export type SurfaceTone = "white" | "ice" | "brand" | "live" | "warning";

const SURFACE_TONES = { white: "default", ice: "accent", brand: "accent", live: "success", warning: "warning" } as const;
const SURFACE_DEPTH = { none: "level0", low: "level1", mid: "level2", high: "level3" } as const;

/** A content card: the design system's Surface, under the dashboard's older tone names. */
export function Surface({ children, tone = "white", elevation = "low", style }: { children: ReactNode; tone?: SurfaceTone; elevation?: keyof typeof SURFACE_DEPTH; style?: StyleProp<ViewStyle> }) {
  return (
    <DSSurface tone={SURFACE_TONES[tone]} elevation={SURFACE_DEPTH[elevation]} style={[tone === "brand" && { backgroundColor: brand.electric, borderColor: "rgba(255,255,255,0.18)" }, style]}>
      {children}
    </DSSurface>
  );
}

/** A round tinted bubble holding an icon, used to make tiles and rows recognisable at a glance. */
export function IconBubble({ name, color = brand.electric, background = brand.ice, size = 48 }: { name: SymbolName; color?: string; background?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: background, alignItems: "center", justifyContent: "center" }}>
      <Icon name={name} size={size * 0.46} color={color} />
    </View>
  );
}

export type StatusKind = keyof typeof statusTone;

/** A status pill that always pairs its colour with an icon and words, so colour is never the only cue. */
export function StatusBadge({ label, kind = "info", icon, color, background }: { label: string; kind?: StatusKind; icon?: SymbolName; color?: string; background?: string }) {
  const tone = statusTone[kind];
  const fg = color || tone.fg;
  return (
    <View style={[styles.badge, { backgroundColor: background || tone.bg }]}>
      <Icon name={icon || (tone.icon as SymbolName)} size={16} color={fg} weight="bold" />
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

/** A section heading at 23pt, with an optional text action that keeps a full 44pt tap area. */
export function SectionHeader({ title, action, onAction, actionLabel }: { title: string; action?: string; onAction?: () => void; actionLabel?: string }) {
  return (
    <View style={styles.sectionRow}>
      <Text accessibilityRole="header" style={[font.section, { flex: 1 }]}>{title}</Text>
      {action && onAction ? (
        <Pressable accessibilityRole="button" accessibilityLabel={actionLabel || action} hitSlop={8} onPress={() => { void Haptics.selectionAsync(); onAction(); }} style={({ pressed }) => [styles.sectionAction, pressed && { opacity: 0.6 }]}>
          <Text style={styles.sectionActionText}>{action}</Text>
          <Icon name="chevron.right" size={14} color={brand.electric} weight="bold" />
        </Pressable>
      ) : null}
    </View>
  );
}

const BIG_VARIANTS = { primary: "primary", dark: "dark", secondary: "secondary", soft: "tinted", danger: "danger", light: "secondary" } as const satisfies Record<string, ButtonVariant>;

export type BigButtonVariant = keyof typeof BIG_VARIANTS;

/** The main button: the design system's large Button (56pt, grows with larger text instead of clipping). */
export function BigButton({ title, icon, variant = "primary", loading, disabled, onPress, style, accessibilityHint }: { title: string; icon?: SymbolName; variant?: BigButtonVariant; loading?: boolean; disabled?: boolean; onPress: () => void; style?: StyleProp<ViewStyle>; accessibilityHint?: string }) {
  return <Button size="lg" title={title} icon={icon} variant={BIG_VARIANTS[variant]} loading={loading} disabled={disabled} onPress={onPress} style={style} accessibilityHint={accessibilityHint} />;
}

/** One fact with an icon in front, wrapping onto more lines rather than cutting off. */
export function InfoLine({ icon, text, color = brand.slate, strong }: { icon: SymbolName; text: string; color?: string; strong?: boolean }) {
  return (
    <View style={styles.infoLine}>
      <View style={{ width: 24, alignItems: "center", paddingTop: 2 }}>
        <Icon name={icon} size={18} color={color} />
      </View>
      <Text style={[font.secondary, { flex: 1, color }, strong && { fontWeight: "700" }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 6, borderRadius: corner.pill, minHeight: 32 },
  badgeText: { fontSize: 16, lineHeight: 20, fontWeight: "700" },
  sectionRow: { flexDirection: "row", alignItems: "center", gap: gap.x3, marginTop: gap.x2 },
  sectionAction: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: tap, paddingLeft: gap.x2 },
  sectionActionText: { fontSize: 17, fontWeight: "700", color: brand.electric },
  infoLine: { flexDirection: "row", alignItems: "flex-start", gap: gap.x2 },
});
