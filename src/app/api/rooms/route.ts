import { NextRequest, NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth-context";
import { createRoomWithOwner } from "@/lib/rooms";

export async function POST(request: NextRequest) {
  const { context, error, status } = await getAuthContext();
  if (!context) {
    return NextResponse.json({ error }, { status: status ?? 401 });
  }

  let roomName: string | null = null;

  try {
    const body = (await request.json()) as { name?: string };
    roomName = body.name?.trim() ? body.name.trim().slice(0, 80) : null;
  } catch {
    roomName = null;
  }

  try {
    const room = await createRoomWithOwner(context.appUser.id, roomName);
    return NextResponse.json({ room });
  } catch (caught) {
    console.error("Failed to create room", caught);
    return NextResponse.json({ error: "Failed to create room." }, { status: 500 });
  }
}
