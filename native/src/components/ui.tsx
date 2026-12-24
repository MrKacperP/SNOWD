import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type PressableProps,
  type ScrollViewProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeIn, FadeOut, interpolate, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { useAuth } from "~/context/auth";
import { ANDROID_ICONS, type IconName } from "~/lib/androidIcons";
import { initials } from "~/lib/format";
import { useLingering } from "~/lib/useLingering";
import { BrandLoading } from "./brand";
import { Orbit, PenguinDisc } from "./Orbit";
import { RefreshFlake } from "./RefreshFlake";
import { colors, ds, radius, shadow, space, tap, type } from "~/lib/theme";

type SymbolName = IconName;

export function Icon({ name, size = 20, color = colors.ink, weight = "semibold" }: { name: SymbolName; size?: number; color?: string; weight?: "regular" | "medium" | "semibold" | "bold" }) {
  return <SymbolView name={{ ios: name, android: ANDROID_ICONS[name], web: ANDROID_ICONS[name] }} size={size} tintColor={color} weight={weight} />;
}

/** Tab order, so a sideways swipe on a tab's page moves to the tab next to it. */
const TABS = (operator: boolean) => (operator ? ["/home", "/jobs", "/board", "/messages", "/profile"] : ["/home", "/jobs", "/find", "/messages", "/profile"]);

/** Lets the person swipe left or right on a tab's page to move between tabs, with a tap of haptics. */
export function SwipeTabs({ tab, children }: { tab: string; children: ReactNode }) {
  const router = useRouter();
  const { profile } = useAuth();
  const go = (direction: 1 | -1) => {
    const tabs = TABS(profile?.role === "operator");
    const next = tabs[tabs.indexOf(tab) + direction];
    if (!next) return;
    void Haptics.selectionAsync();
    router.navigate(next as never);
  };
  const pan = usePanGesture({
    activeOffsetX: [-28, 28],
    failOffsetY: [-14, 14],
    runOnJS: true,
    onDeactivate: (event) => {
      const { translationX, velocityX } = event as unknown as { translationX: number; velocityX: number };
      if (translationX < -70 || velocityX < -600) go(1);
      else if (translationX > 70 || velocityX > 600) go(-1);
    },
  });
  return (
    <GestureDetector gesture={pan}>
      {/* Keep tab content clear of a tab bar that sits on the side of the screen (e.g. iPhone Duo). */}
      <SafeAreaView edges={["left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
        {children}
      </SafeAreaView>
    </GestureDetector>
  );
}

const PULL = 80;

/**
 * Pull-to-refresh with the SNOWD penguin: it spins with your pull, buzzes when you've pulled far
 * enough, and hops while the page refreshes. Spread `scrollProps` onto an Animated scroll view or
 * list and render `indicator` as its first child (or list header).
 */
export function usePenguinRefresh(onRefresh?: () => unknown, scrollY?: SharedValue<number>, edgeToEdge = true) {
  const [refreshing, setRefreshing] = useState(false);
  const pull = useSharedValue(0);
  // How far the page is pulled down, in points, so the animation can stay pinned on screen.
  const dist = useSharedValue(0);
  const rest = useSharedValue<number | null>(null);
  const armed = useSharedValue(false);
  const busy = useSharedValue(0);
  const tick = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  const canRefresh = !!onRefresh;
  const scroll = useAnimatedScrollHandler({
    onBeginDrag: (e) => {
      // Pages under a title bar rest at a negative offset; learn it, but not while the page is held open.
      if (!edgeToEdge && busy.value === 0 && (rest.value === null || e.contentOffset.y < rest.value)) rest.value = e.contentOffset.y;
    },
    onScroll: (e) => {
      if (scrollY) scrollY.value = e.contentOffset.y;
      if (!edgeToEdge && rest.value === null) rest.value = e.contentOffset.y;
      // Full-bleed pages always rest at 0; measuring from there keeps the logo pinned after a refresh.
      const distance = (edgeToEdge ? 0 : (rest.value ?? 0)) - e.contentOffset.y;
      dist.value = Math.max(0, distance);
      pull.value = Math.max(0, Math.min(1, distance / PULL));
      if (canRefresh && distance > PULL && !armed.value) {
        armed.value = true;
        scheduleOnRN(tick);
      } else if (distance < 12) armed.value = false;
    },
  });
  const refresh = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    busy.value = withTiming(1, { duration: 150 });
    try {
      // Long enough to see the animation, short enough not to feel slow.
      await Promise.all([Promise.resolve(onRefresh()).catch(() => {}), new Promise((r) => setTimeout(r, 900))]);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } finally {
      busy.value = withTiming(0, { duration: 200 });
      setRefreshing(false);
    }
  };
  // A page can follow its scroll position without having anything to refresh.
  if (!onRefresh) return { scrollProps: scrollY ? { onScroll: scroll, scrollEventThrottle: 16 } : {}, indicator: null, refreshing };
  return {
    refreshing,
    scrollProps: {
      onScroll: scroll,
      scrollEventThrottle: 16,
      refreshControl: <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor="transparent" colors={["transparent"]} progressBackgroundColor="transparent" />,
    },
    indicator: (
      <RefreshFlake pull={pull} busy={busy} dist={dist} refreshing={refreshing} edgeToEdge={edgeToEdge} />
    ),
  };
}

/** Once a full-bleed page's header has scrolled away, a pale strip keeps the clock and battery readable. */
export function StatusScrim({ scrollY, from = 140 }: { scrollY: SharedValue<number>; from?: number }) {
  const { top } = useSafeAreaInsets();
  const fade = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [from, from + 50], [0, 1], "clamp") }));
  return <Animated.View pointerEvents="none" style={[styles.statusScrim, { height: top }, fade]} />;
}

/**
 * A scrolling page that sits correctly under the native large-title header and above the tab bar.
 * With `onRefresh`, pulling down shows the SNOWD penguin (see usePenguinRefresh).
 */
export function Screen({ children, contentStyle, onRefresh, scrollY: givenScrollY, topKey, scrimFrom, ...props }: ScrollViewProps & { /** How far a full-bleed page scrolls before the status bar gets its backdrop. */ scrimFrom?: number; contentStyle?: StyleProp<ViewStyle>; onRefresh?: () => unknown; /** Receives the scroll position, for headers that react to scrolling. */ scrollY?: SharedValue<number>; /** When this changes (e.g. loading → ready), scroll back to the very top. */ topKey?: string }) {
  const ownScrollY = useSharedValue(0);
  const scrollY = givenScrollY ?? ownScrollY;
  const { scrollProps, indicator, refreshing } = usePenguinRefresh(onRefresh, scrollY, props.contentInsetAdjustmentBehavior === "never");
  const ref = useAnimatedRef<Animated.ScrollView>();
  const touched = useRef(false);
  const edgeToEdge = props.contentInsetAdjustmentBehavior === "never";
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Pages that draw under the status bar themselves can open nudged down by the status bar's height,
  // on a cold launch or the first time a tab that was prepared in the background appears. Settle
  // them flush with the top each time they come into view, until the person first touches the page.
  // Where the page last came to rest. iOS can rest a full-bleed page at a negative offset (a status
  // bar's worth of gap above the header); anything at or above the top is put flush again.
  const lastY = useRef(0);
  const settle = useCallback(() => ref.current?.scrollTo({ y: 0, animated: true }), [ref]);
  const onRest = (y: number) => {
    lastY.current = y;
    if (edgeToEdge && y < -0.5 && !refreshing) settle();
  };
  useEffect(() => {
    if (!edgeToEdge || refreshing) return;
    const t = setTimeout(() => lastY.current <= 0 && settle(), 350);
    return () => clearTimeout(t);
  }, [refreshing, edgeToEdge, settle]);
  useFocusEffect(
    useCallback(() => {
      if (!edgeToEdge) return;
      const timers = [0, 50, 300, 700, 1200].map((ms) => setTimeout(() => {
        if (!touched.current || lastY.current <= 0) ref.current?.scrollTo({ y: 0, animated: false });
      }, ms));
      return () => timers.forEach(clearTimeout);
    }, [edgeToEdge, ref]),
  );
  // Tab pages stay mounted in the background; only the one on screen reacts to the keyboard.
  const inView = useRef(false);
  useFocusEffect(
    useCallback(() => {
      inView.current = true;
      return () => {
        inView.current = false;
      };
    }, []),
  );
  // When the keyboard opens over a text field on this page, scroll the field (and a button's worth
  // of space below it) above the keyboard, so forms near the bottom stay usable.
  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidShow", () => {
      if (!inView.current) return;
      const input = TextInput.State.currentlyFocusedInput();
      const scroller = ref.current as unknown as { scrollResponderScrollNativeHandleToKeyboard?: (node: unknown, offset: number, preventNegative: boolean) => void } | null;
      if (input && scroller?.scrollResponderScrollNativeHandleToKeyboard) scroller.scrollResponderScrollNativeHandleToKeyboard(input, 96, true);
    });
    return () => sub.remove();
  }, [ref]);
  // Content that arrives after the first paint can leave the page part-way down; bring it back up.
  useEffect(() => {
    if (topKey === undefined) return;
    const timers = [0, 120, 400].map((ms) => setTimeout(() => ref.current?.scrollTo({ y: 0, animated: false }), ms));
    return () => timers.forEach(clearTimeout);
  }, [topKey, ref]);
  return (
    <>
      <Animated.ScrollView
        ref={ref}
        onScrollEndDrag={(e) => {
          if (!e.nativeEvent.velocity?.y) onRest(e.nativeEvent.contentOffset.y);
          props.onScrollEndDrag?.(e);
        }}
        onMomentumScrollEnd={(e) => {
          onRest(e.nativeEvent.contentOffset.y);
          props.onMomentumScrollEnd?.(e);
        }}
        onTouchStart={() => {
          touched.current = true;
        }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1, backgroundColor: colors.bg }}
        // A full-bleed page is always at least a little taller than the screen, so the settle-to-top
        // above can still lift it when its content is short (an empty Jobs list, for example).
        contentContainerStyle={[{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }, edgeToEdge && { minHeight: height + insets.top + 1 }, contentStyle]}
        {...scrollProps}
        {...props}
      >
        {indicator}
        {children}
      </Animated.ScrollView>
      {edgeToEdge ? <StatusScrim scrollY={scrollY} from={scrimFrom} /> : null}
    </>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={() => { void Haptics.selectionAsync(); onPress(); }} style={({ pressed }) => [styles.card, style, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

type ButtonProps = Omit<PressableProps, "children" | "style"> & {
  title: string;
  variant?: "primary" | "secondary" | "danger" | "ghost" | "dark";
  icon?: SymbolName;
  loading?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, variant = "primary", icon, loading, small, disabled, onPress, style, ...props }: ButtonProps) {
  const palette = {
    primary: { bg: colors.accent, fg: "#fff", border: colors.accent },
    dark: { bg: colors.ink, fg: "#fff", border: colors.ink },
    secondary: { bg: colors.surface, fg: colors.ink, border: colors.border },
    danger: { bg: colors.surface, fg: colors.danger, border: "#f3c4c4" },
    ghost: { bg: "transparent", fg: colors.accent, border: "transparent" },
  }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={(event) => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress?.(event);
      }}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: off ? 0.5 : 1 },
        pressed && styles.pressed,
        style,
      ]}
      {...props}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={small ? 15 : 17} color={palette.fg} /> : null}
          <Text style={[styles.buttonText, small && { fontSize: 15 }, { color: palette.fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

/**
 * A labelled text box. The label stays visible above the box (placeholders vanish as you type),
 * the box shows a clear ring while it has focus, and password boxes get a Show / Hide button.
 */
export function Field({ label, hint, error, style, secureTextEntry, onFocus, onBlur, ...props }: TextInputProps & { label?: string; hint?: string; error?: string }) {
  const [focused, setFocused] = useState(false);
  const [reveal, setReveal] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View>
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={hint}
          placeholderTextColor={colors.faint}
          secureTextEntry={secureTextEntry && !reveal}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            styles.input,
            props.multiline && { minHeight: 104, textAlignVertical: "top", paddingTop: 14 },
            secureTextEntry && { paddingRight: 76 },
            focused && styles.inputFocused,
            error ? { borderColor: colors.danger } : null,
            style,
          ]}
          {...props}
        />
        {secureTextEntry ? (
          <Pressable accessibilityRole="button" accessibilityLabel={reveal ? "Hide password" : "Show password"} hitSlop={6} onPress={() => setReveal(!reveal)} style={styles.reveal}>
            <Text style={{ color: colors.accent, fontWeight: "700", fontSize: 15 }}>{reveal ? "Hide" : "Show"}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text accessibilityRole="alert" style={[type.caption, { color: colors.danger, fontWeight: "600" }]}>{error}</Text> : hint ? <Text style={type.caption}>{hint}</Text> : null}
    </View>
  );
}

export function Avatar({ uri, name, size = 44, square }: { uri?: string; name?: string; size?: number; /** The parent does the rounding. */ square?: boolean }) {
  const style = { width: size, height: size, borderRadius: square ? 0 : size / 2 };
  if (uri) return <Image source={{ uri }} style={[style, { backgroundColor: colors.surfaceAlt }]} contentFit="cover" transition={150} />;
  return (
    <View style={[style, { backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center" }]}>
      <Text style={{ color: colors.accent, fontWeight: "700", fontSize: size * 0.38 }}>{initials(name)}</Text>
    </View>
  );
}

const toneColors = {
  blue: { bg: colors.accentSoft, fg: colors.accent },
  green: { bg: colors.mintSoft, fg: colors.mint },
  orange: { bg: colors.sunSoft, fg: colors.sunText },
  red: { bg: colors.dangerSoft, fg: colors.danger },
  gray: { bg: colors.surfaceAlt, fg: colors.muted },
};
export type Tone = keyof typeof toneColors;

export function Badge({ label, tone = "gray" }: { label: string; tone?: Tone }) {
  const c = toneColors[tone];
  return (
    <View style={{ backgroundColor: c.bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, alignSelf: "flex-start" }}>
      <Text style={{ color: c.fg, fontSize: 13, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress?: () => void; icon?: SymbolName }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected }}
      hitSlop={{ top: 2, bottom: 2 }}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress?.();
      }}
      style={({ pressed }) => [styles.chip, selected && styles.chipOn, pressed && styles.pressed]}
    >
      {icon ? <Icon name={icon} size={15} color={selected ? "#fff" : colors.ink} /> : null}
      <Text style={{ color: selected ? "#fff" : colors.ink, fontWeight: "600", fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space.sm }}>
      <Text accessibilityRole="header" style={type.overline}>{children}</Text>
      {action}
    </View>
  );
}

/** The title row of a full-height sheet: the name in the middle and one plain way out. */
export function SheetHeader({ title, action = "Cancel", side = "left", disabled, onPress }: { title: string; action?: string; side?: "left" | "right"; disabled?: boolean; onPress: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 52, paddingTop: space.sm }}>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} hitSlop={10} onPress={onPress} style={({ pressed }) => [{ position: "absolute", [side]: 0, top: space.sm, bottom: 0, minWidth: tap, justifyContent: "center", alignItems: side === "left" ? "flex-start" : "flex-end" }, (pressed || disabled) && { opacity: 0.4 }]}>
        <Text style={{ color: colors.accent, fontSize: 17, fontWeight: side === "right" ? "600" : "400" }}>{action}</Text>
      </Pressable>
      <Text accessibilityRole="header" style={type.headline}>{title}</Text>
    </View>
  );
}

export function Empty({ icon, title, body, action }: { icon: SymbolName; title: string; body?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: "center", paddingVertical: 48, paddingHorizontal: space.xl, gap: space.md }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={28} color={colors.accent} />
      </View>
      <Text accessibilityRole="header" style={[type.headline, { textAlign: "center" }]}>{title}</Text>
      {body ? <Text style={[type.callout, { textAlign: "center" }]}>{body}</Text> : null}
      {action}
    </View>
  );
}

export function Row({ icon, label, value, onPress, tint = colors.ink, last }: { icon: SymbolName; label: string; value?: string; onPress?: () => void; tint?: string; last?: boolean }) {
  return (
    <Pressable accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={value ? `${label}, ${value}` : label} onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.row, !last && styles.rowBorder, pressed && { backgroundColor: colors.surfaceAlt }]}>
      <View style={styles.rowIcon}>
        <Icon name={icon} size={17} color={tint} />
      </View>
      <Text style={[type.body, { color: tint }, value ? { flexGrow: 1, flexShrink: 0, maxWidth: "62%" } : { flex: 1 }]} numberOfLines={1}>
        {label}
      </Text>
      {value ? <Text style={[type.callout, { maxWidth: "50%", flexGrow: 1, flexShrink: 1, textAlign: "right" }]} numberOfLines={1}>{value}</Text> : null}
      {onPress ? <Icon name="chevron.right" size={13} color={colors.faint} /> : null}
    </Pressable>
  );
}

const NOTICE_ICONS: Record<Tone, SymbolName> = {
  red: "exclamationmark.triangle.fill",
  orange: "exclamationmark.circle.fill",
  green: "checkmark.circle.fill",
  blue: "info.circle.fill",
  gray: "info.circle.fill",
};

/** A message about what just happened or what to do. The icon says the tone, so colour is never the only cue. */
export function Notice({ text, tone = "red" }: { text?: string; tone?: Tone }) {
  if (!text) return null;
  const c = toneColors[tone];
  return (
    <View accessible accessibilityRole={tone === "red" ? "alert" : "text"} accessibilityLiveRegion="polite" style={{ flexDirection: "row", gap: 10, backgroundColor: c.bg, borderRadius: radius.md, padding: space.md }}>
      <View style={{ paddingTop: 2 }}>
        <Icon name={NOTICE_ICONS[tone]} size={17} color={c.fg} />
      </View>
      <Text style={{ flex: 1, color: c.fg, fontSize: 15, lineHeight: 21, fontWeight: "600" }}>{text}</Text>
    </View>
  );
}

/**
 * One choice in a short list where exactly one can be picked: a role, a payment method, a time.
 * The filled circle shows the pick, as well as the coloured outline.
 */
export function OptionCard({ icon, title, body, selected, onPress, trailing, disabled }: { icon?: SymbolName; title: string; body?: string; selected: boolean; onPress: () => void; trailing?: string; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={[title, trailing, body].filter(Boolean).join(", ")}
      accessibilityState={{ selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [styles.option, selected && styles.optionOn, disabled && { opacity: 0.5 }, pressed && styles.pressed]}
    >
      {icon ? (
        <View style={[styles.optionIcon, selected && { backgroundColor: colors.accent }]}>
          <Icon name={icon} size={22} color={selected ? "#fff" : colors.accent} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
          <Text style={[type.headline, { flex: 1 }]}>{title}</Text>
          {trailing ? <Text style={[type.headline, { fontVariant: ["tabular-nums"] }]}>{trailing}</Text> : null}
        </View>
        {body ? <Text style={type.caption}>{body}</Text> : null}
      </View>
      <View style={[styles.radio, selected && { borderColor: colors.accent, backgroundColor: colors.accent }]}>
        {selected ? <Icon name="checkmark" size={12} color="#fff" weight="bold" /> : null}
      </View>
    </Pressable>
  );
}

/** "Step 2 of 3" with the step's name and a bar, for anything done over several screens. */
export function StepHeader({ step, labels }: { step: number; labels: string[] }) {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={`Step ${step + 1} of ${labels.length}: ${labels[step]}`} accessibilityValue={{ min: 1, max: labels.length, now: step + 1 }} style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {labels.map((label, i) => (
          <View key={label} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= step ? colors.accent : colors.border }} />
        ))}
      </View>
      <Text style={[type.caption, { fontWeight: "600" }]}>
        Step {step + 1} of {labels.length} · <Text style={{ color: colors.ink }}>{labels[step]}</Text>
      </Text>
    </View>
  );
}

/** A numbered heading for one part of a form, so a long form reads as a short list of questions. */
export function FormSection({ number, title, children }: { number?: number; title: string; children: ReactNode }) {
  return (
    <View style={[styles.card, { gap: space.md }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {number ? (
          <View style={styles.number}>
            <Text style={{ color: colors.accent, fontWeight: "800", fontSize: 14 }}>{number}</Text>
          </View>
        ) : null}
        <Text accessibilityRole="header" style={[type.headline, { flex: 1 }]}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

/** A round icon button with a label underneath, for the two or three shortcuts next to a main action. */
export function QuickAction({ icon, label, onPress, tint = colors.accent }: { icon: SymbolName; label: string; onPress: () => void; tint?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { void Haptics.selectionAsync(); onPress(); }} style={({ pressed }) => [styles.quick, pressed && styles.pressed]}>
      <Icon name={icon} size={20} color={tint} />
      <Text style={{ color: colors.ink, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function Loading({ message }: { message?: string }) {
  const { profile } = useAuth();
  if (!profile) return <BrandLoading message={message} />;
  return (
    <BrandLoading message={message}>
      <Orbit first={<PenguinDisc size={76} />} second={<Avatar uri={(profile.role === "operator" && profile.logoUrl) || profile.avatar} name={profile.displayName} size={76} />} size={76} />
    </BrandLoading>
  );
}


/** A white card holding a list of Rows, like an iOS grouped table section. */
export function Group({ children }: { children: ReactNode }) {
  return <View style={[styles.card, { padding: 0, gap: 0, overflow: "hidden" }]}>{children}</View>;
}

/** A labelled switch with a sentence of explanation underneath. */
export function ToggleRow({ title, body, value, onValueChange, disabled, last }: { title: string; body?: string; value: boolean; onValueChange: (value: boolean) => void; disabled?: boolean; last?: boolean }) {
  return (
    <View style={[styles.row, { alignItems: "flex-start", paddingVertical: 14 }, !last && styles.rowBorder]}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={type.headline}>{title}</Text>
        {body ? <Text style={type.caption}>{body}</Text> : null}
      </View>
      <Switch accessibilityLabel={title} value={value} disabled={disabled} onValueChange={onValueChange} trackColor={{ true: colors.accent }} />
    </View>
  );
}

/** Square photo thumbnails with a remove button, plus an "add" tile while there is room. */
export function PhotoGrid({ photos, max, onAdd, onRemove, busy, addLabel = "Add photo" }: { photos: string[]; max: number; onAdd: () => void; onRemove: (index: number) => void; busy?: boolean; addLabel?: string }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {photos.map((uri, index) => (
        <View key={uri} style={styles.photo}>
          <Image source={{ uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={150} />
          <Pressable accessibilityLabel={`Remove photo ${index + 1}`} hitSlop={8} disabled={busy} onPress={() => onRemove(index)} style={styles.photoRemove}>
            <Icon name="xmark" size={11} color="#fff" weight="bold" />
          </Pressable>
        </View>
      ))}
      {photos.length < max ? (
        <Pressable accessibilityRole="button" accessibilityLabel={addLabel} disabled={busy} onPress={onAdd} style={({ pressed }) => [styles.photo, styles.photoAdd, pressed && styles.pressed]}>
          {busy ? <ActivityIndicator color={colors.accent} /> : <Icon name="photo.badge.plus" size={22} color={colors.accent} />}
          <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700", textAlign: "center" }}>{busy ? "Uploading…" : addLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Saves a settings page by itself: a moment after the last change (no save button). Leaving the
 * page with a change still waiting saves it straight away. `value` is everything the page saves;
 * nothing happens unless `dirty` is true and the value has changed since the last attempt.
 */
export function useAutosave(value: unknown, { dirty, save, delay = 900, enabled = true }: { dirty: boolean; save: () => unknown; delay?: number; enabled?: boolean }) {
  const json = JSON.stringify(value);
  const tried = useRef<string | null>(null);
  const pending = useRef(false);
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    if (!enabled || !dirty || json === tried.current) return;
    pending.current = true;
    const t = setTimeout(() => {
      pending.current = false;
      tried.current = json;
      void Promise.resolve(latest.current()).catch(() => {});
    }, delay);
    return () => clearTimeout(t);
  }, [json, dirty, enabled, delay]);
  // Leaving mid-wait: save now rather than lose the change.
  useEffect(
    () => () => {
      if (pending.current) void Promise.resolve(latest.current()).catch(() => {});
    },
    [],
  );
}

/** A quiet status where the save button used to be. The floating one shows only around a change, so it never sits on the form. */
export function AutosaveStatus({ saving, dirty, bottomInset = 0, error, inline }: { saving: boolean; dirty: boolean; bottomInset?: number; error?: string; /** Sit in the page's own layout instead of floating at the bottom. */ inline?: boolean }) {
  const visible = useLingering(saving || dirty || !!error, 2000) || inline;
  if (!visible) return null;
  const label = saving ? "Saving…" : error ? "Not saved" : dirty ? "Editing…" : "All changes saved";
  return (
    <Animated.View entering={inline ? undefined : FadeIn.duration(180)} exiting={inline ? undefined : FadeOut.duration(220)} pointerEvents="none" style={[styles.autosave, inline ? styles.autosaveInline : { bottom: bottomInset + space.md }]} accessibilityLiveRegion="polite">
      {saving ? <ActivityIndicator size="small" color={colors.accent} /> : <Icon name={error ? "exclamationmark.circle.fill" : dirty ? "pencil" : "checkmark.circle.fill"} size={14} color={error ? colors.danger : dirty ? colors.muted : colors.mint} />}
      <Text style={{ fontSize: 13, fontWeight: "700", color: error ? colors.danger : colors.muted }}>{label}</Text>
    </Animated.View>
  );
}

/** Pinned bottom bar with the screen's main action, used on edit screens. */
export function SaveBar({ dirty, saving, onSave, title = "Save changes", bottomInset = 0 }: { dirty: boolean; saving: boolean; onSave: () => void; title?: string; bottomInset?: number }) {
  return (
    <View style={[styles.saveBar, { paddingBottom: bottomInset + space.md }]}>
      <Text style={[type.caption, { flex: 1 }]}>{saving ? "Saving…" : dirty ? "You have unsaved changes" : "All changes saved"}</Text>
      <Button title={title} small icon="checkmark" loading={saving} disabled={!dirty} onPress={onSave} style={{ paddingHorizontal: 20 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  statusScrim: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: "rgba(246,248,251,0.96)", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: ds.border },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...shadow },
  pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  // Every control is at least 44pt tall and grows with the text, so larger system text never clips.
  button: { minHeight: 54, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space.lg, paddingVertical: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm },
  buttonSmall: { minHeight: tap, paddingHorizontal: space.lg, paddingVertical: 8, borderRadius: radius.md },
  buttonText: { fontSize: 17, fontWeight: "700", textAlign: "center", flexShrink: 1 },
  label: { fontSize: 15, fontWeight: "600", color: colors.ink },
  input: { minHeight: 54, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.borderStrong, backgroundColor: colors.surface, paddingHorizontal: space.lg, paddingVertical: 12, fontSize: 17, color: colors.ink },
  inputFocused: { borderColor: colors.accent, backgroundColor: "#fbfcff" },
  reveal: { position: "absolute", right: 6, top: 0, bottom: 0, minWidth: 60, alignItems: "center", justifyContent: "center" },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 8, minHeight: 42, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.borderStrong },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  option: { flexDirection: "row", alignItems: "center", gap: space.md, padding: space.lg, minHeight: 72, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.surface },
  optionOn: { borderColor: colors.accent, backgroundColor: "#f7f9ff" },
  optionIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center" },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" },
  number: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center" },
  quick: { flex: 1, minHeight: 64, alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 6, paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: 14, paddingHorizontal: space.lg, minHeight: 56 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  photo: { width: 100, height: 100, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.surfaceAlt },
  photoAdd: { alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#b9c6ff", backgroundColor: colors.accentSoft, padding: 4 },
  photoRemove: { position: "absolute", top: 4, right: 4, width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(17,43,59,0.75)", alignItems: "center", justifyContent: "center" },
  autosave: { position: "absolute", alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...shadow },
  autosaveInline: { position: "relative", alignSelf: "auto", shadowOpacity: 0, borderWidth: 0, backgroundColor: "transparent", paddingHorizontal: 4 },
  saveBar: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowIcon: { width: 32, height: 32, borderRadius: 9, backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
});
