import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, FadeOutUp, LayoutAnimationConfig, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "~/context/auth";
import { syncRun } from "~/lib/syncRun";
import type { SyncScene } from "~/lib/syncScenes";
import { colors, radius, shadow, space, type } from "~/lib/theme";
import { Snowfall } from "./brand";
import { Orbit, PenguinDisc } from "./Orbit";
import { Avatar, Badge, Icon } from "./ui";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const STEP_MS = 1900;
const SLIDE_MS = 260;
type Phase = "orbit" | "linked" | "done";

/**
 * The order and payment animation. Render `node` in the screen, then `run(scene, task)`: the two
 * profile photos circle while the task works, link up, and fold into one with a tick when it lands.
 * `scene.full` covers the whole screen; otherwise it's a half sheet. Closing it only hides it: the
 * task carries on and the screen underneath reports the result.
 */
export function useProfileSync() {
  const [shown, setShown] = useState<{ scene: SyncScene; phase: Phase; open: boolean } | null>(null);
  // Goes up on every run and every hide, so a hidden run can never touch a newer one.
  const turn = useRef(0);

  const hide = async () => {
    turn.current += 1;
    setShown((s) => s && { ...s, open: false });
    await wait(SLIDE_MS);
    setShown((s) => (s?.open ? s : null));
    // The native modal has to be gone before the screen under it moves on.
    await wait(80);
  };

  const run = <T,>(scene: SyncScene, task: () => Promise<T>) => {
    const mine = ++turn.current;
    const hidden = () => turn.current !== mine;
    const show = (phase: Phase) => setShown({ scene, phase, open: true });
    show("orbit");
    AccessibilityInfo.announceForAccessibility(`${scene.title}. ${scene.body}`);
    return syncRun(task, {
      hidden,
      celebrate: async () => {
        show("linked");
        await wait(620);
        if (hidden()) return;
        show("done");
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        AccessibilityInfo.announceForAccessibility(scene.done.title);
        await wait(1700);
      },
      close: async () => {
        if (!hidden()) await hide();
      },
    });
  };

  return { run, node: shown ? <SyncModal {...shown} onHide={() => void hide()} /> : null };
}

function SyncModal({ scene, phase, open, onHide }: { scene: SyncScene; phase: Phase; open: boolean; onHide: () => void }) {
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const slide = useSharedValue(0);
  useEffect(() => {
    slide.value = withTiming(open ? 1 : 0, { duration: open ? 420 : SLIDE_MS, easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic) });
  }, [open, slide]);
  const scrim = useAnimatedStyle(() => ({ opacity: slide.value }));
  const panel = useAnimatedStyle(() => (reduce || scene.full ? { opacity: slide.value } : { transform: [{ translateY: interpolate(slide.value, [0, 1], [height * 0.7, 0]) }] }));

  const done = phase === "done";
  // iOS presents Stripe's form from this modal: hiding it as the form opens would close both, and the payment would never answer.
  const canHide = !(scene.stripeForm && Platform.OS === "ios");
  const size = scene.full ? 104 : 84;
  const mine = <Avatar uri={(profile?.role === "operator" && profile.logoUrl) || profile?.avatar} name={profile?.displayName} size={size} />;
  const them = scene.them ? <Avatar uri={scene.them.uri} name={scene.them.name} size={size} /> : <PenguinDisc size={size} />;

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={canHide ? onHide : undefined}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: scene.full ? colors.bg : "rgba(11, 24, 38, 0.45)" }, scrim]} />
      <Animated.View accessibilityViewIsModal style={[scene.full ? { flex: 1 } : styles.sheet, panel]}>
        {scene.full ? <Snowfall count={18} color="#c9d6ff" height={height} /> : null}
        <ScrollView
          bounces={false}
          style={scene.full ? { flex: 1 } : { maxHeight: height * 0.88 }}
          contentContainerStyle={[styles.content, { paddingTop: scene.full ? insets.top + 60 : 36, paddingBottom: insets.bottom + 24 }, scene.full && { flexGrow: 1, justifyContent: "center" }]}
        >
          <Orbit first={them} second={mine} size={size} linked={phase !== "orbit"} done={done} />
          <View style={{ alignItems: "center", gap: 6 }}>
            <Text accessibilityRole="header" style={[type.title, { textAlign: "center" }]}>{done ? scene.done.title : scene.title}</Text>
            {done ? null : <Text style={[type.callout, { color: colors.muted, textAlign: "center" }]}>{scene.body}</Text>}
          </View>
          {/* Without skipExiting the last line fades out after the sheet is gone, leaving a ghost card behind. */}
          {done ? <Receipt {...scene.done} /> : <LayoutAnimationConfig skipExiting><Steps steps={scene.steps} /></LayoutAnimationConfig>}
          {done ? null : scene.notes.map((note) => (
            <View key={note.text} style={styles.note}>
              <Icon name={note.icon} size={16} color={colors.faint} />
              <Text style={[type.caption, { flex: 1 }]}>{note.text}</Text>
            </View>
          ))}
        </ScrollView>
        {canHide ? <Pressable accessibilityRole="button" accessibilityLabel="Hide" accessibilityHint="It keeps going in the background" hitSlop={8} onPress={onHide} style={[styles.close, { top: scene.full ? insets.top + 8 : 16 }]}>
          <Icon name="xmark" size={14} color={colors.muted} weight="bold" />
        </Pressable> : null}
      </Animated.View>
    </Modal>
  );
}

/** One line at a time, rolling upwards, with a dot for each. It waits on the last one. */
function Steps({ steps }: { steps: SyncScene["steps"] }) {
  const [at, setAt] = useState(0);
  const spin = useSharedValue(0);
  useEffect(() => {
    spin.value = withRepeat(withTiming(360, { duration: 900, easing: Easing.linear }), -1);
    const timer = setInterval(() => setAt((i) => Math.min(i + 1, steps.length - 1)), STEP_MS);
    return () => clearInterval(timer);
  }, [spin, steps.length]);
  const ring = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={`${steps[at].title}. ${steps[at].body}`} style={[styles.card, { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 76 }]}>
      <Animated.View style={[styles.ring, ring]} />
      <View style={{ flex: 1, overflow: "hidden" }}>
        <Animated.View key={at} entering={at ? FadeInDown.duration(320) : undefined} exiting={FadeOutUp.duration(240)}>
          <Text style={type.headline}>{steps[at].title}</Text>
          <Text style={type.caption}>{steps[at].body}</Text>
        </Animated.View>
      </View>
      <View style={{ gap: 5 }}>
        {steps.map((step, i) => <View key={step.title} style={{ width: 5, height: i === at ? 14 : 5, borderRadius: 3, backgroundColor: i === at ? colors.accent : colors.borderStrong }} />)}
      </View>
    </View>
  );
}

function Receipt({ rows, pill }: SyncScene["done"]) {
  return (
    <Animated.View entering={FadeIn.delay(180).duration(260)} style={[styles.card, { gap: 12 }]}>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text style={[type.callout, { color: colors.muted }]}>{label}</Text>
          <Text style={[type.callout, styles.value]}>{value}</Text>
        </View>
      ))}
      <View style={styles.row}>
        <Text style={[type.callout, { color: colors.muted }]}>Status</Text>
        <Badge label={pill} tone="green" />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderCurve: "continuous", overflow: "hidden" },
  content: { alignItems: "center", gap: space.lg, paddingHorizontal: space.xl },
  close: { position: "absolute", right: 16, width: 36, height: 36, borderRadius: 18, backgroundColor: colors.border, alignItems: "center", justifyContent: "center" },
  card: { ...shadow, alignSelf: "stretch", backgroundColor: colors.surface, borderRadius: radius.lg, borderCurve: "continuous", padding: space.lg },
  ring: { width: 26, height: 26, borderRadius: 13, borderWidth: 3, borderColor: colors.accentBorder, borderTopColor: colors.accent },
  note: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch", paddingHorizontal: space.sm },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.lg },
  value: { flexShrink: 1, textAlign: "right", color: colors.ink, fontWeight: "600" },
});
