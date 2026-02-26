import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth-options";
import {
  AppUser,
  getAppUserBySpotifyUserId,
  upsertAppUserBySpotifyUserId,
} from "@/lib/users";

export type AuthContext = {
  appUser: AppUser;
  spotifyAccessToken?: string;
  spotifyUserId: string;
};

type AuthContextOptions = {
  requireSpotifyAccessToken?: boolean;
};

export async function getAuthContext(
  options: AuthContextOptions = {}
): Promise<{
  context: AuthContext | null;
  error?: string;
  status?: number;
}> {
  const session = await getServerSession(authOptions);
  const spotifyUserId = session?.user?.spotifyUserId;

  if (!session || !spotifyUserId) {
    return {
      context: null,
      error: "Unauthorized",
      status: 401,
    };
  }

  let appUser = await getAppUserBySpotifyUserId(spotifyUserId);
  if (!appUser) {
    try {
      appUser = await upsertAppUserBySpotifyUserId({
        spotifyUserId,
        displayName: session.user?.name ?? null,
        avatarUrl: session.user?.image ?? null,
      });
    } catch (caught) {
      console.error("Failed to upsert app user from session", caught);
      return {
        context: null,
        error: "No app user found for this Spotify account.",
        status: 403,
      };
    }
  }

  const spotifyAccessToken = session.spotify?.accessToken;
  if (options.requireSpotifyAccessToken && !spotifyAccessToken) {
    return {
      context: null,
      error: "Spotify access token is missing. Please sign in again.",
      status: 401,
    };
  }

  return {
    context: {
      appUser,
      spotifyAccessToken,
      spotifyUserId,
    },
  };
}
