// One assigned organizer. Two requests replace it with different singletons.
let phase = { alice: 0, bob: 0 };
let assigned = { original: true, alice: false, bob: false };
let lastSuccess: "original" | "alice" | "bob" = "original";

export function beginReplacement(writer: "alice" | "bob") {
  if (phase[writer] !== 0) return;
  phase = { ...phase, [writer]: 1 };
}

export function insertReplacement(writer: "alice" | "bob", fails: boolean) {
  if (phase[writer] !== 1) return;
  phase = { ...phase, [writer]: fails ? 3 : 2 };
  // Only committed state is visible. An insert failure rolls back the delete.
  if (!fails) {
    assigned = { original: false, alice: false, bob: false };
    assigned[writer] = true;
    lastSuccess = writer;
  }
}

export const noPartialRead = () =>
  (phase.alice !== 1 && phase.bob !== 1) || assigned.original || assigned.alice || assigned.bob;
export const failedWritePreservesSet = () =>
  phase.alice === 1 || phase.bob === 1 || assigned[lastSuccess];
export const noMergedReplacements = () =>
  !(assigned.alice && assigned.bob) && !(assigned.original && (assigned.alice || assigned.bob));
