import type { NextAuthOptions } from "next-auth";
import SpotifyProvider from "next-auth/providers/spotify";

import {
  upsertSpotifyIdentityAndTokens,
  updateSpotifyTokensBySpotifyUserId,
} from "@/lib/spotify-auth-store";
import { refreshSpotifyAccessToken } from "@/lib/spotify";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set.`);
  }

  return value;
}

const spotifyScopes = [
  "user-read-email",
  "user-read-private",
  "playlist-read-private",
  "playlist-read-collaborative",
].join(" ");

const spotifyChecks =
  process.env.NODE_ENV === "development" ? (["none"] as const) : (["state"] as const);

export const authOptions: NextAuthOptions = {
  providers: [
    SpotifyProvider({
      clientId: requireEnv("SPOTIFY_CLIENT_ID"),
      clientSecret: requireEnv("SPOTIFY_CLIENT_SECRET"),
      checks: [...spotifyChecks],
      authorization: {
        params: {
          scope: spotifyScopes,
          show_dialog: "true",
        },
      },
    }),
  ],
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/",
    error: "/",
  },
  debug: process.env.NODE_ENV === "development",
  secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
  callbacks: {
    async jwt({ token, account, user }) {
      if (account?.provider === "spotify" && account.access_token) {
        token.spotifyAccessToken = account.access_token;
        token.spotifyRefreshToken = account.refresh_token;
        token.spotifyExpiresAt =
          typeof account.expires_at === "number"
            ? account.expires_at * 1000
            : undefined;
        token.spotifyUserId = account.providerAccountId;
        token.spotifyScope = account.scope ?? spotifyScopes;
        token.spotifyError = undefined;

        try {
          await upsertSpotifyIdentityAndTokens({
            spotifyUserId: account.providerAccountId,
            displayName: user?.name ?? null,
            avatarUrl: user?.image ?? null,
            accessToken: account.access_token,
            refreshToken: account.refresh_token ?? null,
            expiresAt:
              typeof account.expires_at === "number"
                ? new Date(account.expires_at * 1000)
                : null,
            scope: account.scope ?? spotifyScopes,
          });
        } catch (error) {
          console.error("Failed to persist Spotify auth data", error);
          token.spotifyError = "PersistAuthError";
        }

        return token;
      }

      if (
        token.spotifyExpiresAt &&
        Date.now() < token.spotifyExpiresAt - 60_000
      ) {
        return token;
      }

      if (!token.spotifyAccessToken) {
        return token;
      }

      if (!token.spotifyRefreshToken || !token.spotifyUserId) {
        token.spotifyError = "MissingRefreshToken";
        return token;
      }

      try {
        const refreshed = await refreshSpotifyAccessToken(token.spotifyRefreshToken);

        token.spotifyAccessToken = refreshed.accessToken;
        token.spotifyExpiresAt = Date.now() + refreshed.expiresIn * 1000;
        token.spotifyRefreshToken = refreshed.refreshToken ?? token.spotifyRefreshToken;
        token.spotifyScope = refreshed.scope ?? token.spotifyScope ?? spotifyScopes;
        token.spotifyError = undefined;

        await updateSpotifyTokensBySpotifyUserId({
          spotifyUserId: token.spotifyUserId,
          accessToken: refreshed.accessToken,
          refreshToken: refreshed.refreshToken ?? null,
          expiresAt: new Date(token.spotifyExpiresAt),
          scope: token.spotifyScope ?? spotifyScopes,
        });
      } catch (error) {
        console.error("Spotify refresh failed", error);
        token.spotifyError = "RefreshAccessTokenError";
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.spotifyUserId = token.spotifyUserId;
      }

      session.spotify = {
        accessToken: token.spotifyAccessToken,
        expiresAt: token.spotifyExpiresAt,
        error: token.spotifyError,
      };

      return session;
    },
  },
};
