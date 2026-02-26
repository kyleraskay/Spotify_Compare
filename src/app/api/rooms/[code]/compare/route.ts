import { NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth-context";
import {
  getRoomByCode,
  getRoomMemberSnapshots,
  isRoomMember,
  upsertComparison,
} from "@/lib/rooms";

type Params = {
  params: Promise<{
    code: string;
  }>;
};

type SharedTrack = {
  id: string;
  name: string;
  artists: string[];
};

type ArtistCount = {
  name: string;
  count: number;
};

type SharedArtist = {
  name: string;
  leftCount: number;
  rightCount: number;
  combinedCount: number;
};

type ComputedComparison = {
  leftUserId: string;
  leftName: string;
  rightUserId: string;
  rightName: string;
  jaccard: number;
  overlapCount: number;
  unionCount: number;
  overlapTracks: SharedTrack[];
  overlapTrackCount: number;
  overlapTracksTruncated: boolean;
  overlapArtists: SharedArtist[];
  overlapArtistCount: number;
  overlapArtistsTruncated: boolean;
  topArtistsCombined: SharedArtist[];
  topArtistsCombinedTruncated: boolean;
};

type TrackLookup = Map<
  string,
  {
    id: string;
    name: string;
    artists: string[];
  }
>;

const OVERLAP_TRACK_LIMIT = 25;
const OVERLAP_ARTIST_LIMIT = 12;
const TOP_ARTIST_LIMIT = 12;

function canonicalPair(
  leftUserId: string,
  leftName: string,
  rightUserId: string,
  rightName: string
): { leftUserId: string; leftName: string; rightUserId: string; rightName: string } {
  if (leftUserId <= rightUserId) {
    return { leftUserId, leftName, rightUserId, rightName };
  }

  return {
    leftUserId: rightUserId,
    leftName: rightName,
    rightUserId: leftUserId,
    rightName: leftName,
  };
}

function getOverlapIds(a: Set<string>, b: Set<string>): string[] {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  const overlaps: string[] = [];

  for (const id of small) {
    if (large.has(id)) {
      overlaps.push(id);
    }
  }

  return overlaps;
}

function toNumber(value: number): number {
  return Number(value.toFixed(5));
}

function toTrackLookup(
  trackDetails: Array<{ id: string; name: string; artists: string[] }>
): TrackLookup {
  const map: TrackLookup = new Map();

  for (const detail of trackDetails) {
    if (!detail?.id) {
      continue;
    }

    map.set(detail.id, {
      id: detail.id,
      name: detail.name || `Track ${detail.id}`,
      artists: Array.isArray(detail.artists) ? detail.artists : [],
    });
  }

  return map;
}

function buildArtistCounts(trackIds: string[], trackLookup: TrackLookup): Map<string, ArtistCount> {
  const counts = new Map<string, ArtistCount>();

  for (const trackId of trackIds) {
    const track = trackLookup.get(trackId);
    if (!track) {
      continue;
    }

    for (const artistName of new Set(track.artists)) {
      const key = artistName.trim().toLowerCase();
      if (!key) {
        continue;
      }

      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, {
          name: artistName,
          count: 1,
        });
      }
    }
  }

  return counts;
}

function buildOverlapArtists(
  leftArtistCounts: Map<string, ArtistCount>,
  rightArtistCounts: Map<string, ArtistCount>
): SharedArtist[] {
  const sharedArtists: SharedArtist[] = [];

  for (const [artistKey, leftArtist] of leftArtistCounts.entries()) {
    const rightArtist = rightArtistCounts.get(artistKey);
    if (!rightArtist) {
      continue;
    }

    sharedArtists.push({
      name: leftArtist.name,
      leftCount: leftArtist.count,
      rightCount: rightArtist.count,
      combinedCount: leftArtist.count + rightArtist.count,
    });
  }

  sharedArtists.sort(
    (a, b) => b.combinedCount - a.combinedCount || a.name.localeCompare(b.name)
  );

  return sharedArtists;
}

function buildTopCombinedArtists(
  leftArtistCounts: Map<string, ArtistCount>,
  rightArtistCounts: Map<string, ArtistCount>
): SharedArtist[] {
  const union = new Map<string, SharedArtist>();

  for (const [artistKey, leftArtist] of leftArtistCounts.entries()) {
    const rightArtist = rightArtistCounts.get(artistKey);
    union.set(artistKey, {
      name: leftArtist.name,
      leftCount: leftArtist.count,
      rightCount: rightArtist?.count ?? 0,
      combinedCount: leftArtist.count + (rightArtist?.count ?? 0),
    });
  }

  for (const [artistKey, rightArtist] of rightArtistCounts.entries()) {
    if (union.has(artistKey)) {
      continue;
    }

    union.set(artistKey, {
      name: rightArtist.name,
      leftCount: 0,
      rightCount: rightArtist.count,
      combinedCount: rightArtist.count,
    });
  }

  const combined = Array.from(union.values());
  combined.sort((a, b) => b.combinedCount - a.combinedCount || a.name.localeCompare(b.name));

  return combined;
}

function buildOverlapTracks(
  overlapTrackIds: string[],
  leftLookup: TrackLookup,
  rightLookup: TrackLookup
): SharedTrack[] {
  const tracks = overlapTrackIds.map((trackId) => {
    const track = leftLookup.get(trackId) ?? rightLookup.get(trackId);

    return {
      id: trackId,
      name: track?.name ?? `Track ${trackId}`,
      artists: track?.artists ?? [],
    };
  });

  tracks.sort((a, b) => a.name.localeCompare(b.name));
  return tracks;
}

function computeComparisons(
  snapshots: Array<{
    userId: string;
    displayName: string;
    trackIds: string[];
    trackDetails: Array<{ id: string; name: string; artists: string[] }>;
  }>
): ComputedComparison[] {
  const computed: ComputedComparison[] = [];

  for (let i = 0; i < snapshots.length; i += 1) {
    for (let j = i + 1; j < snapshots.length; j += 1) {
      const left = snapshots[i];
      const right = snapshots[j];

      const leftSet = new Set(left.trackIds);
      const rightSet = new Set(right.trackIds);
      const overlapTrackIds = getOverlapIds(leftSet, rightSet);

      const overlapCount = overlapTrackIds.length;
      const unionCount = leftSet.size + rightSet.size - overlapCount;
      const jaccard = unionCount > 0 ? overlapCount / unionCount : 0;

      const pair = canonicalPair(
        left.userId,
        left.displayName,
        right.userId,
        right.displayName
      );

      const leftLookup = toTrackLookup(left.trackDetails);
      const rightLookup = toTrackLookup(right.trackDetails);

      const overlapTracks = buildOverlapTracks(overlapTrackIds, leftLookup, rightLookup);
      const leftArtistCounts = buildArtistCounts(left.trackIds, leftLookup);
      const rightArtistCounts = buildArtistCounts(right.trackIds, rightLookup);

      const overlapArtists = buildOverlapArtists(leftArtistCounts, rightArtistCounts);
      const topArtistsCombined = buildTopCombinedArtists(
        leftArtistCounts,
        rightArtistCounts
      );

      computed.push({
        ...pair,
        jaccard: toNumber(jaccard),
        overlapCount,
        unionCount,
        overlapTrackCount: overlapTracks.length,
        overlapTracks: overlapTracks.slice(0, OVERLAP_TRACK_LIMIT),
        overlapTracksTruncated: overlapTracks.length > OVERLAP_TRACK_LIMIT,
        overlapArtistCount: overlapArtists.length,
        overlapArtists: overlapArtists.slice(0, OVERLAP_ARTIST_LIMIT),
        overlapArtistsTruncated: overlapArtists.length > OVERLAP_ARTIST_LIMIT,
        topArtistsCombined: topArtistsCombined.slice(0, TOP_ARTIST_LIMIT),
        topArtistsCombinedTruncated: topArtistsCombined.length > TOP_ARTIST_LIMIT,
      });
    }
  }

  computed.sort((a, b) => b.jaccard - a.jaccard || b.overlapCount - a.overlapCount);

  return computed;
}

async function resolveAuthorizedRoom(code: string, appUserId: string) {
  const room = await getRoomByCode(code);
  if (!room) {
    return {
      room: null,
      response: NextResponse.json({ error: "Room not found." }, { status: 404 }),
    };
  }

  const allowed = await isRoomMember(room.id, appUserId);
  if (!allowed) {
    return {
      room: null,
      response: NextResponse.json(
        { error: "You are not a member of this room." },
        { status: 403 }
      ),
    };
  }

  return { room, response: null };
}

export async function GET(_request: Request, { params }: Params) {
  try {
    const { context, error, status } = await getAuthContext();
    if (!context) {
      return NextResponse.json({ error }, { status: status ?? 401 });
    }

    const { code } = await params;
    const { room, response } = await resolveAuthorizedRoom(code, context.appUser.id);
    if (!room) {
      return response ?? NextResponse.json({ error: "Room access failed." }, { status: 500 });
    }

    const snapshots = await getRoomMemberSnapshots(room.id);
    if (snapshots.length < 2) {
      return NextResponse.json({ comparisons: [] });
    }

    const comparisons = computeComparisons(snapshots);
    return NextResponse.json({ comparisons });
  } catch (caught) {
    console.error("Failed to compute comparison details", caught);
    return NextResponse.json(
      { error: "Failed to compute comparison details." },
      { status: 500 }
    );
  }
}

export async function POST(_request: Request, { params }: Params) {
  try {
    const { context, error, status } = await getAuthContext();
    if (!context) {
      return NextResponse.json({ error }, { status: status ?? 401 });
    }

    const { code } = await params;
    const { room, response } = await resolveAuthorizedRoom(code, context.appUser.id);
    if (!room) {
      return response ?? NextResponse.json({ error: "Room access failed." }, { status: 500 });
    }

    const snapshots = await getRoomMemberSnapshots(room.id);
    if (snapshots.length < 2) {
      return NextResponse.json(
        { error: "At least two members need synced playlists to compare." },
        { status: 400 }
      );
    }

    const comparisons = computeComparisons(snapshots);

    for (const comparison of comparisons) {
      await upsertComparison({
        roomId: room.id,
        leftUserId: comparison.leftUserId,
        rightUserId: comparison.rightUserId,
        jaccard: comparison.jaccard,
        overlapCount: comparison.overlapCount,
        unionCount: comparison.unionCount,
      });
    }

    return NextResponse.json({
      comparisons,
      computedAt: new Date().toISOString(),
    });
  } catch (caught) {
    console.error("Failed to run comparison", caught);
    return NextResponse.json({ error: "Failed to compare playlists." }, { status: 500 });
  }
}
