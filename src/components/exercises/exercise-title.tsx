"use client";

import { Suspense, lazy } from "react";
import { useCoachOverview } from "@/components/coach/use-coach-overview";

export type ExerciseTitleProps = {
  // The exercise's real (untranslated) name, which animations are found by.
  name: string;
  displayName: string;
};

function PlainTitle({ displayName }: ExerciseTitleProps) {
  return <p className="font-medium">{displayName}</p>;
}

// The figure and its poses are only downloaded where they're shown. Without a
// connection (or right after a deploy) the plain name is good enough.
const AnimatedTitle = lazy(() => import("./exercise-animation").catch(() => ({ default: PlainTitle })));
const AnimatedPlayer = lazy(() =>
  import("./exercise-animation").then((m) => ({ default: m.ExerciseAnimationPlayer })).catch(() => ({ default: () => null })),
);

// An exercise's name with a small picture; tapping it plays the animation.
// Just the name for accounts without the coach features (still a trial).
export function ExerciseTitle(props: ExerciseTitleProps) {
  const { data } = useCoachOverview();
  if (!data) return <PlainTitle {...props} />;
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-3">
          <div className="h-12 w-16 shrink-0 rounded-lg border border-card-border" />
          <PlainTitle {...props} />
        </div>
      }
    >
      <AnimatedTitle {...props} />
    </Suspense>
  );
}

// Only the animation, for places that are already expanded.
export function ExerciseDemo({ name }: { name: string }) {
  const { data } = useCoachOverview();
  if (!data) return null;
  return (
    <Suspense fallback={<div className="aspect-[4/3] w-full rounded-xl border border-card-border" />}>
      <AnimatedPlayer name={name} />
    </Suspense>
  );
}
