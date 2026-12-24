import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { useAppTheme } from "~/lib/appearance";
import type { HeaderTone } from "~/lib/headerTone";
import { colors, gap, space } from "~/lib/theme";
import { TabHeader } from "./TabHeader";
import { Avatar, Icon } from "./ui";

/** The round photo's width, white ring included. */
const REST = 112;
/** Pull the page down this far and the photo opens. */
const OPEN_PULL = 70;
/** How far the name sits up over the open photo's fade. */
const NAME_OVERLAP = 70;
/** How far below the open photo its colour keeps fading out, so there is no edge. */
const FADE_BELOW = 90;

/** Where the round photo rests, and how far the page scrolls before it is inside the Dynamic Island. */
function metrics(insetTop: number) {
  const top = insetTop + 6; // TabHeader's own top padding
  const island = insetTop >= 59 ? insetTop - 29.5 : insetTop / 2; // no island: the middle of the status bar
  return { top, travel: top + REST / 2 - island };
}

/** Spread onto the page's scroll view: lifting the finger never leaves the photo half inside the island. */
export function useIslandSnap() {
  const { travel } = metrics(useSafeAreaInsets().top);
  return { snapToOffsets: [0, travel], snapToEnd: false };
}

/**
 * The top of a profile page: a round photo that melts into the Dynamic Island as the page scrolls
 * up, and opens into a full-width photo when it is tapped or the page is pulled down. `children`
 * (name, city…) sit under the photo, in white. From DesIdeas/profile/IslandPhoto.swift.
 */
export function ProfileHeader({ scrollY, uri, name, tone, footer, onBack, right, onEdit, editLabel, busy, children }: { /** The page's scroll position (Screen's `scrollY`). */ scrollY: SharedValue<number>; uri?: string; name: string; tone?: HeaderTone; footer?: ReactNode; onBack?: () => void; /** A button in the top right corner, across from Back. */ right?: ReactNode; /** Shows a camera button on the photo. Without a photo, tapping the initials does the same. */ onEdit?: () => void; editLabel?: string; /** An upload is running: the camera button shows an arrow and waits. */ busy?: boolean; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const theme = useAppTheme();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const target = useSharedValue(0);
  const o = useSharedValue(0); // 0 round → 1 open
  const { top, travel } = metrics(insets.top);
  const openH = Math.min(width * 1.1, height * 0.6);
  const canOpen = !!uri; // initials have nothing to show large

  const changed = (next: boolean) => {
    setOpen(next);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };
  const move = (next: boolean) => {
    "worklet";
    const to = next ? 1 : 0; // not read back from target: a tap runs this on the JS thread, where the write lands later
    target.value = to;
    o.value = reduce ? to : withSpring(to, { duration: 400, dampingRatio: 0.8 });
  };
  useAnimatedReaction(
    () => scrollY.value,
    (y) => {
      const next = target.value ? y <= 12 : canOpen && y < -OPEN_PULL;
      if (next === !!target.value) return;
      move(next);
      scheduleOnRN(changed, next);
    },
  );

  const shape = useAnimatedStyle(() => {
    const y = scrollY.value;
    const k = o.value;
    const pull = Math.max(0, -y);
    const shrink = REST * 0.75 * Math.min(1, Math.max(0, y) / travel);
    const d = REST + pull - shrink; // pulled down it grows, scrolled up it shrinks to the island's size
    const w = d + (width + pull - d) * k;
    const restTop = top - pull + shrink / 2; // pulled: the top edge stays put on screen; scrolled: the centre does
    return { width: w, height: d + (openH + pull - d) * k, left: (width - w) / 2, top: restTop + (-pull - restTop) * k, opacity: 1 - Math.max(0, shrink / (REST * 0.75) - 0.5) * 2 };
  });
  const clip = useAnimatedStyle(() => {
    const round = Math.max(0, 1 - o.value);
    const pull = Math.max(0, -scrollY.value);
    return { borderRadius: ((REST + pull) / 2) * (1 - 0.45 * Math.min(1, pull / OPEN_PULL)) * round, borderWidth: 4 * round * (1 - Math.min(1, Math.max(0, scrollY.value) / travel)) };
  });
  // Turns black on the way up, so it reads as going into the island.
  const ink = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, scrollY.value) / travel) }));
  const fade = useAnimatedStyle(() => ({ opacity: o.value }));
  const badge = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - o.value - (2 * Math.max(0, scrollY.value)) / travel) }));
  const room = useAnimatedStyle(() => ({ height: REST + (openH - NAME_OVERLAP - top - REST) * o.value }));

  // No alpha masks here: the open photo fades into the header's colour, which then fades out below it.
  const tint = tone ? tone.text : theme.mid;
  const fadeH = openH / 2 + FADE_BELOW;
  const fadeImage = `linear-gradient(180deg, ${tint}00 0%, ${tint} ${((openH * 0.38) / fadeH) * 100}%, ${tint} ${((openH * 0.5) / fadeH) * 100}%, ${tint}00 100%)`;

  return (
    <TabHeader tone={tone} footer={footer} fade="long">
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} onPress={onBack} style={[styles.back, { top }]}>
          <Icon name="chevron.left" size={19} color="#fff" weight="bold" />
        </Pressable>
      ) : null}
      {right ? <View style={[styles.right, { top }]}>{right}</View> : null}
      <Animated.View style={[{ position: "absolute" }, shape]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.clip, clip]}>
          {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : <Avatar name={name} size={REST - 8} />}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }, ink]} />
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.fade, { height: fadeH, backgroundImage: fadeImage }, fade]} />
        <Pressable
          style={StyleSheet.absoluteFill}
          disabled={!canOpen && (busy || !onEdit)}
          accessible={canOpen}
          accessibilityRole="button"
          accessibilityLabel={`${name}, profile photo`}
          accessibilityHint={open ? "Makes the photo small again" : "Shows the photo large"}
          accessibilityState={{ expanded: open }}
          onPress={() => {
            if (!canOpen) return onEdit?.();
            move(!open);
            changed(!open);
          }}
        />
        {onEdit && !open ? (
          <Animated.View style={[styles.badgeAt, badge]}>
            <Pressable accessibilityRole="button" accessibilityLabel={editLabel} hitSlop={8} disabled={busy} onPress={onEdit} style={styles.badge}>
              <Icon name={busy ? "arrow.up" : "camera.fill"} size={14} color="#fff" />
            </Pressable>
          </Animated.View>
        ) : null}
      </Animated.View>
      {/* Touches on the empty room go through to the photo underneath. */}
      <View pointerEvents="box-none" style={{ alignItems: "center", gap: 6, paddingBottom: space.sm }}>
        <Animated.View pointerEvents="none" style={room} />
        {children}
      </View>
    </TabHeader>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden", alignItems: "center", justifyContent: "center", borderColor: "rgba(255,255,255,0.95)", backgroundColor: colors.accentSoft },
  fade: { position: "absolute", left: 0, right: 0, bottom: -FADE_BELOW },
  // Dark, not the usual white tint: it also has to read on top of an open photo.
  back: { position: "absolute", left: gap.x4, zIndex: 1, width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(0,0,0,0.28)", alignItems: "center", justifyContent: "center" },
  right: { position: "absolute", right: gap.x4, zIndex: 1 },
  badgeAt: { position: "absolute", right: 2, bottom: 2 },
  badge: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#fff" },
});
