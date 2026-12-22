// Timing and postures shared by several exercises.
import { move, type Point, type Pose } from "./rig";

// What to do right now, as tempo: that fits presses, pulls and stretches alike.
export type Phase = "down" | "up" | "hold" | "start" | "release";
export type Step = { to: number; ms: number; phase: Phase };

// Lowering first (push-ups, squats); t = 1 is the bottom.
export const lowerFirst: Step[] = [
  { to: 1, ms: 1700, phase: "down" },
  { to: 1, ms: 350, phase: "down" },
  { to: 0, ms: 1100, phase: "up" },
  { to: 0, ms: 450, phase: "up" },
];
// Lifting first (pull-ups, raises); t = 1 is the top.
export const liftFirst: Step[] = [
  { to: 1, ms: 1100, phase: "up" },
  { to: 1, ms: 400, phase: "up" },
  { to: 0, ms: 1700, phase: "down" },
  { to: 0, ms: 400, phase: "down" },
];

// Standing figure built from the floor up.
export function standing(ankle: Point, shin: number, thigh: number, torso: number, rest: Pick<Pose, "arm"> & Partial<Pose>): Pose {
  const hip = move(move(ankle, shin, 24), thigh, 25);
  return { hip, torso, leg: { to: ankle, bend: -1, toe: 0 }, ...rest };
}
