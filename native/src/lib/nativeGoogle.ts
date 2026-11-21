/**
 * Google sign-in through the phone's own account picker, returning a Google ID token (null if the
 * person cancelled). Only Android has it (nativeGoogle.android.ts): Google refuses the browser flow
 * there. iOS keeps the browser flow in login.tsx, so this is null.
 */
export const nativeGoogleSignIn: (() => Promise<string | null>) | null = null;
