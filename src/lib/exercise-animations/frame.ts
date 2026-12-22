import { DEFAULT_VIEW, type ExerciseAnimation } from "./exercises";
import type { Phase } from "./moves";
import { FLOOR, drawFigure, ellipse, type Shape } from "./rig";

// One picture, back to front. The number and order of shapes is the same for
// every `t` of an exercise, so a running animation only swaps path data.
export function drawFrame(animation: ExerciseAnimation, t: number, sway: number): Shape[] {
  const figure = drawFigure(animation.pose(t, sway), animation.muscles);
  const [x, , width] = animation.view ?? DEFAULT_VIEW;
  return [
    { d: `M${x} ${FLOOR}H${x + width}V${FLOOR + 40}H${x}Z`, paint: "room" },
    { d: ellipse([figure.shadow.x, FLOOR + 2.5], figure.shadow.width, 1.8, 0), paint: "shadow" },
    ...(animation.scene?.behind ?? []),
    ...figure.behind,
    ...figure.front,
    ...(animation.scene?.front ?? []),
    ...figure.nearArms,
    ...(animation.carried?.(figure.hands, t) ?? []),
  ];
}

export function animationLength(animation: ExerciseAnimation): number {
  return animation.steps.reduce((sum, step) => sum + step.ms, 0);
}

export function stateAt(animation: ExerciseAnimation, elapsed: number): { t: number; phase: Phase; sway: number } {
  let rest = elapsed % animationLength(animation);
  let from = animation.steps[animation.steps.length - 1].to;
  for (const step of animation.steps) {
    if (rest < step.ms) {
      const p = rest / step.ms;
      const eased = p * p * p * (p * (6 * p - 15) + 10);
      return { t: from + (step.to - from) * eased, phase: step.phase, sway: Math.sin(elapsed / 420) };
    }
    rest -= step.ms;
    from = step.to;
  }
  return { t: from, phase: "hold", sway: 0 };
}

const FIGURE_PAINTS = new Set(["body", "shirt", "shorts", "shoe", "hair"]);

// The still picture, cropped to the figure so it stays readable when small.
export function drawThumbnail(animation: ExerciseAnimation): { shapes: Shape[]; viewBox: string } {
  const shapes = drawFrame(animation, animation.still, 0);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const { d } of shapes.filter((shape) => FIGURE_PAINTS.has(shape.paint))) {
    // Every path command ends with the point it draws to.
    for (const command of d.match(/[MLAQ][^MLAQZ]+/g) ?? []) {
      const [x, y] = command.slice(1).trim().split(/\s+/).slice(-2).map(Number);
      xs.push(x);
      ys.push(y);
    }
  }
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const width = Math.max(right - left + 14, ((bottom - top + 12) * 4) / 3);
  const height = (width * 3) / 4;
  return { shapes, viewBox: [(left + right - width) / 2, (top + bottom - height) / 2, width, height].map((v) => v.toFixed(1)).join(" ") };
}
