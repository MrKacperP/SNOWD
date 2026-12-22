import { SymbolView } from "expo-symbols";
import { useEffect, type ReactNode } from "react";
import { View } from "react-native";
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import { colors } from "~/lib/theme";
import { FuzzyPenguin } from "./FuzzyPenguin";

// SymbolView directly: ui.tsx uses this file for its loading screen, so importing its Icon would be a loop.
const TURN = 2600;

/** SNOWD's own "profile photo": the furry penguin in a round frame. */
export function PenguinDisc({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#cfdcff", overflow: "hidden", alignItems: "center", paddingTop: size * 0.12 }}>
      <FuzzyPenguin size={size * 0.94} />
    </View>
  );
}

function Planet({ children, size, side, angle, link, merge, stays }: { children: ReactNode; size: number; side: 1 | -1; angle: SharedValue<number>; link: SharedValue<number>; merge: SharedValue<number>; stays: boolean }) {
  const style = useAnimatedStyle(() => {
    const turn = angle.value * Math.PI * 2 + (side === 1 ? 0 : Math.PI);
    const depth = Math.sin(turn) * (1 - link.value);
    const x = interpolate(link.value, [0, 1], [Math.cos(turn) * size * 0.62, side * size * 0.98]) * (1 - merge.value);
    return {
      zIndex: merge.value > 0.02 ? (stays ? 2 : 1) : depth >= 0 ? 2 : 1,
      opacity: stays ? 1 : interpolate(merge.value, [0, 0.7, 1], [1, 1, 0]),
      transform: [{ translateX: x }, { translateY: depth * size * 0.12 }, { scale: 1 + depth * 0.2 + (stays ? merge.value * 0.12 : -merge.value * 0.3) }],
    };
  });
  return (
    <Animated.View style={[{ position: "absolute", borderRadius: size, borderWidth: 3, borderColor: colors.surface, backgroundColor: colors.surface, shadowColor: "#0b2233", shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 }, style]}>
      {children}
    </Animated.View>
  );
}

function Dot({ x, order, beat }: { x: number; order: number; beat: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const away = Math.abs(((beat.value - order / 6 + 1.5) % 1) - 0.5);
    return { opacity: interpolate(away, [0, 0.3], [1, 0.25], "clamp"), transform: [{ translateX: x }, { scale: interpolate(away, [0, 0.3], [1.35, 1], "clamp") }] };
  });
  return <Animated.View style={[{ position: "absolute", width: 5, height: 5, borderRadius: 3, backgroundColor: colors.accent }, style]} />;
}

/**
 * Two profile photos circling each other in depth. `linked` lines them up side by side with a lock
 * between them; `done` folds them into the first one with a green tick.
 */
export function Orbit({ first, second, size, linked = false, done = false }: { first: ReactNode; second: ReactNode; size: number; linked?: boolean; done?: boolean }) {
  const reduce = useReducedMotion();
  const angle = useSharedValue(0);
  const beat = useSharedValue(0);
  const link = useSharedValue(reduce ? 1 : 0);
  const merge = useSharedValue(0);
  const tick = useSharedValue(0);

  useEffect(() => {
    if (reduce) return;
    angle.value = withRepeat(withTiming(1, { duration: TURN, easing: Easing.linear }), -1);
    beat.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1);
  }, [reduce, angle, beat]);
  useEffect(() => {
    link.value = withTiming(linked || done || reduce ? 1 : 0, { duration: 520, easing: Easing.inOut(Easing.cubic) });
  }, [linked, done, reduce, link]);
  useEffect(() => {
    merge.value = withTiming(done ? 1 : 0, { duration: 420, easing: Easing.inOut(Easing.cubic) });
    tick.value = done ? withDelay(320, withSpring(1, { mass: 1, damping: 15, stiffness: 190 })) : 0;
  }, [done, merge, tick]);

  const bridge = useAnimatedStyle(() => ({ opacity: interpolate(link.value, [0.7, 1], [0, 1], "clamp") * interpolate(merge.value, [0, 0.35], [1, 0], "clamp") }));
  const halo = useAnimatedStyle(() => ({ opacity: Math.min(1, tick.value), transform: [{ scale: interpolate(tick.value, [0, 1], [0.6, 1]) }] }));
  const badge = useAnimatedStyle(() => ({ opacity: Math.min(1, tick.value * 2), transform: [{ scale: tick.value }] }));
  const gap = size * 0.13;

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size * 3.1, height: size * 1.75, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={[{ position: "absolute", width: size * 1.7, height: size * 1.7, borderRadius: size, backgroundColor: colors.mintSoft }, halo]} />
      <Animated.View style={[{ position: "absolute", alignItems: "center", justifyContent: "center" }, bridge]}>
        {[-3, -2, 2, 3].map((n, i) => <Dot key={n} x={n * gap} order={i} beat={beat} />)}
        <SymbolView name={{ ios: "lock.fill", android: "lock", web: "lock" }} size={size * 0.2} tintColor={colors.accent} weight="semibold" />
      </Animated.View>
      <Planet size={size} side={-1} angle={angle} link={link} merge={merge} stays>{first}</Planet>
      <Planet size={size} side={1} angle={angle} link={link} merge={merge} stays={false}>{second}</Planet>
      <Animated.View style={[{ position: "absolute", zIndex: 3, left: size * 1.55 + size * 0.22, top: size * 0.875 + size * 0.2, width: size * 0.42, height: size * 0.42, borderRadius: size, borderWidth: 3, borderColor: colors.surface, backgroundColor: colors.mint, alignItems: "center", justifyContent: "center" }, badge]}>
        <SymbolView name={{ ios: "checkmark", android: "check", web: "check" }} size={size * 0.19} tintColor="#fff" weight="bold" />
      </Animated.View>
    </View>
  );
}
