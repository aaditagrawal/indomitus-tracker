import { NextResponse } from "next/server";
import { count, eq, inArray } from "drizzle-orm";
import { withDatabase } from "@/db/client";
import { teamOrganizers, users } from "@/db/schema";
import { hashPassword } from "@/lib/auth";

export async function GET() {
  try {
    const organizers = await withDatabase((db) => db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        teamsCount: count(teamOrganizers.team_id),
      })
      .from(users)
      .leftJoin(teamOrganizers, eq(teamOrganizers.organizer_id, users.id))
      .where(inArray(users.role, ["ORGANIZER", "ADMIN", "SUPERADMIN"]))
      .groupBy(users.id));

    return NextResponse.json(organizers);
  } catch (error) {
    console.error("Error fetching organizers:", error);
    return NextResponse.json(
      { error: "Failed to fetch organizers" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const data = await request.json();
    const { email, password, role } = data;

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 },
      );
    }

    // Default to ORGANIZER if role not specified
    const userRole = role || "ORGANIZER";

    // Only allow creating ORGANIZER or ADMIN roles
    if (userRole !== "ORGANIZER" && userRole !== "ADMIN") {
      return NextResponse.json(
        { error: "Invalid role specified" },
        { status: 400 },
      );
    }

    // For creating ADMIN accounts, we should check if the current user is a SUPERADMIN
    // Since we don't have session middleware, we need to get this from request headers
    // In a real app, this would be handled by authentication middleware
    // For now, we'll trust the client-side checks (not ideal for production)

    const hashedPassword = await hashPassword(password);
    const user = await withDatabase((db) => db.transaction(async (tx) => {
      const existingUser = await tx.select({ id: users.id }).from(users)
        .where(eq(users.email, email)).limit(1).get();
      if (existingUser) return null;

      return tx.insert(users)
        .values({ email, password: hashedPassword, role: userRole })
        .returning({ id: users.id, email: users.email, role: users.role })
        .get();
    }));

    if (!user) {
      return NextResponse.json(
        { error: "Email already exists" },
        { status: 400 },
      );
    }

    return NextResponse.json(user);
  } catch (error) {
    console.error("Error creating user:", error);
    return NextResponse.json(
      { error: "Failed to create user" },
      { status: 500 },
    );
  }
}
