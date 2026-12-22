import { useMarketplacePolicy } from "@/lib/useMarketplacePolicy";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import MapView, { Marker } from "react-native-maps";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OFFER_MAX, OFFER_MIN } from "@/lib/jobPosts";
import { profileLocation, type ServiceLocation } from "@/lib/serviceLocations";
import { SERVICE_LABELS, SHOVELING_SERVICES, type ClientProfile, type DrivewayLayout, type ServiceType } from "@/lib/types";
import { ShovelPin, SNOWD_MAP } from "~/components/MapStyle";
import type { AddressValue } from "~/components/AddressFields";
import { carsForSize, fitLayout } from "~/components/onboarding/Driveway";
import { HomeMap } from "~/components/onboarding/MapInputs";
import { YardPicker } from "~/components/onboarding/YardPicker";
import { useProfileSync } from "~/components/ProfileSync";
import { Button, Chip, Icon, Notice } from "~/components/ui";
import { useAuth } from "~/context/auth";
import { api, API_URL, requestId } from "~/lib/api";
import { money } from "~/lib/format";
import { usePriceAdvice } from "~/lib/priceAdvice";
import { useProperties } from "~/lib/properties";
import { colors, radius, space, type } from "~/lib/theme";

type SymbolName = SymbolViewProps["name"];

const DAYS = Array.from({ length: 7 }, (_, i) => {
  const d = new Date();
  d.setDate(d.getDate() + i);
  d.setHours(0, 0, 0, 0);
  return d;
});
const HOURS = Array.from({ length: 15 }, (_, i) => i + 6);
const bookable = (list?: string[]) => (list || []).filter((s): s is ServiceType => SHOVELING_SERVICES.some(([v]) => v === s));

/**
 * A homeowner posts a job with their own price instead of picking a company. One page, top to
 * bottom: where (map), what to clear (their home's picture from onboarding), when, price, payment.
 * Every shoveler who serves the address and clears those areas is notified; the first to accept
 * gets the work order.
 */
export default function PostJob() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const client = profile as Partial<ClientProfile> | null;
  const { quote, pricingReady, pricingError, refreshPricing } = useMarketplacePolicy(API_URL);
  const { properties } = useProperties(profile?.role === "client");
  const home = profileLocation(client);
  const [placeId, setPlaceId] = useState("home");
  const place = properties.find((p) => p.id === placeId);
  // An address picked on the map just for this job ("Other address").
  const [other, setOther] = useState<ServiceLocation | null>(null);
  const [moving, setMoving] = useState(false);
  const [draft, setDraft] = useState<AddressValue>({ address: "", city: "", province: "", postalCode: "" });
  const location: ServiceLocation | null =
    placeId === "other" && other
      ? other
      : place
        ? { address: place.address, city: place.city, province: place.province, postalCode: place.postalCode, ...(place.lat != null && place.lng != null ? { lat: place.lat, lng: place.lng } : {}), propertySize: place.propertySize || "medium" }
        : home;
  const openMover = () => {
    void Haptics.selectionAsync();
    setDraft(location ? { address: location.address, city: location.city, province: location.province, postalCode: location.postalCode, lat: location.lat ?? null, lng: location.lng ?? null } : { address: "", city: "", province: "", postalCode: "" });
    setMoving(true);
  };
  const draftReady = !!draft.address && !!draft.city && !!draft.postalCode && Number.isFinite(draft.lat) && Number.isFinite(draft.lng);
  const useDraft = () => {
    if (!draftReady) return;
    setOther({ address: draft.address, city: draft.city, province: draft.province, postalCode: draft.postalCode, lat: draft.lat!, lng: draft.lng!, propertySize: location?.propertySize || "medium" });
    setPlaceId("other");
    setMoving(false);
  };
  const [services, setServices] = useState<ServiceType[]>(() => {
    const saved = bookable(client?.propertyDetails?.serviceTypes);
    return saved.length ? saved : ["driveway"];
  });
  const [picking, setPicking] = useState(false);
  const [asap, setAsap] = useState(true);
  const [day, setDay] = useState(0);
  const [hour, setHour] = useState<number | null>(null);
  const [method, setMethod] = useState<"cash" | "credit">("cash");
  const [notes, setNotes] = useState(client?.propertyDetails?.specialInstructions || "");
  const [offer, setOffer] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const sync = useProfileSync();
  const [error, setError] = useState("");
  const attempt = useRef<{ key: string; id: string } | null>(null);

  // The house picture draws the driveway they described in onboarding.
  const size = location?.propertySize || client?.propertyDetails?.propertySize || "medium";
  const cars = carsForSize(size);
  const layout = fitLayout(cars, (client?.propertyDetails?.drivewayLayout as DrivewayLayout) || "side-by-side");

  // A fair starting price: what shovelers around the address charge for these areas.
  const advice = usePriceAdvice({ uid: user?.uid, lat: location?.lat, lng: location?.lng });
  const sizeKey = (size === "commercial" ? "large" : size) as "small" | "medium" | "large";
  const suggested = advice
    ? services.reduce((sum, s) => sum + (s === "driveway" ? advice.prices[sizeKey] : s === "backyard-patio" ? advice.prices.backyardPatio : advice.prices.sidewalk), 0)
    : null;
  useEffect(() => {
    if (!touched && suggested) setOffer(Math.max(OFFER_MIN, suggested));
  }, [suggested, touched]);

  const price = offer ?? OFFER_MIN;
  const total = pricingReady ? quote(price, method).price : price;
  const now = new Date();
  const hoursForDay = HOURS.filter((h) => day > 0 || h > now.getHours());
  const step = (delta: number) => {
    void Haptics.selectionAsync();
    setTouched(true);
    setOffer(Math.min(OFFER_MAX, Math.max(OFFER_MIN, price + delta)));
  };
  const point = typeof location?.lat === "number" && typeof location?.lng === "number" ? { latitude: location.lat, longitude: location.lng } : null;

  const submit = async () => {
    setError("");
    if (!pricingReady) {
      void refreshPricing();
      return setError(pricingError || "Loading current fees. Try again in a moment.");
    }
    if (!location) return setError("Add your home address in Profile → Properties before posting.");
    if (!services.length) return setError("Choose at least one area to clear.");
    if (!asap && hour == null) return setError("Choose a time for the visit.");
    const when = new Date(DAYS[day]);
    if (!asap) when.setHours(hour!, 0, 0, 0);
    const payload = {
      serviceLocation: location,
      serviceTypes: services,
      scheduleMode: asap ? "asap" : "scheduled",
      scheduledDate: asap ? null : when.toISOString(),
      scheduleTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      paymentMethod: method,
      offer: price,
      expectedPrice: total,
      specialInstructions: notes,
    };
    // A retry of the same post reuses its id, so a slow network never posts it twice.
    const key = JSON.stringify(payload);
    if (attempt.current?.key !== key) attempt.current = { key, id: requestId() };
    setBusy(true);
    try {
      const id = attempt.current.id;
      await sync.run(
        {
          full: true,
          title: "Posting your job",
          body: "Hang tight, this usually takes a few seconds.",
          steps: [
            { title: "Checking the price", body: `${money(total)} for ${services.map((s) => SERVICE_LABELS[s]).join(", ")}` },
            { title: "Finding shovelers near you", body: "Everyone who serves your address" },
            { title: "Putting it on the job board", body: "The first to accept gets it" },
          ],
          notes: [{ icon: "checkmark.shield.fill", text: "Nothing is charged until a shoveler accepts." }],
          done: { title: "Your job is posted", pill: "Live", rows: [["Price", money(total)]] },
        },
        () => api<{ postId: string; notified: number }>("/api/job-posts", { ...payload, requestId: id }),
      );
      router.back();
      router.push("/posts");
    } catch (e) {
      void refreshPricing();
      setError(e instanceof Error ? e.message : "Couldn’t post your job. Try again.");
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {sync.node}
      <View style={styles.titleRow}>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={() => router.back()} style={styles.cancel}>
          <Text style={{ color: colors.accent, fontSize: 17 }}>Cancel</Text>
        </Pressable>
        <Text accessibilityRole="header" style={[type.headline, { fontSize: 17 }]}>Post a job</Text>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.lg, paddingBottom: 140 }}>
        {/* Their properties along the top; the map below shows the one chosen. */}
        {profile?.role === "client" ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Chip label="Main house" icon="house.fill" selected={placeId === "home"} onPress={() => setPlaceId("home")} />
            {properties.map((p) => (
              <Chip key={p.id} label={p.label} selected={placeId === p.id} onPress={() => { setPlaceId(p.id); const s = bookable(p.serviceTypes); if (s.length) setServices(s); }} />
            ))}
            {other ? <Chip label="Other address" icon="mappin" selected={placeId === "other"} onPress={() => setPlaceId("other")} /> : null}
            <Chip label="Add property" icon="plus" onPress={() => router.push("/settings/properties")} />
          </ScrollView>
        ) : null}

        {/* 1 · Where: the property on a map. Tap it to pick a different address. */}
        <Pressable accessibilityRole="button" accessibilityLabel={`Address: ${location ? `${location.address}, ${location.city}` : "none"}. Change address`} onPress={openMover} style={({ pressed }) => [styles.mapCard, pressed && { opacity: 0.85 }]}>
          {/* Only the map in this box, so the pin sits right in its middle; the address is the row below. */}
          <View style={styles.mapBox}>
          {point ? (
            <MapView {...SNOWD_MAP} key={`${point.latitude},${point.longitude}`} style={StyleSheet.absoluteFill} initialRegion={{ ...point, latitudeDelta: 0.004, longitudeDelta: 0.004 }} scrollEnabled={false} zoomEnabled={false} rotateEnabled={false} pitchEnabled={false} pointerEvents="none">
              <Marker coordinate={point} centerOffset={{ x: -6, y: -5 }} tracksViewChanges={false}>
                <ShovelPin color={colors.accent} />
              </Marker>
            </MapView>
          ) : (
            <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceAlt }]}>
              <Icon name="map" size={28} color={colors.muted} />
            </View>
          )}
          </View>
          <View pointerEvents="none" style={styles.addressRow}>
            <Icon name="mappin.and.ellipse" size={15} color={colors.accent} />
            <Text style={[type.headline, { flex: 1, fontSize: 15 }]} numberOfLines={1}>{location ? `${location.address}, ${location.city}` : "Tap to choose an address"}</Text>
            <Text style={{ color: colors.accent, fontSize: 15, fontWeight: "600" }}>Change</Text>
          </View>
        </Pressable>

        {/* 2 · What to clear: opens the same picture of their home as onboarding. */}
        <Section title="What to clear">
          <Pressable accessibilityRole="button" accessibilityLabel={`What to clear: ${services.map((s) => SERVICE_LABELS[s]).join(", ") || "nothing chosen"}. Change`} onPress={() => setPicking(true)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}>
            <View style={styles.bubble}><Icon name="snowflake" size={17} color={colors.accent} /></View>
            <Text style={[type.headline, { flex: 1, color: services.length ? colors.ink : colors.muted }]} numberOfLines={2}>{services.map((s) => SERVICE_LABELS[s]).join(", ") || "Tap to choose"}</Text>
            <Text style={{ color: colors.accent, fontSize: 16, fontWeight: "600" }}>Change</Text>
          </Pressable>
        </Section>

        {/* 3 · When. */}
        <Section title="When">
          <Segment options={[["asap", "ASAP", "bolt.fill"], ["later", "Schedule", "calendar"]]} value={asap ? "asap" : "later"} onChange={(v) => setAsap(v === "asap")} />
          {!asap ? (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {DAYS.map((d, i) => (
                  <Pressable key={i} accessibilityRole="button" accessibilityState={{ selected: day === i }} accessibilityLabel={i === 0 ? "Today" : d.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" })} onPress={() => { setDay(i); setHour(null); }} style={[styles.day, day === i && { backgroundColor: colors.ink }]}>
                    <Text style={{ fontSize: 13, color: day === i ? "#fff" : colors.muted, fontWeight: "600" }}>{i === 0 ? "Today" : d.toLocaleDateString("en-CA", { weekday: "short" })}</Text>
                    <Text style={{ fontSize: 18, fontWeight: "800", color: day === i ? "#fff" : colors.ink }}>{d.getDate()}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              {hoursForDay.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {hoursForDay.map((h) => <Chip key={h} label={hourName(h)} selected={hour === h} onPress={() => setHour(h)} />)}
                </ScrollView>
              ) : (
                <Text style={type.caption}>No times left today. Choose another day.</Text>
              )}
            </>
          ) : null}
        </Section>

        {/* 4 · Price, in $5 steps. */}
        <Section title="Your price">
          <View style={[styles.row, { justifyContent: "space-between" }]}>
            <StepButton icon="minus" label="Lower price by 5 dollars" disabled={price <= OFFER_MIN} onPress={() => step(-5)} />
            <View accessible accessibilityRole="adjustable" accessibilityLabel={`Your price, ${money(price)}`} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 5 : -5)} style={{ alignItems: "center" }}>
              <Text style={{ fontSize: 38, fontWeight: "800", color: colors.ink, fontVariant: ["tabular-nums"] }}>{money(price)}</Text>
              {suggested ? <Text style={type.caption}>Nearby price about {money(suggested)}</Text> : null}
            </View>
            <StepButton icon="plus" label="Raise price by 5 dollars" disabled={price >= OFFER_MAX} onPress={() => step(5)} />
          </View>
        </Section>

        {/* 5 · Payment. */}
        <Section title="Payment">
          <Segment options={[["cash", "Cash", "banknote.fill"], ["credit", "Card", "creditcard.fill"]]} value={method} onChange={(v) => setMethod(v as "cash" | "credit")} />
          {method === "credit" ? <Text style={type.caption}>Includes the card fee. Only shovelers who take cards will see it.</Text> : null}
        </Section>

        <Section title="Notes (optional)">
          <TextInput value={notes} onChangeText={setNotes} placeholder="Gate code, where to pile snow, pets…" placeholderTextColor={colors.muted} multiline maxLength={500} style={styles.notes} />
        </Section>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.sm }]}>
        <Notice text={error} />
        <Button title={`Post job · ${money(total)}`} icon="megaphone.fill" loading={busy} onPress={submit} />
        <Text style={[type.caption, { textAlign: "center" }]}>Nearby shovelers get notified. Nothing is charged until one accepts.</Text>
      </View>

      {/* Change the address: the same map as onboarding (search, locate me, or move the pin). */}
      <Modal visible={moving} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setMoving(false)}>
        <View style={{ flex: 1, backgroundColor: colors.bg, paddingHorizontal: 24, paddingBottom: insets.bottom + space.md, gap: space.md }}>
          <View style={styles.titleRow}>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setMoving(false)} style={[styles.cancel, { left: 0 }]}>
              <Text style={{ color: colors.accent, fontSize: 17 }}>Cancel</Text>
            </Pressable>
            <Text accessibilityRole="header" style={[type.headline, { fontSize: 17 }]}>Where’s the job?</Text>
          </View>
          <View style={{ flex: 1 }}>
            <HomeMap value={draft} onChange={setDraft} />
          </View>
          <Button title={draftReady ? "Use this address" : "Pick an address on the map"} icon="mappin.and.ellipse" disabled={!draftReady} onPress={useDraft} />
        </View>
      </Modal>

      {/* The onboarding picture of their home: tap the driveway, walkway, sidewalk or patio. */}
      <Modal visible={picking} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setPicking(false)}>
        <View style={{ flex: 1, backgroundColor: colors.bg, paddingHorizontal: 24, paddingBottom: insets.bottom + space.md, gap: space.md }}>
          <View style={styles.titleRow}>
            <Text accessibilityRole="header" style={[type.headline, { fontSize: 17 }]}>What needs clearing?</Text>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setPicking(false)} style={[styles.cancel, { left: undefined, right: 0 }]}>
              <Text style={{ color: colors.accent, fontSize: 17, fontWeight: "600" }}>Done</Text>
            </Pressable>
          </View>
          <Text style={[type.callout, { color: colors.muted, textAlign: "center" }]}>Tap the parts of your home to clear.</Text>
          <YardPicker value={services} onChange={setServices} cars={cars} layout={layout} />
          <Button title={services.length ? `Done · ${services.length} area${services.length === 1 ? "" : "s"}` : "Choose at least one"} disabled={!services.length} onPress={() => setPicking(false)} />
        </View>
      </Modal>
    </View>
  );
}

const hourName = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString("en-CA", { hour: "numeric" });

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Text accessibilityRole="header" style={type.overline}>{title}</Text>
      {children}
    </View>
  );
}

/** Two side-by-side choices in one pill. */
function Segment({ options, value, onChange }: { options: [string, string, SymbolName][]; value: string; onChange: (value: string) => void }) {
  return (
    <View accessibilityRole="radiogroup" style={styles.segment}>
      {options.map(([key, label, icon]) => {
        const on = value === key;
        return (
          <Pressable key={key} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={() => { void Haptics.selectionAsync(); onChange(key); }} style={[styles.segmentItem, on && { backgroundColor: colors.surface, borderColor: colors.accent }]}>
            <Icon name={icon} size={16} color={on ? colors.accent : colors.muted} />
            <Text style={{ fontSize: 16, fontWeight: "700", color: on ? colors.ink : colors.muted }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function StepButton({ icon, label, disabled, onPress }: { icon: SymbolName; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={8} style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colors.accentSoft, opacity: disabled ? 0.35 : pressed ? 0.7 : 1 })}>
      <Icon name={icon} size={20} color={colors.accent} weight="bold" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 52, paddingTop: space.sm },
  cancel: { position: "absolute", left: space.lg, top: space.sm, bottom: 0, justifyContent: "center" },
  mapCard: { borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  mapBox: { height: 170, backgroundColor: colors.surfaceAlt },
  addressRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: space.md, height: 50, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  bubble: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center" },
  segment: { flexDirection: "row", gap: 6, padding: 4, borderRadius: radius.md + 4, backgroundColor: colors.surfaceAlt },
  segmentItem: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 46, borderRadius: radius.md, borderWidth: 1.5, borderColor: "transparent" },
  day: { minWidth: 54, paddingVertical: 6, borderRadius: radius.md, alignItems: "center", backgroundColor: colors.surfaceAlt },
  notes: { minHeight: 72, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, fontSize: 16, color: colors.ink, textAlignVertical: "top" },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: colors.surface, borderTopWidth: 0.5, borderTopColor: colors.border, gap: space.sm },
});
