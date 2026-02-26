type RefreshSpotifyResponse = {
  accessToken: string;
  expiresIn: number;
  refreshToken?: string;
  scope?: string;
};

type SpotifyRefreshApiResponse = {
  access_token?: string;
  token_type?: string;
  scope?: string;
  expires_in?: number;
  refresh_token?: string;
  error?: string;
  error_description?: string;
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set.`);
  }

  return value;
}

export async function refreshSpotifyAccessToken(
  refreshToken: string
): Promise<RefreshSpotifyResponse> {
  const clientId = requireEnv("SPOTIFY_CLIENT_ID");
  const clientSecret = requireEnv("SPOTIFY_CLIENT_SECRET");

  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
    cache: "no-store",
  });

  const body = (await response.json()) as SpotifyRefreshApiResponse;

  if (!response.ok || !body.access_token || !body.expires_in) {
    throw new Error(
      body.error_description ?? body.error ?? "Failed to refresh Spotify access token."
    );
  }

  return {
    accessToken: body.access_token,
    expiresIn: body.expires_in,
    refreshToken: body.refresh_token,
    scope: body.scope,
  };
}
