import { NextRequest, NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth-context";
import {
  getRoomByCode,
  isRoomMember,
  upsertRoomPlaylistSnapshot,
} from "@/lib/rooms";
import {
  fetchPlaylistMetadata,
  fetchPlaylistTrackSummaries,
  SpotifyApiError,
} from "@/lib/spotify-web-api";

type Params = {
  params: Promise<{
    code: string;
  }>;
};

export async function POST(request: NextRequest, { params }: Params) {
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

  const { code } = await params;
  const room = await getRoomByCode(code);

  if (!room) {
    return NextResponse.json({ error: "Room not found." }, { status: 404 });
  }

  const allowed = await isRoomMember(room.id, context.appUser.id);
  if (!allowed) {
    return NextResponse.json({ error: "You are not a member of this room." }, { status: 403 });
  }

  let playlistId = "";

  try {
    const body = (await request.json()) as { playlistId?: string };
    playlistId = body.playlistId?.trim() ?? "";
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!playlistId) {
    return NextResponse.json({ error: "playlistId is required." }, { status: 400 });
  }

  try {
    const [playlist, trackSummaries] = await Promise.all([
      fetchPlaylistMetadata(context.spotifyAccessToken, playlistId),
      fetchPlaylistTrackSummaries(context.spotifyAccessToken, playlistId),
    ]);

    const trackIds = trackSummaries.map((track) => track.id);

    const snapshot = await upsertRoomPlaylistSnapshot({
      roomId: room.id,
      userId: context.appUser.id,
      playlistId,
      playlistName: playlist.name,
      trackIds,
      trackDetails: trackSummaries,
    });

    return NextResponse.json({ snapshot });
  } catch (caught) {
    if (caught instanceof SpotifyApiError) {
      if (caught.status === 403) {
        return NextResponse.json(
          {
            error:
              "Spotify denied access to this playlist. Select a playlist owned by the signed-in account.",
          },
          { status: 403 }
        );
      }

      return NextResponse.json({ error: caught.message }, { status: caught.status });
    }

    console.error("Failed to sync playlist", caught);
    return NextResponse.json({ error: "Failed to sync playlist." }, { status: 500 });
  }
}
