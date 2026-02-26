"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";

type Playlist = {
  id: string;
  name: string;
  ownerName: string;
  tracksTotal: number;
};

type RoomMember = {
  userId: string;
  spotifyUserId: string;
  displayName: string;
  joinedAt: string;
  isOwner: boolean;
  playlistId: string | null;
  playlistName: string | null;
  trackCount: number | null;
  syncedAt: string | null;
};

type RoomPayload = {
  room: {
    id: string;
    code: string;
    name: string | null;
    ownerUserId: string;
    createdAt: string;
  };
  members: RoomMember[];
  error?: string;
};

type PlaylistPayload = {
  playlists: Playlist[];
  error?: string;
};

type Comparison = {
  leftUserId: string;
  leftName: string;
  rightUserId: string;
  rightName: string;
  jaccard: number;
  overlapCount: number;
  unionCount: number;
  overlapTracks?: Array<{
    id: string;
    name: string;
    artists: string[];
  }>;
  overlapTrackCount?: number;
  overlapTracksTruncated?: boolean;
  overlapArtists?: Array<{
    name: string;
    leftCount: number;
    rightCount: number;
    combinedCount: number;
  }>;
  overlapArtistCount?: number;
  overlapArtistsTruncated?: boolean;
  topArtistsCombined?: Array<{
    name: string;
    leftCount: number;
    rightCount: number;
    combinedCount: number;
  }>;
  topArtistsCombinedTruncated?: boolean;
  computedAt?: string;
};

type ComparisonPayload = {
  comparisons: Comparison[];
  error?: string;
};

type Props = {
  roomCode: string;
  currentSpotifyUserId: string;
};

function formatPercent(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

function formatDate(value: string | null): string {
  if (!value) {
    return "Not synced yet";
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString();
}

async function readJsonSafe<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function RoomWorkspace({ roomCode, currentSpotifyUserId }: Props) {
  const [roomPayload, setRoomPayload] = useState<RoomPayload | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [comparisons, setComparisons] = useState<Comparison[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState("");

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRoom = useCallback(async () => {
    const response = await fetch(`/api/rooms/${roomCode}`, {
      cache: "no-store",
    });
    const body = await readJsonSafe<RoomPayload>(response);

    if (!response.ok) {
      throw new Error(body?.error ?? "Failed to load room.");
    }

    if (!body) {
      throw new Error("Room response was empty.");
    }

    setRoomPayload(body);
  }, [roomCode]);

  const loadPlaylists = useCallback(async () => {
    const response = await fetch("/api/playlists", {
      cache: "no-store",
    });
    const body = await readJsonSafe<PlaylistPayload>(response);

    if (!response.ok) {
      throw new Error(body?.error ?? "Failed to load playlists.");
    }

    if (!body) {
      throw new Error("Playlist response was empty.");
    }

    setPlaylists(body.playlists);
  }, []);

  const loadComparisons = useCallback(async () => {
    const response = await fetch(`/api/rooms/${roomCode}/compare`, {
      cache: "no-store",
    });

    if (response.status === 404) {
      return;
    }

    const body = await readJsonSafe<ComparisonPayload>(response);

    if (!response.ok) {
      throw new Error(body?.error ?? "Failed to load comparisons.");
    }

    if (!body) {
      throw new Error("Comparison response was empty.");
    }

    setComparisons(body.comparisons);
  }, [roomCode]);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        await Promise.all([loadRoom(), loadPlaylists(), loadComparisons()]);
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Failed to load room data.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void boot();

    return () => {
      cancelled = true;
    };
  }, [loadComparisons, loadPlaylists, loadRoom]);

  const currentMember = useMemo(
    () =>
      roomPayload?.members.find(
        (member) => member.spotifyUserId === currentSpotifyUserId
      ) ?? null,
    [roomPayload, currentSpotifyUserId]
  );

  useEffect(() => {
    if (selectedPlaylistId) {
      return;
    }

    if (currentMember?.playlistId) {
      setSelectedPlaylistId(currentMember.playlistId);
      return;
    }

    if (playlists.length > 0) {
      setSelectedPlaylistId(playlists[0].id);
    }
  }, [currentMember?.playlistId, playlists, selectedPlaylistId]);

  async function handleSyncPlaylist() {
    setError(null);
    setStatus(null);

    if (!selectedPlaylistId) {
      setError("Choose a playlist first.");
      return;
    }

    setSyncing(true);

    try {
      const response = await fetch(`/api/rooms/${roomCode}/playlist`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          playlistId: selectedPlaylistId,
        }),
      });

      const body = await readJsonSafe<{
        snapshot?: {
          playlistName: string;
          trackCount: number;
        };
        error?: string;
      }>(response);

      if (!response.ok) {
        throw new Error(body?.error ?? "Failed to sync playlist.");
      }
      if (!body) {
        throw new Error("Playlist sync response was empty.");
      }

      setStatus(
        `Synced ${body.snapshot?.playlistName ?? "playlist"} (${body.snapshot?.trackCount ?? 0} tracks).`
      );
      await Promise.all([loadRoom(), loadComparisons()]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to sync playlist.");
    } finally {
      setSyncing(false);
    }
  }

  async function handleRunComparison() {
    setError(null);
    setStatus(null);
    setComparing(true);

    try {
      const response = await fetch(`/api/rooms/${roomCode}/compare`, {
        method: "POST",
      });
      const body = await readJsonSafe<ComparisonPayload>(response);

      if (!response.ok) {
        throw new Error(body?.error ?? "Failed to compare playlists.");
      }

      if (!body) {
        throw new Error("Comparison response was empty.");
      }

      setComparisons(body.comparisons);
      setStatus("Comparison updated.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to compare playlists.");
    } finally {
      setComparing(false);
    }
  }

  async function handleCopyRoomCode() {
    try {
      await navigator.clipboard.writeText(roomCode);
      setStatus("Room code copied.");
    } catch {
      setError("Failed to copy room code.");
    }
  }

  if (loading) {
    return (
      <section className="mx-auto mt-10 w-full max-w-5xl rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 text-zinc-300">
        Loading room...
      </section>
    );
  }

  if (!roomPayload) {
    return (
      <section className="mx-auto mt-10 w-full max-w-5xl rounded-2xl border border-red-900/60 bg-red-950/40 p-6 text-red-100">
        {error ?? "Room failed to load."}
      </section>
    );
  }

  return (
    <section className="mx-auto mt-10 w-full max-w-5xl space-y-6">
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-emerald-300">Room</p>
            <h2 className="mt-1 text-2xl font-semibold text-white">
              {roomPayload.room.name ?? `Room ${roomPayload.room.code}`}
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              Code: <span className="font-semibold text-zinc-200">{roomPayload.room.code}</span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              className="rounded-full border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-100 transition hover:border-zinc-500"
              onClick={handleCopyRoomCode}
              type="button"
            >
              Copy code
            </button>
            <Link
              className="rounded-full border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-100 transition hover:border-zinc-500"
              href="/app"
            >
              Back to lobby
            </Link>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
          <h3 className="text-lg font-semibold text-white">Select Your Playlist</h3>
          <p className="mt-2 text-sm text-zinc-400">
            Pick one playlist you own to represent your music taste for this room.
          </p>

          <label className="mt-5 block text-sm text-zinc-300" htmlFor="playlist-select">
            Playlist
          </label>
          <select
            className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm text-zinc-100 outline-none focus:border-emerald-500"
            id="playlist-select"
            onChange={(event) => setSelectedPlaylistId(event.target.value)}
            value={selectedPlaylistId}
          >
            {playlists.length === 0 ? <option value="">No playlists found</option> : null}
            {playlists.map((playlist) => (
              <option key={playlist.id} value={playlist.id}>
                {playlist.name} ({playlist.tracksTotal} tracks)
              </option>
            ))}
          </select>

          <button
            className="mt-5 rounded-full bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-600 disabled:opacity-60"
            disabled={syncing || playlists.length === 0}
            onClick={handleSyncPlaylist}
            type="button"
          >
            {syncing ? "Syncing..." : "Sync selected playlist"}
          </button>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
          <h3 className="text-lg font-semibold text-white">Members</h3>
          <p className="mt-2 text-sm text-zinc-400">Each member needs a synced playlist.</p>

          <ul className="mt-4 space-y-3">
            {roomPayload.members.map((member) => {
              const isCurrentUser = member.spotifyUserId === currentSpotifyUserId;

              return (
                <li
                  className="rounded-xl border border-zinc-800 bg-zinc-950/50 px-4 py-3"
                  key={member.userId}
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium text-zinc-100">
                      {member.displayName}
                      {member.isOwner ? " (Owner)" : ""}
                      {isCurrentUser ? " (You)" : ""}
                    </p>
                    <p className="text-xs text-zinc-400">{formatDate(member.syncedAt)}</p>
                  </div>

                  <p className="mt-1 text-sm text-zinc-300">
                    {member.playlistName
                      ? `${member.playlistName} (${member.trackCount ?? 0} tracks)`
                      : "No playlist synced yet"}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-white">Similarity Results</h3>
            <p className="mt-2 text-sm text-zinc-400">
              Run comparison after at least two members have synced playlists.
            </p>
          </div>

          <button
            className="rounded-full bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-900 transition hover:bg-zinc-200 disabled:opacity-60"
            disabled={comparing}
            onClick={handleRunComparison}
            type="button"
          >
            {comparing ? "Comparing..." : "Run comparison"}
          </button>
        </div>

        {comparisons.length === 0 ? (
          <p className="mt-5 text-sm text-zinc-400">No comparison data yet.</p>
        ) : (
          <div className="mt-5 overflow-x-auto rounded-xl border border-zinc-800">
            <table className="min-w-full divide-y divide-zinc-800 text-sm">
              <thead className="bg-zinc-950/70 text-zinc-300">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Pair</th>
                  <th className="px-4 py-3 text-left font-medium">Similarity</th>
                  <th className="px-4 py-3 text-left font-medium">Overlap</th>
                  <th className="px-4 py-3 text-left font-medium">Union</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800 text-zinc-100">
                {comparisons.map((comparison) => (
                  <Fragment key={`${comparison.leftUserId}-${comparison.rightUserId}`}>
                    <tr>
                      <td className="px-4 py-3">
                        {comparison.leftName} vs {comparison.rightName}
                      </td>
                      <td className="px-4 py-3 font-semibold text-emerald-300">
                        {formatPercent(comparison.jaccard)}
                      </td>
                      <td className="px-4 py-3">{comparison.overlapCount}</td>
                      <td className="px-4 py-3">{comparison.unionCount}</td>
                    </tr>
                    <tr className="bg-zinc-950/40">
                      <td className="px-4 py-3 text-xs text-zinc-300" colSpan={4}>
                        {comparison.overlapArtistCount !== undefined ? (
                          <p>
                            Overlapping artists: {comparison.overlapArtistCount}
                            {comparison.overlapArtistsTruncated ? " (showing top 12)" : ""}
                          </p>
                        ) : (
                          <p>Overlapping artists: run comparison to view details.</p>
                        )}

                        {comparison.overlapArtists && comparison.overlapArtists.length > 0 ? (
                          <p className="mt-1">
                            Top shared artists:{" "}
                            {comparison.overlapArtists
                              .map(
                                (artist) =>
                                  `${artist.name} (${artist.leftCount}+${artist.rightCount})`
                              )
                              .join(", ")}
                          </p>
                        ) : null}

                        {comparison.topArtistsCombined &&
                        comparison.topArtistsCombined.length > 0 ? (
                          <p className="mt-1">
                            Most popular artists combined:{" "}
                            {comparison.topArtistsCombined
                              .map((artist) =>
                                artist.leftCount > 0 && artist.rightCount > 0
                                  ? `${artist.name} (${artist.leftCount}+${artist.rightCount})`
                                  : `${artist.name} (${artist.combinedCount})`
                              )
                              .join(", ")}
                            {comparison.topArtistsCombinedTruncated
                              ? " (showing top 12)"
                              : ""}
                          </p>
                        ) : null}

                        {comparison.overlapTrackCount !== undefined ? (
                          <p className="mt-2">
                            Overlapping songs: {comparison.overlapTrackCount}
                            {comparison.overlapTracksTruncated ? " (showing first 25)" : ""}
                          </p>
                        ) : null}

                        {comparison.overlapTracks && comparison.overlapTracks.length > 0 ? (
                          <p className="mt-1">
                            Shared songs:{" "}
                            {comparison.overlapTracks
                              .map(
                                (track) =>
                                  `${track.name} - ${track.artists.join(", ")}`
                              )
                              .join("; ")}
                          </p>
                        ) : comparison.overlapTrackCount === 0 ? (
                          <p className="mt-1">No overlapping songs for this pair.</p>
                        ) : null}
                      </td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {status ? (
        <div className="rounded-xl border border-emerald-900/60 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
          {status}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      ) : null}
    </section>
  );
}
