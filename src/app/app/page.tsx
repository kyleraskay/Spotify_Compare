import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { AppLobby } from "@/components/app-lobby";
import { SignOutButton } from "@/components/auth-buttons";
import { authOptions } from "@/lib/auth-options";

export default async function AppPage() {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/");
  }

  return (
    <main className="min-h-screen bg-zinc-950 px-6 py-10 text-zinc-100">
      <div className="mx-auto flex w-full max-w-4xl items-start justify-between gap-6">
        <div>
          <p className="text-sm uppercase tracking-[0.18em] text-emerald-300">
            Spotify Compare
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">
            App Shell
          </h1>
          <p className="mt-4 text-zinc-300">
            Create or join a room, then pick a playlist to compare with friends.
          </p>
        </div>
        <SignOutButton />
      </div>

      <AppLobby />

      <section className="mx-auto mt-10 w-full max-w-4xl rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <h2 className="text-lg font-medium text-white">Signed-in account</h2>
        <dl className="mt-4 grid gap-3 text-sm text-zinc-300 sm:grid-cols-2">
          <div>
            <dt className="text-zinc-400">Display name</dt>
            <dd className="mt-1">{session.user?.name ?? "Unknown"}</dd>
          </div>
          <div>
            <dt className="text-zinc-400">Spotify user ID</dt>
            <dd className="mt-1 break-all">{session.user?.spotifyUserId ?? "Unknown"}</dd>
          </div>
          <div>
            <dt className="text-zinc-400">Access token status</dt>
            <dd className="mt-1">
              {session.spotify?.error
                ? `Token refresh issue: ${session.spotify.error}`
                : "Valid"}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-400">Token expiration (ms epoch)</dt>
            <dd className="mt-1">{session.spotify?.expiresAt ?? "Unknown"}</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
