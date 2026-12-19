import { NextResponse } from "next/server";
import { withDatabase } from "@/db/client";
import { arrivalEvents, participants, rooms, teamOrganizers, teams, tickets, users } from "@/db/schema";
import { parseId } from "@/lib/validation";
import { eq } from "drizzle-orm";

type RouteParams = Promise<{ id: string }>;

export async function GET(
  request: Request,
  { params }: { params: RouteParams },
) {
  try {
    const { id }: { id: string } = await params;
    const teamId = parseId(id);

    if (teamId === null) {
      return NextResponse.json({ error: "Invalid team ID" }, { status: 400 });
    }

    // libSQL runs a batch in one transaction, so all three reads see the same team.
    const [[team], teamParticipants, assignedOrganizers] = await withDatabase((db) => db.batch([
      db.select({
        team_id: teams.team_id,
        team_name: teams.team_name,
        room_id: teams.room_id,
        room_name: rooms.room_name,
        team_leader_id: teams.team_leader_id,
      }).from(teams)
        .leftJoin(rooms, eq(teams.room_id, rooms.room_id))
        .where(eq(teams.team_id, teamId)),
      db.select({
        participant_id: participants.participant_id,
        name: participants.name,
        email: participants.email,
        phone_number: participants.phone_number,
        college: participants.college,
      }).from(participants).where(eq(participants.team_id, teamId)),
      db.select({ id: users.id, email: users.email })
        .from(teamOrganizers)
        .innerJoin(users, eq(teamOrganizers.organizer_id, users.id))
        .where(eq(teamOrganizers.team_id, teamId)),
    ]));

    if (!team) {
      return NextResponse.json({ error: "Team not found" }, { status: 404 });
    }

    return NextResponse.json({
      ...team,
      participants: teamParticipants.map((participant) => ({
        ...participant,
        is_leader: participant.participant_id === team.team_leader_id,
      })),
      assignedOrganizers,
    });
  } catch (error) {
    console.error("Error fetching team details:", error);
    return NextResponse.json(
      { error: "Failed to fetch team details" },
      { status: 500 },
    );
  }
}

// DELETE method to delete a team
export async function DELETE(
  request: Request,
  { params }: { params: RouteParams },
) {
  try {
    const { id }: { id: string } = await params;
    const teamId = parseId(id);

    if (teamId === null) {
      return NextResponse.json({ error: "Invalid team ID" }, { status: 400 });
    }

    const result = await withDatabase((db) => db.transaction(async (tx) => {
      await tx.delete(participants).where(eq(participants.team_id, teamId));
      await tx.delete(teamOrganizers).where(eq(teamOrganizers.team_id, teamId));
      await tx.delete(tickets).where(eq(tickets.team_id, teamId));
      await tx.delete(arrivalEvents).where(eq(arrivalEvents.team_id, teamId));
      return tx.delete(teams).where(eq(teams.team_id, teamId)).returning();
    }));

    if (result.length === 0) {
      return NextResponse.json({ error: "Team not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: "Team deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting team:", error);
    return NextResponse.json(
      { error: "Failed to delete team" },
      { status: 500 },
    );
  }
}
