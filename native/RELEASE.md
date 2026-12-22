# Releasing the native app

## TestFlight through Xcode Cloud (current setup)

Every push to `main` builds the app in Xcode Cloud and sends it to TestFlight. Phones with TestFlight's Automatic Updates turned on install it by themselves.

- Project: `native/ios/SNOWD.xcworkspace`, scheme `SNOWD`. `native/ios` is committed for this; regenerate it with `npx expo prebuild --platform ios` after changing `app.json` or adding native packages, then commit the result.
- `native/ios/ci_scripts/ci_post_clone.sh` installs Node and CocoaPods, runs `npm ci` and `pod install`, writes `native/.env` from the workflow's environment variables, and sets the build number to Xcode Cloud's build number.
- The app's public keys come from https://www.snowd.ca/api/app-config, which serves the same `NEXT_PUBLIC_*` values the website already sends to browsers. To override one, set it as an environment variable on the workflow (mark it Secret). Names:
  `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`, `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`, `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `EXPO_PUBLIC_FIREBASE_APP_ID`, `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`, `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` (and `EXPO_PUBLIC_APPLE_PAY_MERCHANT_ID` once Apple Pay is set up).
- Don't keep `IOS_BUNDLE_ID=ca.snowd.devtest` in your local `.env` when you run `expo prebuild`, or the committed project changes to the test app ID.
- The old Capacitor app in `mobile/` uses the same App Store ID. Never point Xcode Cloud back at it, or TestFlight would replace this app with the old one.

## Google Play (Android, built on this Mac)

`android/` is generated and not committed. Build a Play bundle from `native/`:

```bash
# The production public keys, as Xcode Cloud uses them (the local .env has Stripe's test key).
eval "$(curl -fsS https://www.snowd.ca/api/app-config | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const[k,v]of Object.entries(JSON.parse(s)))if(k.startsWith("EXPO_PUBLIC_")&&v)console.log(`export ${k}=${JSON.stringify(v)}`)})')"
export EXPO_PUBLIC_APPLE_SIGN_IN=on JAVA_HOME=/opt/homebrew/opt/openjdk@21 ANDROID_HOME=~/Library/Android/sdk
CI=1 npx expo prebuild --platform android --clean --no-install
cd android && ./gradlew bundleRelease   # → app/build/outputs/bundle/release/app-release.aab
```

- Raise `expo.android.versionCode` in `app.json` for every upload; Play refuses a number it has seen.
- Signing: `app.config.ts` signs release builds with the upload key in `~/.snowd-android/` (`snowd-upload.jks` + `signing.properties`, never committed). Google re-signs with the Play app signing key. If the upload key is lost, ask Play Console for an upload key reset.
- Google sign-in on Android uses the phone's account picker (`@react-native-google-signin/google-signin`, Android only; `react-native.config.js` and `package.json` keep it out of the iOS build). The Android OAuth client for `ca.snowd.app` in Google Cloud Console must list the SHA-1 of the upload key and of the Play app signing key (Play Console → Test and release → App integrity).
- Maps on Android need `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` at prebuild time (it goes into the manifest).
- Push notifications on Android need Firebase's `google-services.json`; set `GOOGLE_SERVICES_JSON=<path>` before prebuild. Without it the app works but can't receive pushes.
- Store text and Data safety answers: `store/play-listing.md`. Graphics: `python3 store/compose_play.py`.

## Expo Application Services (optional)

The rest of this page describes EAS, which adds instant over-the-air updates. It needs an Expo account.

The app ships through Expo Application Services (EAS). There are two kinds of release:

| What changed | How it reaches phones | Store review |
| --- | --- | --- |
| Screens, styles, text, logic in `native/src` or `src/lib` | **Update**: published automatically when it lands on `main` | No |
| Packages with native code, `app.json` plugins or permissions, the app version | **Store build**: Actions tab → *Native release* → *Run workflow* | Yes |

Updates only reach phones running a store build with the same app version (`expo.version` in `app.json`, the runtime version). After a store build with a new version, earlier updates stop applying to it, which is intended.

## One-time setup

Run these from `native/`:

Already done: the Expo project (`lil_bolek/snowd`) is linked, and updates are on in `app.json` and `ios/SNOWD/Supporting/Expo.plist` (channel `production`). The workflow takes the app's public keys from https://www.snowd.ca/api/app-config, as App Store builds do, so nothing has to be copied to EAS.

1. Create a token at expo.dev → Account settings → Access tokens. Add it to GitHub → Settings → Secrets and variables → Actions as `EXPO_TOKEN`.
2. Ship one App Store build made from this setup. Builds made before it (2.0.0 build 104) have updates switched off and never download them.

`runtimeVersion` follows the app version: an update only reaches store builds with the same version. Bump the version whenever native code, packages or permissions change, and ship a store build for it; JavaScript-only changes need no new build. Phones download an update when the app opens and show it on the next launch.

From then on, pushes to `main` publish updates, and store builds run from the Actions tab.

## Profiles (`eas.json`)

- `development`: a dev client for internal testing; uses the `development` channel.
- `preview`: an internal build for testers on the `preview` channel. Send it an update with
  `npx eas-cli@latest update --channel preview --environment preview`
- `production`: the App Store / Play Store build on the `production` channel. Build numbers are kept by EAS and go up automatically.

Every cloud build turns on Sign in with Apple (`EXPO_PUBLIC_APPLE_SIGN_IN=on`). The App Store requires it whenever Google sign-in is offered.

## Notes

- App Store Connect app: `6832668029` (`ca.snowd.app`), the same record as the old Capacitor app, so this build replaces it.
- `ios/` and `android/` are generated during each build and are not committed.
- Never set `EXPO_PUBLIC_USE_FIREBASE_EMULATORS` in an EAS environment. It is for local testing only, and release builds ignore it anyway.
