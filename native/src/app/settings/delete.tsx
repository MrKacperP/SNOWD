import { Stack, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, Text } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { supportEmail } from "@/lib/mobilePolicies";
import { Button, Card, Field, Icon, Notice } from "~/components/ui";
import { friendlyAuthError, useAuth } from "~/context/auth";
import { api } from "~/lib/api";
import { colors, space, type } from "~/lib/theme";

/** Self-service account deletion, same server route and rules as the website's /account/delete. */
export default function DeleteAccount() {
  const router = useRouter();
  const { confirmIdentity, signOut } = useAuth();
  const [requested, setRequested] = useState<{ status: string | null; dueAt: string | null; reason?: string | null } | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);

  useEffect(() => {
    api<{ status: string | null; dueAt: string | null; reason?: string | null }>("/api/account/deletion-request").then(setRequested).catch(() => setRequested({ status: null, dueAt: null }));
  }, []);

  const submit = async () => {
    setError("");
    setNeedsSignIn(false);
    setBusy(true);
    try {
      // Apple requires apps to revoke Sign in with Apple when an account is deleted; this also proves a recent sign-in.
      const confirmed = await confirmIdentity({ revokeApple: true });
      if (!confirmed) return;
      const result = await api<{ status: string; reason?: string }>("/api/account/deletion-request", { confirmation, appleRevocationReported: true });
      if (result.status === "completed") {
        Alert.alert("Account deleted", "Your SNOWD account and personal data have been deleted.");
        await signOut();
        return;
      }
      setRequested({ status: "requested", dueAt: null, reason: result.reason });
    } catch (e) {
      const message = friendlyAuthError(e);
      if (/account is closed/i.test(message)) {
        Alert.alert("Account closed", message);
        await signOut();
        return;
      }
      if (/sign in again/i.test(message)) setNeedsSignIn(true);
      setError(message || "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const done = requested?.status;

  return (
    <>
      <Stack.Screen options={{ title: "Delete account" }} />
      <KeyboardAwareScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }}>
        {done ? (
          <Card style={{ alignItems: "center" }}>
            <Icon name="checkmark.circle.fill" size={40} color={colors.mint} />
            <Text style={type.title}>Deletion requested</Text>
            <Text style={[type.callout, { textAlign: "center" }]}>
              {requested?.reason || "Your account can't be deleted until open work is settled."} This happens within 30 days{requested?.dueAt ? ` (by ${new Date(requested.dueAt).toLocaleDateString("en-CA", { month: "long", day: "numeric" })})` : ""}, and support will contact you if anything else needs to be kept. You can keep using your account until then.
            </Text>
            <Button title="Back to profile" variant="secondary" onPress={() => router.back()} style={{ alignSelf: "stretch" }} />
          </Card>
        ) : (
          <>
            <Text style={type.body}>This permanently deletes your SNOWD sign-in, profile, messages you sent, reviews you wrote and your uploads, right away.</Text>
            <Text style={type.callout}>Records of finished jobs and payments are kept for accounting and tax purposes. If you have a job, payment or claim that isn’t finished, your account is deleted once it’s settled.</Text>
            <Notice tone="orange" text="This can’t be undone. Deleting your account doesn’t cancel or refund a job by itself." />
            <Card>
              <Field label="Type DELETE to confirm" value={confirmation} onChangeText={setConfirmation} autoCapitalize="characters" autoCorrect={false} autoComplete="off" />
              <Notice text={error} />
              {needsSignIn ? <Button title="Sign out to sign in again" variant="secondary" onPress={() => void signOut()} /> : null}
              <Button title="Delete my account" variant="danger" icon="trash" loading={busy} disabled={confirmation !== "DELETE"} onPress={submit} />
              <Text style={type.caption}>You’ll be asked to confirm with Apple or your password first.</Text>
            </Card>
            <Button title="Keep my account" variant="secondary" onPress={() => router.back()} />
          </>
        )}
        <Text style={[type.caption, { textAlign: "center" }]} onPress={() => void Linking.openURL(`mailto:${supportEmail}`)}>
          Need help? Contact {supportEmail}
        </Text>
      </KeyboardAwareScrollView>
    </>
  );
}
