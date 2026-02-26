"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

type CreateRoomResponse = {
  room: {
    code: string;
  };
  error?: string;
};

type JoinRoomResponse = {
  room: {
    code: string;
  };
  error?: string;
};

export function AppLobby() {
  const router = useRouter();

  const [roomName, setRoomName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);

  async function handleCreateRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setIsCreating(true);

    try {
      const response = await fetch("/api/rooms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: roomName,
        }),
      });

      const body = (await response.json()) as CreateRoomResponse;

      if (!response.ok || !body.room?.code) {
        setMessage(body.error ?? "Failed to create room.");
        return;
      }

      router.push(`/app/rooms/${body.room.code}`);
    } catch (caught) {
      console.error(caught);
      setMessage("Failed to create room.");
    } finally {
      setIsCreating(false);
    }
  }

  async function handleJoinRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setIsJoining(true);

    try {
      const response = await fetch("/api/rooms/join", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          code: joinCode.trim().toUpperCase(),
        }),
      });

      const body = (await response.json()) as JoinRoomResponse;

      if (!response.ok || !body.room?.code) {
        setMessage(body.error ?? "Failed to join room.");
        return;
      }

      router.push(`/app/rooms/${body.room.code}`);
    } catch (caught) {
      console.error(caught);
      setMessage("Failed to join room.");
    } finally {
      setIsJoining(false);
    }
  }

  return (
    <section className="mx-auto mt-10 grid w-full max-w-4xl gap-6 md:grid-cols-2">
      <form
        className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6"
        onSubmit={handleCreateRoom}
      >
        <h2 className="text-xl font-semibold text-white">Create a Room</h2>
        <p className="mt-2 text-sm text-zinc-400">
          Start a room and share the code so friends can join.
        </p>

        <label className="mt-5 block text-sm text-zinc-300" htmlFor="room-name">
          Room name (optional)
        </label>
        <input
          className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm text-zinc-100 outline-none focus:border-emerald-500"
          id="room-name"
          maxLength={80}
          onChange={(event) => setRoomName(event.target.value)}
          placeholder="Friday playlist battle"
          value={roomName}
        />

        <button
          className="mt-5 rounded-full bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-600 disabled:opacity-60"
          disabled={isCreating}
          type="submit"
        >
          {isCreating ? "Creating..." : "Create room"}
        </button>
      </form>

      <form
        className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6"
        onSubmit={handleJoinRoom}
      >
        <h2 className="text-xl font-semibold text-white">Join a Room</h2>
        <p className="mt-2 text-sm text-zinc-400">
          Enter a room code from a friend.
        </p>

        <label className="mt-5 block text-sm text-zinc-300" htmlFor="join-code">
          Room code
        </label>
        <input
          className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm uppercase tracking-widest text-zinc-100 outline-none focus:border-emerald-500"
          id="join-code"
          onChange={(event) => setJoinCode(event.target.value)}
          placeholder="AB12CD"
          value={joinCode}
        />

        <button
          className="mt-5 rounded-full bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-900 transition hover:bg-zinc-200 disabled:opacity-60"
          disabled={isJoining}
          type="submit"
        >
          {isJoining ? "Joining..." : "Join room"}
        </button>
      </form>

      {message ? (
        <div className="md:col-span-2 rounded-xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {message}
        </div>
      ) : null}
    </section>
  );
}
