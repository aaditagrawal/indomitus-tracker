import { NextResponse } from "next/server";
import { withDatabase } from "@/db/client";
import { rooms, teams } from "@/db/schema";
import { parseId } from "@/lib/validation";
import { eq } from "drizzle-orm";

type RouteParams = Promise<{ id: string }>;

export async function PUT(
  request: Request,
  { params }: { params: RouteParams },
) {
  try {
    const { id } = await params;
    const roomId = parseId(id);
    if (roomId === null) {
      return NextResponse.json({ error: "Invalid room ID" }, { status: 400 });
    }

    const { roomName } = await request.json();
    if (!roomName) {
      return NextResponse.json(
        { error: "Room name is required" },
        { status: 400 },
      );
    }

    const result = await withDatabase((db) => db
      .update(rooms)
      .set({ room_name: roomName })
      .where(eq(rooms.room_id, roomId))
      .returning());

    if (result.length === 0) {
      return NextResponse.json({ error: "Room not found" }, { status: 404 });
    }

    return NextResponse.json(result[0]);
  } catch (error) {
    console.error("Error updating room:", error);
    return NextResponse.json(
      { error: "Failed to update room" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: RouteParams },
) {
  try {
    const { id } = await params;
    const roomId = parseId(id);
    if (roomId === null) {
      return NextResponse.json({ error: "Invalid room ID" }, { status: 400 });
    }

    const result = await withDatabase((db) => db.transaction(async (tx) => {
      const team = await tx.select({ id: teams.team_id }).from(teams)
        .where(eq(teams.room_id, roomId)).limit(1).get();
      if (team) return null;
      return tx.delete(rooms).where(eq(rooms.room_id, roomId)).returning();
    }));

    if (!result) {
      return NextResponse.json(
        { error: "Cannot delete room that is assigned to teams" },
        { status: 400 },
      );
    }

    if (result.length === 0) {
      return NextResponse.json({ error: "Room not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: "Room deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting room:", error);
    return NextResponse.json(
      { error: "Failed to delete room" },
      { status: 500 },
    );
  }
}
