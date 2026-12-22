// Shared by the server router and the UI, so it must stay free of hooks.
export const MUSCLES = [
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "core",
  "glutes",
  "quads",
  "hamstrings",
  "calves",
] as const;
export type Muscle = (typeof MUSCLES)[number];

// Suggestions that fill in the free-text reason with one tap.
export const SKIP_REASONS = ["sore", "pain", "tired", "no_time", "no_motivation", "no_equipment"] as const;
export const MAX_NOTE_LENGTH = 500;

export const DEFAULT_STEP_GOAL = 8000;

// Gaps outside this window aren't rest: shorter means several sets were
// logged in one go afterward, longer means a new session or a long break.
export const MIN_REST_SECONDS = 30;
export const MAX_REST_SECONDS = 20 * 60;

export function medianRestSeconds(performedAt: Date[]): number | null {
  const gaps = performedAt
    .slice(1)
    .map((date, i) => (date.getTime() - performedAt[i].getTime()) / 1000)
    .filter((gap) => gap >= MIN_REST_SECONDS && gap <= MAX_REST_SECONDS)
    .sort((a, b) => a - b);
  if (gaps.length === 0) return null;
  const middle = Math.floor(gaps.length / 2);
  return Math.round(gaps.length % 2 === 1 ? gaps[middle] : (gaps[middle - 1] + gaps[middle]) / 2);
}
