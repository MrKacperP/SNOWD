import { Image } from "expo-image";
import { useEffect, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "~/components/ui";
import { colors, radius, space, tap } from "~/lib/theme";
import { SHEET_EXIT_MS, useLingering } from "~/lib/useLingering";

/** The half sheet for short menus: slides up over a dimmed screen; tap outside or drag it down to close. */
export function HalfSheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const mounted = useLingering(open);
  const drag = useSharedValue(0);
  useEffect(() => {
    if (open) drag.value = 0;
  }, [open, drag]);
  const pan = usePanGesture({
    activeOffsetY: 10,
    runOnJS: true,
    onUpdate: (event) => {
      drag.value = Math.max(0, event.translationY);
    },
    onDeactivate: (event) => {
      if (event.translationY > 80 || event.velocityY > 800) onClose();
      else drag.value = withSpring(0, { damping: 20, stiffness: 220 });
    },
  });
  const dragged = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));
  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1, justifyContent: "flex-end" }}>
        {open ? (
          <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(SHEET_EXIT_MS)} style={StyleSheet.absoluteFill}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(10,20,30,0.35)" }]} />
          </Animated.View>
        ) : null}
        {open ? (
          <Animated.View entering={SlideInDown.duration(260)} exiting={SlideOutDown.duration(SHEET_EXIT_MS)}>
            <GestureDetector gesture={pan}>
              <Animated.View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: insets.bottom + space.sm }, dragged]}>
                <View style={styles.grabber} />
                {children}
              </Animated.View>
            </GestureDetector>
          </Animated.View>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

/** One photo, full screen, for chats, support and finished work. Pinch to zoom; tap or X to close. */
export function PhotoViewer({ uri, label = "Photo", onClose }: { uri: string; label?: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Keep the last photo while the viewer fades out, so it doesn't blink to black.
  const [shown, setShown] = useState(uri);
  if (uri && uri !== shown) setShown(uri);
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {/* shortcut: pinch zoom is iOS only (ScrollView zoom), use a pinch gesture when Android ships */}
        <ScrollView maximumZoomScale={4} minimumZoomScale={1} centerContent showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
          <Pressable accessible={false} onPress={onClose}>
            <Image accessible accessibilityRole="image" accessibilityLabel={label} source={{ uri: shown }} style={{ width, height }} contentFit="contain" />
          </Pressable>
        </ScrollView>
        <Pressable accessibilityRole="button" accessibilityLabel="Close photo" hitSlop={8} onPress={onClose} style={[styles.close, { top: insets.top + space.xs }]}>
          <Icon name="xmark.circle.fill" size={30} color={colors.surface} />
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderCurve: "continuous", paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md },
  grabber: { alignSelf: "center", width: 36, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong },
  close: { position: "absolute", right: space.md, width: tap, height: tap, alignItems: "center", justifyContent: "center" },
});
