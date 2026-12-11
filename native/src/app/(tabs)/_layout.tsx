import { NativeTabs } from "expo-router/native-tabs";
import { useEffect, useRef, useState } from "react";
import { onTabLongPress } from "../../../modules/tab-long-press";
import { TabQuickMenu, type QuickTab } from "~/components/TabQuickMenu";
import { useAuth } from "~/context/auth";
import { useChats, useJobs } from "~/lib/data";
import { useTabAvatar } from "~/components/TabAvatar";
import { glass, useTheme } from "~/design";

export default function TabsLayout() {
  const { user, profile } = useAuth();
  const { chats } = useChats(user?.uid);
  const unread = chats.reduce((sum, chat) => sum + (chat.unreadCount?.[user?.uid || ""] || 0), 0);
  const operator = profile?.role === "operator";
  const { jobs } = useJobs(user?.uid, profile?.role);
  // Press and hold a tab for shortcuts: Orders previews what's on the go, Messages what's unread,
  // Profile opens account actions. Tabs are counted left to right as they show on screen.
  const [quick, setQuick] = useState<QuickTab | null>(null);
  const visible = useRef<string[]>([]);
  visible.current = operator ? ["home", "jobs", "board", "messages", "profile"] : ["home", "jobs", "find", "messages", "profile"];
  useEffect(
    () =>
      onTabLongPress((index) => {
        const name = visible.current[index];
        if (name === "profile" || name === "jobs" || name === "messages") setQuick(name);
      }),
    [],
  );
  // Once there's a profile picture (a shoveler's business logo, else their photo), the Profile tab shows it.
  const { color } = useTheme();
  const { icon: avatarIcon, renderer } = useTabAvatar((operator && profile?.logoUrl) || profile?.avatar || undefined, color.accent);
  return (
    <>
    <NativeTabs
      // The tab bar is the app's main piece of glass: on iOS 26 the system draws it in Liquid Glass
      // (and makes it solid under Reduce Transparency); older iOS gets the same material blur as
      // GlassSurface's fallback. Colours come from the design tokens.
      tintColor={color.accent}
      iconColor={{ default: color.textSecondary, selected: color.accent }}
      labelStyle={{ default: { fontSize: 15, fontWeight: "600", color: color.textSecondary }, selected: { fontSize: 15, fontWeight: "700", color: color.accent } }}
      // White on this orange is 5.2:1; the old brighter orange was 2.8:1.
      badgeBackgroundColor={color.badge}
      blurEffect={glass.blur.light}
      // Icons only (each tab still has its name for VoiceOver); the bar never shrinks while scrolling.
      minimizeBehavior="never"
      labelVisibilityMode="unlabeled"
      indicatorColor={color.accentSoft}
    >
      <NativeTabs.Trigger name="home">
        <NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} md="home" />
        <NativeTabs.Trigger.Label hidden>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="jobs">
        <NativeTabs.Trigger.Icon sf={{ default: "list.clipboard", selected: "list.clipboard.fill" }} md="assignment" />
        <NativeTabs.Trigger.Label hidden>{operator ? "Jobs" : "Orders"}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="find" hidden={operator}>
        <NativeTabs.Trigger.Icon sf={{ default: "map", selected: "map.fill" }} md="map" />
        <NativeTabs.Trigger.Label hidden>Find</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      {/* Operators' job board: homeowners' open posts nearby, like ride requests. */}
      <NativeTabs.Trigger name="board" hidden={!operator}>
        <NativeTabs.Trigger.Icon sf={{ default: "megaphone", selected: "megaphone.fill" }} md="campaign" />
        <NativeTabs.Trigger.Label hidden>Job board</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="messages">
        <NativeTabs.Trigger.Icon sf={{ default: "bubble.left.and.bubble.right", selected: "bubble.left.and.bubble.right.fill" }} md="chat" />
        <NativeTabs.Trigger.Label hidden>Messages</NativeTabs.Trigger.Label>
        {unread > 0 ? <NativeTabs.Trigger.Badge>{unread > 99 ? "99+" : String(unread)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        {avatarIcon ? (
          // "original" keeps the photo's colours; the default tinting would paint it one solid colour.
          <NativeTabs.Trigger.Icon src={avatarIcon} renderingMode="original" />
        ) : (
          <NativeTabs.Trigger.Icon sf={{ default: "person.crop.circle", selected: "person.crop.circle.fill" }} md="account_circle" />
        )}
        <NativeTabs.Trigger.Label hidden>Profile</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
    {renderer}
    <TabQuickMenu tab={quick} onClose={() => setQuick(null)} jobs={jobs} chats={chats} />
    </>
  );
}
