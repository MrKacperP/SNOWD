import { Image } from "expo-image";
import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { Easing, interpolate, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { ds, family } from "~/lib/theme";
import { WORDMARK } from "./brand";
import { FuzzyPenguin } from "./FuzzyPenguin";
import { Button } from "./ui";

/** A beat of empty sky while the screen appears, then from under the screen to settled, then the words on top fade in. */
const WAIT = 400;
const RISE = 640;
const UP = WAIT + RISE;
const TOTAL = UP + 360;
/** How far the snow takes to go solid: short enough to hide the feet even at the top of the bounce. */
const DRIFT = 44;
/** After it has said hello: how long the smile is held, then how long it takes to drop away. */
const HOLD = 600;
const DROP = 380;
/** When the penguin first popped up this launch. Every copy keeps to this clock, so one screen can hand over to the next mid-rise. */
let bornAt = 0;

/** Where the close-up penguin sits: wider than the screen, its eyes a little above the middle. */
export function useCloseUp() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const size = Math.min(width * 1.6, height * 0.72);
  return { size, left: (width - size) / 2, top: insets.top + 8, height };
}

/**
 * The opening picture: the furry penguin pops up from the bottom of the screen, so close that only
 * its face fits. It peeks around on the way up, then lights up and smiles, and `children` (the words
 * and buttons) fade in over the snow under its chin. It rises once per app launch.
 *
 * `leave="duck"` holds the smile, then drops back under the screen while the page behind shows through.
 * `leave="cut"` fades straight out, for when the screen behind draws this same picture. Both end with `onLeft`.
 */
export function PenguinCloseUp({ face = "hello", leave, onLeft, children }: { face?: "curious" | "hello"; leave?: "duck" | "cut"; onLeft?: () => void; children?: ReactNode }) {
  const reduce = useReducedMotion();
  const { size, left, top, height } = useCloseUp();
  const [done] = useState(() => (reduce ? TOTAL : bornAt ? Math.min(TOTAL, Date.now() - bornAt) : 0));
  const [landed, setLanded] = useState(done >= UP);
  const t = useSharedValue(done / TOTAL);
  const away = useSharedValue(0);
  const cut = useSharedValue(0);

  useEffect(() => {
    bornAt ||= Date.now();
    t.value = withTiming(1, { duration: TOTAL - done, easing: Easing.linear });
  }, [done, t]);
  // The face changes the moment the penguin is up, by the same clock that moves it.
  useAnimatedReaction(() => t.value * TOTAL >= UP, (up, was) => {
    if (up && !was) scheduleOnRN(setLanded, true);
  });

  useEffect(() => {
    if (!leave || !onLeft || !landed) return;
    // Cut: first a moment for the screen behind to draw its own copy.
    const [wait, length] = leave === "cut" ? [150, 220] : [HOLD, DROP];
    (leave === "cut" ? cut : away).value = withDelay(wait, withTiming(1, { duration: length, easing: Easing.in(Easing.cubic) }));
    const timer = setTimeout(onLeft, wait + length);
    return () => clearTimeout(timer);
  }, [leave, landed, onLeft, away, cut]);

  const bird = useAnimatedStyle(() => {
    const q = Math.min(1, Math.max(0, t.value * TOTAL - WAIT) / RISE) - 1;
    // It overshoots a little, then settles.
    const up = 1 + 1.9 * q * q * q + 0.9 * q * q;
    return { transform: [{ translateY: (1 - up + (reduce ? 0 : away.value)) * (height - top) }] };
  });
  const said = useAnimatedStyle(() => ({ opacity: interpolate(t.value * TOTAL, [UP - 80, TOTAL], [0, 1], "clamp") * (1 - away.value) }));
  const whole = useAnimatedStyle(() => ({ opacity: interpolate(away.value, [0.35, 1], [1, 0], "clamp") * (1 - cut.value) }));

  // Just under the open beak the penguin sinks into the snow, which hides its feet.
  const chin = top + size * 0.6;
  return (
    <Animated.View pointerEvents={leave ? "none" : "auto"} style={[StyleSheet.absoluteFill, { backgroundColor: ds.bg, overflow: "hidden" }, whole]}>
      <View pointerEvents="none" style={[styles.sky, { height: chin }]} />
      <Animated.View pointerEvents="none" style={[{ position: "absolute", left, top }, bird]}>
        <FuzzyPenguin size={size} face={landed ? face : "curious"} />
      </Animated.View>
      <View pointerEvents="none" style={[styles.drift, { top: chin }]} />
      <View pointerEvents="none" style={[styles.snow, { top: chin + DRIFT }]} />
      <Animated.View style={[{ flex: 1 }, said]}>{children}</Animated.View>
    </Animated.View>
  );
}

/**
 * The first thing on screen when the app opens. While the account loads the penguin peeks around;
 * once it has, it smiles, greets a signed-in person by name and ducks away to show their page.
 * Signed out, the welcome screen behind carries on with the same picture.
 */
export function PenguinOpening({ loading, unreachable, onRetry, signedIn, name, onDone }: { loading: boolean; unreachable: boolean; onRetry: () => void; signedIn: boolean; name?: string; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const first = name?.trim().split(/\s+/)[0];
  return (
    <PenguinCloseUp face={loading ? "curious" : "hello"} leave={loading ? undefined : signedIn ? "duck" : "cut"} onLeft={onDone}>
      {signedIn || loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 14, paddingHorizontal: 32, paddingBottom: insets.bottom + 72 }}>
          <Image source={WORDMARK} style={{ width: 150, height: 31 }} contentFit="contain" />
          <Text accessibilityRole={loading && !unreachable ? "progressbar" : "text"} accessibilityLiveRegion="polite" style={styles.line}>
            {unreachable && loading ? "Can’t reach SNOWD. Check your connection." : loading ? "Clearing the way…" : first ? `Welcome back, ${first}` : "Welcome back"}
          </Text>
          {unreachable && loading ? <Button title="Try again" onPress={onRetry} /> : null}
        </View>
      ) : null}
    </PenguinCloseUp>
  );
}

const styles = StyleSheet.create({
  sky: { position: "absolute", left: 0, right: 0, top: 0, backgroundImage: `linear-gradient(180deg, #dfe8ff 0%, #eef3ff 55%, ${ds.bg} 100%)` },
  drift: { position: "absolute", left: 0, right: 0, height: DRIFT, backgroundImage: `linear-gradient(180deg, rgba(246,248,251,0) 0%, ${ds.bg} 100%)` },
  snow: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: ds.bg },
  line: { fontSize: 20, lineHeight: 27, color: ds.ink2, fontFamily: family.bodySemi, textAlign: "center" },
});
