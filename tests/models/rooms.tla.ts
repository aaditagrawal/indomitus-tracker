// One initially empty room; two possible team registrations, one DELETE.
let room = true;
let teams = 0;
let checkedEmpty = false;
let staleRegistration = false;
let removedInUse = false;

export function createTeam() {
  if (teams >= 2) return;
  // POST /teams commits its insert, participants and leader in one transaction.
  staleRegistration = !room;
  teams += 1;
}

export function checkEmpty() {
  if (!room || checkedEmpty || teams > 0) return;
  checkedEmpty = true;
}

export function deleteRoom() {
  if (!checkedEmpty) return;
  removedInUse = teams > 0;
  room = false;
  checkedEmpty = false;
}

export const onlyExistingRooms = () => !staleRegistration;
export const preserveUsedRooms = () => !removedInUse;
