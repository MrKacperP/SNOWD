// Google sign-in on iOS goes through expo-auth-session, so the native Google sign-in package
// (used on Android, where Google refuses the browser flow) is left out of the iOS build.
module.exports = {
  dependencies: {
    "@react-native-google-signin/google-signin": { platforms: { ios: null } },
  },
};
