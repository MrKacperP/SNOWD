import { useMarketplacePolicy } from "@/lib/useMarketplacePolicy";
import { API_URL } from "~/lib/api";
import type { MarketplacePolicy } from "@/lib/admin/pricing";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { Dimensions, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import MapView, { Marker } from "react-native-maps";
import { SNOWD_MAP } from "~/components/MapStyle";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CardSkeletons } from "~/components/brand";
import { Avatar, Button, Empty, Icon, Loading, SwipeTabs, usePenguinRefresh } from "~/components/ui";
import { useAuth, type Profile } from "~/context/auth";
import { money } from "~/lib/format";
import { quoteFor, useOperators, type NearbyOperator } from "~/lib/operators";
import { colors, shadow, space, type } from "~/lib/theme";
import { Chip, elevation, fontFamily, GlassSurface, PressableScale, radius, Segmented, Surface, textScaleCap, Txt, typeScale, useTheme } from "~/design";
import { useLargeText } from "~/components/dashboard";


const CARD_WIDTH = Dimensions.get("window").width - 56;
const cardCap = textScaleCap.display;
const TORONTO = { latitude: 43.6532, longitude: -79.3832 };

export default function Find() {
  const { policy } = useMarketplacePolicy(API_URL);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { large } = useLargeText();
  const { profile } = useAuth();
  const { color } = useTheme();
  const { operators, loading, error, reload } = useOperators(profile);
  const [onlyNearby, setOnlyNearby] = useState(true);
  const [cardsOnly, setCardsOnly] = useState(false);
  const [selected, setSelected] = useState(0);
  // List is the default for everyone, and must stay so at the accessibility text sizes, where the
  // floating map chrome has to cap its text (see DESIGN-SYSTEM.md → Accessibility rules).
  const [mode, setMode] = useState<"map" | "list">("list");
  const switchMode = (next: "map" | "list") => {
    void Haptics.selectionAsync();
    setMode(next);
  };
  // Swiping up on the cards opens the full list; the list has a Map button to come back.
  const swipeUp = usePanGesture({
    activeOffsetY: [-18, 18],
    failOffsetX: [-12, 12],
    runOnJS: true,
    onDeactivate: (event) => {
      const { translationY, velocityY } = event as unknown as { translationY: number; velocityY: number };
      if (translationY < -40 || velocityY < -500) switchMode("list");
    },
  });
  const { scrollProps, indicator } = usePenguinRefresh(reload, undefined, false);
  const map = useRef<MapView>(null);
  const list = useRef<FlatList<NearbyOperator>>(null);

  const shown = useMemo(() => operators.filter((o) => (!onlyNearby || o.servesYou) && (!cardsOnly || quoteFor(o, profile).card)), [operators, onlyNearby, cardsOnly, profile]);
  const home = typeof profile?.lat === "number" && typeof profile?.lng === "number" ? { latitude: profile.lat, longitude: profile.lng } : TORONTO;

  const focus = (index: number, scrollList = true) => {
    const op = shown[index];
    if (!op) return;
    setSelected(index);
    if (scrollList) list.current?.scrollToIndex({ index, animated: true });
    if (typeof op.lat === "number" && typeof op.lng === "number")
      map.current?.animateToRegion({ latitude: op.lat, longitude: op.lng, latitudeDelta: 0.06, longitudeDelta: 0.06 }, 350);
  };

  const controls = (
    <>
      <View style={styles.titleBar}>
        <Icon name="magnifyingglass" size={16} color={color.textSecondary} />
        {/* Chrome on the glass panel: one line each, so they grow only to the chrome cap. */}
        <Txt accessibilityRole="header" variant="headline" style={{ flex: 1 }} numberOfLines={1} maxFontSizeMultiplier={textScaleCap.chrome}>Shovelers near {profile?.city || "you"}</Txt>
        <Txt variant="footnote" color="textSecondary" maxFontSizeMultiplier={textScaleCap.chrome}>{loading ? "…" : `${shown.length} found`}</Txt>
      </View>
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: "list", label: "List", icon: "list.bullet", accessibilityLabel: "List view" },
          { value: "map", label: "Map", icon: "map.fill", accessibilityLabel: "Map view" },
        ]}
      />
      <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
        <Chip label="Serves my address" icon="mappin" selected={onlyNearby} onPress={() => { setOnlyNearby(!onlyNearby); setSelected(0); }} />
        <Chip label="Takes cards" icon="creditcard" selected={cardsOnly} onPress={() => { setCardsOnly(!cardsOnly); setSelected(0); }} />
      </View>
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      {mode === "map" ? (
      <MapView ref={map} {...SNOWD_MAP} style={StyleSheet.absoluteFill} initialRegion={{ ...home, latitudeDelta: 0.12, longitudeDelta: 0.12 }} showsUserLocation>
        <Marker coordinate={home} title="Your home">
          <View style={styles.homePin}>
            <Icon name="house.fill" size={14} color="#fff" />
          </View>
        </Marker>
        {shown.map((op, i) =>
          typeof op.lat === "number" && typeof op.lng === "number" ? (
            <Marker key={op.uid} coordinate={{ latitude: op.lat, longitude: op.lng }} onPress={() => focus(i)} tracksViewChanges={false} accessibilityLabel={`${op.businessName || op.displayName}, ${money(quoteFor(op, profile).cash)}`}>
              <View style={[styles.pricePin, i === selected && { backgroundColor: color.text, borderColor: color.text }]}>
                <Text style={[typeScale.subheadStrong, { color: i === selected ? color.surface : color.text }]} maxFontSizeMultiplier={textScaleCap.chrome}>{money(quoteFor(op, profile).cash).replace(".00", "")}</Text>
              </View>
            </Marker>
          ) : null,
        )}
      </MapView>
      ) : null}

      {/* Over the map the controls float on glass (Apple's controls layer); in the list they are an
          ordinary block on the page, and the list starts right under it. */}
      <View style={[styles.top, { paddingTop: insets.top + space.sm }, mode === "list" ? [styles.topList, { backgroundColor: color.background, borderBottomColor: color.separator }] : styles.topFloating]}>
        {mode === "map" ? (
          <GlassSurface radius={radius.xl} style={styles.glassPanel}>
            {controls}
          </GlassSurface>
        ) : (
          controls
        )}
      </View>

      {mode === "list" ? (
        <SwipeTabs tab="/find">
          <Animated.FlatList
            data={shown}
            keyExtractor={(o) => o.uid}
            style={{ flex: 1, backgroundColor: colors.bg }}
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustContentInsets={false}
            contentContainerStyle={{ paddingTop: space.md, paddingHorizontal: space.lg, paddingBottom: insets.bottom + 100, gap: space.md }}
            {...scrollProps}
            ListHeaderComponent={
              <View style={{ gap: space.md }}>
                {indicator}
                {/* The other way to book: name a price and let nearby shovelers come to you. */}
                <PressableScale depthScale={0.98} accessibilityLabel="Post a job with your own price instead" onPress={() => router.push("/post-job")} style={[styles.listCard, { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: space.md }]}>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center" }}>
                    <Icon name="megaphone.fill" size={18} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={type.headline}>Post a job instead</Text>
                    <Text style={type.caption}>Set your price. Nearby shovelers get notified.</Text>
                  </View>
                  <Icon name="chevron.right" size={14} color={colors.muted} />
                </PressableScale>
              </View>
            }
            ListEmptyComponent={loading ? <CardSkeletons count={4} /> : <Empty icon="person.2.slash" title={error || "No shovelers serve this area yet"} body={error ? undefined : onlyNearby ? "Turn off “Serves my address” to see everyone nearby." : "Check back soon, new shovelers join every week."} />}
            renderItem={({ item }) => <OperatorCard policy={policy} op={item} profile={profile} onOpen={() => router.push(`/operator/${item.uid}`)} onBook={() => router.push(`/book/${item.uid}`)} />}
          />
        </SwipeTabs>
      ) : null}

      {mode === "map" ? (
      <View style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 62 }}>
        <GestureDetector gesture={swipeUp}>
          <Pressable accessibilityRole="button" accessibilityLabel="Show all as a list" onPress={() => switchMode("list")} style={styles.handleWrap}>
            <GlassSurface interactive style={styles.handle}>
              <View style={[styles.grabber, { backgroundColor: color.borderStrong }]} />
              <Txt variant="footnote" style={{ fontFamily: fontFamily.semibold }} maxFontSizeMultiplier={textScaleCap.chrome}>Swipe up for list</Txt>
            </GlassSurface>
          </Pressable>
        </GestureDetector>
        {loading ? (
          <Surface elevation="level2" radius={radius.xl} style={{ marginHorizontal: 28, height: 150 }}>
            <Loading />
          </Surface>
        ) : !shown.length ? (
          <Surface elevation="level2" radius={radius.xl} style={{ marginHorizontal: 20, alignItems: "center" }}>
            <Txt variant="headline" style={{ textAlign: "center" }}>{error || "No shovelers serve this area yet"}</Txt>
            {error ? null : <Txt variant="callout" color="textSecondary" style={{ textAlign: "center" }}>{onlyNearby ? "Turn off “Serves my address” to see everyone nearby." : "Check back soon, new shovelers join every week."}</Txt>}
            {error ? <Button title="Try again" small onPress={() => void reload()} /> : null}
          </Surface>
        ) : (
          <FlatList
            ref={list}
            horizontal
            data={shown}
            keyExtractor={(o) => o.uid}
            showsHorizontalScrollIndicator={false}
            snapToInterval={CARD_WIDTH + 12}
            decelerationRate="fast"
            contentContainerStyle={{ paddingHorizontal: 28, gap: 12 }}
            getItemLayout={(_, index) => ({ length: CARD_WIDTH + 12, offset: (CARD_WIDTH + 12) * index, index })}
            onMomentumScrollEnd={(e) => focus(Math.round(e.nativeEvent.contentOffset.x / (CARD_WIDTH + 12)), false)}
            renderItem={({ item }) => {
              const quote = quoteFor(item, profile, undefined, policy);
              return (
                <PressableScale
                  depthScale={0.98}
                  accessibilityLabel={`${item.businessName || item.displayName}, ${money(quote.cash)} cash. View profile`}
                  // The buttons inside a card can't be reached on their own with VoiceOver, so Request is an action on the card.
                  accessibilityActions={item.servesYou ? [{ name: "request", label: "Request service" }] : undefined}
                  onAccessibilityAction={(e) => e.nativeEvent.actionName === "request" && router.push(`/book/${item.uid}`)}
                  onPress={() => router.push(`/operator/${item.uid}`)}
                  style={[styles.card, { width: CARD_WIDTH, backgroundColor: color.surface }]}
                >
                  {/* A compact preview floating over the map, so its text grows only to the display cap (the list
                      view shows the same details uncapped). With large text the price moves under the name. */}
                  <View style={[{ flexDirection: "row", gap: 12, alignItems: "center" }, large && { flexDirection: "column", alignItems: "stretch" }]}>
                    <View style={{ flexDirection: "row", gap: 12, alignItems: "center", flex: large ? undefined : 1 }}>
                      <Avatar uri={item.logoUrl || item.avatar} name={item.businessName || item.displayName} size={50} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={type.headline} numberOfLines={large ? 2 : 1} maxFontSizeMultiplier={cardCap}>{item.businessName || item.displayName}</Text>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <Icon name="star.fill" size={13} color={colors.sun} />
                          <Text style={[type.caption, { flexShrink: 1 }]} maxFontSizeMultiplier={cardCap}>
                            {item.reviewCount ? `${item.rating.toFixed(1)} (${item.reviewCount})` : "New"}
                            {item.distanceKm != null ? ` · ${item.distanceKm.toFixed(1)} km` : ""}
                            {item.isStudent ? " · Student" : ""}
                          </Text>
                        </View>
                      </View>
                    </View>
                    <View style={{ alignItems: large ? "flex-start" : "flex-end" }}>
                      <Text style={type.title} maxFontSizeMultiplier={cardCap}>{money(quote.cash)}</Text>
                      <Text style={type.caption} maxFontSizeMultiplier={cardCap}>{quote.card ? "cash or card" : "cash only"}</Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <Button title="View profile" variant="secondary" small style={{ flex: 1 }} onPress={() => router.push(`/operator/${item.uid}`)} />
                    <Button title="Request" icon="paperplane.fill" small style={{ flex: 1 }} disabled={!item.servesYou} onPress={() => router.push(`/book/${item.uid}`)} />
                  </View>
                  {!item.servesYou ? <Text style={[type.caption, { textAlign: "center" }]} maxFontSizeMultiplier={cardCap}>Doesn’t serve your address</Text> : null}
                </PressableScale>
              );
            }}
          />
        )}
      </View>
      ) : null}
    </View>
  );
}

/** One shoveler in the list view: photo, rating, distance, price and the two actions. */
function OperatorCard({ op, profile, onOpen, onBook, policy }: { policy: MarketplacePolicy; op: NearbyOperator; profile: Profile; onOpen: () => void; onBook: () => void }) {
  const quote = quoteFor(op, profile, undefined, policy);
  return (
    <PressableScale
      depthScale={0.98}
      accessibilityLabel={`${op.businessName || op.displayName}, ${money(quote.cash)} cash. View profile`}
      // The buttons inside a card can't be reached on their own with VoiceOver, so Request is an action on the card.
      accessibilityActions={op.servesYou ? [{ name: "request", label: "Request service" }] : undefined}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === "request" && onBook()}
      onPress={onOpen}
      style={styles.listCard}
    >
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <Avatar uri={op.logoUrl || op.avatar} name={op.businessName || op.displayName} size={56} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={type.headline} numberOfLines={1}>{op.businessName || op.displayName}</Text>
          {op.tagline ? <Text style={type.caption} numberOfLines={1}>{op.tagline}</Text> : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="star.fill" size={13} color={colors.sun} />
            <Text style={type.caption}>
              {op.reviewCount ? `${op.rating.toFixed(1)} (${op.reviewCount})` : "New"}
              {op.distanceKm != null ? ` · ${op.distanceKm.toFixed(1)} km` : ""}
              {op.isStudent ? " · Student" : ""}
            </Text>
          </View>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={type.title}>{money(quote.cash)}</Text>
          <Text style={type.caption}>{quote.card ? "cash or card" : "cash only"}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button title="Profile" variant="secondary" small style={{ flex: 1 }} onPress={onOpen} />
        <Button title={op.servesYou ? "Request" : "Not in your area"} icon={op.servesYou ? "paperplane.fill" : undefined} small style={{ flex: 2 }} disabled={!op.servesYou} onPress={onBook} />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: space.lg, gap: 10, zIndex: 10 },
  topFloating: { position: "absolute", left: 0, right: 0 },
  topList: { paddingBottom: space.md, gap: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  // One glass panel holds every map control, so nothing is glass-on-glass.
  glassPanel: { padding: space.md, gap: space.md },
  titleBar: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: space.xs, minHeight: 32 },
  // Content floating over the map (the shoveler cards) stays solid, for legibility.
  card: { borderRadius: radius.xl, borderCurve: "continuous", padding: space.lg, gap: space.md, ...elevation.level2 },
  pricePin: { backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 7, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...shadow, shadowOpacity: 0.2 },
  handleWrap: { alignSelf: "center", marginBottom: space.sm, minHeight: 44, justifyContent: "center" },
  handle: { alignItems: "center", gap: 4, paddingHorizontal: space.lg, paddingVertical: 6 },
  grabber: { width: 36, height: 5, borderRadius: 3 },
  listCard: { backgroundColor: colors.surface, borderRadius: radius.xl, borderCurve: "continuous", padding: space.lg, gap: space.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...elevation.level1 },
  homePin: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.accent, borderWidth: 3, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
});
