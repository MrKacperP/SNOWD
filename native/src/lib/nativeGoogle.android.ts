import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from "@react-native-google-signin/google-signin";

/**
 * The Firebase project's web OAuth client. Google issues the ID token for this audience, which is
 * what Firebase Auth accepts. Android itself is recognised by the Android OAuth client registered
 * for ca.snowd.app with the signing certificates' SHA-1 fingerprints (Google Cloud Console).
 */
const WEB_CLIENT_ID = "119102068229-1en3jtt6r0bqks2t9k9ebtg3gvr3ruhm.apps.googleusercontent.com";

let configured = false;

/** Google sign-in through Android's account picker. Returns the ID token, or null if cancelled. */
export const nativeGoogleSignIn = async (): Promise<string | null> => {
  if (!configured) {
    GoogleSignin.configure({ webClientId: WEB_CLIENT_ID });
    configured = true;
  }
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  // Forget the last pick so the account chooser always shows and people can switch accounts.
  await GoogleSignin.signOut().catch(() => {});
  try {
    const result = await GoogleSignin.signIn();
    if (!isSuccessResponse(result)) return null;
    if (!result.data.idToken) throw new Error("Google didn't send a sign-in token. Please try again.");
    return result.data.idToken;
  } catch (e) {
    if (isErrorWithCode(e) && e.code === statusCodes.SIGN_IN_CANCELLED) return null;
    if (isErrorWithCode(e) && e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE)
      throw new Error("Google sign-in needs Google Play services. Sign in with your email instead.");
    throw e;
  }
};
