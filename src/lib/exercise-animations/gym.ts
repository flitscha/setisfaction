// Gym exercises: barbells, dumbbells, cables and machines.
import type { ExerciseAnimation } from "./exercises";
import { bench, cable, column, dumbbell, dumbbellEnd, landmine, line, plate, seat } from "./equipment";
import { ANKLE, FLOOR, LEG, dir, lerp, mix, move, type Limb, type Point, type Pose } from "./rig";
import { liftFirst, lowerFirst, standing } from "./moves";

const upright = (x: number, arm: Limb, extra: Partial<Pose> = {}): Pose => ({
  hip: [x, ANKLE - LEG + 0.3],
  torso: 88,
  arm,
  leg: { to: [x, ANKLE], bend: -1, toe: 0 },
  ...extra,
});

const frontal = (arm: Limb, armFar: Limb): Pose => ({
  view: "front",
  hip: [100, ANKLE - LEG + 0.3],
  torso: 90,
  arm,
  armFar,
  leg: { to: [109, ANKLE], bend: -1, toe: 305 },
  legFar: { to: [91, ANKLE], bend: 1, toe: 235 },
});

// On the back, head to the left.
const lying = (arm: Limb): Pose => ({ hip: [112, 100], torso: 180, arm, leg: { to: [139, ANKLE], bend: -1, toe: 0 } });
const benchPress = (t: number) => lying({ to: mix([82, 69.5], [89, 92], t), bend: 1 });
const flatBench = bench([70, 109], [120, 109]);

const bentOver = (t: number): Pose =>
  standing([96, ANKLE], 78, 122, 30, { head: 38, arm: { to: mix([112, 97], [104, 77], t), bend: 1 } });

const curl = (t: number): Pose => upright(94, { angles: [lerp(266, 276, t), lerp(278, 412, t)] });

const squat = (t: number, arm: (shoulder: Point, torso: number) => Limb, torso: number): Pose => {
  const pose = standing([96, ANKLE], lerp(89, 62, t), lerp(91, 172, t), lerp(87, torso, t), { arm: { angles: [0, 0] } });
  return { ...pose, head: lerp(88, 78, t), arm: arm(move(pose.hip, pose.torso, 32), pose.torso) };
};

const legPress = 38;
const legPressFoot = (t: number) => move([72, 110], legPress, lerp(47.5, 25, t));
const calfAnkle = (t: number): Point => [lerp(98, 101, t), lerp(ANKLE, ANKLE - 7.5, t)];
const extensionShin = (t: number) => lerp(272, 355, t);
const curlShin = (t: number) => lerp(181, 80, t);

export const gymAnimations: Record<string, ExerciseAnimation> = {
  "Bench Press (Barbell)": { muscles: ["chest", "triceps", "shoulders"], pose: benchPress, scene: flatBench, carried: ([h]) => plate(h), steps: lowerFirst, still: 0.6 },
  "Dumbbell Bench Press": { muscles: ["chest", "triceps", "shoulders"], pose: benchPress, scene: flatBench, carried: ([h]) => dumbbellEnd(h), steps: lowerFirst, still: 0.6 },
  "Incline Bench Press (Barbell)": {
    muscles: ["chest", "shoulders", "triceps"],
    pose: (t) => ({ ...lying({ to: mix([88, 56], [97, 80], t), bend: 1 }), hip: [112, 101], torso: 145 }),
    scene: bench([77, 87], [111, 111], [126, 111]),
    carried: ([h]) => plate(h),
    steps: lowerFirst,
    still: 0.6,
  },
  "Skull Crushers (EZ-Bar)": {
    muscles: ["triceps"],
    pose: (t) => lying({ angles: [96, lerp(92, 205, t)] }),
    scene: flatBench,
    carried: ([h]) => plate(h, 6),
    steps: lowerFirst,
    still: 0.8,
  },
  "Chest Press (Machine)": {
    muscles: ["chest", "triceps", "shoulders"],
    pose: (t) => ({ hip: [80, 98], torso: 93, arm: { to: mix([91, 73], [108.5, 71], t), bend: 1 }, leg: { to: [106, ANKLE], bend: -1, toe: 0 } }),
    scene: seat(80, true),
    carried: ([h]) => [line([98, 16], h, 1.5, "metal"), line([h[0], h[1] - 4], [h[0], h[1] + 4], 2, "pad")],
    steps: liftFirst,
    still: 0.7,
  },
  "Cable Fly": {
    muscles: ["chest", "shoulders"],
    pose: (t) => {
      const x = lerp(38, 1.5, t);
      const y = lerp(52, 65, t);
      return frontal({ to: [100 + x, y], bend: -1 }, { to: [100 - x, y], bend: 1 });
    },
    scene: { behind: [...column(186, 34), ...column(14, 34)] },
    carried: ([a, b]) => [...cable([183, 34], a), ...cable([17, 34], b)],
    steps: liftFirst,
    still: 0.6,
  },

  "Overhead Press (Barbell)": {
    muscles: ["shoulders", "triceps"],
    pose: (t) => upright(96, { to: mix([105, 43], [98, 17], t), bend: 1 }),
    carried: ([h]) => plate(h),
    steps: liftFirst,
    still: 0.6,
  },
  "Dumbbell Shoulder Press": {
    muscles: ["shoulders", "triceps"],
    pose: (t) => frontal({ angles: [lerp(338, 436, t), lerp(445, 444, t)] }, { angles: [lerp(202, 104, t), lerp(95, 96, t)] }),
    carried: ([a, b]) => [...dumbbell(a, 0), ...dumbbell(b, 0)],
    steps: liftFirst,
    still: 0.3,
  },
  "Lateral Raises (Dumbbell)": {
    muscles: ["shoulders"],
    pose: (t) => frontal({ angles: [lerp(279, 358, t), lerp(284, 364, t)] }, { angles: [lerp(261, 182, t), lerp(256, 176, t)] }),
    carried: ([a, b]) => [...dumbbellEnd(a), ...dumbbellEnd(b)],
    steps: liftFirst,
    still: 0.9,
  },
  "Face Pull (Cable)": {
    muscles: ["shoulders", "back"],
    pose: (t) => upright(78, { to: mix([109, 42], [92, 35], t), bend: -1 }),
    scene: { behind: column(156, 38) },
    carried: ([h]) => cable([153, 38], h),
    steps: liftFirst,
    still: 0.8,
  },

  "Barbell Row": { muscles: ["back", "biceps"], pose: bentOver, carried: ([h]) => plate(h), steps: liftFirst, still: 0.8 },
  "T-Bar Row": { muscles: ["back", "biceps"], pose: bentOver, carried: ([h]) => landmine([34, FLOOR - 3], h), steps: liftFirst, still: 0.8 },
  "Lat Pulldown": {
    muscles: ["back", "biceps"],
    pose: (t) => ({ hip: [92, 98], torso: lerp(88, 101, t), arm: { to: mix([104, 38], [100, 64], t), bend: 1 }, leg: { to: [117, ANKLE], bend: -1, toe: 0 } }),
    scene: { behind: [...(seat(92, false).behind ?? []), ...column(150, -2), line([150, -2], [104, -2], 1.7, "metal-far"), line([108, 87], [118, 87], 2.6, "pad")] },
    carried: ([h]) => [...cable([104, -2], h), ...plate(h, 2.4)],
    steps: liftFirst,
    still: 0.8,
  },
  "Seated Cable Row": {
    muscles: ["back", "biceps"],
    pose: (t) => ({ hip: [66, 105], torso: lerp(78, 93, t), arm: { to: mix([100, 86], [79, 88], t), bend: 1 }, leg: { to: [112, 111], bend: -1, toe: 80 } }),
    scene: { behind: [...(bench([54, 114], [88, 114]).behind ?? []), ...column(156, 90), line([119, 120], [123, 98], 2, "metal-far"), line([121, 119], [156, 128], 1.5, "metal-far")] },
    carried: ([h]) => cable([153, 90], h),
    steps: liftFirst,
    still: 0.8,
  },

  "Bicep Curl (Barbell)": { muscles: ["biceps"], pose: curl, carried: ([h]) => plate(h, 9), steps: liftFirst, still: 0.6 },
  "Bicep Curl (Dumbbell)": { muscles: ["biceps"], pose: curl, carried: ([h]) => dumbbellEnd(h), steps: liftFirst, still: 0.6 },
  "Hammer Curl (Dumbbell)": { muscles: ["biceps"], pose: curl, carried: ([h], t) => dumbbell(h, lerp(278, 412, t) + 90), steps: liftFirst, still: 0.6 },
  "Tricep Pushdown (Cable)": {
    muscles: ["triceps"],
    pose: (t) => upright(92, { angles: [264, lerp(48, -78, t)] }, { torso: 84 }),
    scene: { behind: [...column(150, 2), line([150, 2], [110, 2], 1.7, "metal-far")] },
    carried: ([h]) => [...cable([110, 2], h), ...plate(h, 2.4)],
    steps: liftFirst,
    still: 0.8,
  },

  "Front Squat (Barbell)": {
    muscles: ["quads", "glutes"],
    pose: (t) => squat(t, () => ({ angles: [354, 150] }), 72),
    carried: ([h]) => plate(h),
    steps: lowerFirst,
    still: 0.9,
  },
  "Deadlift (Barbell)": {
    muscles: ["glutes", "hamstrings", "back"],
    pose: (t) => standing([96, ANKLE], lerp(68, 90, t), lerp(165, 90, t), lerp(22, 89, t), { head: lerp(36, 89, t), arm: { to: mix([105, 118], [102, 78], t), bend: 1 } }),
    carried: ([h]) => plate(h, 14),
    steps: liftFirst,
    still: 0.25,
  },
  "Romanian Deadlift (Barbell)": {
    muscles: ["hamstrings", "glutes", "back"],
    pose: (t) => standing([96, ANKLE], lerp(90, 86, t), lerp(90, 113, t), lerp(89, 18, t), { head: lerp(89, 26, t), arm: { to: mix([102, 78], [109, 101], t), bend: 1 } }),
    carried: ([h]) => plate(h),
    steps: lowerFirst,
    still: 0.8,
  },
  "Hip Thrust (Barbell)": {
    muscles: ["glutes", "hamstrings"],
    pose: (t) => {
      const torso = lerp(152, 181, t);
      const hip = move([74, 100], torso + 180, 32);
      return { hip, torso, head: lerp(130, 150, t), arm: { to: [hip[0] - 3, hip[1] - 9], bend: 1 }, leg: { to: [129, ANKLE], bend: -1, toe: 0 } };
    },
    scene: bench([52, 109], [80, 109]),
    carried: ([h]) => plate(h),
    steps: liftFirst,
    still: 1,
  },
  "Leg Press (Machine)": {
    muscles: ["quads", "glutes"],
    pose: (t) => ({ hip: [72, 110], torso: 138, head: 120, arm: { angles: [300, 340] }, leg: { to: legPressFoot(t), bend: -1, toe: 128 } }),
    scene: { behind: [line([44, 96], [68, 121], 3, "pad"), line([68, 121], [82, 120], 3, "pad"), line([60, 122], [60, FLOOR - 2], 1.8, "metal-far"), line([80, 128], [152, 72], 1.8, "metal-far"), line([150, 74], [150, FLOOR - 2], 1.8, "metal-far")] },
    carried: (_, t) => {
      const at = move(legPressFoot(t), legPress, 5.5);
      const [x, y] = dir(legPress + 90);
      return [line([at[0] - x * 9, at[1] - y * 9], [at[0] + x * 16, at[1] + y * 16], 2.2, "metal")];
    },
    steps: lowerFirst,
    still: 0.7,
  },
  "Leg Extension (Machine)": {
    muscles: ["quads"],
    pose: (t) => ({ hip: [82, 94], torso: 97, arm: { to: [87, 97], bend: 1 }, leg: { angles: [0, extensionShin(t)] } }),
    scene: seat(82, true, 101),
    carried: (_, t) => {
      const at = move(move([107, 94], extensionShin(t), 20), extensionShin(t) + 90, 5);
      return [line([107, 103], at, 1.4, "metal"), ...plate(at, 3.2)];
    },
    steps: liftFirst,
    still: 0.8,
  },
  "Leg Curl (Machine)": {
    muscles: ["hamstrings"],
    pose: (t) => ({ hip: [106, 96], torso: 0, head: 12, arm: { angles: [290, 340] }, leg: { angles: [181, curlShin(t)], toe: lerp(200, 170, t) } }),
    scene: bench([84, 105], [146, 105]),
    carried: (_, t) => {
      const at = move(move([81, 96.5], curlShin(t), 21), curlShin(t) - 90, 5.5);
      return [line([81, 105], at, 1.4, "metal"), ...plate(at, 3.2)];
    },
    steps: liftFirst,
    still: 0.6,
  },
  "Calf Raise (Machine)": {
    muscles: ["calves"],
    pose: (t) => {
      const ankle = calfAnkle(t);
      return standing(ankle, 90, 90, 90, { arm: { to: [ankle[0] + 12, ankle[1] - 74], bend: 1 }, leg: { to: ankle, bend: -1, toe: lerp(0, -52, t) } });
    },
    scene: { behind: column(142, 20) },
    carried: (_, t) => {
      const [x, y] = calfAnkle(t);
      return [line([x - 4, y - 86], [x + 8, y - 86], 2.6, "pad"), line([x + 8, y - 86], [142, 50], 1.5, "metal")];
    },
    steps: liftFirst,
    still: 1,
  },
};
