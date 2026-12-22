export type SetValues = { reps: number | null; timeSeconds: number | null; weightKg: number | null };

const FIELDS = [
  ["reps", ""],
  ["timeSeconds", "s"],
  ["weightKg", "kg"],
] as const;

// How a logged set compares with what the plan asked for: "12/10" means twelve
// done where ten were planned, a lone "10" that it was exactly as planned (or
// nothing was planned). `result` is null when there's nothing to compare, or
// when one value is over and another under.
export function compareWithTarget(logged: SetValues, target: SetValues): { label: string; result: "over" | "under" | "met" | null } {
  const parts: string[] = [];
  let over = false;
  let under = false;
  let compared = false;
  for (const [field, unit] of FIELDS) {
    const actual = logged[field];
    const planned = target[field];
    if (actual === null) continue;
    parts.push(planned === null || planned === actual ? `${actual}${unit}` : `${actual}/${planned}${unit}`);
    if (planned === null) continue;
    compared = true;
    if (actual > planned) over = true;
    if (actual < planned) under = true;
  }
  const result = over && under ? null : over ? "over" : under ? "under" : compared ? "met" : null;
  return { label: parts.join(" · "), result };
}
