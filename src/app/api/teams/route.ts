import { NextResponse } from "next/server";
import { count, eq, inArray } from "drizzle-orm";
import { withDatabase } from "@/db/client";
import { teams, rooms, participants, teamOrganizers } from "@/db/schema";
import { leaderIndexOf, parseId } from "@/lib/validation";

interface TeamParticipant {
  name: string;
  email: string | null;
  phone: string | null;
  college: string | null;
  gender: string | null;
  discordId: string | null;
  isLeader: boolean;
}

interface CreateTeamData {
  teamName: string;
  roomId: string;
  participants: TeamParticipant[];
}

/** Return teams with room details and participant totals, optionally filtered by organizer. */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const organizerId = parseId(searchParams.get("organizerId"));
    if (searchParams.has("organizerId") && organizerId === null) {
      return NextResponse.json({ error: "Invalid organizer ID" }, { status: 400 });
    }

    const result = await withDatabase((db) => {
      const assignedTeams = organizerId === null ? undefined : db
        .select({ teamId: teamOrganizers.team_id })
        .from(teamOrganizers)
        .where(eq(teamOrganizers.organizer_id, organizerId));

      return db
        .select({
          team_id: teams.team_id,
          team_name: teams.team_name,
          room_id: teams.room_id,
          room_name: rooms.room_name,
          team_leader_id: teams.team_leader_id,
          participant_count: count(participants.participant_id),
        })
        .from(teams)
        .leftJoin(rooms, eq(teams.room_id, rooms.room_id))
        .leftJoin(participants, eq(teams.team_id, participants.team_id))
        .where(assignedTeams && inArray(teams.team_id, assignedTeams))
        .groupBy(teams.team_id);
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Error fetching teams:", error);
    return NextResponse.json(
      { error: "Failed to fetch teams" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const data: CreateTeamData = await request.json();
    const { teamName, participants: teamParticipants } = data;
    const roomId = parseId(data.roomId);

    if (
      !teamName ||
      roomId === null ||
      !Array.isArray(teamParticipants) ||
      teamParticipants.length < 1 ||
      teamParticipants.length > 3 ||
      teamParticipants.some((p) => !p?.name || typeof p.isLeader !== "boolean")
    ) {
      return NextResponse.json(
        {
          error:
            "Missing required data or invalid number of participants (1-3 allowed)",
        },
        { status: 400 },
      );
    }

    const leaderIndex = leaderIndexOf(teamParticipants);
    if (leaderIndex === -1) {
      return NextResponse.json(
        { error: "Exactly one team leader must be designated" },
        { status: 400 },
      );
    }

    const result = await withDatabase((db) => db.transaction(async (tx) => {
      const room = await tx.select({ id: rooms.room_id }).from(rooms)
        .where(eq(rooms.room_id, roomId)).get();
      if (!room) return null;

      const teamResult = await tx
        .insert(teams)
        .values({
          team_name: teamName,
          room_id: roomId,
          // Set team_leader_id to null initially, will update after creating participants
          team_leader_id: null,
        })
        .returning();

      const teamId = teamResult[0].team_id;

      // Create all participants
      const participantPromises = teamParticipants.map(
        async (p: TeamParticipant) => {
          return await tx
            .insert(participants)
            .values({
              name: p.name,
              email: p.email || null,
              phone_number: p.phone || null,
              college: p.college || null,
              gender: p.gender || null, // Add gender
              discord_id: p.discordId || null, // Add discordId
              team_id: teamId,
            })
            .returning();
        },
      );

      const createdParticipants = await Promise.all(participantPromises);

      // Update team with leader ID
      const leaderId = createdParticipants[leaderIndex][0].participant_id;
      await tx
        .update(teams)
        .set({ team_leader_id: leaderId })
        .where(eq(teams.team_id, teamId));

      return {
        teamId,
        message: "Team created successfully",
      };
    }));

    if (!result) {
      return NextResponse.json({ error: "Room not found" }, { status: 400 });
    }
    return NextResponse.json(result);
  } catch (error) {
    console.error("Error creating team:", error);
    return NextResponse.json(
      { error: "Failed to create team" },
      { status: 500 },
    );
  }
}
