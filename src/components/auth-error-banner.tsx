"use client";

import { useSearchParams } from "next/navigation";

const errorMessages: Record<string, string> = {
  OAuthSignin: "Spotify sign-in request failed. Try again.",
  OAuthCallback: "Spotify callback failed. Check app users/redirect URI and try again.",
  OAuthCreateAccount: "Unable to create account from Spotify response.",
  Callback: "Authentication callback failed. Try signing out and in again.",
  AccessDenied: "Spotify denied access. Ensure this account is allowed in your app settings.",
  Configuration: "Server auth configuration is invalid.",
};

export function AuthErrorBanner() {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");

  if (!error) {
    return null;
  }

  return (
    <div className="mt-6 rounded-xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
      {errorMessages[error] ?? `Authentication error: ${error}`}
    </div>
  );
}
