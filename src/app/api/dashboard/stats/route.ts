import { NextResponse } from "next/server";
import { withDatabase } from "@/db/client";
import { teams, participants } from "@/db/schema";
import { count } from "drizzle-orm";

export async function GET() {
  try {
    const totals = await withDatabase((db) => db.select({
      totalTeams: count(),
      totalParticipants: db.$count(participants),
    }).from(teams).get());

    return NextResponse.json(totals);
  } catch (error) {
    console.error("Error fetching dashboard stats:", error);
    return NextResponse.json(
      { error: "Failed to fetch dashboard statistics" },
      { status: 500 },
    );
  }
}
