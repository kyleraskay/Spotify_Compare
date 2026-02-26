import { getPool } from "@/lib/db";

export type AppUser = {
  id: string;
  spotifyUserId: string;
  displayName: string | null;
};

export async function getAppUserBySpotifyUserId(
  spotifyUserId: string
): Promise<AppUser | null> {
  const pool = getPool();
  const result = await pool.query<AppUser>(
    `
      SELECT
        id,
        spotify_user_id AS "spotifyUserId",
        display_name AS "displayName"
      FROM users
      WHERE spotify_user_id = $1
      LIMIT 1
    `,
    [spotifyUserId]
  );

  return result.rows[0] ?? null;
}

export async function upsertAppUserBySpotifyUserId(input: {
  spotifyUserId: string;
  displayName: string | null;
  avatarUrl: string | null;
}): Promise<AppUser> {
  const pool = getPool();
  const result = await pool.query<AppUser>(
    `
      INSERT INTO users (spotify_user_id, display_name, avatar_url)
      VALUES ($1, $2, $3)
      ON CONFLICT (spotify_user_id)
      DO UPDATE SET
        display_name = EXCLUDED.display_name,
        avatar_url = EXCLUDED.avatar_url
      RETURNING
        id,
        spotify_user_id AS "spotifyUserId",
        display_name AS "displayName"
    `,
    [input.spotifyUserId, input.displayName, input.avatarUrl]
  );

  const appUser = result.rows[0];
  if (!appUser) {
    throw new Error("Failed to upsert app user.");
  }

  return appUser;
}
