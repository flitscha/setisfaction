"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, CalendarClock } from "lucide-react";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/trpc/routers/_app";
import { trpc } from "@/lib/trpc/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SetForm, type SetFormValues } from "@/components/sets/set-form";
import { ExerciseComment } from "@/components/coach/exercise-comment";
import { useCoachOverview } from "@/components/coach/use-coach-overview";
import { ExerciseTitle } from "@/components/exercises/exercise-title";
import { RestTimer } from "./rest-timer";
import { SkipDialog } from "./skip-dialog";
import { useLocale, useT, type TranslationKey } from "@/lib/i18n/context";
import { compareWithTarget } from "@/lib/set-target";
import { translateExerciseName } from "@/lib/i18n/exercise-names";

type TodayWorkout = NonNullable<inferRouterOutputs<AppRouter>["trainingPlan"]["todayWorkout"]>;
type PlanExercise = TodayWorkout["exercises"][number];
type TodayWorkoutInput = inferRouterInputs<AppRouter>["trainingPlan"]["todayWorkout"];

function targetAt(values: (number | null)[] | null | undefined, slotIndex: number): number | null {
  return values?.[slotIndex] ?? null;
}

// Time is deliberately left out here even when the plan defines a target:
// unlike reps/weight (numbers you already know once the set is done, so a
// pre-filled guess is a fair starting point to correct), a time value only
// becomes real by actually running the stopwatch — pre-filling it would
// make the form think a time is already "existing", so hitting Start would
// immediately hit the stopwatch's own restart-confirmation instead of just
// starting the timing fresh.
function targetsForSlot(exercise: PlanExercise, slotIndex: number): SetFormValues {
  return {
    reps: targetAt(exercise.targetReps, slotIndex) ?? undefined,
    weightKg: targetAt(exercise.targetWeightKg, slotIndex) ?? undefined,
  };
}

// Short label for one set's slot pill, e.g. "10", "10 · 20kg", or plainly
// "Set 2" when nothing at all is fixed for it (the common to-failure case —
// a run of bare question marks read as broken/uncertain rather than "log it
// yourself"). A field with no target only gets its own "–" when some *other*
// tracked field for the same set does have one, so a real value is never
// lost in a sea of placeholders.
function slotLabel(exercise: PlanExercise, slotIndex: number, t: (key: TranslationKey, params?: Record<string, string | number>) => string): string {
  const parts: string[] = [];
  let anyDefined = false;

  if (exercise.tracksReps) {
    const v = targetAt(exercise.targetReps, slotIndex);
    if (v !== null) anyDefined = true;
    parts.push(v !== null ? String(v) : "–");
  }
  if (exercise.tracksTime) {
    const v = targetAt(exercise.targetTimeSeconds, slotIndex);
    if (v !== null) anyDefined = true;
    parts.push(v !== null ? `${v}s` : "–");
  }
  if (exercise.tracksWeight) {
    const v = targetAt(exercise.targetWeightKg, slotIndex);
    if (v !== null) anyDefined = true;
    parts.push(v !== null ? `${v}kg` : "–");
  }

  return anyDefined ? parts.join(" · ") : t("planCard.setN", { n: slotIndex + 1 });
}

// A logged set shows what was actually done, and next to it what was planned
// if that's different: "12/10" with an arrow up, "8/10" with one down.
function LoggedPill({ exercise, slotIndex }: { exercise: PlanExercise; slotIndex: number }) {
  const t = useT();
  // Optional: a cached workout from the previous version doesn't have it.
  const logged = exercise.logged?.[slotIndex];
  if (!logged) return <SlotPill label={slotLabel(exercise, slotIndex, t)} done />;
  const { label, result } = compareWithTarget(logged, {
    reps: targetAt(exercise.targetReps, slotIndex),
    timeSeconds: targetAt(exercise.targetTimeSeconds, slotIndex),
    weightKg: targetAt(exercise.targetWeightKg, slotIndex),
  });
  if (result !== "over" && result !== "under") {
    return <SlotPill label={label || t("planCard.setN", { n: slotIndex + 1 })} done />;
  }
  const Arrow = result === "over" ? ArrowUp : ArrowDown;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-medium ${
        result === "over" ? "bg-accent text-accent-foreground" : "bg-amber-400 text-amber-950"
      }`}
    >
      <Arrow size={12} strokeWidth={3} aria-label={t(result === "over" ? "planCard.overTarget" : "planCard.underTarget")} />
      {label}
    </span>
  );
}

function SlotPill({ label, done }: { label: string; done: boolean }) {
  return (
    <span
      className={
        done
          ? "inline-flex items-center gap-1 rounded-full bg-accent text-accent-foreground px-3 py-1 text-sm font-medium"
          : "inline-flex items-center gap-1 rounded-full border border-card-border px-3 py-1 text-sm text-muted"
      }
    >
      {done && <Check size={12} />}
      {label}
    </span>
  );
}

export function PlanWorkoutCard({
  workout,
  isReadOnly,
  queryInput,
  todayRangeKey,
}: {
  workout: TodayWorkout;
  isReadOnly: boolean;
  // The exact variables object passed to the todayWorkout query, so this
  // component can patch that same cache entry optimistically.
  queryInput: TodayWorkoutInput;
  todayRangeKey: { dayStart: Date; dayEnd: Date };
}) {
  const t = useT();
  const { locale } = useLocale();
  const utils = trpc.useUtils();
  const [expandedExerciseId, setExpandedExerciseId] = useState<string | null>(null);
  const canSkip = useCoachOverview().data != null && !isReadOnly && workout.dayKey !== undefined;
  // The exercises the skip dialog is currently asking about; null = closed.
  const [skipping, setSkipping] = useState<PlanExercise[] | null>(null);
  const open = workout.exercises.filter((e) => e.loggedCount < e.setsCount && !e.skipReason);
  const unskip = trpc.coach.unskipExercise.useMutation({
    onSettled: () => utils.trainingPlan.todayWorkout.invalidate(),
  });
  const [pendingExerciseId, setPendingExerciseId] = useState<string | null>(null);
  const [rest, setRest] = useState<{ exerciseName: string; seconds: number; setNumber: number; setsCount: number } | null>(
    null,
  );
  // A ref (not state) so a double-tap within the same synchronous event —
  // before React has re-rendered the disabled button — is still blocked.
  // Someone unsure whether their first tap registered is exactly who'd tap
  // twice fast enough to slip past a state-only check.
  const loggingRef = useRef<Set<string>>(new Set());

  const createSet = trpc.set.create.useMutation({
    // Optimistic on both caches this affects: the plan checklist's own
    // progress count, and the normal per-exercise card below (which shows
    // the actual logged value as a chip) — so checking off a set feels
    // instant on both surfaces instead of waiting on the round trip.
    onMutate: async (input) => {
      await Promise.all([utils.trainingPlan.todayWorkout.cancel(queryInput), utils.set.listByDay.cancel(todayRangeKey)]);
      const previousWorkout = utils.trainingPlan.todayWorkout.getData(queryInput);
      const previousSets = utils.set.listByDay.getData(todayRangeKey);
      const exercise = workout.exercises.find((e) => e.exerciseId === input.exerciseId);

      utils.trainingPlan.todayWorkout.setData(queryInput, (old) => {
        if (!old) return old;
        const exercises = old.exercises.map((e) =>
          e.exerciseId === input.exerciseId
            ? {
                ...e,
                loggedCount: Math.min(e.setsCount, e.loggedCount + 1),
                logged: [
                  ...(e.logged ?? []),
                  { reps: input.reps ?? null, timeSeconds: input.timeSeconds ?? null, weightKg: input.weightKg ?? null },
                ],
              }
            : e,
        );
        return { ...old, exercises, isComplete: exercises.every((e) => e.loggedCount >= e.setsCount || !!e.skipReason) };
      });

      if (exercise) {
        utils.set.listByDay.setData(todayRangeKey, (old) => [
          ...(old ?? []),
          {
            id: `optimistic-${crypto.randomUUID()}`,
            exerciseId: exercise.exerciseId,
            exerciseName: exercise.exerciseName,
            exerciseUserId: exercise.exerciseUserId,
            tracksReps: exercise.tracksReps,
            tracksTime: exercise.tracksTime,
            tracksWeight: exercise.tracksWeight,
            performedAt: new Date(),
            reps: input.reps ?? null,
            timeSeconds: input.timeSeconds ?? null,
            weightKg: input.weightKg ?? null,
            isPr: false,
            prFields: [],
            labelPrFields: false,
          },
        ]);
      }

      return { previousWorkout, previousSets };
    },
    onError: (_error, _input, context) => {
      if (context?.previousWorkout !== undefined) utils.trainingPlan.todayWorkout.setData(queryInput, context.previousWorkout);
      if (context?.previousSets) utils.set.listByDay.setData(todayRangeKey, context.previousSets);
    },
    onSuccess: () => {
      utils.stats.aggregates.invalidate();
    },
    onSettled: () => {
      utils.trainingPlan.todayWorkout.invalidate();
      utils.set.listByDay.invalidate();
    },
  });

  function logSet(exercise: PlanExercise, slotIndex: number, values: SetFormValues) {
    if (loggingRef.current.has(exercise.id)) return;
    loggingRef.current.add(exercise.id);
    setPendingExerciseId(exercise.id);

    createSet.mutate(
      { exerciseId: exercise.exerciseId, ...values },
      {
        onSuccess: () => {
          setExpandedExerciseId(null);
          // A falsy check, not just != null: restSeconds: 0 means the rest
          // timer would show for an instant and auto-dismiss itself, which
          // is a pointless flash rather than a real rest period.
          if (exercise.restSeconds) {
            setRest({
              exerciseName: translateExerciseName({ name: exercise.exerciseName, userId: exercise.exerciseUserId }, locale),
              seconds: exercise.restSeconds,
              setNumber: slotIndex + 1,
              setsCount: exercise.setsCount,
            });
          }
        },
        onSettled: () => {
          loggingRef.current.delete(exercise.id);
          setPendingExerciseId(null);
        },
      },
    );
  }

  // Always opens the confirm dialog rather than logging straight away, even
  // when the plan defines every tracked value — pre-filled with the plan's
  // numbers, but still an editable form, so a set that actually went a rep
  // over (or under) plan can be corrected before it's saved instead of only
  // afterward through the normal edit flow.
  function handleLogNext(exercise: PlanExercise) {
    const slotIndex = exercise.loggedCount;
    if (slotIndex >= exercise.setsCount) return;
    setExpandedExerciseId(exercise.id);
  }

  return (
    <>
      <Card className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <CalendarClock size={18} className="text-accent shrink-0" />
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-muted font-medium">
              {workout.isCatchUp ? t("planCard.catchUp") : t("planCard.today")}
            </p>
            <p className="font-semibold truncate">{workout.workoutName}</p>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          {workout.exercises.map((exercise) => {
            const done = exercise.loggedCount >= exercise.setsCount;
            const isExpanded = expandedExerciseId === exercise.id;
            const isPending = pendingExerciseId === exercise.id;
            const nextSlot = exercise.loggedCount;

            return (
              <div key={exercise.id} className="border-t border-card-border pt-3 flex flex-col gap-2">
                <ExerciseTitle
                  name={exercise.exerciseName}
                  displayName={translateExerciseName({ name: exercise.exerciseName, userId: exercise.exerciseUserId }, locale)}
                />

                <div className="flex flex-wrap gap-2">
                  {Array.from({ length: exercise.setsCount }, (_, i) =>
                    i < exercise.loggedCount ? (
                      <LoggedPill key={i} exercise={exercise} slotIndex={i} />
                    ) : (
                      <SlotPill key={i} label={slotLabel(exercise, i, t)} done={false} />
                    ),
                  )}
                </div>

                {done ? (
                  <p className="text-sm text-accent flex items-center gap-1">
                    <Check size={14} /> {t("planCard.allSetsDone")}
                  </p>
                ) : exercise.skipReason ? (
                  <div className="flex items-center justify-between gap-2 text-sm text-muted">
                    <span className="min-w-0 break-words">{t("skip.skipped", { reason: exercise.skipReason })}</span>
                    {canSkip && (
                      <Button
                        variant="ghost"
                        disabled={unskip.isPending}
                        onClick={() => unskip.mutate({ day: workout.dayKey!, exerciseId: exercise.exerciseId })}
                      >
                        {t("skip.undo")}
                      </Button>
                    )}
                  </div>
                ) : (
                  !isReadOnly &&
                  !isExpanded && (
                    <div className="flex gap-2">
                      <Button
                        variant="secondary"
                        className="flex-1"
                        onClick={() => handleLogNext(exercise)}
                        disabled={isPending}
                      >
                        {isPending
                          ? t("planCard.logging")
                          : t("planCard.logSet", { n: nextSlot + 1, total: exercise.setsCount })}
                      </Button>
                      {canSkip && (
                        <Button variant="ghost" onClick={() => setSkipping([exercise])} disabled={isPending}>
                          {t("skip.skip")}
                        </Button>
                      )}
                    </div>
                  )
                )}

                {isExpanded && (
                  <SetForm
                    key={`${exercise.id}-${nextSlot}`}
                    exercise={exercise}
                    initialValues={targetsForSlot(exercise, nextSlot)}
                    onSubmit={(values) => logSet(exercise, nextSlot, values)}
                    isSubmitting={isPending}
                    onCancel={() => setExpandedExerciseId(null)}
                  />
                )}

                <ExerciseComment exerciseId={exercise.exerciseId} isReadOnly={isReadOnly} />
              </div>
            );
          })}
        </div>

        {canSkip && open.length > 1 && (
          <Button variant="ghost" onClick={() => setSkipping(open)}>
            {t("skip.skipRest")}
          </Button>
        )}
      </Card>

      {skipping && workout.dayKey && (
        <SkipDialog
          day={workout.dayKey}
          exerciseIds={skipping.map((e) => e.exerciseId)}
          title={
            skipping.length === 1
              ? translateExerciseName({ name: skipping[0].exerciseName, userId: skipping[0].exerciseUserId }, locale)
              : t("skip.skipRest")
          }
          onClose={() => setSkipping(null)}
        />
      )}

      {rest && (
        <RestTimer
          exerciseName={rest.exerciseName}
          seconds={rest.seconds}
          setNumber={rest.setNumber}
          setsCount={rest.setsCount}
          onDone={() => setRest(null)}
        />
      )}
    </>
  );
}
