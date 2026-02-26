export class SpotifyApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type SpotifyPlaylist = {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  tracksTotal: number;
};

export type SpotifyTrackSummary = {
  id: string;
  name: string;
  artists: string[];
};

type SpotifyPlaylistsPage = {
  items: Array<{
    id: string;
    name: string;
    owner: {
      display_name?: string;
      id: string;
    };
    tracks?: {
      total?: number;
    };
  }>;
  next: string | null;
};

type SpotifyPlaylistResponse = {
  id: string;
  name: string;
};

type SpotifyPlaylistTracksPage = {
  items: Array<{
    item: {
      id: string | null;
      name?: string;
      artists?: Array<{
        name: string;
      }>;
      is_local?: boolean;
    } | null;
  }>;
  next: string | null;
};

async function spotifyGet<T>(url: string, accessToken: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    const text = await response.text();
    throw new SpotifyApiError(
      `Spotify API request failed (${response.status}): ${text || response.statusText}`,
      response.status
    );
  }

  return (await response.json()) as T;
}

export async function fetchCurrentUserPlaylists(
  accessToken: string
): Promise<SpotifyPlaylist[]> {
  const playlists: SpotifyPlaylist[] = [];
  let nextUrl: string | null =
    "https://api.spotify.com/v1/me/playlists?limit=50" +
    "&fields=items(id,name,owner(id,display_name),tracks(total)),next";

  while (nextUrl) {
    const playlistsPage: SpotifyPlaylistsPage = await spotifyGet<SpotifyPlaylistsPage>(
      nextUrl,
      accessToken
    );

    for (const playlist of playlistsPage.items) {
      const tracksTotal =
        typeof playlist.tracks?.total === "number" && Number.isFinite(playlist.tracks.total)
          ? playlist.tracks.total
          : 0;

      playlists.push({
        id: playlist.id,
        name: playlist.name,
        ownerId: playlist.owner.id,
        ownerName: playlist.owner.display_name ?? playlist.owner.id,
        tracksTotal,
      });
    }

    nextUrl = playlistsPage.next;
  }

  return playlists;
}

export async function fetchPlaylistMetadata(
  accessToken: string,
  playlistId: string
): Promise<SpotifyPlaylistResponse> {
  const url = `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}?fields=id,name`;
  return spotifyGet<SpotifyPlaylistResponse>(url, accessToken);
}

export async function fetchPlaylistTrackSummaries(
  accessToken: string,
  playlistId: string
): Promise<SpotifyTrackSummary[]> {
  const trackMap = new Map<string, SpotifyTrackSummary>();
  let nextUrl: string | null =
    `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}` +
    "/items?limit=100&fields=items(item(id,name,is_local,artists(name))),next";

  while (nextUrl) {
    const tracksPage: SpotifyPlaylistTracksPage = await spotifyGet<SpotifyPlaylistTracksPage>(
      nextUrl,
      accessToken
    );

    for (const item of tracksPage.items) {
      const trackId = item.item?.id;
      const isLocal = item.item?.is_local;

      if (!trackId || isLocal) {
        continue;
      }

      trackMap.set(trackId, {
        id: trackId,
        name: item.item?.name?.trim() || `Track ${trackId}`,
        artists:
          item.item?.artists?.map((artist) => artist.name).filter(Boolean) ?? [],
      });
    }

    nextUrl = tracksPage.next;
  }

  return Array.from(trackMap.values());
}
