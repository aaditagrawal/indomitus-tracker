// A team with one of each dependent row. The organizer can be removed
// while the admin still has the old team and organizer IDs in the form.
let team = true;
let organizer = true;
let participant = true;
let assignment = true;
let ticket = true;
let arrival = true;
let insertedForMissingTeam = false;

export function deleteTeam() {
  if (!team) return;
  participant = false;
  assignment = false;
  ticket = false;
  arrival = false;
  team = false;
}

export function deleteOrganizer() {
  if (!organizer) return;
  assignment = false;
  organizer = false;
}

export function clearAssignments() {
  // A separate request with an intentionally empty list.
  if (!team) return;
  assignment = false;
}

export function assign() {
  if (!team || !organizer) return;
  insertedForMissingTeam = !team;
  assignment = true;
}

export const requireTeam = () => !insertedForMissingTeam;
export const requireOrganizer = () => !assignment || organizer;
export const removeTeamChildren = () => team || !(participant || assignment || ticket || arrival);
