import { NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth-context";
import { getRoomByCode, isRoomMember, listRoomMembers } from "@/lib/rooms";

type Params = {
  params: Promise<{
    code: string;
  }>;
};

export async function GET(_request: Request, { params }: Params) {
  const { context, error, status } = await getAuthContext();
  if (!context) {
    return NextResponse.json({ error }, { status: status ?? 401 });
  }

  const { code } = await params;
  const room = await getRoomByCode(code);

  if (!room) {
    return NextResponse.json({ error: "Room not found." }, { status: 404 });
  }

  const allowed = await isRoomMember(room.id, context.appUser.id);
  if (!allowed) {
    return NextResponse.json({ error: "You are not a member of this room." }, { status: 403 });
  }

  const members = await listRoomMembers(room.id);

  return NextResponse.json({ room, members });
}
