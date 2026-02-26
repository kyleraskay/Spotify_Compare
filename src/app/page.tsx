import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { AuthErrorBanner } from "@/components/auth-error-banner";
import { SignInButton } from "@/components/auth-buttons";
import { authOptions } from "@/lib/auth-options";

export default async function Home() {
  const session = await getServerSession(authOptions);

  if (session) {
    redirect("/app");
  }

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
      <section className="mx-auto flex min-h-screen w-full max-w-4xl flex-col justify-center px-6 py-20">
        <p className="mb-5 text-sm uppercase tracking-[0.18em] text-emerald-300">
          Spotify Compare
        </p>
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-white sm:text-5xl">
          Compare how similar your friend group is based on chosen playlists.
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-zinc-300">
          Sign in with Spotify, create a room, and have each friend pick one
          playlist to run pairwise Jaccard similarity.
        </p>
        <AuthErrorBanner />
        <div className="mt-10">
          <SignInButton />
        </div>
      </section>
    </main>
  );
}
