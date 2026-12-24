import { useMarketplacePolicy } from "@/lib/useMarketplacePolicy";
import { API_URL } from "~/lib/api";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { arrayRemove, arrayUnion, doc, updateDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isClientWithinOperatorRadius } from "@/lib/operatorDiscovery";
import { SERVICE_LABELS, type ClientProfile, type OperatorProfile } from "@/lib/types";
import { Badge, Button, Card, Icon, Loading, Notice, StatusScrim } from "~/components/ui";
import { useAuth } from "~/context/auth";
import { db } from "~/lib/firebase";
import { PhotoViewer } from "~/components/Sheets";
import { getPublicProfile } from "~/lib/publicProfiles";
import { useBlocked, useSafety } from "~/lib/safety";import { money } from "~/lib/format";
import { quoteFor } from "~/lib/operators";
import { ProfileHeader, useIslandSnap } from "~/components/ProfileHeader";
import { colors, radius, space, type } from "~/lib/theme";

export default function OperatorScreen() {
  const { uid } = useLocalSearchParams<{ uid: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { policy } = useMarketplacePolicy(API_URL);
  const [operator, setOperator] = useState<OperatorProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [photo, setPhoto] = useState("");
  const safety = useSafety();
  const blocked = useBlocked(uid || "");
  const scrollY = useSharedValue(0);
  const snap = useIslandSnap();
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  useEffect(() => {
    if (!uid) return;
    getPublicProfile(uid)
      .then((found) => setOperator(found ? { ...found, uid } : null))
      .catch(() => setOperator(null))
      .finally(() => setLoading(false));
  }, [uid]);

  if (loading) return <Loading />;
  if (!operator) return <View style={{ padding: space.xl, paddingTop: insets.top + 60 }}><Notice text="This profile isn’t available right now. Go back and try again." /></View>;

  const name = operator.businessName || operator.displayName;
  const quote = quoteFor(operator, profile, undefined, policy);
  const serves = profile ? isClientWithinOperatorRadius(profile as ClientProfile, operator) : false;
  const saved = (profile?.savedOperators || []).includes(operator.uid);
  const client = profile?.role === "client";
  const size = (profile?.propertyDetails?.propertySize || "medium") as "small" | "medium" | "large";

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} {...snap} contentContainerStyle={{ paddingBottom: 140 }}>
        {/* The same header as every other profile: the photo opens large, and goes into the Dynamic Island on the way up. */}
        <ProfileHeader
          scrollY={scrollY}
          uri={operator.logoUrl || operator.avatar}
          name={name}
          right={
            client ? (
              <Pressable
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={saved ? "Remove from saved shovelers" : "Save this shoveler"}
                accessibilityState={{ selected: saved }}
                onPress={() => user && void updateDoc(doc(db, "users", user.uid), { savedOperators: saved ? arrayRemove(operator.uid) : arrayUnion(operator.uid) }).catch(() => {})}
                style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name={saved ? "heart.fill" : "heart"} size={20} color={saved ? colors.danger : colors.ink} />
              </Pressable>
            ) : null
          }
        >
          <Text accessibilityRole="header" style={{ color: "#fff", fontSize: 24, fontWeight: "800", textAlign: "center", marginTop: 6 }}>{name}</Text>
          {operator.tagline ? <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 15, textAlign: "center" }}>{operator.tagline}</Text> : null}
        </ProfileHeader>
        <View style={{ paddingHorizontal: space.lg, gap: space.lg }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
            {operator.idVerified === true ?<Badge tone="green" label="ID verified" /> : null}
            {operator.isStudent ? <Badge tone="blue" label="Student" /> : null}
            {quote.card ? <Badge tone="gray" label="Takes cards" /> : <Badge tone="gray" label="Cash only" />}
          </View>

          <View style={{ flexDirection: "row", gap: space.md }}>
            {[
              ["star.fill", operator.reviewCount ? operator.rating.toFixed(1) : "New", operator.reviewCount ? `${operator.reviewCount} reviews` : "No reviews yet"],
              ["checkmark.seal.fill", String(operator.completedJobs || operator.totalJobsCompleted || 0), "jobs done"],
              ["location.fill", `${operator.serviceRadius || 10} km`, "service area"],
            ].map(([icon, value, label]) => (
              <Card key={label} style={{ flex: 1, padding: space.md, gap: 4, alignItems: "center" }}>
                <Icon name={icon as "star.fill"} size={16} color={colors.accent} />
                <Text style={type.headline}>{value}</Text>
                <Text style={[type.caption, { fontSize: 13 }]}>{label}</Text>
              </Card>
            ))}
          </View>

          {operator.bio || operator.brandDescription ? (
            <Card>
              <Text style={type.headline}>About</Text>
              <Text style={type.body}>{operator.brandDescription || operator.bio}</Text>
            </Card>
          ) : null}

          <Card style={{ gap: 10 }}>
            <Text style={type.headline}>Prices</Text>
            {[
              ["Driveway (your size)", operator.pricing?.driveway?.[size]],
              ["Sidewalk / walkway", operator.pricing?.sidewalk],
              ["Backyard patio", operator.pricing?.backyardPatio],
            ]
              .filter(([, value]) => Number(value) > 0)
              .map(([label, value]) => (
                <View key={String(label)} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                  <Text style={type.body}>{label}</Text>
                  <Text style={[type.headline, { fontVariant: ["tabular-nums"] }]}>{money(Number(value))}</Text>
                </View>
              ))}
            <Text style={type.caption}>Services: {[...new Set((operator.serviceTypes || []).map((s) => SERVICE_LABELS[s] || s))].join(", ")}</Text>
          </Card>

          {operator.portfolioPhotos?.length ? (
            <View style={{ gap: space.sm }}>
              <Text style={type.headline}>Recent work</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {operator.portfolioPhotos.map((uri, i) => (
                  <Pressable key={uri} accessibilityRole="imagebutton" accessibilityLabel={`Photo ${i + 1} of ${name}’s work`} onPress={() => setPhoto(uri)}>
                    <Image source={{ uri }} style={{ width: 160, height: 120, borderRadius: radius.md }} contentFit="cover" transition={150} />
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}

          {user && operator.uid !== user.uid ? (
            <View style={{ flexDirection: "row", justifyContent: "center", gap: space.xl, paddingVertical: space.sm }}>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => safety.report({ uid: operator.uid, name })}>
                <Text style={{ color: colors.danger, fontWeight: "600", fontSize: 15 }}>Report</Text>
              </Pressable>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => safety.toggleBlock({ uid: operator.uid, name }, blocked)}>
                <Text style={{ color: colors.danger, fontWeight: "600", fontSize: 15 }}>{blocked ? "Unblock" : "Block"}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Animated.ScrollView>
      <StatusScrim scrollY={scrollY} from={230} />

      {client ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: insets.bottom + space.sm, backgroundColor: colors.surface, borderTopWidth: 0.5, borderTopColor: colors.border, flexDirection: "row", alignItems: "center", gap: space.lg }}>
          <View style={{ flex: 1 }}>
            <Text style={type.title}>{money(quote.cash)}</Text>
            <Text style={type.caption}>{serves ? "for your property, cash price" : "Doesn’t serve your address"}</Text>
          </View>
          <Button title="Request" icon="calendar.badge.plus" disabled={!serves} style={{ flex: 1 }} onPress={() => router.push(`/book/${operator.uid}`)} />
        </View>
      ) : null}
      <PhotoViewer uri={photo} label={`${name}’s work`} onClose={() => setPhoto("")} />
    </View>
  );
}
