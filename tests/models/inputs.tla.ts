import { leaderIndexOf, parseId } from "../../src/lib/validation";

// Numeric path/query IDs and the room selected in POST /teams.
let input = "";
let parsed: number | null = null;

export function requestId(value: "" | "1" | "2" | "10" | "1x" | "1.5" | "-1" | "0" | "0x10") {
  input = value;
  parsed = parseId(value);
}

export const exactId = () =>
  parsed === (input === "1" ? 1 : input === "2" ? 2 : input === "10" ? 10 : null);

// Both add-team forms send one isLeader flag per participant.
let flags: boolean[] = [];
let leader = -1;

export function nominate(values: boolean[]) {
  flags = values;
  const participants = values.map((isLeader) => ({ isLeader }));
  leader = leaderIndexOf(participants);
}

export const singleLeader = () => flags.filter((flag) => flag).length === 1
  ? leader >= 0 && flags[leader]
  : leader === -1;
