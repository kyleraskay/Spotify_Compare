"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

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
                {playlist.name}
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
          <div className="mt-5 space-y-4">
            {comparisons.map((comparison) => (
              <article
                className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-5"
                key={`${comparison.leftUserId}-${comparison.rightUserId}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-zinc-400">Pair</p>
                    <h4 className="mt-1 text-lg font-semibold text-zinc-100">
                      {comparison.leftName}
                      <span className="mx-2 text-zinc-500">vs</span>
                      {comparison.rightName}
                    </h4>
                  </div>
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-right">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-emerald-200">
                      Similarity
                    </p>
                    <p className="text-2xl font-semibold text-emerald-300">
                      {formatPercent(comparison.jaccard)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2">
                    <p className="text-[11px] uppercase tracking-[0.12em] text-zinc-400">
                      Shared songs
                    </p>
                    <p className="mt-1 text-lg font-semibold text-zinc-100">
                      {comparison.overlapTrackCount ?? comparison.overlapCount}
                    </p>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2">
                    <p className="text-[11px] uppercase tracking-[0.12em] text-zinc-400">
                      Song union
                    </p>
                    <p className="mt-1 text-lg font-semibold text-zinc-100">
                      {comparison.unionCount}
                    </p>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2">
                    <p className="text-[11px] uppercase tracking-[0.12em] text-zinc-400">
                      Shared artists
                    </p>
                    <p className="mt-1 text-lg font-semibold text-zinc-100">
                      {comparison.overlapArtistCount ?? 0}
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid gap-4 xl:grid-cols-2">
                  <section className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <h5 className="text-sm font-semibold text-zinc-100">Shared songs</h5>
                      {comparison.overlapTrackCount !== undefined ? (
                        <span className="rounded-full border border-zinc-700 px-2 py-0.5 text-xs text-zinc-300">
                          {comparison.overlapTrackCount}
                        </span>
                      ) : null}
                    </div>

                    {comparison.overlapTracks && comparison.overlapTracks.length > 0 ? (
                      <div className="mt-3 max-h-60 space-y-2 overflow-auto pr-1">
                        {comparison.overlapTracks.map((track) => (
                          <div
                            className="rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2"
                            key={track.id}
                          >
                            <p className="text-sm font-medium text-zinc-100">{track.name}</p>
                            <p className="mt-0.5 text-xs text-zinc-400">
                              {track.artists.join(", ") || "Unknown artist"}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-zinc-400">
                        No overlapping songs for this pair.
                      </p>
                    )}

                    {comparison.overlapTracksTruncated ? (
                      <p className="mt-3 text-xs text-zinc-500">Showing first 25 shared songs.</p>
                    ) : null}
                  </section>

                  <section className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <h5 className="text-sm font-semibold text-zinc-100">Overlapping artists</h5>
                        {comparison.overlapArtistCount !== undefined ? (
                          <span className="rounded-full border border-zinc-700 px-2 py-0.5 text-xs text-zinc-300">
                            {comparison.overlapArtistCount}
                          </span>
                        ) : null}
                      </div>

                      {comparison.overlapArtists && comparison.overlapArtists.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {comparison.overlapArtists.map((artist) => (
                            <span
                              className="rounded-full border border-emerald-800/60 bg-emerald-950/40 px-2.5 py-1 text-xs text-emerald-100"
                              key={artist.name}
                            >
                              {artist.name} ({artist.leftCount}+{artist.rightCount})
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-3 text-sm text-zinc-400">
                          No shared artists found between these playlists.
                        </p>
                      )}

                      {comparison.overlapArtistsTruncated ? (
                        <p className="mt-3 text-xs text-zinc-500">Showing top 12 shared artists.</p>
                      ) : null}
                    </div>

                    <div className="mt-4 border-t border-zinc-800 pt-4">
                      <h5 className="text-sm font-semibold text-zinc-100">Top artists combined</h5>
                      {comparison.topArtistsCombined && comparison.topArtistsCombined.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {comparison.topArtistsCombined.map((artist) => (
                            <span
                              className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200"
                              key={artist.name}
                            >
                              {artist.name} ({artist.combinedCount})
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-3 text-sm text-zinc-400">
                          Run comparison to see combined artist popularity.
                        </p>
                      )}

                      {comparison.topArtistsCombinedTruncated ? (
                        <p className="mt-3 text-xs text-zinc-500">
                          Showing top 12 combined artists.
                        </p>
                      ) : null}
                    </div>
                  </section>
                </div>
              </article>
            ))}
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
