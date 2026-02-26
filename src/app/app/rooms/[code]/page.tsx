import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";

import { SignOutButton } from "@/components/auth-buttons";
import { RoomWorkspace } from "@/components/room-workspace";
import { authOptions } from "@/lib/auth-options";

type Params = {
  params: Promise<{
    code: string;
  }>;
};

export default async function RoomPage({ params }: Params) {
  const session = await getServerSession(authOptions);

  if (!session?.user?.spotifyUserId) {
    redirect("/");
  }

  const { code } = await params;
  if (!code) {
    notFound();
  }

  return (
    <main className="min-h-screen bg-zinc-950 px-6 py-10 text-zinc-100">
      <div className="mx-auto flex w-full max-w-5xl items-start justify-between gap-6">
        <div>
          <p className="text-sm uppercase tracking-[0.18em] text-emerald-300">
            Spotify Compare
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">
            Playlist Room
          </h1>
          <p className="mt-4 text-zinc-300">
            Each member picks a playlist, syncs it, then runs pairwise similarity.
          </p>
        </div>
        <SignOutButton />
      </div>

      <RoomWorkspace roomCode={code.toUpperCase()} currentSpotifyUserId={session.user.spotifyUserId} />
    </main>
  );
}
