import { NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth-context";
import { fetchCurrentUserPlaylists, SpotifyApiError } from "@/lib/spotify-web-api";

export async function GET() {
  const { context, error, status } = await getAuthContext({
    requireSpotifyAccessToken: true,
  });
  if (!context) {
    return NextResponse.json({ error }, { status: status ?? 401 });
  }
  if (!context.spotifyAccessToken) {
    return NextResponse.json(
      { error: "Spotify access token is missing. Please sign in again." },
      { status: 401 }
    );
  }

  try {
    const playlists = await fetchCurrentUserPlaylists(context.spotifyAccessToken);
    const ownedPlaylists = playlists
      .filter((playlist) => playlist.ownerId === context.spotifyUserId)
      .sort((a, b) => b.tracksTotal - a.tracksTotal)
      .map((playlist) => ({
        id: playlist.id,
        name: playlist.name,
        ownerName: playlist.ownerName,
        tracksTotal: playlist.tracksTotal,
      }));

    return NextResponse.json({ playlists: ownedPlaylists });
  } catch (caught) {
    if (caught instanceof SpotifyApiError) {
      return NextResponse.json(
        {
          error: caught.message,
        },
        { status: caught.status }
      );
    }

    console.error("Failed to fetch playlists", caught);
    return NextResponse.json(
      { error: "Failed to fetch playlists from Spotify." },
      { status: 500 }
    );
  }
}
