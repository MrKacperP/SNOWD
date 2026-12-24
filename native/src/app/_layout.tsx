import { InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold, InstrumentSans_700Bold, useFonts as useInstrumentSans } from "@expo-google-fonts/instrument-sans";
import { SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold, useFonts as useSpaceGrotesk } from "@expo-google-fonts/space-grotesk";
import { StripeProvider } from "@stripe/stripe-react-native";
import { Stack } from "expo-router";
import { useCallback, useState } from "react";
import { Platform } from "react-native";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { InAppBanner } from "~/components/InAppBanner";
import { PenguinOpening } from "~/components/PenguinCloseUp";
import { Button, Loading } from "~/components/ui";
import { AuthProvider, useAuth } from "~/context/auth";
import { AppearanceProvider } from "~/lib/appearance";
import { LiveLocationProvider } from "~/lib/liveLocation";
import { useHeartbeat } from "~/lib/presence";
import { useChats } from "~/lib/data";
import { useNotifications } from "~/lib/notifications";
import { useBadge, usePushNotifications } from "~/lib/push";
import { colors } from "~/lib/theme";

// Account screens open on top of the tabs, like a work order or chat.
const SETTINGS_SCREENS = ["support", "account", "prices", "service-area", "branding", "properties", "property", "payments", "verification", "email", "transactions", "clients", "privacy", "policy", "delete", "appearance"];

/** Phone notifications, the app badge and the in-app banner, for whoever is signed in. */
function Alerts({ uid }: { uid: string }) {
  const { items, unread, markRead } = useNotifications(uid);
  const { chats } = useChats(uid);
  const unreadMessages = chats.reduce((sum, chat) => sum + (chat.unreadCount?.[uid] || 0), 0);
  usePushNotifications(uid, true);
  useHeartbeat(uid);
  useBadge(unread + unreadMessages);
  return <InAppBanner items={items} onOpen={(id) => void markRead(id)} />;
}

function RootNavigator() {
  const { user, profile, loading, unreachable, retry } = useAuth();
  // Opening the app: the penguin pops up over everything, and leaves once the account has loaded.
  const [opening, setOpening] = useState(true);
  const opened = useCallback(() => setOpening(false), []);
  const stuck = loading && unreachable;
  if (loading && !opening && !stuck) return <Loading message="Clearing the way…" />;
  const signedIn = !!user;
  const ready = signedIn && (!!profile?.onboardingComplete || profile?.role === "admin" || user?.email?.toLowerCase() === "kacperprymicz@gmail.com");
  return (
    // Left/right padding keeps every screen clear of a status bar on the side of the screen (e.g. iPhone Duo).
    <SafeAreaView edges={["left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      {loading ? null : (
      <Stack
        screenOptions={({ navigation, route }) => {
          // iPhone shows a page opened from a sheet as another sheet, with no back button, so it gets a Close.
          const routes: { key: string; name: string }[] = navigation.getState().routes;
          const inSheet = Platform.OS === "ios" && routes.slice(0, routes.findIndex((r) => r.key === route.key)).some((r) => r.name === "post-job" || r.name === "book/[uid]");
          return {
            contentStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.accent,
            headerTitleStyle: { color: colors.ink },
            headerBackButtonDisplayMode: "minimal",
            headerLeft: inSheet ? () => <Button title="Close" variant="ghost" small onPress={() => navigation.goBack()} /> : undefined,
          };
        }}
      >
        {/* The hop between signed out, setup and the app is one fade; index only redirects, so it never shows. */}
        <Stack.Screen name="index" options={{ headerShown: false, animation: "none" }} />
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" options={{ headerShown: false, animation: "fade" }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !ready}>
          <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false, animation: "fade" }} />
        </Stack.Protected>
        <Stack.Protected guard={ready}>
          <Stack.Screen name="admin" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ title: "SNOWD", headerShown: false, animation: "fade" }} />
          <Stack.Screen name="chat/[chatId]" options={{ title: "" }} />
          <Stack.Screen name="job/[jobId]" options={{ title: "Work order", headerShown: false }} />
          <Stack.Screen name="operator/[uid]" options={{ title: "", headerTransparent: true }} />
          <Stack.Screen name="person/[uid]" options={{ title: "", headerShown: false }} />
          <Stack.Screen name="invite/[uid]" options={{ title: "", headerShown: false }} />
          {/* The sheet draws its own title row: iOS floats a native header over the first card in a sheet. */}
          <Stack.Screen name="book/[uid]" options={{ title: "Request service", presentation: "modal", headerShown: false }} />
          <Stack.Screen name="post-job" options={{ title: "Post a job", presentation: "modal", headerShown: false }} />
          <Stack.Screen name="posts" options={{ title: "Job posts" }} />
          <Stack.Screen name="notifications" options={{ title: "Updates" }} />
          {SETTINGS_SCREENS.map((name) => (
            <Stack.Screen key={name} name={`settings/${name}`} options={{ title: "" }} />
          ))}
        </Stack.Protected>
      </Stack>
      )}
      {ready && user && !loading ? <Alerts uid={user.uid} /> : null}
      {opening || stuck ? <PenguinOpening loading={loading} unreachable={unreachable} onRetry={retry} signedIn={signedIn} name={profile?.displayName || user?.displayName || undefined} onDone={opened} /> : null}
    </SafeAreaView>
  );
}

export default function RootLayout() {
  // The website's typefaces. Until they load (a moment, from the app bundle) text uses the system font.
  useSpaceGrotesk({ SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold });
  useInstrumentSans({ InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold, InstrumentSans_700Bold });
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StripeProvider
        publishableKey={process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY || ""}
        merchantIdentifier={process.env.EXPO_PUBLIC_APPLE_PAY_MERCHANT_ID || "merchant.ca.snowd"}
        urlScheme="snowd"
      >
        <KeyboardProvider>
          <AuthProvider>
            <AppearanceProvider>
              <LiveLocationProvider>
                <StatusBar style="dark" />
                <RootNavigator />
              </LiveLocationProvider>
            </AppearanceProvider>
          </AuthProvider>
        </KeyboardProvider>
      </StripeProvider>
    </GestureHandlerRootView>
  );
}
