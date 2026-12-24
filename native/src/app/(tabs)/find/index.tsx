import { useMarketplacePolicy } from "@/lib/useMarketplacePolicy";
import { API_URL } from "~/lib/api";
import type { MarketplacePolicy } from "@/lib/admin/pricing";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import MapView, { Callout, Marker } from "react-native-maps";
import { SNOWD_MAP, useMarkerRedraw } from "~/components/MapStyle";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CardSkeletons } from "~/components/brand";
import { Avatar, Button, Chip, Empty, Icon, Loading, SwipeTabs, usePenguinRefresh } from "~/components/ui";
import { useAuth, type Profile } from "~/context/auth";
import { money } from "~/lib/format";
import { quoteFor, useOperators, type NearbyOperator } from "~/lib/operators";
import { colors, radius, shadow, space, tap, type } from "~/lib/theme";

const CARD_GAP = 12;
/** Degrees either side of home the map always shows, about 1 km. */
const MIN_SPAN = 0.01;
const TORONTO = { latitude: 43.6532, longitude: -79.3832 };

export default function Find() {
  const { policy } = useMarketplacePolicy(API_URL);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const cardWidth = useWindowDimensions().width - 56;
  const step = cardWidth + CARD_GAP;
  const { profile } = useAuth();
  const { operators, loading, error, reload } = useOperators(profile);
  const [onlyNearby, setOnlyNearby] = useState(true);
  const [cardsOnly, setCardsOnly] = useState(false);
  const [selected, setSelected] = useState(0);
  const [mode, setMode] = useState<"map" | "list">("list");
  const switchMode = (next: "map" | "list") => {
    void Haptics.selectionAsync();
    // Both views start fresh, so the picked pin has to match the first card again.
    setSelected(0);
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

  const shown = useMemo(() => operators.filter((o) => (!onlyNearby || o.servesYou) && (!cardsOnly || quoteFor(o, profile, undefined, policy).card)), [operators, onlyNearby, cardsOnly, profile, policy]);
  const home = typeof profile?.lat === "number" && typeof profile?.lng === "number" ? { latitude: profile.lat, longitude: profile.lng } : TORONTO;

  // Frames your home with these shovelers, never closer than a few streets. A region would come out
  // several times too wide: iOS fits it inside the space the header and cards leave free.
  const fit = (ops: NearbyOperator[], animated = true) => {
    const near = [-MIN_SPAN, MIN_SPAN].map((d) => ({ latitude: home.latitude + d, longitude: home.longitude + d }));
    const pins = ops.flatMap((o) => (typeof o.lat === "number" && typeof o.lng === "number" ? [{ latitude: o.lat, longitude: o.lng }] : []));
    map.current?.fitToCoordinates([...near, ...pins], { edgePadding: { top: 12, bottom: 12, left: 36, right: 36 }, animated });
  };

  // A filter changes which card is first: move the cards and the map back with it.
  const showHome = () => {
    setSelected(0);
    list.current?.scrollToOffset({ offset: 0, animated: false });
    fit(shown.slice(0, 5));
  };
  const found = shown.map((o) => o.uid).join();
  useEffect(() => fit(shown.slice(0, 5)), [found]); // eslint-disable-line react-hooks/exhaustive-deps

  const focus = (index: number, scrollList = true) => {
    const op = shown[index];
    if (!op) return;
    setSelected(index);
    if (scrollList) list.current?.scrollToIndex({ index, animated: true });
    fit([op]);
  };

  return (
    <View style={{ flex: 1 }}>
      {mode === "map" ? (
        <Animated.View entering={FadeIn.duration(200)} style={StyleSheet.absoluteFill}>
          <MapView ref={map} {...SNOWD_MAP} style={StyleSheet.absoluteFill} initialRegion={{ ...home, latitudeDelta: 0.12, longitudeDelta: 0.12 }} onMapReady={() => fit(shown.slice(0, 5), false)} mapPadding={{ top: insets.top + 170, bottom: insets.bottom + 270, left: 0, right: 0 }} showsUserLocation>
            <HomePin coordinate={home} />
            {shown.map((op, i) =>
              typeof op.lat === "number" && typeof op.lng === "number" ? (
                <PricePin key={op.uid} coordinate={{ latitude: op.lat, longitude: op.lng }} name={op.businessName || op.displayName} price={money(quoteFor(op, profile, undefined, policy).cash)} selected={i === selected} onPress={() => focus(i)} />
              ) : null,
            )}
          </MapView>
        </Animated.View>
      ) : null}

      {/* Over the map it floats; in the list it's an ordinary block, and the list starts right under it. */}
      <View style={[styles.top, { paddingTop: insets.top + 8 }, mode === "list" ? styles.topList : styles.topFloating]}>
        <View style={styles.titleBar}>
          <Icon name="magnifyingglass" size={16} color={colors.muted} />
          <Text accessibilityRole="header" style={[type.headline, { flex: 1 }]} numberOfLines={1}>Shovelers near {profile?.city || "you"}</Text>
          <Text style={type.caption}>{loading ? "…" : `${shown.length} found`}</Text>
        </View>
        <View style={styles.segment} accessibilityRole="tablist">
          {(["list", "map"] as const).map((m) => (
            <Pressable key={m} accessibilityRole="tab" accessibilityState={{ selected: mode === m }} accessibilityLabel={m === "map" ? "Map view" : "List view"} onPress={() => switchMode(m)} style={[styles.segmentItem, mode === m && styles.segmentOn]}>
              <Icon name={m === "map" ? "map.fill" : "list.bullet"} size={14} color={mode === m ? colors.surface : colors.ink} />
              <Text style={{ fontWeight: "800", fontSize: 15, color: mode === m ? colors.surface : colors.ink }}>{m === "map" ? "Map" : "List"}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Chip label="Serves my address" icon="mappin" selected={onlyNearby} onPress={() => { setOnlyNearby(!onlyNearby); showHome(); }} />
          <Chip label="Takes cards" icon="creditcard" selected={cardsOnly} onPress={() => { setCardsOnly(!cardsOnly); showHome(); }} />
        </View>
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
                <Pressable accessibilityRole="button" accessibilityLabel="Post a job with your own price instead" onPress={() => router.push("/post-job")} style={({ pressed }) => [styles.card, { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: space.md }, pressed && { transform: [{ scale: 0.98 }] }]}>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center" }}>
                    <Icon name="megaphone.fill" size={18} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={type.headline}>Post a job instead</Text>
                    <Text style={type.caption}>Set your price. Nearby shovelers get notified.</Text>
                  </View>
                  <Icon name="chevron.right" size={14} color={colors.muted} />
                </Pressable>
              </View>
            }
            ListEmptyComponent={loading ? <CardSkeletons count={4} /> : <Empty icon="person.2.slash" title={error || "No shovelers serve this area yet"} body={error ? undefined : onlyNearby ? "Turn off “Serves my address” to see everyone nearby." : "Check back soon, new shovelers join every week."} />}
            renderItem={({ item }) => <OperatorCard policy={policy} op={item} profile={profile} onOpen={() => router.push(`/operator/${item.uid}`)} onBook={() => router.push(`/book/${item.uid}`)} />}
          />
        </SwipeTabs>
      ) : null}

      {mode === "map" ? (
      <Animated.View entering={FadeInDown.duration(260)} style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 62 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Centre the map on your home" onPress={() => { void Haptics.selectionAsync(); showHome(); }} style={({ pressed }) => [styles.recenter, pressed && { opacity: 0.8 }]}>
          <Icon name="house.fill" size={18} color={colors.ink} />
        </Pressable>
        <GestureDetector gesture={swipeUp}>
          <Pressable accessibilityRole="button" accessibilityLabel="Show all as a list" onPress={() => switchMode("list")} style={styles.handleWrap}>
            <View style={styles.handle} />
            <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 13 }}>Swipe up for list</Text>
          </Pressable>
        </GestureDetector>
        {loading ? (
          <View style={[styles.card, { marginHorizontal: 28, height: 150 }]}>
            <Loading />
          </View>
        ) : !shown.length ? (
          <View style={[styles.card, { marginHorizontal: 20, alignItems: "center" }]}>
            <Text style={type.headline}>{error || "No shovelers serve this area yet"}</Text>
            <Text style={[type.callout, { textAlign: "center" }]}>{error ? "" : onlyNearby ? "Turn off “Serves my address” to see everyone nearby." : "Check back soon, new shovelers join every week."}</Text>
            {error ? <Button title="Try again" small onPress={() => void reload()} /> : null}
          </View>
        ) : (
          <FlatList
            ref={list}
            horizontal
            data={shown}
            keyExtractor={(o) => o.uid}
            showsHorizontalScrollIndicator={false}
            style={{ overflow: "visible" }} // or the cards' shadows end in a hard line
            snapToInterval={step}
            decelerationRate="fast"
            contentContainerStyle={{ paddingHorizontal: 28, gap: CARD_GAP }}
            getItemLayout={(_, index) => ({ length: step, offset: step * index, index })}
            onMomentumScrollEnd={(e) => focus(Math.round(e.nativeEvent.contentOffset.x / step), false)}
            renderItem={({ item }) => {
              const quote = quoteFor(item, profile, undefined, policy);
              return (
                <Pressable accessibilityRole="button" accessibilityLabel={`${item.businessName || item.displayName}, ${money(quote.cash)} cash. View profile`} onPress={() => router.push(`/operator/${item.uid}`)} style={({ pressed }) => [styles.card, { width: cardWidth }, pressed && { transform: [{ scale: 0.98 }] }]}>
                  <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                    <Avatar uri={item.logoUrl || item.avatar} name={item.businessName || item.displayName} size={50} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={type.headline} numberOfLines={1}>{item.businessName || item.displayName}</Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Icon name="star.fill" size={13} color={colors.sun} />
                        <Text style={type.caption}>
                          {item.reviewCount ? `${item.rating.toFixed(1)} (${item.reviewCount})` : "New"}
                          {item.distanceKm != null ? ` · ${item.distanceKm.toFixed(1)} km` : ""}
                          {item.isStudent ? " · Student" : ""}
                        </Text>
                      </View>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={type.title}>{money(quote.cash)}</Text>
                      <Text style={type.caption}>{quote.card ? "cash or card" : "cash only"}</Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <Button title="View profile" variant="secondary" small style={{ flex: 1 }} onPress={() => router.push(`/operator/${item.uid}`)} />
                    <Button title="Request" icon="paperplane.fill" small style={{ flex: 1 }} disabled={!item.servesYou} onPress={() => router.push(`/book/${item.uid}`)} />
                  </View>
                  {!item.servesYou ? <Text style={[type.caption, { textAlign: "center" }]}>Doesn’t serve your address</Text> : null}
                </Pressable>
              );
            }}
          />
        )}
      </Animated.View>
      ) : null}
    </View>
  );
}

type Coordinate = { latitude: number; longitude: number };

function HomePin({ coordinate }: { coordinate: Coordinate }) {
  const tracks = useMarkerRedraw();
  return (
    <Marker coordinate={coordinate} title="Your home" tracksViewChanges={tracks}>
      <View style={styles.homePin}>
        <Icon name="house.fill" size={14} color={colors.surface} />
      </View>
    </Marker>
  );
}

/** A shoveler's cash price on the map. The picked one turns dark and sits on top of its neighbours. */
function PricePin({ coordinate, name, price, selected, onPress }: { coordinate: Coordinate; name: string; price: string; selected: boolean; onPress: () => void }) {
  const tracks = useMarkerRedraw(selected, price);
  return (
    <Marker coordinate={coordinate} onPress={onPress} tracksViewChanges={tracks} zIndex={selected ? 2 : 1} title={name} description={price}>
      <View style={[styles.pricePin, selected && { backgroundColor: colors.ink }]}>
        <Text style={{ color: selected ? colors.surface : colors.ink, fontWeight: "800", fontSize: 15 }}>{price.replace(".00", "")}</Text>
      </View>
      {/* The title is what VoiceOver reads; an empty callout stops its bubble, which would repeat the card. */}
      <Callout tooltip />
    </Marker>
  );
}

/** One shoveler in the list view: photo, rating, distance, price and the two actions. */
function OperatorCard({ op, profile, onOpen, onBook, policy }: { policy: MarketplacePolicy; op: NearbyOperator; profile: Profile; onOpen: () => void; onBook: () => void }) {
  const quote = quoteFor(op, profile, undefined, policy);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${op.businessName || op.displayName}, ${money(quote.cash)} cash. View profile`} onPress={onOpen} style={({ pressed }) => [styles.listCard, pressed && { transform: [{ scale: 0.98 }] }]}>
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
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: space.lg, gap: 10, zIndex: 10 },
  topFloating: { position: "absolute", left: 0, right: 0 },
  topList: { backgroundColor: colors.bg, paddingBottom: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  titleBar: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: space.lg, minHeight: 52, ...shadow, shadowOpacity: 0.12 },
  card: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: space.lg, gap: space.md, ...shadow, shadowOpacity: 0.14, shadowRadius: 18 },
  pricePin: { backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 8, ...shadow, shadowOpacity: 0.2 },
  segment: { flexDirection: "row", alignSelf: "flex-start", padding: 4, gap: 4, borderRadius: radius.pill, backgroundColor: colors.surface, ...shadow, shadowOpacity: 0.12 },
  segmentItem: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, minHeight: tap, borderRadius: radius.pill },
  segmentOn: { backgroundColor: colors.ink },
  recenter: { width: tap, height: tap, borderRadius: radius.pill, marginRight: space.lg, alignSelf: "flex-end", alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, ...shadow, shadowOpacity: 0.2 },
  handleWrap: { alignSelf: "center", alignItems: "center", gap: 4, marginBottom: 8, paddingHorizontal: 16, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: "rgba(255,255,255,0.92)", ...shadow },
  handle: { width: 36, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong },
  listCard: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: space.lg, gap: space.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...shadow },
  homePin: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.accent, borderWidth: 3, borderColor: colors.surface, alignItems: "center", justifyContent: "center" },
});
