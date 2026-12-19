import { NextResponse } from "next/server";
import { withDatabase } from "@/db/client";
import { users, teamOrganizers } from "@/db/schema";
import { parseId } from "@/lib/validation";
import { eq } from "drizzle-orm";

type RouteParams = Promise<{ id: string }>;

export async function DELETE(
  request: Request,
  { params }: { params: RouteParams },
) {
  const { id }: { id: string } = await params;
  const organizerId = parseId(id);

  if (organizerId === null) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  try {
    await withDatabase((db) => db.transaction(async (tx) => {
      await tx
        .delete(teamOrganizers)
        .where(eq(teamOrganizers.organizer_id, organizerId));

      await tx.delete(users).where(eq(users.id, organizerId));
    }));

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Error deleting organizer:", err);
    return NextResponse.json(
      { error: "Failed to delete organizer" },
      { status: 500 },
    );
  }
}
