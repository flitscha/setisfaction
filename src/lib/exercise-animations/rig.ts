// The jointed figure behind every exercise animation. A pose says where the
// hips are, how the torso leans and where hands and feet go; inverse
// kinematics then finds elbows and knees. That keeps every bone the same
// length in every frame, and hands and feet exactly on the floor or bar.
//
// Units: a standing figure is about 100 high. x grows to the right, y down.
// Angles are in degrees, counter-clockwise: 0 right, 90 up, 180 left, 270 down.
import type { Muscle } from "@/lib/coach";

export type Point = readonly [number, number];

// How a shape is colored; the actual colors are CSS (see globals.css).
export type Paint = "body" | "far" | "shirt" | "shorts" | "shorts-far" | "shoe" | "shoe-far" | "hair" | "muscle" | "metal" | "metal-far" | "wood" | "pad" | "room" | "furniture" | "shadow";
export type Shape = { d: string; paint: Paint };

export const FLOOR = 132;
// Ankle height of a foot standing flat on the floor.
export const ANKLE = FLOOR - 4;

const TORSO = 32;
const NECK = 13.5;
const HEAD = 7;
const UPPER_ARM = 16;
const FOREARM = 15;
const THIGH = 25;
const SHIN = 24;
const FOOT = 8;
export const ARM = UPPER_ARM + FOREARM;
export const LEG = THIGH + SHIN;
export const BODY = LEG + TORSO;

export function dir(angle: number): Point {
  const r = (angle * Math.PI) / 180;
  return [Math.cos(r), -Math.sin(r)];
}

export function move(from: Point, angle: number, distance: number): Point {
  const [x, y] = dir(angle);
  return [from[0] + x * distance, from[1] + y * distance];
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function mix(a: Point, b: Point, t: number): Point {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
}

export function clamp(t: number): number {
  return Math.min(1, Math.max(0, t));
}

// Smoothly passes through several values, e.g. track(t, [0, 90], [0.5, 120], [1, 80]).
export function track(t: number, ...stops: [number, number][]): number {
  for (let i = 1; i < stops.length; i++) {
    const [t1, v1] = stops[i];
    if (t <= t1 || i === stops.length - 1) {
      const [t0, v0] = stops[i - 1];
      const p = clamp((t - t0) / (t1 - t0));
      return lerp(v0, v1, p * p * (3 - 2 * p));
    }
  }
  return stops[0][1];
}

// A smooth path through all points at an even pace (Catmull-Rom).
export function curve(t: number, points: readonly Point[]): Point {
  const at = clamp(t) * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(at));
  const f = at - i;
  const p = (k: number) => points[Math.min(points.length - 1, Math.max(0, k))];
  const axis = (a: 0 | 1) => {
    const [p0, p1, p2, p3] = [p(i - 1)[a], p(i)[a], p(i + 1)[a], p(i + 2)[a]];
    return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
  };
  return [axis(0), axis(1)];
}

// A limb either reaches for a point (elbow/knee found by IK, `bend` picks the
// side) or is given directly as two bone angles.
export type Limb = { to: Point; bend: 1 | -1 } | { angles: readonly [number, number] };
type Leg = Limb & { toe?: number; scale?: number };

export type Pose = {
  view?: "side" | "front";
  // Side view only: 1 = chest points clockwise of the torso (standing, facing right).
  face?: 1 | -1;
  hip: Point;
  // Direction from hips to shoulders.
  torso: number;
  // Rounds the back (positive = toward the back side).
  curl?: number;
  // Direction from shoulders to head; defaults to the torso's.
  head?: number;
  // "near"/"far" in side view; the right/left half of the picture in front view.
  arm: Limb;
  armFar?: Limb;
  leg: Leg;
  legFar?: Leg;
};

function solve(start: Point, limb: Limb, upper: number, lower: number): [Point, Point] {
  if ("angles" in limb) {
    const middle = move(start, limb.angles[0], upper);
    return [middle, move(middle, limb.angles[1], lower)];
  }
  const dx = limb.to[0] - start[0];
  const dy = limb.to[1] - start[1];
  const wanted = Math.hypot(dx, dy) || 0.001;
  const reach = Math.min(Math.max(wanted, Math.abs(upper - lower) + 0.01), upper + lower - 0.01);
  const ux = dx / wanted;
  const uy = dy / wanted;
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
  const aside = Math.sqrt(Math.max(0, upper * upper - along * along)) * limb.bend;
  return [
    [start[0] + ux * along - uy * aside, start[1] + uy * along + ux * aside],
    [start[0] + ux * reach, start[1] + uy * reach],
  ];
}

const n = (v: number) => v.toFixed(2);

export function circle([x, y]: Point, r: number): string {
  return ellipse([x, y], r, r, 0);
}

export function ellipse([x, y]: Point, rx: number, ry: number, angle: number): string {
  const [ax, ay] = dir(angle);
  const a = `${n(x - ax * rx)} ${n(y - ay * rx)}`;
  const b = `${n(x + ax * rx)} ${n(y + ay * rx)}`;
  return `M${a}A${n(rx)} ${n(ry)} ${n(-angle)} 1 1 ${b}A${n(rx)} ${n(ry)} ${n(-angle)} 1 1 ${a}Z`;
}

// A rounded solid along a line of points, with its own half-width at each —
// what limbs, the torso and all equipment are drawn with.
export function tube(points: readonly Point[], widths: readonly number[], flatEnd = false): string {
  const left: string[] = [];
  const right: string[] = [];
  points.forEach((p, i) => {
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(points.length - 1, i + 1)];
    const length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1;
    const nx = -(after[1] - before[1]) / length;
    const ny = (after[0] - before[0]) / length;
    left.push(`${n(p[0] + nx * widths[i])} ${n(p[1] + ny * widths[i])}`);
    right.unshift(`${n(p[0] - nx * widths[i])} ${n(p[1] - ny * widths[i])}`);
  });
  const last = widths[widths.length - 1];
  const end = flatEnd ? "L" : `A${n(last)} ${n(last)} 0 0 0 `;
  return `M${left.join("L")}${end}${right.join("L")}A${n(widths[0])} ${n(widths[0])} 0 0 0 ${left[0]}Z`;
}

export function bar(a: Point, b: Point, halfWidth: number): string {
  return tube([a, b], [halfWidth, halfWidth]);
}

// Widths are spread evenly from a to b, with a smooth curve in between.
function shaped(a: Point, b: Point, widths: readonly number[], shift = 0, control?: Point, flatEnd = false): string {
  const steps = 10;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const side: Point = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
  const points: Point[] = [];
  const spread: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    const p = control ? mix(mix(a, control, s), mix(control, b, s), s) : mix(a, b, s);
    points.push([p[0] + side[0] * shift, p[1] + side[1] * shift]);
    const at = s * (widths.length - 1);
    const k = Math.min(widths.length - 2, Math.floor(at));
    const f = at - k;
    spread.push(lerp(widths[k], widths[k + 1], f * f * (3 - 2 * f)));
  }
  return tube(points, spread, flatEnd);
}

export type Figure = {
  behind: Shape[];
  front: Shape[];
  // Separate, so a bar can go between the body and the hand holding it.
  nearArms: Shape[];
  hands: [Point, Point];
  shadow: { x: number; width: number };
};

export function drawFigure(pose: Pose, muscles: readonly Muscle[]): Figure {
  const isFront = pose.view === "front";
  const face = pose.face ?? 1;
  const shoulder = move(pose.hip, pose.torso, TORSO);
  const chestSide = pose.torso - 90 * face;
  const works = (m: Muscle) => muscles.includes(m);

  // Side view: the far half sits a touch back, so both arms and legs stay
  // readable. Front view: left and right of the spine.
  const half = (width: number, near: boolean) =>
    isFront ? (near ? width : -width) : 0;
  const across = pose.torso - 90;
  const farShift: Point = isFront ? [0, 0] : [1.6, -1.2];
  const joint = (base: Point, width: number, near: boolean): Point => {
    const p = move(base, across, half(width, near));
    return near ? p : [p[0] + farShift[0], p[1] + farShift[1]];
  };

  function arm(near: boolean): { shapes: Shape[]; hand: Point } {
    const start = joint(shoulder, 9.5, near);
    const limb = near ? pose.arm : (pose.armFar ?? pose.arm);
    const shifted: Limb =
      !near && !pose.armFar && "to" in limb ? { ...limb, to: [limb.to[0] + farShift[0], limb.to[1] + farShift[1]] } : limb;
    const [elbow, hand] = solve(start, shifted, UPPER_ARM, FOREARM);
    const skin: Paint = near || isFront ? "body" : "far";
    const shapes: Shape[] = [
      { d: shaped(start, elbow, [4.3, 4.2, 3.1]), paint: skin },
      { d: shaped(elbow, hand, [3.1, 3.2, 2.1]), paint: skin },
    ];
    if (near || isFront) {
      // Front of a hanging arm is the biceps; which side that is on flips
      // with the direction the figure faces.
      const side = isFront ? 0 : 1.3 * face;
      if (works("biceps")) shapes.push({ d: shaped(mix(start, elbow, 0.22), mix(start, elbow, 0.85), [1.5, 2.6, 1.3], -side), paint: "muscle" });
      if (works("triceps")) shapes.push({ d: shaped(mix(start, elbow, 0.18), mix(start, elbow, 0.85), [1.5, 2.6, 1.3], side), paint: "muscle" });
      if (works("shoulders")) shapes.push({ d: circle(mix(start, elbow, 0.05), 3.7), paint: "muscle" });
    }
    shapes.push({ d: circle(hand, 2.7), paint: skin });
    return { shapes, hand };
  }

  function leg(near: boolean): Shape[] {
    const start = joint(pose.hip, 4.8, near);
    const limb = near ? pose.leg : (pose.legFar ?? pose.leg);
    const shifted: Leg =
      !near && !pose.legFar && "to" in limb ? { ...limb, to: [limb.to[0] + farShift[0], limb.to[1] + farShift[1]] } : limb;
    const scale = limb.scale ?? 1;
    const [knee, ankle] = solve(start, shifted, THIGH * scale, SHIN * scale);
    const skin: Paint = near || isFront ? "body" : "far";
    const shoe: Paint = near || isFront ? "shoe" : "shoe-far";
    const shinAngle = (Math.atan2(-(ankle[1] - knee[1]), ankle[0] - knee[0]) * 180) / Math.PI;
    const toeAngle = limb.toe ?? shinAngle + 90 * (isFront ? 0 : face);
    // Heel slightly behind the ankle, sole below it.
    const heel = move(move(ankle, toeAngle + 180, 1.8), shinAngle, 1.6);
    const toe = move(heel, toeAngle, FOOT + 1.8);
    const side = isFront ? 0 : face;
    const shapes: Shape[] = [
      { d: shaped(knee, ankle, [4, 4.5, 3.2, 2.4], isFront ? 0 : side * 0.5), paint: skin },
      { d: shaped(start, knee, [6.2, 6, 4.1]), paint: skin },
      { d: shaped(start, mix(start, knee, 0.55), [6.5, 6.4, 6], 0, undefined, true), paint: near || isFront ? "shorts" : "shorts-far" },
      { d: tube([heel, mix(heel, toe, 0.5), toe], [2.6, 2.5, 1.9]), paint: shoe },
    ];
    if (near || isFront) {
      if (works("quads")) shapes.push({ d: shaped(mix(start, knee, 0.25), mix(start, knee, 0.92), [1.6, 3, 1.6], isFront ? 0 : -side * 2.1), paint: "muscle" });
      if (works("hamstrings")) shapes.push({ d: shaped(mix(start, knee, 0.25), mix(start, knee, 0.92), [1.6, 2.9, 1.5], isFront ? 0 : side * 2.3), paint: "muscle" });
      if (works("calves")) shapes.push({ d: shaped(mix(knee, ankle, 0.08), mix(knee, ankle, 0.68), [1.4, 2.5, 1.2], isFront ? 0 : side * 2.2), paint: "muscle" });
    }
    return shapes;
  }

  const back = chestSide + 180;
  const middle = mix(pose.hip, shoulder, 0.5);
  const control = move(middle, back, (pose.curl ?? 0) * 2);
  const spine = (s: number) => mix(mix(pose.hip, control, s), mix(control, shoulder, s), s);

  const torso: Shape[] = [
    { d: shaped(pose.hip, shoulder, isFront ? [8.6, 8, 10, 11.6, 8.5] : [6.6, 6, 7.2, 7.6, 5], 0, control), paint: "shirt" },
    { d: shaped(pose.hip, spine(0.2), isFront ? [9.2, 8.9] : [7, 6.7], 0, undefined, true), paint: "shorts" },
  ];
  const patch = (s: number, side: number, offset: number, rx: number, ry: number) =>
    torso.push({ d: ellipse(move(spine(s), side, offset), rx, ry, pose.torso), paint: "muscle" });
  if (isFront) {
    const pair = (s: number, offset: number, rx: number, ry: number) => {
      patch(s, across, offset, rx, ry);
      patch(s, across, -offset, rx, ry);
    };
    if (works("chest")) pair(0.76, 4.6, 3.4, 4);
    if (works("back")) pair(0.62, 6.6, 6, 2.3);
    if (works("core")) pair(0.42, 2.4, 5.5, 1.9);
    if (works("glutes")) pair(0.02, 6, 3.6, 3);
  } else {
    if (works("chest")) patch(0.76, chestSide, 3.7, 5.4, 2.8);
    if (works("back")) patch(0.66, back, 3.6, 7.6, 2.9);
    if (works("core")) patch(0.38, chestSide, 2.9, 7, 2.3);
    if (works("glutes")) patch(-0.02, back, 3, 4.6, 3.4);
  }

  const headAngle = pose.head ?? pose.torso;
  const skull = move(shoulder, headAngle, NECK);
  const hairSide = isFront ? headAngle : headAngle + 55 * face;
  const head: Shape[] = [
    { d: bar(shoulder, mix(shoulder, skull, 0.7), 3), paint: "body" },
    { d: circle(skull, HEAD), paint: "body" },
    { d: hair(skull, hairSide, isFront ? 78 : 92), paint: "hair" },
  ];

  const armFar = arm(false);
  const armNear = arm(true);
  const xs = [pose.hip[0], shoulder[0], skull[0]];
  return {
    behind: isFront ? [...leg(false), ...leg(true)] : [...armFar.shapes, ...leg(false)],
    front: isFront
      ? [...head, ...torso]
      : [...head, ...torso, ...leg(true)],
    nearArms: isFront ? [...armFar.shapes, ...armNear.shapes] : armNear.shapes,
    hands: [armNear.hand, armFar.hand],
    shadow: { x: (Math.min(...xs) + Math.max(...xs)) / 2, width: 16 + (Math.max(...xs) - Math.min(...xs)) / 2 },
  };
}

// The part of the head facing `angle`, cut off by a slightly curved hairline.
function hair(center: Point, angle: number, spread: number): string {
  const r = HEAD + 0.5;
  const a = move(center, angle + spread, r);
  const b = move(center, angle - spread, r);
  return `M${n(a[0])} ${n(a[1])}A${r} ${r} 0 ${spread > 90 ? 1 : 0} 1 ${n(b[0])} ${n(b[1])}Q${n(move(center, angle, 1.5)[0])} ${n(move(center, angle, 1.5)[1])} ${n(a[0])} ${n(a[1])}Z`;
}
