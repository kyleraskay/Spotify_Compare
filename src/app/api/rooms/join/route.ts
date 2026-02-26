import { NextRequest, NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth-context";
import { joinRoomByCode, normalizeRoomCodeInput } from "@/lib/rooms";

export async function POST(request: NextRequest) {
  const { context, error, status } = await getAuthContext();
  if (!context) {
    return NextResponse.json({ error }, { status: status ?? 401 });
  }

  let roomCode = "";

  try {
    const body = (await request.json()) as { code?: string };
    roomCode = normalizeRoomCodeInput(body.code ?? "");
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!roomCode) {
    return NextResponse.json({ error: "Room code is required." }, { status: 400 });
  }

  const room = await joinRoomByCode(roomCode, context.appUser.id);
  if (!room) {
    return NextResponse.json({ error: "Room not found." }, { status: 404 });
  }

  return NextResponse.json({ room });
}
