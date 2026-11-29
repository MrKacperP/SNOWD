import * as Haptics from "expo-haptics";
import { Stack, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOut, LinearTransition } from "react-native-reanimated";
import type { BoardPost } from "@/lib/jobPosts";
import { SERVICE_LABELS } from "@/lib/types";
import { CardSkeletons } from "~/components/brand";
import { TabHeader } from "~/components/TabHeader";
import { Badge, Button, Card, Empty, Icon, Notice, Screen, SwipeTabs } from "~/components/ui";
import { useAuth } from "~/context/auth";
import { money } from "~/lib/format";
import { acceptPost, ago, useBoard, whenLabel } from "~/lib/jobPosts";
import { colors, space, type } from "~/lib/theme";

const SIZE: Record<string, string> = { small: "Small driveway", medium: "Medium driveway", large: "Large driveway", commercial: "Commercial lot" };

/**
 * The operator's job board: homeowners nearby who posted a job with their own price. Like ride
 * requests, each card shows what you earn, how far it is and when; the first to accept gets it.
 */
export default function Board() {
  const router = useRouter();
  const { profile } = useAuth();
  const operator = profile?.role === "operator";
  const { posts: all, available, loading, error, reload, remove } = useBoard(operator);
  // Requests passed on with "Not for me" stay hidden while the app is open.
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const posts = all.filter((p) => !hidden.has(p.id));
  // Re-render every 30 s so "posted 3 min ago" stays true between refreshes.
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: "Job board" }} />
      <SwipeTabs tab="/board">
        <Screen onRefresh={reload} contentInsetAdjustmentBehavior="never" contentStyle={{ padding: 0, paddingBottom: 120 }}>
          <TabHeader title="Job board" subtitle={posts.length ? `${posts.length} job request${posts.length === 1 ? "" : "s"} near you` : "Watching for jobs near you"} />
          <View style={{ padding: space.lg, gap: space.md }}>
            <Notice text={error} />
            {!available ? <Notice tone="orange" text="Finish ID verification to see and take jobs from the board." /> : null}
            {loading ? <CardSkeletons /> : null}
            {!loading && !posts.length && available ? (
              <Empty icon="megaphone" title="No open jobs right now" body={hidden.size ? "You passed on the rest. New requests from homeowners in your area show up here, and we notify you." : "When a homeowner in your area posts a job, it shows up here and we notify you. This page refreshes on its own."} />
            ) : null}
            {posts.map((post) => (
              <Animated.View key={post.id} entering={FadeInDown.duration(260)} exiting={FadeOut.duration(200)} layout={LinearTransition.duration(220)}>
                <PostCard
                  post={post}
                  onTaken={(jobId) => {
                    remove(post.id);
                    router.push(`/job/${jobId}`);
                  }}
                  onSkip={() => setHidden((h) => new Set(h).add(post.id))}
                  onGone={() => {
                    remove(post.id);
                    void reload();
                  }}
                />
              </Animated.View>
            ))}
          </View>
        </Screen>
      </SwipeTabs>
    </>
  );
}

/** "11 h left", "25 min left". */
function timeLeft(expiresAt: number, now = Date.now()) {
  const min = Math.max(0, Math.round((expiresAt - now) / 60000));
  if (min < 60) return `${min} min left`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h left` : `${Math.round(h / 24)} d left`;
}

function PostCard({ post, onTaken, onGone, onSkip }: { post: BoardPost; onTaken: (jobId: string) => void; onGone: () => void; onSkip: () => void }) {
  const [busy, setBusy] = useState(false);
  const areas = post.serviceTypes.map((s) => SERVICE_LABELS[s]);
  const km = post.distanceKm == null ? null : post.distanceKm < 10 ? post.distanceKm.toFixed(1) : String(Math.round(post.distanceKm));
  const asap = post.scheduleMode !== "scheduled";

  const take = async () => {
    setBusy(true);
    try {
      const { jobId } = await acceptPost(post.id);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onTaken(jobId);
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const message = e instanceof Error ? e.message : "Try again.";
      const gone = /first|closed|no longer|already/i.test(message);
      Alert.alert(gone ? "This job is gone" : "Couldn’t take this job", message);
      if (gone) onGone();
    } finally {
      setBusy(false);
    }
  };
  const accept = () =>
    Alert.alert(`Take this job for ${money(post.offer)}?`, `${areas.join(", ")}\n${whenLabel(post)} · ${post.city}\n\nIt becomes a confirmed work order, and you’ll see the full address.`, [
      { text: "Not now", style: "cancel" },
      { text: "Accept job", onPress: () => void take() },
    ]);

  return (
    <Card style={{ gap: space.md }}>
      {/* What you earn first, big, like a ride offer; how far it is on the right. */}
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 34, fontWeight: "800", color: colors.ink, fontVariant: ["tabular-nums"], letterSpacing: -0.5 }}>{money(post.offer)}</Text>
          <Text style={type.caption}>you earn · {post.paymentMethod === "credit" ? "paid by card" : "paid in cash"}</Text>
        </View>
        <View style={{ alignItems: "flex-end", gap: 6 }}>
          {km ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors.surfaceAlt }}>
              <Icon name="location.fill" size={12} color={colors.ink} />
              <Text style={{ fontSize: 14, fontWeight: "700", color: colors.ink }}>{km} km</Text>
            </View>
          ) : null}
          <Badge label={asap ? "ASAP" : "Scheduled"} tone={asap ? "orange" : "blue"} />
        </View>
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {areas.map((a) => (
          <View key={a} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors.accentSoft }}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: colors.accentDark }}>{a}</Text>
          </View>
        ))}
        <View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors.surfaceAlt }}>
          <Text style={{ fontSize: 14, fontWeight: "600", color: colors.muted }}>{SIZE[post.propertySize] || "Driveway"}</Text>
        </View>
      </View>

      <View style={{ gap: 6 }}>
        <Detail icon="mappin.and.ellipse" text={`${post.city}${post.province ? `, ${post.province}` : ""} · exact address after you accept`} />
        <Detail icon={asap ? "bolt.fill" : "calendar"} text={asap ? `As soon as possible · ${timeLeft(post.expiresAt)}` : whenLabel(post)} />
        {post.specialInstructions ? <Detail icon="text.bubble" text={`“${post.specialInstructions}”`} lines={3} /> : null}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <Button title="Not for me" variant="secondary" disabled={busy} onPress={() => { void Haptics.selectionAsync(); onSkip(); }} style={{ flex: 1 }} />
        <Button title={`Accept · ${money(post.offer)}`} icon="checkmark.circle.fill" loading={busy} onPress={accept} style={{ flex: 1.6 }} />
      </View>
      <Text style={[type.caption, { textAlign: "center" }]}>Posted {ago(post.postedAt).toLowerCase()}</Text>
    </Card>
  );
}

function Detail({ icon, text, lines = 1 }: { icon: Parameters<typeof Icon>[0]["name"]; text: string; lines?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      <View style={{ width: 18, alignItems: "center", paddingTop: 2 }}>
        <Icon name={icon} size={14} color={colors.muted} />
      </View>
      <Text style={[type.callout, { flex: 1 }]} numberOfLines={lines}>{text}</Text>
    </View>
  );
}
