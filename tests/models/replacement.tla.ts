// One assigned organizer. Two requests replace it with different singletons.
let phase = { alice: 0, bob: 0 };
let assigned = { original: true, alice: false, bob: false };
let lastSuccess: "original" | "alice" | "bob" = "original";

export function clearPrevious(writer: "alice" | "bob") {
  if (phase[writer] !== 0) return;
  phase[writer] = 1;
  assigned = { original: false, alice: false, bob: false };
}

export function insertReplacement(writer: "alice" | "bob", fails: boolean) {
  if (phase[writer] !== 1) return;
  phase[writer] = fails ? 3 : 2;
  if (!fails) {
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
