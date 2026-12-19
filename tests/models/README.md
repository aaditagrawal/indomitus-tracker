# Tracker API safety checks

The six TLA-ts models check 15 safety properties. The baseline fails all 15. The fixed routes pass the corresponding SQLite regression tests, and the fixed models pass the same properties.

## Replay both revisions

Run from the PR checkout with Node 26.15.1, npm and Bun 1.4.4. The first commit adds only models and tests to `48c4968`; its application source is unchanged. Each model runs separately because a multi-file invocation can stop at the first failure. `-continue` prints additional counterexamples within a model.

```sh
git worktree add --detach ../tracker-before 1a85fd87af1fe932f080874f7c047583fd8c3e98
check_tracker() (
  bun install --frozen-lockfile || exit 1
  for f in tests/models/*.tla.ts; do
    rc=0
    npx --yes tla@0.0.22 "$f" -frame -continue -noTE || rc=$?
    echo "$f: exit $rc"
    test "$rc" -eq "$1" || exit 1
  done
  bun test
)
(cd ../tracker-before && check_tracker 12)  # expected: 17 fail, 2 pass
check_tracker 0                            # expected: 19 pass
```

The tests use the real handlers, the initialization script and a temporary SQLite file. `interleave` runs another operation after the first standalone SQL statement, or after the request if it has no such statement. Transactions and batches use separate driver methods. A trigger aborts an insert to exercise rollback; its error in the passing test log is expected. The tests also cover promised route params and intentionally clearing the organizer list.

## The searches exhausted these bounds

Counts are generated states / distinct states / depth. Every queue drained. No model exports were skipped. Counts across separate models do not describe a combined state space.

| Model | Bound and initial state | Before | After |
| --- | --- | ---: | ---: |
| [inputs](inputs.tla.ts) | 9 ID strings and all 15 boolean lists of length 0–3, initially empty | 3241 / 135 / 3 | 3241 / 135 / 3 |
| [references](references.tla.ts) | 1 team, participant, organizer, mapping, ticket and arrival, all present; deletes and assignment changes | 27 / 15 / 6 | 12 / 5 / 3 |
| [registration](registration.tla.ts) | 2 writers, 1 unused email, 1 attempt each | 11 / 9 / 5 | 13 / 9 / 5 |
| [replacement](replacement.tla.ts) | 1 original assignment, 2 writers replacing with distinct singletons, success or insert failure each | 29 / 23 / 5 | 25 / 17 / 5 |
| [rooms](rooms.tla.ts) | 1 empty room, up to 2 creations and 1 deletion | 12 / 12 / 5 | 4 / 4 / 3 |
| [snapshots](snapshots.tla.ts) | 1 team with 1 leader and 1 assigned organizer, 1 of 4 reads and 1 parent deletion | 30 / 30 / 4 | 14 / 14 / 3 |

## Each failed property has a route-level witness

TLA-ts reports generated `ProgramCode` positions. The table maps action names and values to the **baseline** under `src/app/api/`, where each path ends in `/route.ts`. Arrows are steps in order. A and B are `alice` and `bob`. The last column points to [the regression tests](../integrity.test.ts). Multiple bad states can violate the same rule: `-continue` printed 130 reports across the 15 rules.

| Property | Counterexample and result | Baseline route lines | Test line |
| --- | --- | --- | ---: |
| `exactId` | `requestId("1x")` → selects row 1. Also `1.5` → 1, `0x10` → 16 with default radix, `0` → 0 and `-1` → −1. | `teams`:49,138; `teams/[id]`:17,101; `teams/[id]/organizers`:20; `rooms/[id]`:15,62; `organizers/[id]`:20 | 92 |
| `singleLeader` | `nominate([true,true])` → index 0 wins despite two nominations. Every 3-flag list with at least two true flags fails too. | `teams`:113–123,166–171 | 104 |
| `removeTeamChildren` | `deleteTeam` → participant gone, mapping, ticket and arrival still present. The mapping affects organizer counts even without a team. | `teams/[id]`:113–125; `organizers`:34–46 | 134 |
| `requireTeam` | `deleteTeam` → `clearAssignments` → `assign` → mapping points to a missing team. | `teams/[id]`:114–125; `teams/[id]/organizers`:39–49 | 149 |
| `requireOrganizer` | `deleteOrganizer` → `clearAssignments` → `assign` → stale form restores a deleted organizer's mapping. | `organizers/[id]`:28–34; `teams/[id]/organizers`:39–49 | 155 |
| `uniqueEmail` | `checkEmail(A)` → `checkEmail(B)` → `insertUser(A)` → `insertUser(B)` → two accounts. | `organizers`:95–120 | 127 |
| `noPartialRead` | `clearPrevious(A)` → an observer can already see `[]` before insertion. | `teams/[id]/organizers`:39–48 | 168 |
| `failedWritePreservesSet` | `clearPrevious(A)` → `insertReplacement(A,true)` fails → original set lost. | `teams/[id]/organizers`:39–48 | 175 |
| `noMergedReplacements` | Clear A → clear B → insert A → insert B → both singletons survive. | `teams/[id]/organizers`:39–48 | 183 |
| `onlyExistingRooms` | `checkEmpty` → `deleteRoom` → `createTeam` → a stale room ID commits. | `rooms/[id]`:73–91; `teams`:132–142 | 115 |
| `preserveUsedRooms` | `checkEmpty` → `createTeam` → `deleteRoom` → the newly occupied room disappears. | `rooms/[id]`:73–91; `teams`:132–177 | 121 |
| `dashboardTotals` | `readParent("dashboard")` → delete team → `readChild` → 1 team, 0 participants. | `dashboard/stats`:16–24 | 197 |
| `teamCounts` | `readParent("teams")` → delete team → `readChild` → listed team has count 0 instead of 1. | `teams`:35–77 | 203 |
| `teamDetails` | `readParent("detail")` → delete team → `readChild` → leader ID but no participants. | `teams/[id]`:29–73 | 209 |
| `organizerCounts` | `readParent("organizers")` → delete organizer → `readChild` → returned organizer now has 0 teams instead of 1. | `organizers`:17–47 | 218 |

## What the checks establish

The fixed input model imports [the production ID and leader helpers](../../src/lib/validation.ts). Baseline inputs reproduce `parseInt` and `findIndex`. Valid IDs here are canonical positive decimal safe integers. The two team forms designate one leader. Assignment IDs are distinct numbers; the schema allows ORGANIZER and ADMIN. The registration check compares exact email strings.

The other five files are hand-written models of async handlers, not executions of Next.js or SQL by TLA-ts. They split standalone statements and treat a committed transaction, SELECT or batch as a single visible action. The fixed models move the guards and effects together to match the route changes. In particular, libSQL 0.18's local write transaction uses `BEGIN IMMEDIATE`; its default batch uses a deferred transaction. The checks assume isolated reads, serial writes, rollback on abort, and the initialized schema. The SQLite tests check those mappings on specific schedules; there is no machine-checked refinement from SQL to the models.

These are safety checks, with no fairness, liveness or deadlock claim. They do not cover arbitrary inputs, more actors, unrelated UI or authentication behavior, external writers, lock retries, crashes or distributed databases. The changes prevent new inconsistencies through the checked routes. They do not migrate or repair pre-existing rows.
