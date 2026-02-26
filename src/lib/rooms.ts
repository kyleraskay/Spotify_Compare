import { randomBytes } from "node:crypto";

import { getPool } from "@/lib/db";

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_LENGTH = 6;
const ROOM_CODE_ATTEMPTS = 8;

export type RoomRecord = {
  id: string;
  code: string;
  name: string | null;
  ownerUserId: string;
  createdAt: Date;
};

export type RoomMemberRecord = {
  userId: string;
  spotifyUserId: string;
  displayName: string;
  joinedAt: Date;
  isOwner: boolean;
  playlistId: string | null;
  playlistName: string | null;
  trackCount: number | null;
  syncedAt: Date | null;
};

export type RoomMemberSnapshot = {
  userId: string;
  displayName: string;
  trackIds: string[];
  trackDetails: Array<{
    id: string;
    name: string;
    artists: string[];
  }>;
};

export type ComparisonRecord = {
  leftUserId: string;
  leftName: string;
  rightUserId: string;
  rightName: string;
  jaccard: number;
  overlapCount: number;
  unionCount: number;
  computedAt: Date;
};

type UpsertSnapshotInput = {
  roomId: string;
  userId: string;
  playlistId: string;
  playlistName: string;
  trackIds: string[];
  trackDetails: Array<{
    id: string;
    name: string;
    artists: string[];
  }>;
};

type UpsertComparisonInput = {
  roomId: string;
  leftUserId: string;
  rightUserId: string;
  jaccard: number;
  overlapCount: number;
  unionCount: number;
};

function generateRoomCode(): string {
  const bytes = randomBytes(ROOM_CODE_LENGTH);
  let code = "";

  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }

  return code;
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

export async function createRoomWithOwner(
  ownerUserId: string,
  name: string | null
): Promise<RoomRecord> {
  const pool = getPool();

  for (let attempt = 0; attempt < ROOM_CODE_ATTEMPTS; attempt += 1) {
    const code = generateRoomCode();
    const roomResult = await pool.query<RoomRecord>(
      `
        INSERT INTO rooms (code, owner_user_id, name)
        VALUES ($1, $2, $3)
        ON CONFLICT (code) DO NOTHING
        RETURNING
          id,
          code,
          name,
          owner_user_id AS "ownerUserId",
          created_at AS "createdAt"
      `,
      [code, ownerUserId, name]
    );

    const room = roomResult.rows[0];
    if (!room) {
      continue;
    }

    await pool.query(
      `
        INSERT INTO room_members (room_id, user_id)
        VALUES ($1, $2)
        ON CONFLICT (room_id, user_id) DO NOTHING
      `,
      [room.id, ownerUserId]
    );

    return room;
  }

  throw new Error("Failed to generate a unique room code.");
}

export async function getRoomByCode(code: string): Promise<RoomRecord | null> {
  const pool = getPool();
  const normalized = normalizeCode(code);
  const result = await pool.query<RoomRecord>(
    `
      SELECT
        id,
        code,
        name,
        owner_user_id AS "ownerUserId",
        created_at AS "createdAt"
      FROM rooms
      WHERE code = $1
      LIMIT 1
    `,
    [normalized]
  );

  return result.rows[0] ?? null;
}

export async function joinRoomByCode(
  code: string,
  userId: string
): Promise<RoomRecord | null> {
  const room = await getRoomByCode(code);

  if (!room) {
    return null;
  }

  const pool = getPool();
  await pool.query(
    `
      INSERT INTO room_members (room_id, user_id)
      VALUES ($1, $2)
      ON CONFLICT (room_id, user_id) DO NOTHING
    `,
    [room.id, userId]
  );

  return room;
}

export async function isRoomMember(
  roomId: string,
  userId: string
): Promise<boolean> {
  const pool = getPool();
  const result = await pool.query<{ isMember: boolean }>(
    `
      SELECT EXISTS (
        SELECT 1
        FROM room_members
        WHERE room_id = $1
          AND user_id = $2
      ) AS "isMember"
    `,
    [roomId, userId]
  );

  return result.rows[0]?.isMember ?? false;
}

export async function listRoomMembers(roomId: string): Promise<RoomMemberRecord[]> {
  const pool = getPool();
  const result = await pool.query<RoomMemberRecord>(
    `
      SELECT
        u.id AS "userId",
        u.spotify_user_id AS "spotifyUserId",
        COALESCE(u.display_name, 'Unknown') AS "displayName",
        rm.joined_at AS "joinedAt",
        (u.id = r.owner_user_id) AS "isOwner",
        rps.playlist_id AS "playlistId",
        rps.playlist_name AS "playlistName",
        rps.track_count AS "trackCount",
        rps.synced_at AS "syncedAt"
      FROM room_members rm
      JOIN users u ON u.id = rm.user_id
      JOIN rooms r ON r.id = rm.room_id
      LEFT JOIN room_playlist_snapshots rps
        ON rps.room_id = rm.room_id
       AND rps.user_id = rm.user_id
      WHERE rm.room_id = $1
      ORDER BY rm.joined_at ASC
    `,
    [roomId]
  );

  return result.rows;
}

export async function upsertRoomPlaylistSnapshot(
  input: UpsertSnapshotInput
): Promise<{ playlistId: string; playlistName: string; trackCount: number; syncedAt: Date }> {
  const pool = getPool();
  const result = await pool.query<{
    playlistId: string;
    playlistName: string;
    trackCount: number;
    syncedAt: Date;
  }>(
    `
      INSERT INTO room_playlist_snapshots (
        room_id,
        user_id,
        playlist_id,
        playlist_name,
        track_ids,
        track_details,
        track_count
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (room_id, user_id)
      DO UPDATE SET
        playlist_id = EXCLUDED.playlist_id,
        playlist_name = EXCLUDED.playlist_name,
        track_ids = EXCLUDED.track_ids,
        track_details = EXCLUDED.track_details,
        track_count = EXCLUDED.track_count,
        synced_at = NOW()
      RETURNING
        playlist_id AS "playlistId",
        playlist_name AS "playlistName",
        track_count AS "trackCount",
        synced_at AS "syncedAt"
    `,
    [
      input.roomId,
      input.userId,
      input.playlistId,
      input.playlistName,
      input.trackIds,
      JSON.stringify(input.trackDetails),
      input.trackIds.length,
    ]
  );

  const snapshot = result.rows[0];
  if (!snapshot) {
    throw new Error("Failed to save playlist snapshot.");
  }

  return snapshot;
}

export async function getRoomMemberSnapshots(
  roomId: string
): Promise<RoomMemberSnapshot[]> {
  const pool = getPool();
  const result = await pool.query<RoomMemberSnapshot>(
    `
      SELECT
        u.id AS "userId",
        COALESCE(u.display_name, 'Unknown') AS "displayName",
        rps.track_ids AS "trackIds",
        COALESCE(rps.track_details, '[]'::jsonb) AS "trackDetails"
      FROM room_members rm
      JOIN users u ON u.id = rm.user_id
      JOIN room_playlist_snapshots rps
        ON rps.room_id = rm.room_id
       AND rps.user_id = rm.user_id
      WHERE rm.room_id = $1
      ORDER BY rm.joined_at ASC
    `,
    [roomId]
  );

  return result.rows;
}

export async function upsertComparison(input: UpsertComparisonInput): Promise<void> {
  const pool = getPool();

  await pool.query(
    `
      INSERT INTO comparisons (
        room_id,
        left_user_id,
        right_user_id,
        jaccard,
        overlap_count,
        union_count
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (room_id, left_user_id, right_user_id)
      DO UPDATE SET
        jaccard = EXCLUDED.jaccard,
        overlap_count = EXCLUDED.overlap_count,
        union_count = EXCLUDED.union_count,
        computed_at = NOW()
    `,
    [
      input.roomId,
      input.leftUserId,
      input.rightUserId,
      input.jaccard,
      input.overlapCount,
      input.unionCount,
    ]
  );
}

export async function getRoomComparisons(roomId: string): Promise<ComparisonRecord[]> {
  const pool = getPool();
  const result = await pool.query<ComparisonRecord>(
    `
      SELECT
        c.left_user_id AS "leftUserId",
        COALESCE(ul.display_name, 'Unknown') AS "leftName",
        c.right_user_id AS "rightUserId",
        COALESCE(ur.display_name, 'Unknown') AS "rightName",
        c.jaccard::float8 AS "jaccard",
        c.overlap_count AS "overlapCount",
        c.union_count AS "unionCount",
        c.computed_at AS "computedAt"
      FROM comparisons c
      JOIN users ul ON ul.id = c.left_user_id
      JOIN users ur ON ur.id = c.right_user_id
      WHERE c.room_id = $1
      ORDER BY c.jaccard DESC, c.overlap_count DESC, c.computed_at DESC
    `,
    [roomId]
  );

  return result.rows;
}

export function normalizeRoomCodeInput(value: string): string {
  return normalizeCode(value);
}
