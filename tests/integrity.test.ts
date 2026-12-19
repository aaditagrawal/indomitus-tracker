import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { createClient, type Client } from "@libsql/client";
import { Sqlite3Client } from "@libsql/client/sqlite3";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GET as stats } from "../src/app/api/dashboard/stats/route";
import { GET as organizers, POST as register } from "../src/app/api/organizers/route";
import { DELETE as deleteOrganizer } from "../src/app/api/organizers/[id]/route";
import { DELETE as deleteRoom, PUT as renameRoom } from "../src/app/api/rooms/[id]/route";
import { GET as teams, POST as createTeam } from "../src/app/api/teams/route";
import { GET as details, DELETE as deleteTeam } from "../src/app/api/teams/[id]/route";
import { POST as assign } from "../src/app/api/teams/[id]/organizers/route";

const previousDatabase = process.env.DB_FILE_NAME;
let directory: string;
let db: Client;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "tracker-integrity-"));
  process.env.DB_FILE_NAME = join(directory, "fixture.db");
  // init-db resets its target. Isolate both its configured path and fallback.
  const init = Bun.spawnSync([process.execPath, join(import.meta.dir, "../src/scripts/init-db.ts")], {
    cwd: directory,
    env: { DB_FILE_NAME: process.env.DB_FILE_NAME },
  });
  if (!init.success) throw new Error(init.stderr.toString());
  db = createClient({ url: `file:${process.env.DB_FILE_NAME}` });
});

afterAll(async () => {
  db?.close();
  if (previousDatabase === undefined) delete process.env.DB_FILE_NAME;
  else process.env.DB_FILE_NAME = previousDatabase;
  await rm(directory, { recursive: true, force: true });
});

beforeEach(async () => {
  await db.executeMultiple(`
    DROP TRIGGER IF EXISTS fail_insert;
    DELETE FROM team_organizers; DELETE FROM tickets; DELETE FROM arrival_events;
    DELETE FROM participants; DELETE FROM teams; DELETE FROM rooms; DELETE FROM users;
    INSERT INTO rooms VALUES (1, 'Used'), (2, 'Free');
    INSERT INTO teams VALUES (1, 'First', 1, 5);
    INSERT INTO participants (participant_id, name, team_id) VALUES (5, 'Leader', 1);
    INSERT INTO users VALUES (1, 'first', '', 'ORGANIZER'), (2, 'second', '', 'ORGANIZER'),
      (3, 'third', '', 'ORGANIZER'), (4, 'admin', '', 'ADMIN');
    INSERT INTO team_organizers VALUES (1, 1);
    INSERT INTO tickets VALUES (1, 1, 'ticket');
    INSERT INTO arrival_events VALUES (1, 1, 1, '12:00');
  `);
});

const get = new Request("http://localhost/api/teams");
const post = (data: unknown) => new Request(get.url, { method: "POST", body: JSON.stringify(data) });
// Next 15 also exposes the params synchronously for older handlers.
const context = (id = "1") => ({ params: Object.assign(Promise.resolve({ id }), { id }) });
const replace = (organizerIds: unknown[], id = "1") => assign(post({ organizerIds }), context(id));
const create = (roomId: string, ...flags: boolean[]) => createTeam(post({
  teamName: "New team", roomId,
  participants: flags.map((isLeader, index) => ({ name: `Member ${index}`, isLeader })),
}));
const removeTeam = () => deleteTeam(get, context());
const removeOrganizer = () => deleteOrganizer(get, context());

async function assignments() {
  const result = await db.execute("SELECT organizer_id FROM team_organizers ORDER BY organizer_id");
  return result.rows.map((row) => row.organizer_id);
}

// Run the competitor after the first autocommit statement, or after the
// entire request if it uses a transaction. Never interrupt a transaction.
async function interleave<T>(request: () => Promise<Response>, competitor: () => Promise<T>) {
  const execute = Sqlite3Client.prototype.execute;
  let concurrent: Promise<T> | undefined;
  Sqlite3Client.prototype.execute = async function (...args) {
    const result = await execute.apply(this, args);
    Sqlite3Client.prototype.execute = execute;
    concurrent = competitor();
    await concurrent;
    return result;
  };
  try {
    const response = await request();
    Sqlite3Client.prototype.execute = execute;
    return [response, await (concurrent ?? competitor())] as const;
  } finally {
    Sqlite3Client.prototype.execute = execute;
  }
}

test("non-decimal or partial IDs cannot target another row", async () => {
  const bad = context("1x");
  const results = [
    await details(get, bad), await renameRoom(post({ roomName: "Other" }), bad),
    await teams(new Request(`${get.url}?organizerId=1.5`)), await create("1x", true),
    await replace([2], "1x"), await deleteOrganizer(get, bad),
    await deleteTeam(get, bad), await deleteRoom(get, bad),
  ];
  expect(results.map((response) => response.status)).toEqual(Array(8).fill(400));
  expect(await assignments()).toEqual([1]);
});

test("one to three participants must designate exactly one leader", async () => {
  for (const flags of [[], [false], [true, true], [false, true, true], [true, false, false, false]]) {
    expect((await create("1", ...flags)).status).toBe(400);
  }
  const response = await create("1", false, true, false);
  expect(response.status).toBe(200);
  const { teamId } = await response.json();
  const team = await (await details(get, context(String(teamId)))).json();
  expect(team.participants.map((p: { is_leader: boolean }) => p.is_leader)).toEqual([false, true, false]);
});

test("a stale room selection creates neither a team nor participants", async () => {
  expect((await deleteRoom(get, context("2"))).status).toBe(200);
  expect((await create("2", true)).status).toBe(400);
  expect(await (await stats()).json()).toEqual({ totalTeams: 1, totalParticipants: 1 });
});

test("room deletion and team registration cannot both commit", async () => {
  const [deleted, created] = await interleave(() => deleteRoom(get, context("2")), () => create("2", true));
  expect([deleted.status, created.status].sort()).toEqual([200, 400]);
  expect((await deleteRoom(get, context())).status).toBe(400);
});

test("only one registration claims an unused email", async () => {
  const signup = () => register(post({ email: "new@example.org", password: "fixture" }));
  const [a, b] = await interleave(signup, signup);
  expect([a.status, b.status].sort()).toEqual([200, 400]);
  expect((await db.execute("SELECT id FROM users WHERE email = 'new@example.org'")).rows).toHaveLength(1);
});

test("team deletion removes all its children and preserves other teams", async () => {
  await db.executeMultiple(`
    INSERT INTO teams VALUES (2, 'Other', 1, 6);
    INSERT INTO participants (participant_id, name, team_id) VALUES (6, 'Other', 2);
    INSERT INTO team_organizers VALUES (2, 1);
    INSERT INTO tickets VALUES (2, 2, 'other');
    INSERT INTO arrival_events VALUES (2, 2, 1, '13:00');
  `);
  expect((await removeTeam()).status).toBe(200);
  for (const table of ["teams", "participants", "team_organizers", "tickets", "arrival_events"]) {
    expect((await db.execute(`SELECT team_id FROM ${table}`)).rows.map((row) => row.team_id)).toEqual([2]);
  }
  expect((await removeTeam()).status).toBe(404);
});

test("assignments require an existing team", async () => {
  await removeTeam();
  expect((await replace([1])).status).toBe(404);
  expect(await assignments()).toEqual([]);
});

test("a stale organizer selection cannot recreate a deleted mapping", async () => {
  await removeOrganizer();
  expect((await replace([1])).status).toBe(400);
  expect(await assignments()).toEqual([]);
});

test("invalid or duplicate assignments leave the old set intact", async () => {
  for (const ids of [[2, 99], [2, 2], ["2"], [2.5], [null]]) {
    expect((await replace(ids)).status).toBe(400);
    expect(await assignments()).toEqual([1]);
  }
});

test("replacement is never visible as an empty set", async () => {
  const [response, visible] = await interleave(() => replace([2]), assignments);
  expect(response.status).toBe(200);
  expect([[1], [2]]).toContainEqual(visible);
  expect(await assignments()).toEqual([2]);
});

test("a failed insert rolls back the previous assignments", async () => {
  await db.execute(`CREATE TRIGGER fail_insert BEFORE INSERT ON team_organizers
    BEGIN SELECT RAISE(ABORT, 'forced rollback'); END`);
  const response = await replace([2]).catch(() => null);
  expect(await assignments()).toEqual([1]);
  expect(response?.status).toBe(500);
});

test("two replacements cannot produce the union of both sets", async () => {
  const [a, b] = await interleave(() => replace([2]), () => replace([3]));
  expect([a.status, b.status]).toEqual([200, 200]);
  expect([[2], [3]]).toContainEqual(await assignments());
});

test("Next route params can resolve asynchronously; an empty list clears assignments", async () => {
  const response = await assign(post({ organizerIds: [2, 3] }), { params: Promise.resolve({ id: "1" }) });
  expect(response.status).toBe(200);
  expect(await assignments()).toEqual([2, 3]);
  expect((await replace([])).status).toBe(200);
  expect(await assignments()).toEqual([]);
});

test("dashboard counts come from one snapshot", async () => {
  const [response, deleted] = await interleave(stats, removeTeam);
  expect(deleted.status).toBe(200);
  expect(await response.json()).toEqual({ totalTeams: 1, totalParticipants: 1 });
});

test("team counts come from the same snapshot as the list", async () => {
  const [response, deleted] = await interleave(() => teams(get), removeTeam);
  expect(deleted.status).toBe(200);
  expect((await response.json())[0].participant_count).toBe(1);
});

test("team details include the leader and organizers from the same snapshot", async () => {
  const [response, deleted] = await interleave(() => details(get, context()), removeTeam);
  expect(deleted.status).toBe(200);
  const team = await response.json();
  expect(team.participants).toHaveLength(1);
  expect(team.participants[0].is_leader).toBe(true);
  expect(team.assignedOrganizers).toEqual([{ id: 1, email: "first" }]);
});

test("organizer team counts are consistent with the returned users", async () => {
  const [response, deleted] = await interleave(organizers, removeOrganizer);
  expect(deleted.status).toBe(200);
  const rows = await response.json();
  expect(rows.map((row: { teamsCount: number }) => row.teamsCount)).toEqual([1, 0, 0, 0]);
});
