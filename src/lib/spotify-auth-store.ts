import { getPool } from "@/lib/db";
import { encryptSecret } from "@/lib/token-crypto";

type PersistSpotifyAuthInput = {
  spotifyUserId: string;
  displayName: string | null;
  avatarUrl: string | null;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  scope: string;
};

type UpdateSpotifyTokensInput = {
  spotifyUserId: string;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  scope: string;
};

export async function upsertSpotifyIdentityAndTokens(
  input: PersistSpotifyAuthInput
): Promise<void> {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const userResult = await client.query<{ id: string }>(
      `
        INSERT INTO users (spotify_user_id, display_name, avatar_url)
        VALUES ($1, $2, $3)
        ON CONFLICT (spotify_user_id)
        DO UPDATE SET
          display_name = EXCLUDED.display_name,
          avatar_url = EXCLUDED.avatar_url
        RETURNING id
      `,
      [input.spotifyUserId, input.displayName, input.avatarUrl]
    );

    const userId = userResult.rows[0]?.id;
    if (!userId) {
      throw new Error("Failed to persist Spotify user.");
    }

    await client.query(
      `
        INSERT INTO spotify_tokens (user_id, access_token, refresh_token, expires_at, scope)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (user_id)
        DO UPDATE SET
          access_token = EXCLUDED.access_token,
          refresh_token = COALESCE(EXCLUDED.refresh_token, spotify_tokens.refresh_token),
          expires_at = EXCLUDED.expires_at,
          scope = EXCLUDED.scope,
          updated_at = NOW()
      `,
      [
        userId,
        input.accessToken,
        encryptSecret(input.refreshToken),
        input.expiresAt,
        input.scope,
      ]
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function updateSpotifyTokensBySpotifyUserId(
  input: UpdateSpotifyTokensInput
): Promise<void> {
  const pool = getPool();

  await pool.query(
    `
      UPDATE spotify_tokens AS st
      SET
        access_token = $1,
        refresh_token = COALESCE($2, st.refresh_token),
        expires_at = $3,
        scope = $4,
        updated_at = NOW()
      FROM users AS u
      WHERE st.user_id = u.id
        AND u.spotify_user_id = $5
    `,
    [
      input.accessToken,
      encryptSecret(input.refreshToken),
      input.expiresAt,
      input.scope,
      input.spotifyUserId,
    ]
  );
}
