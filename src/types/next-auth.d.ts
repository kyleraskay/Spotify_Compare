import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & {
      spotifyUserId?: string;
    };
    spotify?: {
      accessToken?: string;
      expiresAt?: number;
      error?: string;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    spotifyAccessToken?: string;
    spotifyRefreshToken?: string;
    spotifyExpiresAt?: number;
    spotifyUserId?: string;
    spotifyScope?: string;
    spotifyError?: string;
  }
}
