// One initially empty room; two possible team registrations, one DELETE.
let room = true;
let teams = 0;
let staleRegistration = false;
let removedInUse = false;

// Each check runs under the same SQLite write lock as its mutation.
export function createTeam() {
  if (teams >= 2 || !room) return;
  staleRegistration = !room;
  teams += 1;
}

export function deleteRoom() {
  if (!room || teams > 0) return;
  removedInUse = teams > 0;
  room = false;
}

export const onlyExistingRooms = () => !staleRegistration;
export const preserveUsedRooms = () => !removedInUse;
