// Everything the figure trains on, from dip bars to gym machines.
import { FLOOR, bar, circle, ellipse, mix, move, tube, type Paint, type Point, type Shape } from "./rig";

export type Scene = { behind?: Shape[]; front?: Shape[] };

export const line = (a: Point, b: Point, w: number, paint: Paint): Shape => ({ d: bar(a, b, w), paint });

export const DIP_BAR = FLOOR - 54;

export function dipBars(x1: number, x2: number): Scene {
  const one = (dx: number, dy: number, paint: Paint): Shape[] => {
    const top = DIP_BAR + dy;
    const foot = FLOOR - 1.5 + dy;
    const [a, b] = [x1 + dx, x2 + dx];
    return [
      { d: tube([[a - 5, foot], [a - 3, top + 9], [a - 0.5, top + 2.5], [a + 6, top], [b - 6, top], [b + 0.5, top + 2.5], [b + 3, top + 9], [b + 5, foot]], Array(8).fill(1.7)), paint },
      line([a - 9, foot], [a - 1, foot], 1.7, paint),
      line([b + 1, foot], [b + 9, foot], 1.7, paint),
    ];
  };
  return { behind: one(5, -4, "metal-far"), front: one(0, 0, "metal") };
}

export const PARALLETTE = FLOOR - 15;

export function parallettes(x: number, length = 30): Scene {
  const one = (dx: number, dy: number, metal: Paint): Shape[] => {
    const [a, b, top, foot] = [x - length / 2 + dx, x + length / 2 + dx, PARALLETTE + dy, FLOOR - 1.4 + dy];
    return [
      line([a, top], [a, foot], 1.4, metal),
      line([b, top], [b, foot], 1.4, metal),
      line([a - 3.5, foot], [a + 3.5, foot], 1.4, metal),
      line([b - 3.5, foot], [b + 3.5, foot], 1.4, metal),
      line([a, top], [b, top], 1.7, "wood"),
      line([a - 1, top], [a + 1, top], 2.2, metal),
      line([b - 1, top], [b + 1, top], 2.2, metal),
    ];
  };
  return { behind: one(5, -3.5, "metal-far"), front: one(0, 0, "metal") };
}

// A parallette held in the hand, seen end-on (front view).
export function heldParallette(hand: Point): Shape[] {
  const [x, y] = hand;
  return [
    line([x, y], [x, y + 11], 1.2, "metal"),
    line([x - 7, y + 11.5], [x + 7, y + 11.5], 1.4, "metal"),
    { d: circle([x, y], 2.1), paint: "wood" },
  ];
}

// A free-standing pull-up bar, seen end-on; the post is on the far side.
export function highBar([x, y]: Point, bottom = FLOOR): Scene {
  return {
    behind: [line([x + 3, y - 2], [x + 3, bottom - 2], 1.7, "metal-far"), line([x - 12, bottom - 1.5], [x + 18, bottom - 1.5], 1.7, "metal-far")],
    front: [{ d: circle([x, y], 2.2), paint: "metal" }],
  };
}

// `x` is the upright; everything else reaches to the right of it.
export function powerTower(x: number, barAt: Point, pads: number): Scene {
  return {
    behind: [
      { d: tube([[x, FLOOR - 2], [x, barAt[1] + 14], [x + 3, barAt[1] + 4], [x + 12, barAt[1]], barAt], [2, 2, 2, 2, 2]), paint: "metal-far" },
      line([x - 14, FLOOR - 1.6], [x + 34, FLOOR - 1.6], 1.8, "metal-far"),
      line([x, pads + 14], [x + 14, pads + 5], 1.4, "metal-far"),
      line([x, pads + 4], [x + 36, pads + 4], 1.6, "metal-far"),
      line([x + 5, pads - 13], [x + 5, pads + 12], 2.8, "pad"),
    ],
    front: [{ d: circle(barAt, 2.2), paint: "metal" }],
  };
}

export function armPad(from: Point, to: Point): Shape[] {
  return [line(from, to, 2.4, "pad"), line([to[0] + 5, to[1] + 2], [to[0] + 5, to[1] - 9], 1.4, "metal")];
}

export function wall(x: number, side: 1 | -1, top = -20): Scene {
  return { behind: [{ d: `M${x} ${top}H${x + 5 * side}V${FLOOR}H${x}Z`, paint: "furniture" }] };
}

export const SEAT = FLOOR - 26;

// Seat from x to x + 24, backrest on the left.
export function chair(x: number): Scene {
  return {
    behind: [
      line([x + 1, SEAT], [x - 4, SEAT - 27], 1.5, "wood"),
      line([x + 3, SEAT + 1], [x, FLOOR - 1.5], 1.5, "wood"),
      line([x + 21, SEAT + 1], [x + 24, FLOOR - 1.5], 1.5, "wood"),
      line([x + 1, SEAT + 1], [x + 23, SEAT + 1], 1.9, "wood"),
    ],
  };
}

export function sofa(right: number): Scene {
  return {
    behind: [
      { d: `M${right - 34} ${FLOOR}V${FLOOR - 50}Q${right - 34} ${FLOOR - 56} ${right - 28} ${FLOOR - 56}H${right - 25}Q${right - 19} ${FLOOR - 56} ${right - 19} ${FLOOR - 50}V${FLOOR - 28}H${right - 6}Q${right} ${FLOOR - 28} ${right} ${FLOOR - 22}V${FLOOR}Z`, paint: "furniture" },
      line([right + 3, FLOOR - 2.2], [right + 20, FLOOR - 2.2], 2.2, "pad"),
    ],
  };
}

// A barbell seen end-on; small radii also serve as rollers and bar ends.
export function plate([x, y]: Point, radius = 11): Shape[] {
  return [
    { d: circle([x, y], radius), paint: "metal" },
    { d: circle([x, y], Math.min(2.4, radius / 2)), paint: "metal-far" },
  ];
}

export const dumbbellEnd = (hand: Point) => plate(hand, 5);

export function dumbbell(hand: Point, angle: number): Shape[] {
  const at = (distance: number) => move(hand, angle, distance);
  return [line(at(-6), at(6), 1.3, "metal-far"), line(at(-8), at(-5.5), 3.8, "metal"), line(at(5.5), at(8), 3.8, "metal")];
}

// Pads along the given points, on two legs.
export function bench(...pads: Point[]): Scene {
  const first = pads[0];
  const last = pads[pads.length - 1];
  const leg = (x: number, y: number): Shape[] => [line([x, y], [x, FLOOR - 1.8], 1.7, "metal-far"), line([x - 6, FLOOR - 1.8], [x + 6, FLOOR - 1.8], 1.7, "metal-far")];
  return { behind: [...leg(first[0] + 6, first[1] + 5), ...leg(last[0] - 6, last[1] + 1), ...pads.slice(1).map((p, i) => line(pads[i], p, 2.6, "pad"))] };
}

// Machine seat under hips at x, optionally with a backrest.
export function seat(x: number, backrest: boolean, y = 106): Scene {
  return {
    behind: [
      line([x + 4, y], [x + 4, FLOOR - 1.8], 2, "metal-far"),
      line([x - 8, FLOOR - 1.8], [x + 18, FLOOR - 1.8], 1.8, "metal-far"),
      ...(backrest ? [line([x - 11, y - 2], [x - 13, y - 42], 2.6, "pad")] : []),
      line([x - 7, y], [x + 16, y], 2.8, "pad"),
    ],
  };
}

export function column(x: number, pulley: number): Shape[] {
  return [
    line([x, Math.min(pulley, 20) - 4], [x, FLOOR - 2], 2.6, "metal-far"),
    line([x - 9, FLOOR - 1.8], [x + 9, FLOOR - 1.8], 1.8, "metal-far"),
    { d: circle([x, pulley], 3.6), paint: "metal" },
  ];
}

export function cable(from: Point, hand: Point): Shape[] {
  return [line(from, hand, 0.6, "metal")];
}

// A bar hinged on the floor, loaded past the hands.
export function landmine(hinge: Point, hand: Point): Shape[] {
  const length = Math.hypot(hand[0] - hinge[0], hand[1] - hinge[1]);
  const end = mix(hinge, hand, 1 + 16 / length);
  return [line(hinge, end, 1.4, "metal"), ...plate(mix(hinge, hand, 1 + 9 / length), 8)];
}

// Small top-down pictures for what a side view can't show.
export function straddleInset(x: number, y: number): Shape[] {
  const hip: Point = [x, y];
  return [
    { d: circle(hip, 15), paint: "room" },
    { d: tube([hip, move(hip, 38, 12)], [2.2, 1.4]), paint: "body" },
    { d: tube([hip, move(hip, -38, 12)], [2.2, 1.4]), paint: "body" },
    { d: tube([hip, move(hip, 180, 7)], [2.6, 3.4]), paint: "body" },
    { d: circle(move(hip, 180, 11), 2.6), paint: "hair" },
  ];
}

export function diamondInset(x: number, y: number): Shape[] {
  const hand = (side: 1 | -1): Shape[] => [
    { d: ellipse([x + side * 6.5, y + 3], 3.4, 4.4, 0), paint: "body" },
    { d: bar([x + side * 6, y], [x + side * 0.9, y - 7], 1.3), paint: "body" },
    { d: bar([x + side * 8, y], [x + side * 4.6, y - 8.5], 1.2), paint: "body" },
    { d: bar([x + side * 5, y + 5], [x + side * 0.9, y + 5.5], 1.3), paint: "body" },
  ];
  return [{ d: circle([x, y - 1], 15), paint: "room" }, ...hand(-1), ...hand(1)];
}

// Chin-up grip as you see it yourself: fingers over the bar, palms toward you.
export function underhandInset(x: number, y: number): Shape[] {
  const hand = (side: 1 | -1): Shape[] => {
    const at = x + side * 6;
    return [
      { d: tube([[at + side * 1.5, y + 10.5], [at, y + 3]], [2, 2.6]), paint: "body" },
      { d: ellipse([at, y + 1.8], 3.9, 3.6, 0), paint: "body" },
      ...[-2.7, -0.9, 0.9, 2.7].map((dx): Shape => line([at + dx, y - 3], [at + dx, y + 0.6], 0.75, "far")),
      line([at + side * 3.4, y + 2.5], [at + side * 5, y - 1.2], 1, "body"),
    ];
  };
  return [{ d: circle([x, y], 15), paint: "room" }, line([x - 13, y - 1.4], [x + 13, y - 1.4], 1.6, "metal"), ...hand(-1), ...hand(1)];
}

// One dip bar turned crosswise to the body, running slightly into the picture.
export function crosswiseBar(x: number): Scene {
  const near: Point = [x - 5, DIP_BAR + 3.8];
  const far: Point = [x + 11, DIP_BAR - 8.3];
  return {
    behind: [line(far, [far[0], FLOOR - 9], 1.7, "metal-far"), line([far[0] - 8, FLOOR - 9], [far[0] + 8, FLOOR - 9], 1.7, "metal-far")],
    front: [line(near, [near[0], FLOOR - 1.5], 1.7, "metal"), line([near[0] - 9, FLOOR - 1.5], [near[0] + 9, FLOOR - 1.5], 1.7, "metal"), line(near, far, 1.7, "metal")],
  };
}
