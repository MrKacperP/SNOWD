import { Image } from "expo-image";
import { Stack } from "expo-router";
import { Text, View } from "react-native";
import { isOperatorPublic } from "@/lib/operatorDiscovery";
import type { OperatorProfile } from "@/lib/types";
import { Badge, Button, Card, Icon, Notice, Screen } from "~/components/ui";
import { useAuth } from "~/context/auth";
import { idState, useVerificationDocument, useVerificationUpload } from "~/lib/verification";
import { colors, radius, space, type } from "~/lib/theme";

const isPdf = (url: string) => /\.pdf|application%2Fpdf/i.test(url);


/** Government ID and student transcript uploads — the website's Settings → Verification. */
export default function VerificationSettings() {
  const { profile } = useAuth();
  const operator = profile?.role === "operator";
  const state = idState(profile);
  const { busy, error, failed, uploadId, uploadTranscript } = useVerificationUpload();
  const isPublic = operator && isOperatorPublic(profile as OperatorProfile);
  const transcript = profile?.studentTranscriptPath || profile?.studentTranscriptUrl || "";
  // Files are private: previews use a short-lived link from the server.
  const idFile = useVerificationDocument("id", profile?.idPhotoPath || profile?.idPhotoUrl);
  const transcriptFile = useVerificationDocument("transcript", transcript);

  const idBadge =
    state === "verified" ? <Badge label="Verified" tone="green" /> : state === "rejected" ? <Badge label="Rejected" tone="red" /> : state === "pending" ? <Badge label="Pending review" tone="orange" /> : <Badge label="Not submitted" />;

  const publicNote =
    state === "verified" && profile?.isAvailable === false
      ? "Your ID is verified. Open Home and you’ll appear in nearby searches."
      : state === "rejected"
        ? "Your previous submission was rejected. Review the feedback below and upload a new ID photo."
        : state === "missing"
          ? "Upload your government ID below to start verification."
          : "Your ID is under review. Once approved, your account goes public.";

  return (
    <>
      <Stack.Screen options={{ title: "Verification" }} />
      <Screen>
        {operator ? (
          <Card style={{ backgroundColor: isPublic ? colors.mintSoft : colors.sunSoft, borderColor: isPublic ? "#bfe3d5" : colors.sunBorder, flexDirection: "row", alignItems: "center" }}>
            <Icon name={isPublic ? "checkmark.shield.fill" : "shield.lefthalf.filled"} size={26} color={isPublic ? colors.mint : colors.sunText} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={type.headline}>{isPublic ? "Your account is public" : "Not public yet"}</Text>
              <Text style={type.caption}>{isPublic ? `You’re ${state === "verified" ? "verified and " : ""}visible to customers. You can receive jobs.` : publicNote}</Text>
            </View>
          </Card>
        ) : null}

        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Icon name="person.text.rectangle.fill" size={20} color={colors.accent} />
            <Text style={[type.headline, { flex: 1 }]}>ID verification</Text>
            {idBadge}
          </View>
          <Text style={type.callout}>A photo of your driver’s licence, passport or other government ID. It’s only used to verify your address and identity{operator && !isPublic ? ", and is needed before customers can book you" : ""}.</Text>
          {state === "rejected" && profile?.verificationNote ? (
            <View style={{ backgroundColor: colors.dangerSoft, borderRadius: radius.md, padding: space.md, gap: 4 }}>
              <Text style={[type.overline, { color: colors.danger }]}>Feedback from SNOWD</Text>
              <Text style={{ color: colors.danger, fontSize: 15 }}>{profile.verificationNote}</Text>
            </View>
          ) : null}
          {idFile && !isPdf(idFile.path) && idFile.contentType !== "application/pdf" ? <Image source={{ uri: idFile.url }} style={{ width: "100%", aspectRatio: 1.6, borderRadius: radius.md, backgroundColor: colors.surfaceAlt }} contentFit="cover" /> : null}
          {state !== "verified" ? (
            <Button title={state === "rejected" ? "Upload a new ID photo" : state === "pending" ? "Replace photo" : "Upload ID photo"} icon="camera.fill" loading={busy === "id"} disabled={!!busy} onPress={() => void uploadId()} />
          ) : null}
          {failed === "id" ? <Notice text={error} /> : null}
        </Card>

        {/* Student shovelers: a transcript earns the Student badge customers see on Find and profiles. */}
        {operator ? (
        <Card style={{ backgroundColor: transcript ? colors.mintSoft : colors.accentSoft, borderColor: transcript ? "#bfe3d5" : "#d6defe" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: transcript ? colors.mint : colors.accent, alignItems: "center", justifyContent: "center" }}>
              <Icon name="graduationcap.fill" size={22} color="#fff" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={type.overline}>For students</Text>
              <Text style={type.headline}>{transcript ? "Transcript sent" : "Are you a student? Upload your transcript"}</Text>
            </View>
            {transcript ? <Badge label="In review" tone="green" /> : null}
          </View>
          <Text style={type.callout}>
            {transcript
              ? "Thanks. Once SNOWD confirms you’re a student, the Student badge appears on your profile."
              : "A photo of your transcript, latest report card or student card adds a Student badge to your profile, so customers can see you’re a student."}
          </Text>
          {transcriptFile && !isPdf(transcriptFile.path) && transcriptFile.contentType !== "application/pdf" ? <Image source={{ uri: transcriptFile.url }} style={{ width: "100%", aspectRatio: 0.8, borderRadius: radius.md, backgroundColor: colors.surfaceAlt }} contentFit="cover" /> : null}
          {transcript && isPdf(transcript) ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="doc.fill" size={16} color={colors.muted} />
              <Text style={type.caption}>PDF uploaded</Text>
            </View>
          ) : null}
          <Button title={transcript ? "Replace transcript" : "Upload transcript"} icon="doc.viewfinder" variant={transcript ? "secondary" : "primary"} loading={busy === "transcript"} disabled={!!busy} onPress={() => void uploadTranscript()} />
          {failed === "transcript" ? <Notice text={error} /> : null}
          <Text style={type.caption}>Optional. Photos, scans and PDFs all work. Only SNOWD’s team sees it.</Text>
        </Card>
        ) : null}
      </Screen>
    </>
  );
}
