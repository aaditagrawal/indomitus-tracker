// A team with one of each dependent row. The organizer can be removed
// while the admin still has the old team and organizer IDs in the form.
let team = true;
let organizer = true;
let participant = true;
let assignment = true;
let ticket = true;
let arrival = true;
let replacing = false;
let insertedForMissingTeam = false;

export function deleteTeam() {
  if (!team) return;
  participant = false;
  team = false;
}

export function deleteOrganizer() {
  if (!organizer) return;
  assignment = false;
  organizer = false;
}

export function clearAssignments() {
  if (replacing) return;
  assignment = false;
  replacing = true;
}

export function assign() {
  if (!replacing) return;
  insertedForMissingTeam = !team;
  assignment = true;
  replacing = false;
}

export const requireTeam = () => !insertedForMissingTeam;
export const requireOrganizer = () => !assignment || organizer;
export const removeTeamChildren = () => team || !(participant || assignment || ticket || arrival);
