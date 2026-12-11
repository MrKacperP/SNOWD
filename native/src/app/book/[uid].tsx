import { useMarketplacePolicy } from "@/lib/useMarketplacePolicy";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { doc, getDoc } from "firebase/firestore";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { calculateServicePrice } from "@/lib/marketplacePricing";
import { formatServiceAddress, profileLocation, type ServiceLocation } from "@/lib/serviceLocations";
import { SERVICE_LABELS, SHOVELING_SERVICES, type ClientProfile, type OperatorProfile, type ServiceType } from "@/lib/types";
import { useLargeText } from "~/components/dashboard";
import { Avatar, Button, Chip, Icon, Loading, Notice } from "~/components/ui";
import { BottomBar, ChipStrip, fontFamily, radius, selectedStyle, SheetHeader, Surface, textScaleCap, Txt, typeScale, useAccessibilityText, useTheme } from "~/design";
import type { SymbolViewProps } from "expo-symbols";
import { useAuth } from "~/context/auth";
import { api, requestId, API_URL } from "~/lib/api";
import { db } from "~/lib/firebase";
import { money } from "~/lib/format";
import { quoteFor } from "~/lib/operators";
import { useProperties } from "~/lib/properties";
import { colors, space, type } from "~/lib/theme";

type SymbolName = SymbolViewProps["name"];

const DAYS = Array.from({ length: 7 }, (_, i) => {
  const d = new Date();
  d.setDate(d.getDate() + i);
  d.setHours(0, 0, 0, 0);
  return d;
});
/** Keep only areas the company clears; if none are left, start with the driveway (or their first area). */
function offeredBy(op: OperatorProfile | null) {
  return SHOVELING_SERVICES.map(([value]) => value as ServiceType).filter((value) => !op?.serviceTypes?.length || op.serviceTypes.includes(value));
}
function fitServices(list: ServiceType[], op: OperatorProfile | null) {
  const allowed = offeredBy(op);
  const kept = list.filter((s) => allowed.includes(s));
  return kept.length ? kept : allowed.includes("driveway") ? ["driveway" as ServiceType] : allowed.slice(0, 1);
}
const HOURS = Array.from({ length: 15 }, (_, i) => i + 6);

export default function Book() {
  const { uid } = useLocalSearchParams<{ uid: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // With very large text, who and where wrap in full: they're what the person is confirming.
  const { large } = useLargeText();
  // At the accessibility sizes the paired choice tiles (When, Payment) sit one above the other.
  const stackTiles = useAccessibilityText();
  const { profile } = useAuth();
  const { color } = useTheme();
  const { quote: currentQuote, pricingReady, pricingError, refreshPricing } = useMarketplacePolicy(API_URL);
  const [operator, setOperator] = useState<OperatorProfile | null>(null);
  const [services, setServices] = useState<ServiceType[]>((profile?.propertyDetails?.serviceTypes as ServiceType[]) || ["driveway"]);
  const [asap, setAsap] = useState(true);
  const [day, setDay] = useState(0);
  const [hour, setHour] = useState<number | null>(null);
  const [method, setMethod] = useState<"credit" | "cash">("cash");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The dock's real height: it grows with large text and error notices, and the receipt must clear it.
  const [dockHeight, setDockHeight] = useState(0);
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const home = profileLocation(profile as Partial<ClientProfile> | null);
  // Book at the main house or any saved property, as on the website.
  const { properties } = useProperties(profile?.role === "client");
  const [placeId, setPlaceId] = useState("home");
  const place = properties.find((p) => p.id === placeId);
  const location: ServiceLocation | null = place
    ? { address: place.address, city: place.city, province: place.province, postalCode: place.postalCode, ...(place.lat != null && place.lng != null ? { lat: place.lat, lng: place.lng } : {}), propertySize: place.propertySize || "medium" }
    : home;

  useEffect(() => {
    if (!uid) return;
    void getDoc(doc(db, "users", uid)).then((snap) => {
      if (!snap.exists()) return;
      const op = { ...snap.data(), uid: snap.id } as OperatorProfile;
      setOperator(op);
      setServices((list) => fitServices(list, op));
      if (quoteFor(op, profile).card) setMethod("credit");
    });
  }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const offered = useMemo(() => SHOVELING_SERVICES.filter(([value]) => !operator?.serviceTypes?.length || operator.serviceTypes.includes(value)), [operator]);
  if (!operator) return <Loading />;


  const quote = quoteFor(operator, place ? { ...profile!, propertyDetails: { ...profile?.propertyDetails, propertySize: location?.propertySize || "medium" } } as typeof profile : profile, services);
  const total = currentQuote(quote.base, method).price;
  const now = new Date();
  const hoursForDay = HOURS.filter((h) => day > 0 || h > now.getHours());

  const submit = async () => {
    setError("");
    if (!pricingReady) { void refreshPricing(); return setError(pricingError || "Loading current fees. Try again in a moment."); }
    if (!location) return setError("Add your home address in Profile → Properties before booking.");
    if (!services.length) return setError("Choose at least one area to clear.");
    if (!asap && hour == null) return setError("Choose a time for the visit.");
    const when = new Date(DAYS[day]);
    if (!asap) when.setHours(hour!, 0, 0, 0);
    const payload = {
      operatorId: operator.uid,
      scheduleMode: asap ? "asap" : "scheduled",
      scheduledDate: asap ? null : when.toISOString(),
      scheduleTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      paymentMethod: method,
      cashPaymentAcknowledged: method === "cash",
      expectedPrice: total,
      serviceTypes: services,
      serviceLocation: location,
      serviceAddressConfirmed: true,
    };
    // Retries of the same request reuse its id so a slow network never double-books.
    const key = JSON.stringify(payload);
    if (attempt.current?.key !== key) attempt.current = { key, id: requestId() };
    setBusy(true);
    try {
      const result = await api<{ jobId: string }>("/api/jobs/create", { ...payload, requestId: attempt.current.id });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
      router.push(`/job/${result.jobId}`);
    } catch (e) {
      void refreshPricing();
      setError(e instanceof Error ? e.message : "Couldn’t send your request. Try again.");
      setBusy(false);
    }
  };

  const name = operator.businessName || operator.displayName;
  const cardPrice = quote.credit != null ? currentQuote(quote.base, "credit").price : null;
  const cashOnly = cardPrice == null;
  const toggle = (value: ServiceType) => setServices((list) => (list.includes(value) ? list.filter((s) => s !== value) : [...list, value]));

  // What the company charges for each area, so the total is never a mystery. If their prices
  // don't add up to the quote (an area with no price falls back to a default), show one line.
  const size = ((place ? location?.propertySize : profile?.propertyDetails?.propertySize) || "medium") as "small" | "medium" | "large";
  const lines = services.map((s) => ({ label: SERVICE_LABELS[s], price: calculateServicePrice(operator.pricing, [s], size) }));
  const itemised = lines.length > 1 && Math.abs(lines.reduce((sum, l) => sum + l.price, 0) - quote.base) < 0.005;
  const fee = method === "credit" ? Math.round((total - quote.base) * 100) / 100 : 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* The sheet's title row, with a plain way out. */}
      <SheetHeader title="Request service" onCancel={() => router.back()} />
      <ScrollView contentInsetAdjustmentBehavior="never" alwaysBounceVertical={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.xl, paddingBottom: (dockHeight || insets.bottom + 116) + space.lg }}>
        {/* Who you're asking, in a card so it never blends into the nav bar. */}
        <Surface elevation="level0" style={{ flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md }}>
          <Avatar uri={operator.logoUrl || operator.avatar} name={name} size={44} />
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="footnote" color="textSecondary" maxFontSizeMultiplier={textScaleCap.display}>You’re requesting</Txt>
            <Txt variant="title3" numberOfLines={large ? undefined : 1} maxFontSizeMultiplier={textScaleCap.display}>{name}</Txt>
          </View>
        </Surface>

        <Part title="Where">
          {properties.length ? (
            <ChipStrip>
              <Chip label="Main house" icon="house.fill" selected={placeId === "home"} onPress={() => setPlaceId("home")} />
              {properties.map((p) => (
                <Chip key={p.id} label={p.label} selected={placeId === p.id} onPress={() => { setPlaceId(p.id); if (p.serviceTypes?.length) setServices(fitServices(p.serviceTypes, operator)); }} />
              ))}
            </ChipStrip>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
            <Bubble icon="mappin.and.ellipse" />
            <Text style={[type.body, { flex: 1, color: location ? colors.ink : colors.muted }]} numberOfLines={large ? undefined : 2}>
              {formatServiceAddress(location) || "No address yet. Add one in Profile → Properties."}
            </Text>
          </View>
        </Part>

        <Part title="What to clear" hint={offered.length > 1 ? "Pick one or more" : undefined}>
          <ChipStrip>
            {offered.map(([value, label]) => (
              <Chip key={value} label={label} selected={services.includes(value)} onPress={() => toggle(value)} />
            ))}
          </ChipStrip>
        </Part>

        <Part title="When">
          <View accessibilityRole="radiogroup" style={{ flexDirection: stackTiles ? "column" : "row", gap: space.sm }}>
            <Tile icon="bolt.fill" title="ASAP" body="Next available" selected={asap} onPress={() => setAsap(true)} />
            <Tile icon="calendar" title="Schedule" body={!asap && hour != null ? `${dayName(day)}, ${hourName(hour)}` : "Pick a day"} selected={!asap} onPress={() => setAsap(false)} />
          </View>
          {!asap ? (
            <>
              <ChipStrip>
                {DAYS.map((d, i) => (
                  <Pressable
                    key={i}
                    accessibilityRole="button"
                    accessibilityState={{ selected: day === i }}
                    accessibilityLabel={i === 0 ? "Today" : d.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" })}
                    onPress={() => { setDay(i); setHour(null); }}
                    style={{ minWidth: 56, minHeight: 56, paddingVertical: 6, borderRadius: radius.md, borderCurve: "continuous", alignItems: "center", justifyContent: "center", borderWidth: 1, ...(day === i ? selectedStyle(color) : { backgroundColor: color.surface, borderColor: color.borderStrong }) }}
                  >
                    <Text style={[typeScale.footnote, { color: day === i ? color.accentText : color.textSecondary }]} maxFontSizeMultiplier={textScaleCap.display}>{i === 0 ? "Today" : d.toLocaleDateString("en-CA", { weekday: "short" })}</Text>
                    <Text style={[typeScale.title3, { color: day === i ? color.accentText : color.text }]} maxFontSizeMultiplier={textScaleCap.display}>{d.getDate()}</Text>
                  </Pressable>
                ))}
              </ChipStrip>
              {hoursForDay.length ? (
                <ChipStrip>
                  {hoursForDay.map((h) => (
                    <Chip key={h} label={hourName(h)} selected={hour === h} onPress={() => setHour(h)} />
                  ))}
                </ChipStrip>
              ) : (
                <Text style={type.caption}>No times left today. Choose another day.</Text>
              )}
            </>
          ) : null}
        </Part>

        <Part title="Payment">
          {cashOnly ? (
            // Only one way to pay: say so plainly instead of showing a dead "Card" option.
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
              <Bubble icon="banknote.fill" />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={type.headline}>Cash when the work is done</Text>
                <Text style={type.caption}>{name} only takes cash.</Text>
              </View>
            </View>
          ) : (
            <View accessibilityRole="radiogroup" style={{ flexDirection: stackTiles ? "column" : "row", gap: space.sm }}>
              <Tile icon="creditcard.fill" title="Card" body={money(cardPrice)} selected={method === "credit"} onPress={() => setMethod("credit")} />
              <Tile icon="banknote.fill" title="Cash" body={money(quote.cash)} selected={method === "cash"} onPress={() => setMethod("cash")} />
            </View>
          )}
        </Part>

        {/* One place that adds it all up, so the price only appears where it's explained. */}
        <View accessible accessibilityLabel={`Price. ${(itemised ? lines : [{ label: services.map((s) => SERVICE_LABELS[s]).join(" and "), price: quote.base }]).map((l) => `${l.label} ${money(l.price)}`).join(", ")}${fee > 0 ? `, card and booking fee ${money(fee)}` : ""}. Total ${money(total)}, ${method === "cash" ? "cash" : "card"}.`} style={[styles.receipt, { backgroundColor: color.surface, borderColor: color.border }]}>
          <Txt variant="overline" color="textSecondary">Price</Txt>
          {itemised ? lines.map((l) => <Line key={l.label} label={l.label} value={money(l.price)} />) : (
            <Line label={services.map((s) => SERVICE_LABELS[s]).join(" + ") || "Nothing chosen"} value={money(quote.base)} />
          )}
          {fee > 0 ? <Line label="Card & booking fee" value={money(fee)} /> : null}
          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: color.separator, marginVertical: 4 }} />
          {/* With very large text the total moves under its label, so neither breaks mid-word. */}
          <View style={[{ flexDirection: "row", alignItems: "baseline" }, large && { flexDirection: "column", alignItems: "flex-start" }]}>
            <Txt variant="headline" style={large ? undefined : { flex: 1 }}>Total{method === "cash" ? " · cash" : " · card"}</Txt>
            <Txt variant="metricSmall">{money(total)}</Txt>
          </View>
          <Txt variant="footnote" color="textSecondary">
            {method === "cash" ? "" : "Charged only after the work is done. "}Free to cancel before they head out.
          </Txt>
        </View>
      </ScrollView>

      {/* The main action floats on a glass dock above the form. Problems show right above the button
          that caused them, never off-screen. */}
      <BottomBar bottomInset={insets.bottom} onHeight={setDockHeight}>
        <Notice text={error} inDock />
        <Button title={`Send request · ${money(total)}`} icon="paperplane.fill" loading={busy} onPress={submit} />
      </BottomBar>
    </View>
  );
}

const dayName = (i: number) => (i === 0 ? "Today" : i === 1 ? "Tomorrow" : DAYS[i].toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" }));
const hourName = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString("en-CA", { hour: "numeric" });

/** A round icon that leads a line of plain information (not a choice). */
function Bubble({ icon }: { icon: SymbolName }) {
  return (
    <View style={{ width: 36, height: 36, borderRadius: radius.sm, borderCurve: "continuous", backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} size={17} color={colors.accent} />
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  const { large } = useLargeText();
  return (
    <View style={[{ flexDirection: "row", gap: space.md }, large && { flexDirection: "column", gap: 0 }]}>
      <Txt variant="callout" color="textSecondary" style={large ? undefined : { flex: 1 }} numberOfLines={large ? undefined : 1}>{label}</Txt>
      <Txt variant="callout" style={{ fontFamily: fontFamily.semibold, fontVariant: ["tabular-nums"] }} numberOfLines={1}>{value}</Txt>
    </View>
  );
}

function Part({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: space.sm, paddingHorizontal: space.xs }}>
        {/* Section labels stop at the display cap, like SectionHeader, so they never outgrow the content. */}
        <Txt accessibilityRole="header" variant="overline" color="textSecondary" maxFontSizeMultiplier={textScaleCap.display}>{title}</Txt>
        {hint ? <Txt variant="footnote" color="textSecondary" maxFontSizeMultiplier={textScaleCap.display}>{hint}</Txt> : null}
      </View>
      {children}
    </View>
  );
}

/** A half-width radio choice, so two options sit side by side. The second line says what picking it means. */
function Tile({ icon, title, body, selected, onPress }: { icon: SymbolName; title: string; body?: string; selected: boolean; onPress: () => void }) {
  const { large } = useLargeText();
  const stacked = useAccessibilityText();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={[title, body].filter(Boolean).join(", ")}
      accessibilityState={{ selected }}
      onPress={() => { void Haptics.selectionAsync(); onPress(); }}
      style={({ pressed }) => ({ flex: stacked ? undefined : 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 60, paddingHorizontal: space.md, paddingVertical: 10, borderRadius: radius.md, borderCurve: "continuous", borderWidth: selected ? 2 : 1, borderColor: selected ? colors.accent : colors.borderStrong, backgroundColor: selected ? colors.accentSoft : colors.surface, opacity: pressed ? 0.8 : 1 })}
    >
      <Icon name={selected ? "checkmark.circle.fill" : icon} size={20} color={selected ? colors.accent : colors.muted} />
      <View style={{ flex: 1 }}>
        <Txt variant="headline" numberOfLines={large ? undefined : 1}>{title}</Txt>
        {body ? <Txt variant="footnote" style={{ fontVariant: ["tabular-nums"], color: selected ? colors.accentDark : colors.muted }} numberOfLines={large ? undefined : 1}>{body}</Txt> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  receipt: { borderRadius: radius.lg, borderCurve: "continuous", borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.lg, paddingVertical: space.md, gap: 6 },
});
