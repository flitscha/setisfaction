// Draws a running animation onto a canvas. Has no access to the page, so it
// works the same in a worker (the normal case) and on the main thread.
import { DEFAULT_VIEW, getExerciseAnimation } from "./exercises";
import { drawFrame, stateAt } from "./frame";
import type { Phase } from "./moves";
import type { Paint } from "./rig";

export type PlayerState = {
  running: boolean;
  // Canvas size in device pixels.
  width: number;
  height: number;
  colors: Record<Paint, string>;
};

// Skips every other frame of a 120 Hz screen: 60 per second already look
// smooth, and it halves the battery cost.
const MIN_FRAME_MS = 10;

export function createPlayer(name: string, canvas: HTMLCanvasElement | OffscreenCanvas, onPhase: (phase: Phase) => void) {
  const animation = getExerciseAnimation(name);
  const context = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  let state: PlayerState | null = null;
  let request = 0;
  let elapsed = 0;
  let last: number | null = null;
  let shown: Phase | null = null;

  function paint() {
    if (!animation || !context || !state) return;
    const { t, phase, sway } = stateAt(animation, elapsed);
    const [x, y, width] = animation.view ?? DEFAULT_VIEW;
    const scale = state.width / width;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
    for (const shape of drawFrame(animation, t, sway)) {
      context.fillStyle = state.colors[shape.paint];
      context.fill(new Path2D(shape.d));
    }
    if (phase !== shown) {
      shown = phase;
      onPhase(phase);
    }
  }

  function tick(now: number) {
    request = requestAnimationFrame(tick);
    if (last !== null && now - last < MIN_FRAME_MS) return;
    // Capped, so coming back to the page doesn't jump ahead.
    if (last !== null) elapsed += Math.min(now - last, 50);
    last = now;
    paint();
  }

  function stop() {
    cancelAnimationFrame(request);
    last = null;
  }

  return {
    update(next: PlayerState) {
      stop();
      state = next;
      if (canvas.width !== next.width || canvas.height !== next.height) {
        canvas.width = next.width;
        canvas.height = next.height;
      }
      if (next.running) request = requestAnimationFrame(tick);
      // Resizing clears a canvas, and the theme may have changed.
      else paint();
    },
    stop,
  };
}
