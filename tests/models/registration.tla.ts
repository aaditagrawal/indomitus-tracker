// Two POST /organizers requests for the same, initially unused email.
let phase = { alice: 0, bob: 0 };
let accounts = 0;

export function hashPassword(writer: "alice" | "bob") {
  if (phase[writer] !== 0) return;
  phase = { ...phase, [writer]: 1 };
}

export function insertUser(writer: "alice" | "bob") {
  if (phase[writer] !== 1) return;
  phase = { ...phase, [writer]: 2 };
  if (accounts !== 0) return;
  accounts += 1;
}

export const uniqueEmail = () => accounts <= 1;
