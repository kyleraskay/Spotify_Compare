"use client";

import { signIn, signOut } from "next-auth/react";

const sharedClassName =
  "rounded-full bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-600";

export function SignInButton() {
  return (
    <button
      className={sharedClassName}
      onClick={() => signIn("spotify", { callbackUrl: "/app" })}
      type="button"
    >
      Connect Spotify
    </button>
  );
}

export function SignOutButton() {
  return (
    <button
      className="rounded-full border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500"
      onClick={() => signOut({ callbackUrl: "/" })}
      type="button"
    >
      Sign out
    </button>
  );
}
