import { and, asc, eq, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import {
  coachReviews,
  exercises,
  sets,
  trainingPlans,
  trainingPlanWorkouts,
  workoutExercises,
  workouts,
} from "@/server/db/schema";
import { CoachError } from "./error";

const PLAN_NAME = "Coach-Plan";
const WORKOUT_PREFIX = "Coach: ";

const wholeNumbers = (max: number) => z.array(z.number().int().min(0).max(max).nullable());

const plannedExercise = z
  .object({
    name: z.string().trim().min(1).max(100).describe("Exact exercise name from list_exercises (or from newExercises)"),
    sets: z.number().int().min(1).max(6),
    reps: wholeNumbers(200).optional().describe("Target per set, one entry per set; null = as many as possible"),
    timeSeconds: wholeNumbers(3600).optional().describe("Target seconds per set, one entry per set"),
    weightKg: z.array(z.number().min(0).max(999).nullable()).optional().describe("Target weight per set, one entry per set"),
    restSeconds: z.number().int().min(0).max(600).optional().describe("Rest between sets"),
  })
  .refine((e) => [e.reps, e.timeSeconds, e.weightKg].every((target) => !target || target.length === e.sets), {
    message: "each target needs exactly one entry per set",
  });

const plannedWorkout = z.object({
  name: z.string().trim().min(1).max(80),
  weekday: z.number().int().min(0).max(6).describe("0 = Sunday, 1 = Monday ... 6 = Saturday"),
  exercises: z
    .array(plannedExercise)
    .min(1)
    .max(10)
    .refine((list) => list.reduce((sum, e) => sum + e.sets, 0) <= 25, { message: "more than 25 sets" })
    .refine((list) => new Set(list.map((e) => e.name.toLowerCase())).size === list.length, {
      message: "duplicate exercise",
    }),
});

const newExercise = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().min(1).max(1000).describe("How to do it, in the user's language"),
    tracksReps: z.boolean(),
    tracksTime: z.boolean(),
    tracksWeight: z.boolean(),
  })
  .refine((e) => e.tracksReps || e.tracksTime || e.tracksWeight, { message: "must track reps, time or weight" });

export const planSchema = z.object({
  summary: z
    .string()
    .trim()
    .min(1)
    .max(3000)
    .describe("Shown to the user in the app: what you saw, what you changed and why. In the user's language, under 150 words"),
  stepGoal: z.number().int().min(2000).max(20000).describe("Daily step goal"),
  newExercises: z.array(newExercise).max(5).default([]).describe("Only for exercises list_exercises doesn't have"),
  workouts: z
    .array(plannedWorkout)
    .min(1)
    .max(6)
    .refine((list) => new Set(list.map((w) => w.weekday)).size === list.length, { message: "duplicate weekday" })
    .refine((list) => new Set(list.map((w) => w.name.toLowerCase())).size === list.length, { message: "duplicate name" })
    .describe("The complete week. Weekdays left out are rest days"),
});
export type Plan = z.infer<typeof planSchema>;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Personal exercises win over a standard one of the same name (a fork).
export async function exerciseCatalog(tx: Tx | typeof db, userId: string) {
  const rows = await tx
    .select()
    .from(exercises)
    .where(sql`${exercises.userId} = ${userId} or ${exercises.userId} is null`)
    .orderBy(sql`(${exercises.userId} is not null)`, exercises.name);
  return new Map(rows.map((row) => [row.name.toLowerCase(), row]));
}

export async function activePlan(tx: Tx | typeof db, userId: string) {
  return tx
    .select({
      plan: trainingPlans.name,
      weekday: trainingPlanWorkouts.weekday,
      workout: workouts.name,
      exercise: exercises.name,
      sets: workoutExercises.setsCount,
      reps: workoutExercises.targetReps,
      timeSeconds: workoutExercises.targetTimeSeconds,
      weightKg: workoutExercises.targetWeightKg,
      restSeconds: workoutExercises.restSeconds,
    })
    .from(trainingPlans)
    .innerJoin(trainingPlanWorkouts, eq(trainingPlanWorkouts.trainingPlanId, trainingPlans.id))
    .innerJoin(workouts, eq(workouts.id, trainingPlanWorkouts.workoutId))
    .innerJoin(workoutExercises, eq(workoutExercises.workoutId, workouts.id))
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(and(eq(trainingPlans.userId, userId), eq(trainingPlans.isActive, true)))
    .orderBy(asc(trainingPlanWorkouts.weekday), asc(workoutExercises.position));
}

class DryRun extends Error {}

// Replaces the coach's own plan and stores the review. The user's own plans are
// only deactivated, never changed, and logged sets are never touched.
export async function applyPlan(userId: string, plan: Plan, { timeZone, dryRun }: { timeZone: string; dryRun: boolean }) {
  let result: { plan: Awaited<ReturnType<typeof activePlan>>; trainedToday: boolean } | undefined;

  try {
    await db.transaction(async (tx) => {
      // One at a time per user: two clients applying at once would mix.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);

      const known = await exerciseCatalog(tx, userId);
      const added = plan.newExercises.filter((e) => !known.has(e.name.toLowerCase()));
      if (added.length > 0) await tx.insert(exercises).values(added.map((e) => ({ ...e, userId })));
      const catalog = added.length > 0 ? await exerciseCatalog(tx, userId) : known;

      await tx
        .update(trainingPlans)
        .set({ isActive: false })
        .where(and(eq(trainingPlans.userId, userId), eq(trainingPlans.isActive, true)));
      const [existingPlan] = await tx
        .update(trainingPlans)
        .set({ isActive: true })
        .where(and(eq(trainingPlans.userId, userId), sql`lower(${trainingPlans.name}) = lower(${PLAN_NAME})`))
        .returning({ id: trainingPlans.id });
      const [{ id: planId }] = existingPlan
        ? [existingPlan]
        : await tx
            .insert(trainingPlans)
            .values({ userId, name: PLAN_NAME, isActive: true })
            .returning({ id: trainingPlans.id });
      await tx.delete(trainingPlanWorkouts).where(eq(trainingPlanWorkouts.trainingPlanId, planId));

      const keptIds: string[] = [];
      for (const workout of plan.workouts) {
        const name = WORKOUT_PREFIX + workout.name;
        const [existing] = await tx
          .update(workouts)
          .set({ name })
          .where(and(eq(workouts.userId, userId), sql`lower(${workouts.name}) = lower(${name})`))
          .returning({ id: workouts.id });
        const [{ id: workoutId }] = existing
          ? [existing]
          : await tx.insert(workouts).values({ userId, name }).returning({ id: workouts.id });
        keptIds.push(workoutId);
        await tx.delete(workoutExercises).where(eq(workoutExercises.workoutId, workoutId));
        await tx.insert(workoutExercises).values(
          workout.exercises.map((e, position) => {
            const exercise = catalog.get(e.name.toLowerCase());
            if (!exercise) throw new CoachError(`Unknown exercise "${e.name}". Use the exact name from list_exercises.`);
            if (e.reps && !exercise.tracksReps) throw new CoachError(`"${e.name}" doesn't track reps.`);
            if (e.timeSeconds && !exercise.tracksTime) throw new CoachError(`"${e.name}" doesn't track time.`);
            if (e.weightKg && !exercise.tracksWeight) throw new CoachError(`"${e.name}" doesn't track weight.`);
            return {
              workoutId,
              exerciseId: exercise.id,
              position,
              setsCount: e.sets,
              targetReps: e.reps,
              targetTimeSeconds: e.timeSeconds,
              targetWeightKg: e.weightKg,
              restSeconds: e.restSeconds,
            };
          }),
        );
        await tx.insert(trainingPlanWorkouts).values({ trainingPlanId: planId, weekday: workout.weekday, workoutId });
      }

      // Coach workouts from an earlier week that this plan no longer uses.
      // Anything the user scheduled in a plan of their own stays.
      await tx
        .delete(workouts)
        .where(
          and(
            eq(workouts.userId, userId),
            sql`starts_with(${workouts.name}, ${WORKOUT_PREFIX})`,
            notInArray(workouts.id, keptIds),
            sql`not exists (select 1 from ${trainingPlanWorkouts} where ${trainingPlanWorkouts.workoutId} = ${workouts.id})`,
          ),
        );

      const review = { summary: plan.summary, stepGoal: plan.stepGoal, plan };
      await tx
        .insert(coachReviews)
        .values({ userId, day: sql`(now() at time zone ${timeZone})::date`, ...review })
        .onConflictDoUpdate({ target: [coachReviews.userId, coachReviews.day], set: { ...review, createdAt: new Date() } });

      const [today] = await tx
        .select({ id: sets.id })
        .from(sets)
        .where(
          and(
            eq(sets.userId, userId),
            sql`(${sets.performedAt} at time zone ${timeZone})::date = (now() at time zone ${timeZone})::date`,
          ),
        )
        .limit(1);
      result = { plan: await activePlan(tx, userId), trainedToday: today !== undefined };
      if (dryRun) throw new DryRun();
    });
  } catch (error) {
    if (!(error instanceof DryRun)) throw error;
  }
  return result!;
}
