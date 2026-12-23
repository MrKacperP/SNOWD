import { Image, type ImageSource } from "expo-image";
import { useEffect } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";

// Drawn by scripts/fuzzy-penguin.html on a 1000 × 1000 board. Each box is [x, y, width, height] on that board.
const LAYERS = {
  body: { source: require("../../assets/fuzzy/body.webp"), box: [60, 40, 880, 820] },
  flipper: { source: require("../../assets/fuzzy/flipper.webp"), box: [20, 400, 260, 330] },
  foot: { source: require("../../assets/fuzzy/foot.webp"), box: [230, 760, 260, 180] },
  eye: { source: require("../../assets/fuzzy/eye.webp"), box: [270, 390, 110, 120] },
  beak: { source: require("../../assets/fuzzy/beak.webp"), box: [385, 465, 230, 150] },
  beakOpen: { source: require("../../assets/fuzzy/beakOpen.webp"), box: [385, 465, 230, 190] },
} satisfies Record<string, { source: ImageSource; box: [number, number, number, number] }>;
const EYE_GAP = 350;
/** The board's empty rows above the head and below the feet are cut off. */
const TOP = 40;
export const FUZZY_RATIO = 0.9;

const soft = Easing.inOut(Easing.sin);

function Layer({ name, size, x = 0, mirrored }: { name: keyof typeof LAYERS; size: number; x?: number; mirrored?: boolean }) {
  const { source, box } = LAYERS[name];
  const k = size / 1000;
  const left = mirrored ? 1000 - box[0] - box[2] : box[0] + x;
  return <Image source={source} style={{ position: "absolute", left: left * k, top: (box[1] - TOP) * k, width: box[2] * k, height: box[3] * k, transform: mirrored ? [{ scaleX: -1 }] : undefined }} contentFit="fill" />;
}

/**
 * The SNOWD penguin, furry and alive: it breathes, blinks and looks around. `hop` bounces on the
 * spot while something loads; `happy` throws its flippers up with an open beak. `face` is the feeling
 * in its eyes and beak: `curious` peeks around wide-eyed (waiting), `hello` lights up and smiles (welcome).
 * Purely decorative.
 */
export function FuzzyPenguin({ size, pose = "idle", face = "calm", style }: { size: number; pose?: "idle" | "hop" | "happy"; face?: "calm" | "curious" | "hello"; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const breath = useSharedValue(0);
  const lids = useSharedValue(1);
  const lookX = useSharedValue(0);
  const lookY = useSharedValue(0);
  const hop = useSharedValue(0);
  const cheer = useSharedValue(0);
  const flap = useSharedValue(0);
  const wide = useSharedValue(1);
  const smile = useSharedValue(0);

  useEffect(() => {
    smile.value = face === "hello" ? 1 : 0;
    const open = face === "calm" ? 1 : 1.1;
    // Saying hello, the eyes pop before they settle.
    wide.value = reduce ? open : face === "hello" ? withSequence(withTiming(1.24, { duration: 140 }), withSpring(open, { damping: 9, stiffness: 180 })) : withTiming(open, { duration: 200 });
  }, [face, reduce, wide, smile]);

  useEffect(() => {
    if (reduce) return;
    // Peeking, it looks around twice as fast.
    const pace = face === "curious" ? 0.45 : 1;
    const glance = (x: number, wait: number) => withDelay(wait * pace, withTiming(x, { duration: face === "curious" ? 290 : 420, easing: Easing.inOut(Easing.cubic) }));
    const blink = (wait: number) => [withDelay(wait, withTiming(0.06, { duration: 80 })), withTiming(1, { duration: 130 })];
    breath.value = withRepeat(withTiming(1, { duration: 1500, easing: soft }), -1, true);
    lids.value = withRepeat(withSequence(...blink(1300), ...blink(2600), ...blink(120)), -1);
    lookX.value = withRepeat(withSequence(glance(-1, 900), glance(1, 1100), glance(0, 1000)), -1);
    lookY.value = withRepeat(withSequence(glance(0.5, 1500), glance(-0.8, 1700), glance(0, 900)), -1);
  }, [reduce, face, breath, lids, lookX, lookY]);

  useEffect(() => {
    cheer.value = reduce ? (pose === "happy" ? 1 : 0) : withSpring(pose === "happy" ? 1 : 0, { mass: 1, damping: 14, stiffness: 160 });
    if (reduce) return;
    cancelAnimation(hop);
    cancelAnimation(flap);
    // Down, up and a soft landing. A cheer hops twice; loading keeps hopping.
    const jump = withSequence(withTiming(-0.35, { duration: 150, easing: soft }), withTiming(1, { duration: 270, easing: Easing.out(Easing.quad) }), withTiming(-0.35, { duration: 250, easing: Easing.in(Easing.quad) }), withTiming(0, { duration: 160, easing: soft }));
    hop.value = pose === "idle" ? withTiming(0, { duration: 200 }) : withRepeat(jump, pose === "hop" ? -1 : 2);
    flap.value = pose === "idle" ? withTiming(0, { duration: 200 }) : withRepeat(withTiming(1, { duration: 210, easing: soft }), pose === "hop" ? -1 : 8, true);
  }, [pose, reduce, cheer, hop, flap]);

  const whole = useAnimatedStyle(() => {
    const squash = Math.min(0, hop.value) * 0.2 + interpolate(breath.value, [0, 1], [-0.006, 0.014]);
    return { transform: [{ translateY: -Math.max(0, hop.value) * size * 0.16 }, { rotate: `${lookX.value * 2.5}deg` }, { scaleX: 1 - squash * 0.7 }, { scaleY: 1 + squash }] };
  });
  const eyes = useAnimatedStyle(() => ({ transform: [{ translateX: lookX.value * size * 0.024 }, { translateY: lookY.value * size * 0.014 }, { scale: wide.value }, { scaleY: lids.value }] }));
  // The beak sticks out further than the eyes, so it travels further: that's what turns the head.
  const beak = useAnimatedStyle(() => ({ transform: [{ translateX: lookX.value * size * 0.034 }, { translateY: lookY.value * size * 0.018 }] }));
  const closed = useAnimatedStyle(() => ({ opacity: cheer.value > 0.4 || smile.value ? 0 : 1 }));
  const open = useAnimatedStyle(() => ({ opacity: cheer.value > 0.4 || smile.value ? 1 : 0 }));
  const left = useAnimatedStyle(() => ({ transform: [{ rotate: `${cheer.value * 112 + flap.value * 16}deg` }] }));
  const right = useAnimatedStyle(() => ({ transform: [{ rotate: `${-cheer.value * 112 - flap.value * 16}deg` }] }));

  const fill = { position: "absolute", left: 0, top: 0, width: size, height: size * FUZZY_RATIO } as const;
  const shoulderY = `${((470 - TOP) / (1000 * FUZZY_RATIO)) * 100}%` as const;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width: size, height: size * FUZZY_RATIO }, style]}>
      <Animated.View style={[fill, { transformOrigin: "50% 100%" }, whole]}>
        <Layer name="foot" size={size} />
        <Layer name="foot" size={size} mirrored />
        <Animated.View style={[fill, { transformOrigin: `21% ${shoulderY}` }, left]}><Layer name="flipper" size={size} /></Animated.View>
        <Animated.View style={[fill, { transformOrigin: `79% ${shoulderY}` }, right]}><Layer name="flipper" size={size} mirrored /></Animated.View>
        <Layer name="body" size={size} />
        <Animated.View style={[fill, { transformOrigin: `50% ${((450 - TOP) / (1000 * FUZZY_RATIO)) * 100}%` }, eyes]}>
          <Layer name="eye" size={size} />
          <Layer name="eye" size={size} x={EYE_GAP} />
        </Animated.View>
        <Animated.View style={[fill, beak]}>
          <Animated.View style={[fill, closed]}><Layer name="beak" size={size} /></Animated.View>
          <Animated.View style={[fill, open]}><Layer name="beakOpen" size={size} /></Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
