import type { Muscle } from "@/lib/coach";
import {
  DIP_BAR,
  PARALLETTE,
  SEAT,
  armPad,
  chair,
  crosswiseBar,
  diamondInset,
  dipBars,
  heldParallette,
  highBar,
  parallettes,
  plate,
  powerTower,
  sofa,
  straddleInset,
  underhandInset,
  wall,
  type Scene,
} from "./equipment";
import { ANKLE, ARM, BODY, FLOOR, LEG, curve, lerp, mix, move, track, type Point, type Pose, type Shape } from "./rig";
import cues from "./cues";
import { gymAnimations } from "./gym";
import { liftFirst, lowerFirst, standing, type Step } from "./moves";

export type ExerciseAnimation = {
  muscles: readonly Muscle[];
  // `t` runs along the timeline below; `sway` is a gentle -1..1 breathing
  // motion that keeps held positions alive.
  pose: (t: number, sway: number) => Pose;
  scene?: Scene;
  // For things that move with the hands or with the exercise.
  carried?: (hands: [Point, Point], t: number) => Shape[];
  steps: readonly Step[];
  // The moment that explains the exercise best, for the still picture.
  still: number;
  // x, y, width, height — always 4:3.
  view?: readonly [number, number, number, number];
};

export const DEFAULT_VIEW = [0, -10, 200, 150] as const;
// Closer up, for everything that stays near the floor.
const LOW_VIEW = [16, 34, 148, 111] as const;

// Held positions: get in, stay, get out.
const held: Step[] = [
  { to: 0, ms: 500, phase: "start" },
  { to: 1, ms: 1500, phase: "start" },
  { to: 1, ms: 4200, phase: "hold" },
  { to: 0, ms: 1100, phase: "release" },
];
// Alternating sides through a neutral middle; t runs from -1 to 1.
const bothSides: Step[] = [
  { to: 1, ms: 1200, phase: "up" },
  { to: 1, ms: 350, phase: "up" },
  { to: 0, ms: 1200, phase: "down" },
  { to: -1, ms: 1200, phase: "up" },
  { to: -1, ms: 350, phase: "up" },
  { to: 0, ms: 1200, phase: "down" },
];

const both = (a: Scene, b: Scene): Scene => ({
  behind: [...(a.behind ?? []), ...(b.behind ?? [])],
  front: [...(a.front ?? []), ...(b.front ?? [])],
});

// Straight body turning around the feet: push-ups face down, rows face up.
function plank(ankle: Point, angle: number, hand: Point, faceUp: boolean, elbow: 1 | -1): Pose {
  return {
    face: faceUp ? -1 : 1,
    hip: move(ankle, angle, LEG - 0.05),
    torso: angle,
    head: angle + (faceUp ? 4 : 6),
    arm: { to: hand, bend: elbow },
    leg: { to: ankle, bend: faceUp ? 1 : -1, toe: faceUp ? 80 : 285 },
  };
}
// Angle at which the shoulders of such a body are at height y.
const plankAngle = (ankle: Point, y: number) => (Math.asin((ankle[1] - y) / BODY) * 180) / Math.PI;

const pushUpFeet: Point = [44, FLOOR - 9];
const pushUp = (hand: Point, top: number, bottom: number) => (t: number) =>
  plank(pushUpFeet, lerp(plankAngle(pushUpFeet, top), plankAngle(pushUpFeet, bottom), t), hand, false, 1);

const rowFeet: Point = [34, FLOOR - 5];
const row = (hand: Point) => (t: number) =>
  plank(rowFeet, lerp(plankAngle(rowFeet, DIP_BAR + ARM - 4), plankAngle(rowFeet, DIP_BAR + 9), t), hand, true, -1);

// Hanging from `hand` with straight or bent arms.
function hanging(hand: Point, shoulder: Point, torso: number, leg: Pose["leg"], elbow: 1 | -1, extra: Partial<Pose> = {}): Pose {
  return { hip: move(shoulder, torso + 180, 32), torso, arm: { to: hand, bend: elbow }, leg, ...extra };
}

const towerBar: Point = [112, 10];
const tower = powerTower(76, towerBar, 62);
const pullUp = (t: number) =>
  hanging(
    towerBar,
    [lerp(111, 104, t), lerp(towerBar[1] + ARM - 0.5, towerBar[1] + 10, t)],
    lerp(91, 101, t),
    { angles: [lerp(281, 296, t), lerp(272, 280, t)], toe: 300 },
    1,
    { head: lerp(90, 82, t) },
  );

type LegShape = { thigh: number; shin: number; toe?: number; scale?: number; spread?: number };
const legs = ({ thigh, shin, toe = shin, scale, spread = 0 }: LegShape): Pick<Pose, "leg" | "legFar"> => ({
  leg: { angles: [thigh - spread, shin - spread], scale, toe: toe - spread },
  legFar: { angles: [thigh + spread, shin + spread], scale, toe: toe + spread },
});
const mixLegs = (a: LegShape, b: LegShape, t: number): LegShape => ({
  thigh: lerp(a.thigh, b.thigh, t),
  shin: lerp(a.shin, b.shin, t),
  toe: lerp(a.toe ?? a.shin, b.toe ?? b.shin, t),
  scale: lerp(a.scale ?? 1, b.scale ?? 1, t),
  spread: lerp(a.spread ?? 0, b.spread ?? 0, t),
});

const leverBar: Point = [104, 26];
const frontTuck: LegShape = { thigh: 122, shin: -22 };
const frontLever = (shape: LegShape) => (t: number, sway: number) => {
  // From a tucked hang, back into the lever, then the legs open.
  const lean = track(t, [0, 0], [0.7, 1]);
  const open = track(t, [0.45, 0], [1, 1]);
  const shoulder = move(leverBar, lerp(269, 229 + sway * 0.8, lean), ARM - 0.3);
  return hanging(leverBar, shoulder, lerp(92, 180 + sway, lean), { angles: [0, 0] }, 1, {
    head: lerp(90, 168, lean),
    ...legs(mixLegs({ thigh: lerp(20, frontTuck.thigh, lean), shin: lerp(-95, frontTuck.shin, lean) }, shape, open)),
  });
};
const backTuck: LegShape = { thigh: 302, shin: 176 };
const backLever = (shape: LegShape) => (t: number, sway: number) => {
  // From an inverted hang, lowering with the chest toward the floor.
  const lean = track(t, [0, 0], [0.7, 1]);
  const open = track(t, [0.45, 0], [1, 1]);
  const shoulder = move(leverBar, lerp(271, 312 + sway * 0.8, lean), ARM - 0.3);
  return hanging(leverBar, shoulder, lerp(270, 360 + sway, lean), { angles: [0, 0] }, 1, {
    head: lerp(275, 372, lean),
    ...legs(mixLegs({ thigh: lerp(208, backTuck.thigh, lean), shin: lerp(80, backTuck.shin, lean) }, shape, open)),
  });
};

const gripX = 104;
const grip: Point = [gripX, PARALLETTE - 1];
const planche = (shape: LegShape, lean: number) => (t: number, sway: number) => {
  const up = track(t, [0, 0], [0.65, 1]);
  const open = track(t, [0.5, 0], [1, 1]);
  const shoulder = move(grip, lerp(88, lean + sway * 0.6, up), ARM - 0.3);
  return hanging(grip, shoulder, lerp(52, 4 + sway, up), { angles: [0, 0] }, -1, {
    head: lerp(60, 22, up),
    curl: lerp(2, 1.5, up),
    ...legs(mixLegs({ thigh: lerp(352, 312, up), shin: lerp(218, 186, up) }, shape, open)),
  });
};

const lSit = (torso: number, armAngle: number, shape: LegShape) => (t: number, sway: number) => {
  const shoulder = move(grip, armAngle, ARM - 0.3);
  return hanging(grip, shoulder, torso + sway * 0.5, { angles: [0, 0] }, -1, {
    head: torso + 3,
    ...legs(mixLegs({ thigh: 34, shin: 268, toe: 360 }, { ...shape, thigh: shape.thigh + sway, shin: 360 + shape.shin + sway }, t)),
  });
};

const palm: Point = [104, FLOOR - 2];
const intoHandstand = (t: number, sway: number): Pose => {
  const shoulder = mix([95, 101.5], [104 + sway * 0.7, FLOOR - 2 - ARM], track(t, [0, 0], [0.8, 1]));
  const first = track(t, [0, 246], [0.8, 90]);
  const second = track(t, [0.2, 232], [1, 90]);
  return hanging(palm, shoulder, track(t, [0, 318], [0.8, 270 + sway * 0.6]), { angles: [first, first], toe: first }, -1, {
    head: track(t, [0, 300], [0.8, 277]),
    legFar: { angles: [second, second - track(t, [0, 0], [0.3, 18], [1, 0])], toe: second },
  });
};

const towerPads = 54;
const legRaise = (t: number): Pose => ({
  hip: [lerp(92, 95, t), 70],
  torso: lerp(90, 95, t),
  curl: lerp(0, 3, t),
  head: 88,
  arm: { angles: [272, 8] },
  ...legs({ thigh: lerp(272, 374, t), shin: lerp(268, 345, t) }),
});

const rearFoot: Point = [57, SEAT - 5];

const animations: Record<string, ExerciseAnimation> = {
  ...gymAnimations,
  "Push-Ups": { muscles: ["chest", "triceps", "shoulders"], pose: pushUp([115, FLOOR - 2], 101.5, 121), steps: lowerFirst, still: 0.75, view: LOW_VIEW },
  "Diamond Push-Ups": {
    muscles: ["triceps", "chest"],
    pose: pushUp([115, FLOOR - 2], 101.5, 120),
    scene: { front: diamondInset(146, 53) },
    steps: lowerFirst,
    still: 0.7,
    view: LOW_VIEW,
  },
  "Push-Ups (Deep, Parallettes)": {
    muscles: ["chest", "triceps", "shoulders"],
    pose: pushUp([114, PARALLETTE - 1], PARALLETTE - ARM + 2, PARALLETTE + 2),
    scene: parallettes(114),
    steps: lowerFirst,
    still: 0.9,
    view: LOW_VIEW,
  },
  "Pike Push-Ups": {
    muscles: ["shoulders", "triceps"],
    pose: (t) => ({
      hip: mix([88, 80], [95, 82], t),
      torso: lerp(320, 300, t),
      head: lerp(300, 312, t),
      arm: { to: [124, FLOOR - 2], bend: -1 },
      leg: { to: [70, FLOOR - 8], bend: -1, toe: 290 },
    }),
    steps: lowerFirst,
    still: 0.8,
    view: LOW_VIEW,
  },
  Handstand: { muscles: ["shoulders", "core"], pose: intoHandstand, steps: held.map((step) => (step.ms === 1500 ? { ...step, ms: 2400 } : step)), still: 1 },
  "Handstand Push-Ups": {
    muscles: ["shoulders", "triceps"],
    pose: (t) => {
      const shoulder: Point = [lerp(104, 101, t), lerp(FLOOR - 1.5 - ARM, FLOOR - 20.5, t)];
      const hip = move(shoulder, lerp(89, 86, t), 32);
      return {
        hip,
        torso: lerp(269, 266, t),
        head: 274,
        arm: { to: [104, FLOOR - 2], bend: 1 },
        leg: { angles: [84, 84], toe: 90 },
      };
    },
    scene: wall(118, 1),
    steps: lowerFirst,
    still: 0.7,
  },
  "Press to Handstand": {
    muscles: ["shoulders", "core"],
    pose: (t, sway) => {
      const shoulder: Point = [track(t, [0, 99], [0.45, 111], [1, 104 + sway * 0.5]), track(t, [0, 101], [0.45, 101.5], [1, FLOOR - 2 - ARM])];
      const swing = track(t, [0, 258], [0.45, 236], [1, 90]);
      return hanging(palm, shoulder, track(t, [0, 308], [0.45, 283], [1, 270]), { angles: [0, 0] }, -1, {
        head: 285,
        ...legs({ thigh: swing, shin: swing, scale: track(t, [0, 1], [0.6, 0.78], [1, 1]), spread: track(t, [0, 0], [0.55, 9], [1, 0]) }),
      });
    },
    steps: [
      { to: 0, ms: 500, phase: "start" },
      { to: 1, ms: 2600, phase: "up" },
      { to: 1, ms: 1500, phase: "hold" },
      { to: 0, ms: 2000, phase: "down" },
    ],
    still: 0.55,
  },
  "One Arm Handstand": {
    muscles: ["shoulders", "core"],
    pose: (t, sway) => ({
      view: "front",
      hip: [lerp(100, 96.5, t) + sway * 0.6, FLOOR - 2 - ARM - 31.5],
      torso: lerp(270, 274, t),
      head: 270,
      // Upside down, the figure's halves swap sides in the picture.
      arm: { to: [90.5, FLOOR - 2], bend: 1 },
      armFar: t < 0.02 ? { to: [109.5, FLOOR - 2], bend: -1 } : { angles: [lerp(270, 372, t), lerp(270, 378, t)] },
      leg: { angles: [lerp(90, 118, t), lerp(90, 118, t)] },
      legFar: { angles: [lerp(90, 62, t), lerp(90, 62, t)] },
    }),
    steps: held,
    still: 1,
  },

  "Planche (Tuck)": { muscles: ["shoulders", "chest", "core"], pose: planche({ thigh: 312, shin: 186 }, 66), scene: parallettes(gripX), steps: held, still: 1, view: LOW_VIEW },
  "Planche (Advanced Tuck)": { muscles: ["shoulders", "chest", "core"], pose: planche({ thigh: 262, shin: 176 }, 62), scene: parallettes(gripX), steps: held, still: 1, view: LOW_VIEW },
  "Planche (Straddle)": {
    muscles: ["shoulders", "chest", "core"],
    pose: planche({ thigh: 181, shin: 181, scale: 0.8, spread: -7 }, 60),
    scene: both(parallettes(gripX), { front: straddleInset(146, 52) }),
    steps: held,
    still: 1,
    view: LOW_VIEW,
  },
  "Planche (Full)": { muscles: ["shoulders", "chest", "core"], pose: planche({ thigh: 181, shin: 181 }, 57), scene: parallettes(gripX), steps: held, still: 1, view: LOW_VIEW },

  "L-Sit": { muscles: ["core", "quads", "triceps"], pose: lSit(88, 91, { thigh: 1, shin: 1 }), scene: parallettes(gripX), steps: held, still: 1, view: LOW_VIEW },
  "L-Sit (Tuck)": { muscles: ["core", "triceps", "quads"], pose: lSit(84, 91, { thigh: 62, shin: -78, toe: 355 }), scene: parallettes(gripX), steps: held, still: 1, view: LOW_VIEW },
  "L-Sit (Straddle)": {
    muscles: ["core", "quads", "triceps"],
    pose: lSit(80, 89, { thigh: 3, shin: 3, scale: 0.8, spread: 8 }),
    scene: both(parallettes(gripX), { front: straddleInset(146, 52) }),
    steps: held,
    still: 1,
    view: LOW_VIEW,
  },
  "L-Sit (Compressed)": { muscles: ["core", "shoulders", "quads"], pose: lSit(66, 84, { thigh: 9, shin: 9 }), scene: parallettes(gripX), steps: held, still: 1, view: LOW_VIEW },
  "Seated Alternating Leg Raises (L-Sit Prep)": {
    muscles: ["core", "quads"],
    pose: (t) => ({
      hip: [72, FLOOR - 7],
      torso: 86,
      arm: { to: [78, FLOOR - 3], bend: -1 },
      leg: { angles: [Math.max(0, t) * 27, Math.max(0, t) * 27], toe: 70 + Math.max(0, t) * 27 },
      legFar: { angles: [Math.max(0, -t) * 27, Math.max(0, -t) * 27], toe: 70 + Math.max(0, -t) * 27 },
    }),
    steps: bothSides,
    still: 1,
    view: LOW_VIEW,
  },

  Dips: {
    muscles: ["chest", "triceps", "shoulders"],
    pose: (t) => ({
      ...hanging([100, DIP_BAR - 1.5], [lerp(101, 111, t), lerp(DIP_BAR - ARM - 1, DIP_BAR - 14, t)], lerp(87, 70, t), { angles: [0, 0] }, 1, {
        head: lerp(87, 78, t),
      }),
      ...legs({ thigh: lerp(277, 284, t), shin: lerp(205, 192, t) }),
    }),
    scene: dipBars(72, 128),
    steps: lowerFirst,
    still: 0.9,
  },
  "Australian Pull-Ups (Dip Bars)": { muscles: ["back", "biceps", "shoulders"], pose: row([99, DIP_BAR]), scene: dipBars(72, 128), steps: liftFirst, still: 0.75, view: LOW_VIEW },
  "Bicep Rows (Dip Bars)": { muscles: ["biceps", "back"], pose: row([99, DIP_BAR]), scene: both(crosswiseBar(99), { front: underhandInset(146, 53) }), steps: liftFirst, still: 0.75, view: LOW_VIEW },
  "Pull-Ups": { muscles: ["back", "biceps"], pose: pullUp, scene: tower, steps: liftFirst, still: 0.7 },
  "Chin-Ups": { muscles: ["biceps", "back"], pose: pullUp, scene: tower, steps: liftFirst, still: 0.8 },
  "Muscle Up": {
    muscles: ["back", "chest", "triceps"],
    pose: (t) => {
      // The shoulders travel up behind the bar, then over it.
      const shoulder = curve(t, [[107, 36.7], [98, 20], [94, 4], [104, -9], [115, -8], [106, -24.5]]);
      return hanging([104, 6], shoulder, track(t, [0, 84], [0.45, 112], [0.68, 58], [1, 86]), { angles: [0, 0] }, 1, {
        ...legs({ thigh: track(t, [0, 268], [0.4, 318], [0.68, 282], [1, 274]), shin: track(t, [0, 262], [0.4, 312], [0.68, 262], [1, 270]) }),
      });
    },
    scene: highBar([104, 6]),
    steps: [
      { to: 1, ms: 2100, phase: "up" },
      { to: 1, ms: 700, phase: "hold" },
      { to: 0, ms: 2300, phase: "down" },
      { to: 0, ms: 500, phase: "down" },
    ],
    still: 0.95,
    view: [-15, -50, 250, 187.5],
  },

  "Front Lever (Tuck)": { muscles: ["back", "core"], pose: frontLever(frontTuck), scene: highBar(leverBar), steps: held, still: 1 },
  "Front Lever (Advanced Tuck)": { muscles: ["back", "core"], pose: frontLever({ thigh: 84, shin: -8 }), scene: highBar(leverBar), steps: held, still: 1 },
  "Front Lever (Straddle)": {
    muscles: ["back", "core"],
    pose: frontLever({ thigh: 0, shin: 0, scale: 0.8, spread: 7 }),
    scene: both(highBar(leverBar), { front: straddleInset(178, 112) }),
    steps: held,
    still: 1,
  },
  "Front Lever (Full)": { muscles: ["back", "core"], pose: frontLever({ thigh: 0, shin: 0 }), scene: highBar(leverBar), steps: held, still: 1 },
  "Front Lever Raises": {
    muscles: ["back", "core"],
    pose: (t) =>
      hanging(leverBar, move(leverBar, lerp(269, 229, t), ARM - 0.3), lerp(90, 180, t), { angles: [lerp(276, 360, t), lerp(215, 360, t)], toe: lerp(305, 360, t) }, 1, {
        head: lerp(90, 168, t),
      }),
    scene: highBar(leverBar),
    steps: liftFirst,
    still: 0.6,
  },
  "Ice Cream Makers": {
    muscles: ["back", "biceps", "core"],
    pose: (t) =>
      hanging(leverBar, mix(move(leverBar, 229, ARM - 0.3), [97, 36], t), lerp(180, 100, t), { angles: [0, 0] }, 1, {
        head: lerp(168, 88, t),
        ...legs({ thigh: lerp(122, 28, t), shin: lerp(-22, -80, t) }),
      }),
    scene: highBar(leverBar),
    steps: liftFirst,
    still: 0.5,
  },
  "Back Lever (Tuck)": { muscles: ["back", "shoulders", "core"], pose: backLever(backTuck), scene: highBar(leverBar), steps: held, still: 1 },
  "Back Lever (Advanced Tuck)": { muscles: ["back", "shoulders", "core"], pose: backLever({ thigh: 264, shin: 172 }), scene: highBar(leverBar), steps: held, still: 1 },
  "Back Lever (Full)": { muscles: ["back", "shoulders", "core"], pose: backLever({ thigh: 180, shin: 180 }), scene: highBar(leverBar), steps: held, still: 1 },

  "Sissy Squats": {
    muscles: ["quads"],
    pose: (t) => {
      const lift = track(t, [0, 0], [0.35, 1]);
      return standing([92, lerp(ANKLE, ANKLE - 6, lift)], lerp(90, 33, t), lerp(90, 137, t), lerp(90, 122, t), {
        head: lerp(90, 108, t),
        arm: { angles: [lerp(285, 356, t), lerp(300, 362, t)] },
        leg: { to: [92, lerp(ANKLE, ANKLE - 6, lift)], bend: -1, toe: lerp(0, -48, lift) },
      });
    },
    steps: lowerFirst,
    still: 0.9,
  },
  "Bulgarian Split Squats": {
    muscles: ["quads", "glutes"],
    pose: (t) => ({
      hip: mix([97, 82], [87, 103], t),
      torso: lerp(86, 74, t),
      head: 84,
      arm: { angles: [lerp(268, 272, t), lerp(276, 284, t)] },
      leg: { to: [112, ANKLE], bend: -1, toe: 0 },
      legFar: { to: rearFoot, bend: -1, toe: 205 },
    }),
    scene: chair(40),
    steps: lowerFirst,
    still: 0.9,
  },
  "Cossack Squats": {
    muscles: ["glutes", "quads"],
    pose: (t) => {
      const depth = Math.abs(t);
      const x = 100 + t * 15;
      const y = lerp(ANKLE - 40.5, ANKLE - 21, depth * depth * (3 - 2 * depth));
      const lean = 90 - t * 7;
      const hands = move([x, y], lean, 22);
      return {
        view: "front",
        hip: [x, y],
        torso: lean,
        head: 90,
        arm: { to: [hands[0] + 1.6, hands[1]], bend: 1 },
        armFar: { to: [hands[0] - 1.6, hands[1]], bend: -1 },
        leg: { to: [133, ANKLE], bend: -1, toe: lerp(310, t > 0 ? 315 : 60, depth) },
        legFar: { to: [67, ANKLE], bend: 1, toe: lerp(230, t < 0 ? 225 : 120, depth) },
      };
    },
    steps: [
      { to: 1, ms: 1600, phase: "down" },
      { to: 1, ms: 350, phase: "down" },
      { to: 0, ms: 1200, phase: "up" },
      { to: -1, ms: 1600, phase: "down" },
      { to: -1, ms: 350, phase: "down" },
      { to: 0, ms: 1200, phase: "up" },
    ],
    still: 1,
  },
  "Calf Raises": {
    muscles: ["calves"],
    pose: (t) => {
      const ankle: Point = [lerp(98, 101, t), lerp(ANKLE, ANKLE - 7.5, t)];
      return standing(ankle, 90, 90, 90, { arm: { to: [117, lerp(66, 59, t)], bend: 1 }, leg: { to: ankle, bend: -1, toe: lerp(0, -52, t) } });
    },
    scene: wall(120, 1),
    steps: liftFirst,
    still: 1,
  },
  "Standing Leg Curls": {
    muscles: ["hamstrings"],
    pose: (t) => ({
      hip: [92, ANKLE - LEG + 0.5],
      torso: lerp(77, 74, t),
      head: 84,
      arm: { to: [111, DIP_BAR - 1.5], bend: 1 },
      leg: { angles: [lerp(266, 262, t), lerp(262, 158, t)] },
      legFar: { to: [94, ANKLE], bend: -1, toe: 0 },
    }),
    scene: dipBars(106, 162),
    steps: liftFirst,
    still: 0.8,
  },
  "Prone Leg Curls (Single-Leg)": {
    muscles: ["hamstrings"],
    pose: (t) => ({
      hip: [94, FLOOR - 7],
      torso: 1,
      head: 12,
      arm: { angles: [338, 14] },
      leg: { angles: [181, lerp(181, 76, t)], toe: lerp(200, 166, t) },
      legFar: { angles: [181, 181], toe: 200 },
    }),
    steps: liftFirst,
    still: 0.7,
    view: LOW_VIEW,
  },
  "Side-Lying Leg Raises": {
    muscles: ["glutes"],
    pose: (t) => ({
      view: "front",
      hip: [98, FLOOR - 11],
      torso: 178,
      head: 172,
      arm: { angles: [318, 300] },
      armFar: { angles: [176, 60] },
      leg: { angles: [lerp(2, 42, t), lerp(2, 42, t)], toe: lerp(2, 42, t) },
      legFar: { angles: [0, 0], toe: 0 },
    }),
    steps: liftFirst,
    still: 1,
    view: LOW_VIEW,
  },
  "Back Squat (Barbell)": {
    muscles: ["quads", "glutes"],
    pose: (t) => {
      const pose = standing([96, ANKLE], lerp(89, 62, t), lerp(91, 172, t), lerp(87, 57, t), { arm: { angles: [0, 0] } });
      const neck = move(move(pose.hip, pose.torso, 31), pose.torso + 90, 5);
      return { ...pose, head: lerp(88, 74, t), arm: { to: neck, bend: 1 } };
    },
    carried: ([hand]) => plate(hand),
    steps: lowerFirst,
    still: 0.9,
  },

  "Lateral raises": {
    muscles: ["shoulders"],
    pose: (t) => ({
      view: "front",
      hip: [100, ANKLE - LEG + 0.3],
      torso: 90,
      arm: { angles: [lerp(279, 358, t), lerp(284, 364, t)] },
      armFar: { angles: [lerp(261, 182, t), lerp(256, 176, t)] },
      leg: { to: [109, ANKLE], bend: -1, toe: 305 },
      legFar: { to: [91, ANKLE], bend: 1, toe: 235 },
    }),
    carried: ([a, b]) => [...heldParallette(a), ...heldParallette(b)],
    steps: liftFirst,
    still: 0.9,
  },
  "Beinheben am Power Tower": {
    muscles: ["core"],
    pose: legRaise,
    scene: both(powerTower(77, [112, -2], towerPads), { front: armPad([91, towerPads + 3], [107, towerPads + 3]) }),
    steps: liftFirst,
    still: 0.9,
  },
  "Hüftbeuger-Dehnung (Couch Stretch)": {
    muscles: ["quads"],
    pose: (t, sway) => ({
      hip: mix([97, 111], [88 + sway * 0.4, 104.5], t),
      torso: lerp(48, 93, t),
      head: lerp(60, 92, t),
      arm: { to: [lerp(116, 108, t), lerp(106, 105, t)], bend: 1 },
      leg: { to: [69, 103], bend: -1, toe: 110 },
      legFar: { to: [121, ANKLE], bend: -1, toe: 0 },
    }),
    scene: sofa(62),
    steps: held,
    still: 1,
  },
  "Pancake-Dehnung": {
    muscles: ["hamstrings"],
    pose: (t, sway) => ({
      hip: [70, FLOOR - 7],
      torso: lerp(84, 22 + sway, t),
      curl: lerp(0, 1, t),
      head: lerp(84, 24, t),
      arm: { to: [lerp(96, 129, t), FLOOR - 3], bend: 1 },
      leg: { angles: [-1, -1], scale: 0.86, toe: 75 },
      legFar: { angles: [6, 6], scale: 0.8, toe: 80 },
    }),
    scene: { front: straddleInset(146, 52) },
    steps: held,
    still: 1,
    view: LOW_VIEW,
  },
};

// Names are matched regardless of case, since personal exercises are typed by hand.
const byName = new Map(Object.entries(animations).map(([name, animation]) => [name.toLowerCase(), { ...animation, cue: cues[name] }]));

export function getExerciseAnimation(name: string) {
  return byName.get(name.trim().toLowerCase());
}

export const animatedExerciseNames = Object.keys(animations);
