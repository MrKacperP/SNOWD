import * as Haptics from "expo-haptics";
import { Stack, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActionSheetIOS, Alert, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { postState } from "@/lib/jobPosts";
import { SERVICE_LABELS } from "@/lib/types";
import { CardSkeletons } from "~/components/brand";
import { Pulse, timeLeft } from "~/components/PendingPost";
import { Button, Empty, Icon, Notice, Screen, SectionTitle } from "~/components/ui";
import { useAuth } from "~/context/auth";
import { money } from "~/lib/format";
import { ago, cancelPost, useMyPosts, whenLabel, type MyPost } from "~/lib/jobPosts";
import { colors, radius, shadow, space, type } from "~/lib/theme";

/** A homeowner's job posts: the open ones waiting for a shoveler, and what happened to the rest. */
export default function Posts() {
  const router = useRouter();
  const { profile } = useAuth();
  const { posts, loading, error, reload, setData } = useMyPosts(profile?.role === "client");
  // Re-render every 30 s so "11 h left" and "posted 3 min ago" stay true between refreshes.
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, []);
  const open = posts.filter((p) => postState(p) === "open");
  const accepted = posts.filter((p) => postState(p) === "claimed");
  const past = posts.filter((p) => ["cancelled", "expired"].includes(postState(p)));
  // Show the cancel straight away; the next refresh confirms it.
  const markCancelled = (id: string) => setData((d) => (d ? { posts: d.posts.map((p) => (p.id === id ? { ...p, status: "cancelled" as const, cancelledAt: Date.now() } : p)) } : d));

  return (
    <>
      <Stack.Screen options={{ title: "Job posts" }} />
      <Screen onRefresh={reload} contentStyle={{ padding: space.lg, gap: space.xl, paddingBottom: 120 }}>
        <Notice text={error} />
        {loading ? <CardSkeletons count={2} /> : null}

        {!loading && !error && !posts.length ? (
          <Empty
            icon="megaphone"
            title="No job posts yet"
            body="Set your own price and every shoveler nearby gets notified. The first one to accept takes the job."
            action={
              <View style={{ gap: 10, alignSelf: "stretch" }}>
                <Button title="Post a job" icon="megaphone.fill" onPress={() => router.push("/post-job")} />
                <Button title="Pick a shoveler instead" variant="secondary" icon="map" onPress={() => router.navigate("/find")} />
              </View>
            }
          />
        ) : null}

        {open.length ? (
          <View style={{ gap: space.md }}>
            <SectionTitle>Open</SectionTitle>
            {open.map((p) => (
              <Animated.View key={p.id} layout={LinearTransition.duration(220)} exiting={FadeOut.duration(180)}>
                <OpenCard post={p} onCancelled={() => { markCancelled(p.id); void reload(); }} />
              </Animated.View>
            ))}
          </View>
        ) : null}

        {accepted.length ? (
          <View style={{ gap: space.md }}>
            <SectionTitle>Accepted</SectionTitle>
            {accepted.map((p) => <AcceptedCard key={p.id} post={p} />)}
          </View>
        ) : null}

        {past.length ? (
          <View style={{ gap: space.sm }}>
            <SectionTitle>Earlier</SectionTitle>
            <View style={styles.group}>
              {past.map((p, i) => (
                <Animated.View key={p.id} entering={FadeIn.duration(220)} layout={LinearTransition.duration(220)}>
                  <PastRow post={p} first={i === 0} onRepost={() => router.push({ pathname: "/post-job", params: { again: p.id } })} />
                </Animated.View>
              ))}
            </View>
          </View>
        ) : null}

        {posts.length ? <Button title="Post a new job" variant="secondary" icon="plus" onPress={() => router.push("/post-job")} /> : null}
      </Screen>
    </>
  );
}

const areas = (post: MyPost) => post.serviceTypes.map((s) => SERVICE_LABELS[s]);

/** An open post: a live "looking" pulse, what was asked for, and a quiet way to take it down. */
function OpenCard({ post, onCancelled }: { post: MyPost; onCancelled: () => void }) {
  const [busy, setBusy] = useState(false);
  const notified = post.notifiedCount;

  const cancel = async () => {
    setBusy(true);
    try {
      await cancelPost(post.id);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onCancelled();
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert("Couldn’t cancel", e instanceof Error ? e.message : "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  // One clear, destructive choice; nothing was charged, so say so.
  const confirm = () => {
    void Haptics.selectionAsync();
    const title = "Cancel this job post?";
    const message = "Nearby shovelers will stop seeing it. Nothing has been charged.";
    if (Platform.OS === "ios")
      ActionSheetIOS.showActionSheetWithOptions({ title, message, options: ["Cancel post", "Keep it open"], destructiveButtonIndex: 0, cancelButtonIndex: 1 }, (i) => i === 0 && void cancel());
    else Alert.alert(title, message, [{ text: "Keep it open", style: "cancel" }, { text: "Cancel post", style: "destructive", onPress: () => void cancel() }]);
  };

  return (
    <View style={[styles.card, busy && { opacity: 0.6 }]}>
      <View style={styles.statusRow}>
        <Pulse />
        <Text style={[styles.statusText, { color: colors.accent }]}>Looking for a shoveler</Text>
        <Text style={type.caption}>{timeLeft(post.expiresAt)}</Text>
      </View>

      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: space.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.price}>{money(post.price)}</Text>
          <Text style={type.caption}>{post.paymentMethod === "credit" ? "by card, after the work" : "cash, after the work"}</Text>
        </View>
      </View>

      <View style={styles.tags}>
        {areas(post).map((a) => (
          <View key={a} style={styles.tag}><Text style={styles.tagText}>{a}</Text></View>
        ))}
      </View>

      <View style={{ gap: 6 }}>
        <Line icon="mappin.and.ellipse" text={`${post.address}, ${post.city}`} />
        <Line icon={post.scheduleMode === "scheduled" ? "calendar" : "bolt.fill"} text={`${whenLabel(post)} · posted ${ago(post.createdAt).toLowerCase()}`} />
        <Line icon="bell" text={notified ? `${notified} shoveler${notified === 1 ? "" : "s"} nearby notified` : "No shovelers nearby yet. It stays open in case one joins."} />
      </View>

      <View style={styles.divider} />
      <Pressable accessibilityRole="button" accessibilityLabel="Cancel this job post" disabled={busy} onPress={confirm} hitSlop={6} style={({ pressed }) => [styles.cancel, pressed && { opacity: 0.6 }]}>
        <Icon name="xmark.circle" size={16} color={colors.danger} />
        <Text style={{ fontSize: 16, fontWeight: "600", color: colors.danger }}>{busy ? "Cancelling…" : "Cancel post"}</Text>
      </Pressable>
    </View>
  );
}

/** Taken by a shoveler: it's a work order now, so the card leads there. */
function AcceptedCard({ post }: { post: MyPost }) {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Accepted, ${areas(post).join(", ")}, ${money(post.price)}. Open work order`} onPress={() => post.jobId && router.push(`/job/${post.jobId}`)} style={({ pressed }) => [styles.card, pressed && { transform: [{ scale: 0.99 }] }]}>
      <View style={styles.statusRow}>
        <Icon name="checkmark.circle.fill" size={16} color={colors.mint} />
        <Text style={[styles.statusText, { color: colors.mint }]}>A shoveler accepted</Text>
        <Text style={type.caption}>{money(post.price)}</Text>
      </View>
      <Text style={type.headline} numberOfLines={2}>{areas(post).join(", ")}</Text>
      <Line icon="mappin.and.ellipse" text={`${post.address}, ${post.city}`} />
      <View style={[styles.cancel, { justifyContent: "space-between" }]}>
        <Text style={{ fontSize: 16, fontWeight: "600", color: colors.accent }}>Open work order</Text>
        <Icon name="chevron.right" size={14} color={colors.accent} />
      </View>
    </Pressable>
  );
}

/** Cancelled or untaken: one compact line, with a quick way to post it again. */
function PastRow({ post, first, onRepost }: { post: MyPost; first: boolean; onRepost: () => void }) {
  const expired = postState(post) === "expired";
  return (
    <View style={[styles.pastRow, !first && styles.pastDivider]}>
      <View style={[styles.pastIcon, { backgroundColor: expired ? colors.sunSoft : colors.surfaceAlt }]}>
        <Icon name={expired ? "clock" : "xmark"} size={14} color={expired ? colors.sun : colors.muted} />
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={[type.headline, { fontSize: 16 }]} numberOfLines={1}>{areas(post).join(", ")}</Text>
        <Text style={type.caption} numberOfLines={1}>{expired ? "No one took it" : "Cancelled"} · {money(post.price)} · {ago(post.cancelledAt || post.expiresAt || post.createdAt).toLowerCase()}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Post this job again" onPress={onRepost} hitSlop={8} style={({ pressed }) => [styles.repost, pressed && { opacity: 0.6 }]}>
        <Text style={{ fontSize: 14, fontWeight: "700", color: colors.accent }}>Post again</Text>
      </Pressable>
    </View>
  );
}

function Line({ icon, text }: { icon: Parameters<typeof Icon>[0]["name"]; text: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      <View style={{ width: 18, alignItems: "center", paddingTop: 2 }}>
        <Icon name={icon} size={14} color={colors.muted} />
      </View>
      <Text style={[type.callout, { flex: 1 }]} numberOfLines={2}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md, padding: space.lg, borderRadius: radius.lg + 4, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, ...shadow },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusText: { flex: 1, fontSize: 15, fontWeight: "700" },
  price: { fontSize: 34, fontWeight: "800", color: colors.ink, fontVariant: ["tabular-nums"], letterSpacing: -0.5 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors.accentSoft },
  tagText: { fontSize: 14, fontWeight: "600", color: colors.accentDark },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginHorizontal: -space.lg },
  cancel: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 36 },
  group: { borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  pastRow: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.md, paddingVertical: 12 },
  pastDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pastIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  repost: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.accentSoft },
});
