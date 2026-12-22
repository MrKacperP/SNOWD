import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "./ui";

const RING = 4;

/**
 * The big photo at the top of a profile. Scrolling up darkens it and shrinks it into the Dynamic
 * Island; pulling down swells it into a rounded square. `children` (a camera badge) move with it.
 */
export function MeltAvatar({ scrollY, uri, name, size, children }: { scrollY: SharedValue<number>; uri?: string; name?: string; size: number; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  // shortcut: how far the photo sits below the island under a TabHeader title, measure it if the header changes
  const travel = insets.top + size * 0.75;
  const box = useAnimatedStyle(() =>
    still ? {} : { opacity: interpolate(scrollY.value, [travel * 0.9, travel * 1.1], [1, 0], "clamp"), transform: [{ scale: interpolate(scrollY.value, [-110, 0, travel], [1.22, 1, 0.3], "clamp") }] },
  );
  const shape = useAnimatedStyle(() => {
    const full = size / 2 + RING;
    return { borderRadius: still ? full : interpolate(scrollY.value, [-110, 0], [full * 0.5, full], "clamp") };
  });
  const dark = useAnimatedStyle(() => ({ opacity: still ? 0 : interpolate(scrollY.value, [travel * 0.35, travel * 0.9], [0, 1], "clamp") }));
  return (
    <Animated.View style={box}>
      <Animated.View style={[{ padding: RING, backgroundColor: "rgba(255,255,255,0.95)", overflow: "hidden" }, shape]}>
        <Animated.View style={[{ overflow: "hidden" }, shape]}>
          <Avatar uri={uri} name={name} size={size} square />
        </Animated.View>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }, dark]} />
      </Animated.View>
      {children ? <View style={StyleSheet.absoluteFill} pointerEvents="none">{children}</View> : null}
    </Animated.View>
  );
}
