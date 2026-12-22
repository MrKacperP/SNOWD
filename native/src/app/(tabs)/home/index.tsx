import { Stack, useRouter } from "expo-router";
import { doc, updateDoc } from "firebase/firestore";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, interpolate, LinearTransition, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Job } from "@/lib/types";
import { isOpenOrder, orderActionNeeded } from "@/lib/workOrders";
import {
  ActiveJobCard,
  ActivePostCard,
  BlueHeader,
  BookCard,
  ControlRow,
  DashboardSkeleton,
  HomeTitle,
  HomeTopBar,
  InfoList,
  MessageCard,
  type Control,
  type InfoItem,
} from "~/components/dashboard";
import { BigButton } from "~/components/kit";
import { EarningsChart } from "~/components/EarningsChart";
import { IdPrompt } from "~/components/IdPrompt";
import { ORDER_STEPS, stepIndex } from "~/components/OrderProgress";
import { Screen, SwipeTabs } from "~/components/ui";
import { useAuth } from "~/context/auth";
import { useChats, useJobs, usePeople } from "~/lib/data";
import { spotlight } from "~/lib/headerTone";
import { db } from "~/lib/firebase";
import { useNotifications } from "~/lib/notifications";
import { useAppTheme } from "~/lib/appearance";
import { useProperties } from "~/lib/properties";
import { useMyPosts } from "~/lib/jobPosts";
import { postState } from "@/lib/jobPosts";
import { idState } from "~/lib/verification";
import { brand, ds, gap, stepColor } from "~/lib/theme";

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 5 ? "Up late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
};


const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const uid = user?.uid || "";
  const operator = profile?.role === "operator";
  const { jobs, loading, reload } = useJobs(uid, profile?.role);
  const { chats, reload: reloadChats } = useChats(uid);
  const people = usePeople(jobs.map((j) => (operator ? j.clientId : j.operatorId)));
  const { unread } = useNotifications(uid);
  const { properties, selectedLocation } = useProperties(!!uid && !operator);
  // A homeowner's job posts still waiting for a shoveler show as their own pending widget.
  const { posts: myPosts, reload: reloadPosts } = useMyPosts(!!uid && profile?.role === "client");
  const pendingPosts = useMemo(() => myPosts.filter((p) => postState(p) === "open"), [myPosts]);
  // The job being paid or accepted keeps its card, or its sync sheet would vanish with it.
  const [held, setHeld] = useState("");
  // Just finished a job: its id and the success message, shown inside that job's widget for a while.
  const [celebration, setCelebration] = useState<{ jobId: string; message: string } | null>(null);
  const scrollY = useSharedValue(0);
  // Once the title has scrolled away, a frosted strip keeps the status bar readable.
  const statusScrim = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [140, 190], [0, 1], "clamp") }));
  // Shovelers are always available while they use the app: there's no on/off switch to forget.
  useEffect(() => {
    if (operator && uid && profile?.isAvailable === false) void updateDoc(doc(db, "users", uid), { isAvailable: true }).catch(() => {});
  }, [operator, uid, profile?.isAvailable]);

  const open = useMemo(() => jobs.filter(isOpenOrder), [jobs]);
  const done = useMemo(() => jobs.filter((j) => j.status === "completed"), [jobs]);
  // A job that just finished stays in the widget (now done) while its success shows.
  const featured = jobs.find((j) => j.id === (held || celebration?.jobId)) || spotlight(open, uid);
  const others = open.filter((j) => j.id !== featured?.id);
  const requests = open.filter((j) => j.status === "pending" && orderActionNeeded(j, uid)).length;
  const unreadChats = chats.reduce((sum, c) => sum + (c.unreadCount?.[uid] || 0), 0);
  const firstName = (profile?.displayName || "").split(" ")[0];
  // Shovelers see their business logo; customers see the photo of their home (the selected one first).
  const home = properties.find((p) => p.address === selectedLocation?.address) || properties[0];
  const homePhoto = properties.map((p) => p.photos?.[0]).find(Boolean);
  const picture = operator ? profile?.logoUrl || profile?.avatar : home?.photos?.[0] || homePhoto || profile?.avatar;
  // The header takes the live job's progress colour, and SNOWD blue when nothing is on the go.
  const theme = useAppTheme();
  // A live job post with nothing else booked is the homeowner's current order: step 1, "Requested".
  const livePost = !operator && !featured ? pendingPosts[0] : undefined;
  const headerTone = theme.jobColouredHeader && (featured || livePost) ? stepColor(featured ? featured.status : "pending") : undefined;

  useEffect(() => {
    if (!celebration) return;
    const timer = setTimeout(() => setCelebration(null), 12000);
    return () => clearTimeout(timer);
  }, [celebration]);
  const onFinished = useCallback((jobId: string, message: string, key: string) => {
    if (key === "finish" || key === "cash") setCelebration({ jobId, message });
  }, []);

  // Only say something under the greeting when there's work on the go; "nothing booked" lives in the widget.
  const jobsLine = open.length ? `${plural(open.length, operator ? "job" : "order")} on the go` : "";
  const status = !operator && featured ? ORDER_STEPS[stepIndex(featured)]?.client.replace(/\.$/, "") || jobsLine : livePost ? "Job posted · waiting for a shoveler" : jobsLine;

  const controls: Control[] = operator
    ? [
        { key: "board", icon: "megaphone", label: "Job board", onPress: () => router.navigate("/board") },
        { key: "invite", icon: "qrcode", label: "Invite", onPress: () => router.push("/settings/clients") },
        { key: "prices", icon: "tag", label: "Prices", onPress: () => router.push("/settings/prices") },
        { key: "area", icon: "map", label: "Area", onPress: () => router.push("/settings/service-area") },
      ]
    : [
        { key: "book", icon: "magnifyingglass", label: "Book", onPress: () => router.navigate("/find") },
        { key: "post", icon: "megaphone", label: "Post job", onPress: () => router.push("/posts") },
        { key: "homes", icon: "house", label: "Properties", onPress: () => router.push("/settings/properties") },
        { key: "pay", icon: "receipt", label: "Payments", onPress: () => router.push("/settings/transactions") },
      ];

  const info: InfoItem[] = operator
    ? [
        { key: "jobs", icon: "checkmark.circle", label: "Jobs", value: `${done.length} done${requests ? ` · ${requests} new` : ""}`, onPress: () => router.navigate("/jobs") },
        ...(others.length ? [{ key: "more", icon: "list.bullet" as const, label: "Up next", value: plural(others.length, "job"), onPress: () => router.navigate("/jobs") }] : []),
        // Uploading the ID is the card at the top of Home; once sent, this row says it's being checked.
        ...(idState(profile) === "pending" ? [{ key: "id", icon: "person.badge.shield.checkmark" as const, label: "ID in review", value: "", iconColor: brand.gold }] : []),
      ]
    : [
        { key: "orders", icon: "list.clipboard", label: "Orders", value: `${open.length} open · ${done.length} done`, onPress: () => router.navigate("/jobs") },
        { key: "unread", icon: "bubble.left", label: "Messages", value: unreadChats ? `${unreadChats} unread` : "All read", onPress: () => router.navigate("/messages") },
      ];

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SwipeTabs tab="/home">
        <Screen
          contentInsetAdjustmentBehavior="never"
          scrollY={scrollY}
          // Once the dashboard has loaded (cards change height), bring it back to the very top.
          topKey={loading ? "loading" : "ready"}
          contentStyle={{ padding: 0, paddingBottom: insets.bottom + 96, gap: 0 }}
          onRefresh={() => {
            reload();
            reloadChats();
            void reloadPosts();
          }}
        >
          <BlueHeader
            topInset={insets.top}
            tone={headerTone}
            // The work order (or the book card) sits inside the gradient, which runs to its bottom.
            footer={
              loading ? (
                <DashboardSkeleton />
              ) : featured ? (
                <ActiveJobCard key={featured.id} job={featured} uid={uid} other={people[operator ? featured.clientId : featured.operatorId]} onBusy={setHeld} onFinished={(message, key) => onFinished(featured.id, message, key)} celebrate={celebration?.jobId === featured.id ? celebration.message : undefined} onDismiss={() => setCelebration(null)} />
              ) : !operator && pendingPosts[0] ? (
                <ActivePostCard key={pendingPosts[0].id} post={pendingPosts[0]} onChanged={() => void reloadPosts()} />
              ) : operator ? (
                <MessageCard title="No active job" body="New requests and nearby job posts show up here, and we’ll notify you." action={<BigButton title="Open job board" icon="megaphone.fill" variant="soft" onPress={() => router.navigate("/board")} />} />
              ) : (
                <BookCard city={profile?.city} onBook={() => router.navigate("/find")} onPost={() => router.push("/post-job")} />
              )
            }
          >
            <HomeTopBar
              unread={unread}
              onBell={() => router.push("/notifications")}
              avatar={picture}
              name={operator ? profile?.businessName || profile?.displayName : profile?.displayName}
              pictureLabel={operator ? "Your business profile" : "Your properties"}
              onProfile={() => (operator || !properties.length ? router.navigate("/profile") : router.push("/settings/properties"))}
            />
            <HomeTitle title={firstName ? `${greeting()}, ${firstName}` : greeting()} status={status} />
          </BlueHeader>

          <Animated.View layout={LinearTransition.duration(240)} entering={FadeIn.duration(300)} style={{ gap: gap.x4, paddingHorizontal: gap.x4, paddingTop: gap.x4 }}>
            {/* More live job posts, as work-order widgets, pending until a shoveler accepts. */}
            {!operator && !loading ? (featured ? pendingPosts : pendingPosts.slice(1)).map((p) => <ActivePostCard key={p.id} post={p} onChanged={() => void reloadPosts()} />) : null}
            {/* A new account's first step: get a government ID on file. */}
            {!loading ? <IdPrompt /> : null}
            {/* Quick controls come after the job: the work itself is the priority. */}
            <ControlRow items={controls} />
            {operator && !loading ? <EarningsChart compact jobs={jobs} onPress={() => router.push("/settings/transactions")} /> : null}
            {!loading ? <InfoList items={info} /> : null}
          </Animated.View>
        </Screen>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Animated.View style={[styles.scrim, { height: insets.top }, statusScrim]} />
        </View>
      </SwipeTabs>
    </>
  );
}

const styles = StyleSheet.create({
  scrim: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: "rgba(246,248,251,0.96)", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: ds.border },
});
