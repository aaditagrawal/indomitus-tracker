import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { withDatabase } from "@/db/client";
import { teamOrganizers, teams, users } from "@/db/schema";
import { parseId } from "@/lib/validation";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const teamId = parseId((await params).id);
  if (teamId === null) {
    return NextResponse.json({ error: "Invalid team ID" }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const organizerIds: number[] = body?.organizerIds;
  if (
    !Array.isArray(organizerIds) ||
    organizerIds.some((id) => typeof id !== "number" || parseId(id) === null) ||
    new Set(organizerIds).size !== organizerIds.length
  ) {
    return NextResponse.json(
      { error: "Invalid organizer IDs" },
      { status: 400 },
    );
  }

  try {
    return await withDatabase((db) => db.transaction(async (tx) => {
      const team = await tx.select({ id: teams.team_id }).from(teams)
        .where(eq(teams.team_id, teamId)).get();
      if (!team) {
        return NextResponse.json({ error: "Team not found" }, { status: 404 });
      }

      if (organizerIds.length) {
        const eligible = await tx.select({ id: users.id }).from(users).where(and(
          inArray(users.id, organizerIds),
          inArray(users.role, ["ORGANIZER", "ADMIN"]),
        ));
        if (eligible.length !== organizerIds.length) {
          return NextResponse.json({ error: "Invalid organizer IDs" }, { status: 400 });
        }
      }

      await tx.delete(teamOrganizers).where(eq(teamOrganizers.team_id, teamId));
      if (organizerIds.length) {
        await tx.insert(teamOrganizers).values(organizerIds.map((organizerId) => ({
          team_id: teamId,
          organizer_id: organizerId,
        })));
      }

      return NextResponse.json({
        success: true,
        message: "Team organizers updated successfully",
      });
    }));
  } catch (error) {
    console.error("Error updating team organizers:", error);
    return NextResponse.json({ error: "Failed to update team organizers" }, { status: 500 });
  }
}
