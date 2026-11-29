import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { colors } from "~/lib/theme";

/** "11 h left", "25 min left". */
export function timeLeft(expiresAt: number, now = Date.now()) {
  const min = Math.max(0, Math.round((expiresAt - now) / 60000));
  if (min < 60) return `${min} min left`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h left` : `${Math.round(h / 24)} d left`;
}

/** A soft radar ping, like a ride app searching for drivers. Still when Reduce Motion is on. */
export function Pulse({ color = colors.accent }: { color?: string }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduce) t.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false);
  }, [reduce, t]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - t.value), transform: [{ scale: 1 + t.value * 1.6 }] }));
  return (
    <View style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={[styles.ring, { backgroundColor: color }, ring]} />
      <View style={[styles.dot, { backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: "absolute", width: 16, height: 16, borderRadius: 8 },
  dot: { width: 9, height: 9, borderRadius: 5 },
});
