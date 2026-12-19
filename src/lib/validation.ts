export function parseId(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0 || String(id) !== String(value)) return null;
  return id;
}

export function leaderIndexOf(participants: { isLeader: boolean }[]): number {
  const flags = participants.map((participant) => participant?.isLeader);
  const index = flags.indexOf(true);
  return flags.lastIndexOf(true) === index ? index : -1;
}
