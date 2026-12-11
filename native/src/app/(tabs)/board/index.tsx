import * as Haptics from "expo-haptics";
import { Stack, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeOut, LinearTransition } from "react-native-reanimated";
import type { BoardPost } from "@/lib/jobPosts";
import { SERVICE_LABELS } from "@/lib/types";
import { CardSkeletons } from "~/components/brand";
import { TabHeader } from "~/components/TabHeader";
import { Badge, Button, Card, Empty, Icon, Notice, Screen, SwipeTabs } from "~/components/ui";
import { useAuth } from "~/context/auth";
import { money } from "~/lib/format";
import { acceptPost, ago, blockPoster, POST_REPORT_REASONS, reportPost, useBoard, whenLabel } from "~/lib/jobPosts";
import { choose } from "~/lib/safety";
import { colors, space } from "~/lib/theme";
import { radius, textScaleCap, Txt, useAccessibilityText, useTheme } from "~/design";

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
                  onBlocked={() => void reload()}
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

/** The card's "…" menu: report the post to the review team, or block whoever posted it. */
function postMenu(post: BoardPost, onSkip: () => void, onBlocked: () => void) {
  const send = (reason: string, details: string) =>
    void reportPost(post.id, reason, details)
      .then(() => {
        onSkip();
        Alert.alert("Thanks for telling us", "Our team reviews every report within 24 hours and removes posts that break the rules. You won’t see this post again.");
      })
      .catch((e) => Alert.alert("Report not sent", e instanceof Error ? e.message : "Check your connection and try again."));
  const report = () =>
    choose("Why are you reporting this job?", POST_REPORT_REASONS.map((r) => ({
      label: r.label,
      run: () =>
        Platform.OS === "ios"
          ? Alert.prompt("Anything else we should know?", "Optional. Add details to help our team review this.", [
              { text: "Cancel", style: "cancel" },
              { text: "Send report", onPress: (details?: string) => send(r.type, details || "") },
            ], "plain-text")
          : send(r.type, ""),
    })));
  const block = () =>
    Alert.alert("Block this homeowner?", "You won’t see their job posts, and neither of you can message the other. You can unblock them from a chat or their profile later.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Block",
        style: "destructive",
        onPress: () =>
          void blockPoster(post.id)
            .then(() => { onSkip(); onBlocked(); })
            .catch((e) => Alert.alert("Couldn’t block", e instanceof Error ? e.message : "Check your connection and try again.")),
      },
    ]);
  choose("Job post", [
    { label: "Report this job", run: report },
    { label: "Block this homeowner", destructive: true, run: block },
  ]);
}

function PostCard({ post, onTaken, onGone, onSkip, onBlocked }: { post: BoardPost; onTaken: (jobId: string) => void; onGone: () => void; onSkip: () => void; onBlocked: () => void }) {
  const [busy, setBusy] = useState(false);
  // One chip per label: "porch" and "walkway" both read Walkway, and an unknown type has no label.
  const areas = [...new Set(post.serviceTypes.map((s) => SERVICE_LABELS[s]).filter(Boolean))];
  const km = post.distanceKm == null ? null : post.distanceKm < 10 ? post.distanceKm.toFixed(1) : String(Math.round(post.distanceKm));
  const asap = post.scheduleMode !== "scheduled";
  const stacked = useAccessibilityText();
  const menu = (
    <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Report or block" onPress={() => postMenu(post, onSkip, onBlocked)} style={styles.menu}>
      <Icon name="ellipsis" size={18} color={colors.muted} />
    </Pressable>
  );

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
    // A solid card: the offer is content, so it is never glass.
    <Card style={{ gap: space.md }}>
      {/* What you earn first, big, like a ride offer; how far it is on the right (underneath at the largest text sizes). */}
      <View style={[{ flexDirection: "row", alignItems: "flex-start", gap: space.md }, stacked && { flexDirection: "column" }]}>
        <View style={{ flex: stacked ? undefined : 1, gap: 2, alignSelf: "stretch" }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
            {/* The offer stops at the display cap so the amount never splits across lines ("$48. / 00"). */}
            <Txt variant="metric" style={{ flex: 1, fontSize: 34, lineHeight: 40 }} maxFontSizeMultiplier={textScaleCap.display}>{money(post.offer)}</Txt>
            {stacked ? menu : null}
          </View>
          <Txt variant="footnote" color="textSecondary">you earn · {post.paymentMethod === "credit" ? "paid by card" : "paid in cash"}</Txt>
        </View>
        <View style={[{ alignItems: "flex-end", gap: 6 }, stacked && { flexDirection: "row", flexWrap: "wrap", alignItems: "center" }]}>
          {stacked ? null : menu}
          {km ? <Tag icon="location.fill" label={`${km} km`} /> : null}
          <Badge label={asap ? "ASAP" : "Scheduled"} tone={asap ? "orange" : "blue"} />
        </View>
      </View>

      {/* What to clear: outlined tags (information, not choices, so never the pale blue of a selection). */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {areas.map((a) => (
          <Tag key={a} label={a} />
        ))}
        <Tag label={SIZE[post.propertySize] || "Driveway"} />
      </View>

      <View style={{ gap: 6 }}>
        <Detail icon="mappin.and.ellipse" text={`${post.city}${post.province ? `, ${post.province}` : ""} · exact address after you accept`} lines={stacked ? undefined : 1} />
        <Detail icon={asap ? "bolt.fill" : "calendar"} text={asap ? `As soon as possible · ${timeLeft(post.expiresAt)}` : whenLabel(post)} lines={stacked ? undefined : 1} />
        {post.specialInstructions ? <Detail icon="text.bubble" text={`“${post.specialInstructions}”`} lines={stacked ? undefined : 3} /> : null}
      </View>

      <View style={[{ flexDirection: "row", alignItems: "center", gap: space.sm }, stacked && { flexDirection: "column-reverse", alignItems: "stretch" }]}>
        <Button title="Not for me" variant="secondary" disabled={busy} onPress={() => { void Haptics.selectionAsync(); onSkip(); }} style={stacked ? undefined : { flex: 1 }} />
        <Button title={`Accept · ${money(post.offer)}`} icon="checkmark.circle.fill" loading={busy} onPress={accept} style={stacked ? undefined : { flex: 1.6 }} />
      </View>
      <Txt variant="footnote" color="textSecondary" style={{ textAlign: "center" }}>Posted {ago(post.postedAt).toLowerCase()}</Txt>
    </Card>
  );
}

/** A small outlined label on a job card (distance, an area, the driveway size). */
function Tag({ label, icon }: { label: string; icon?: Parameters<typeof Icon>[0]["name"] }) {
  const { color } = useTheme();
  return (
    <View style={[styles.tag, { borderColor: color.borderStrong }]}>
      {icon ? <Icon name={icon} size={12} color={color.text} /> : null}
      {/* An outlined pill can't wrap gracefully: it stops at the display cap, like buttons. */}
      <Txt variant="subheadStrong" maxFontSizeMultiplier={textScaleCap.display}>{label}</Txt>
    </View>
  );
}

function Detail({ icon, text, lines }: { icon: Parameters<typeof Icon>[0]["name"]; text: string; lines?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      <View style={{ width: 18, alignItems: "center", paddingTop: 2 }}>
        <Icon name={icon} size={14} color={colors.muted} />
      </View>
      <Txt variant="callout" color="textSecondary" style={{ flex: 1 }} numberOfLines={lines}>{text}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  menu: { minHeight: 44, minWidth: 44, alignItems: "flex-end", justifyContent: "center", marginTop: -8 },
  tag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1 },
});
