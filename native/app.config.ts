import { withAppBuildGradle, withEntitlementsPlist, type ConfigPlugin } from "expo/config-plugins";
import type { ConfigContext, ExpoConfig } from "expo/config";

// Sign in with Apple needs a paid Apple Developer Program team. Free (Personal) teams
// can't sign apps with it, so it stays off until EXPO_PUBLIC_APPLE_SIGN_IN=on in .env.
const appleSignIn = process.env.EXPO_PUBLIC_APPLE_SIGN_IN === "on";
// Local test installs reuse the old wrapper's ID (ca.snowd.devtest) so they replace it on the phone.
const bundleIdentifier = process.env.IOS_BUNDLE_ID || "ca.snowd.app";

const withoutAppleSignIn: ConfigPlugin = (config) =>
  withEntitlementsPlist(config, (mod) => {
    delete mod.modResults["com.apple.developer.applesignin"];
    return mod;
  });

// Release builds for Google Play are signed with the upload key in ~/.snowd-android/signing.properties
// (kept off this public repository). Without that file they fall back to the debug key, which Play refuses.
const RELEASE_SIGNING = `
        release {
            def props = new File(System.getProperty("user.home"), ".snowd-android/signing.properties")
            if (props.exists()) {
                def p = new Properties()
                props.withInputStream { p.load(it) }
                storeFile file(p.getProperty("SNOWD_UPLOAD_STORE_FILE"))
                storePassword p.getProperty("SNOWD_UPLOAD_STORE_PASSWORD")
                keyAlias p.getProperty("SNOWD_UPLOAD_KEY_ALIAS")
                keyPassword p.getProperty("SNOWD_UPLOAD_KEY_PASSWORD")
            }
        }`;

const withReleaseSigning: ConfigPlugin = (config) =>
  withAppBuildGradle(config, (mod) => {
    let gradle = mod.modResults.contents;
    if (!gradle.includes(".snowd-android/signing.properties")) {
      gradle = gradle.replace(/signingConfigs \{\n/, (m) => `${m}${RELEASE_SIGNING.slice(1)}\n`);
      gradle = gradle.replace(
        /(release \{\n(?:\s*\/\/.*\n)*\s*)signingConfig signingConfigs\.debug/,
        "$1signingConfig signingConfigs.release.storeFile ? signingConfigs.release : signingConfigs.debug",
      );
      // Release lint pulls Stripe's compile-only push-provisioning library, whose
      // play-services-tapandpay dependency isn't published, so release builds fail without this.
      gradle = gradle.replace(/^android \{\n/m, (m) => `${m}    lint {\n        checkReleaseBuilds false\n    }\n`);
    }
    mod.modResults.contents = gradle;
    return mod;
  });

export default ({ config }: ConfigContext): ExpoConfig => {
  // Android draws maps with Google Maps, which needs the key in the manifest. It comes from .env
  // because this repository is public. GOOGLE_SERVICES_JSON is an optional path to the Firebase
  // google-services.json, which Android needs for push notifications through FCM.
  const mapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  const android = {
    ...config.android,
    ...(googleServicesFile ? { googleServicesFile } : {}),
    ...(mapsKey ? { config: { ...config.android?.config, googleMaps: { apiKey: mapsKey } } } : {}),
  };
  const expo = withReleaseSigning({ ...(config as ExpoConfig), android, ios: { ...config.ios, bundleIdentifier, usesAppleSignIn: appleSignIn } });
  return appleSignIn ? expo : withoutAppleSignIn(expo);
};
