// One team, one leader, one assigned organizer. Each read competes with
// deletion of its parent. A response must describe one committed snapshot.
type View = "dashboard" | "teams" | "detail" | "organizers";
let view: View | "idle" = "idle";
let present = true;
let header = false;
let child = false;
let finished = false;

export function readParent(kind: View) {
  if (view !== "idle") return;
  view = kind;
  header = present;
}

export function deleteParent() {
  if (!present) return;
  present = false;
}

export function readChild() {
  if (view === "idle" || finished) return;
  // Participant count, participant list, or organizer's assigned team count.
  child = present;
  finished = true;
}

export const dashboardTotals = () => !finished || view !== "dashboard" || header === child;
export const teamCounts = () => !finished || view !== "teams" || header === child;
export const teamDetails = () => !finished || view !== "detail" || header === child;
export const organizerCounts = () => !finished || view !== "organizers" || header === child;
