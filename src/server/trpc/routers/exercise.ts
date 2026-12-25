import { TRPCError } from "@trpc/server";
import { and, count, eq, inArray, isNotNull, isNull, notInArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import {
  exerciseGroupMembers,
  exerciseGroups,
  exercisePrSettings,
  exercises,
  profiles,
  sets,
  workoutExercises,
  workouts,
} from "@/server/db/schema";
import { isUniqueViolation } from "@/server/db/errors";
import { getStoredPrFields } from "@/server/db/pr-settings";
import { defaultPrFields } from "@/lib/pr";
import { availableTrackedFields } from "@/lib/tracked-fields";
import { readProcedure, router, writeProcedure } from "../trpc";

// Omitted = leave this user's PR choice for the exercise as it is.
const prFieldsInput = z.array(z.enum(["reps", "time", "weight", "volume"])).min(1).optional();

// Groups created along with saving the exercise.
const newGroupNamesInput = z.array(z.string().trim().min(1).max(50)).max(10).default([]);

const exerciseFields = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  description: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((value) => value || undefined),
  tracksReps: z.boolean(),
  tracksTime: z.boolean(),
  tracksWeight: z.boolean(),
  groupIds: z.array(z.string().uuid()).default([]),
  newGroupNames: newGroupNamesInput,
  prFields: prFieldsInput,
});

function hasTrackedField(data: { tracksReps: boolean; tracksTime: boolean; tracksWeight: boolean }) {
  return data.tracksReps || data.tracksTime || data.tracksWeight;
}

const trackedFieldIssue = {
  message: "At least one of reps, time, or weight must be tracked",
  path: ["tracksReps"] as PropertyKey[],
};

const createExerciseInput = exerciseFields.refine(hasTrackedField, trackedFieldIssue);
const updateExerciseInput = exerciseFields.extend({ id: z.string().uuid() }).refine(hasTrackedField, trackedFieldIssue);

// Verifies the given group ids belong to the user, so a exercise can't be linked to someone else's group.
async function assertOwnsGroups(groupIds: string[], userId: string) {
  if (groupIds.length === 0) return;
  const owned = await db
    .select({ id: exerciseGroups.id })
    .from(exerciseGroups)
    .where(and(inArray(exerciseGroups.id, groupIds), eq(exerciseGroups.userId, userId)));
  if (owned.length !== groupIds.length) {
    throw new TRPCError({ code: "NOT_FOUND", message: "One or more groups don't exist." });
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// The chosen groups plus the newly named ones. A name that already exists
// (ignoring case) means that group rather than an error.
async function withNewGroups(tx: Tx, userId: string, groupIds: string[], newGroupNames: string[]) {
  if (newGroupNames.length === 0) return [...new Set(groupIds)];
  const names = [...new Map(newGroupNames.map((name) => [name.toLowerCase(), name])).values()];
  await tx
    .insert(exerciseGroups)
    .values(names.map((name) => ({ name, userId })))
    .onConflictDoNothing();
  const named = await tx
    .select({ id: exerciseGroups.id })
    .from(exerciseGroups)
    .where(
      and(
        eq(exerciseGroups.userId, userId),
        or(...names.map((name) => sql`lower(${exerciseGroups.name}) = lower(${name})`)),
      ),
    );
  return [...new Set([...groupIds, ...named.map((group) => group.id)])];
}

// Stores this user's PR-field choice for an exercise — or removes it when it
// matches the default, so "never chosen" stays distinguishable and keeps
// following defaultPrFields. Fields the exercise doesn't track are dropped
// here rather than rejected (effectivePrFields would ignore them anyway).
async function savePrFields(
  tx: Tx,
  userId: string,
  exercise: { id: string; tracksReps: boolean; tracksTime: boolean; tracksWeight: boolean },
  prFields: z.infer<typeof prFieldsInput>,
) {
  if (!prFields) return;
  const available = availableTrackedFields(exercise);
  const chosen = [...new Set(prFields)].filter((field) => available.includes(field));
  const defaults = defaultPrFields(exercise);
  const isDefault =
    chosen.length === 0 || (chosen.length === defaults.length && chosen.every((field) => defaults.includes(field)));
  const where = and(eq(exercisePrSettings.userId, userId), eq(exercisePrSettings.exerciseId, exercise.id));

  if (isDefault) {
    await tx.delete(exercisePrSettings).where(where);
    return;
  }
  await tx
    .insert(exercisePrSettings)
    .values({ userId, exerciseId: exercise.id, prFields: chosen })
    .onConflictDoUpdate({ target: [exercisePrSettings.userId, exercisePrSettings.exerciseId], set: { prFields: chosen } });
}

// Scoped to the viewing user's own groups — a shared exercise's id can be
// filed into other users' groups too (e.g. via their own seed run), which
// isn't this viewer's grouping to see.
async function getGroupIdsByExercise(exerciseIds: string[], userId: string): Promise<Map<string, string[]>> {
  if (exerciseIds.length === 0) return new Map();
  const rows = await db
    .select({ exerciseId: exerciseGroupMembers.exerciseId, groupId: exerciseGroupMembers.groupId })
    .from(exerciseGroupMembers)
    .innerJoin(exerciseGroups, eq(exerciseGroups.id, exerciseGroupMembers.groupId))
    .where(and(inArray(exerciseGroupMembers.exerciseId, exerciseIds), eq(exerciseGroups.userId, userId)));

  const map = new Map<string, string[]>();
  for (const row of rows) {
    const existing = map.get(row.exerciseId);
    if (existing) existing.push(row.groupId);
    else map.set(row.exerciseId, [row.groupId]);
  }
  return map;
}

// Standard exercises this user has forked (to change tracked fields) —
// hidden from their lists in favor of the personal fork that replaces them.
async function getForkedAwayStandardIds(userId: string): Promise<string[]> {
  const rows = await db
    .select({ forkedFromId: exercises.forkedFromId })
    .from(exercises)
    .where(and(eq(exercises.userId, userId), isNotNull(exercises.forkedFromId)));
  return rows.map((r) => r.forkedFromId).filter((id): id is string => id !== null);
}

// Standard exercises hidden by this user's own profiles.wantsCalisthenics/
// wantsGym choice (see schema.ts) — never a standard exercise they've
// already logged a set against, even if its whole category is off, so
// turning a category off can only decrease what's offered going forward,
// never take away access to something already trained.
async function getCategoryHiddenIds(userId: string): Promise<string[]> {
  const [profile] = await db
    .select({ wantsCalisthenics: profiles.wantsCalisthenics, wantsGym: profiles.wantsGym })
    .from(profiles)
    .where(eq(profiles.userId, userId));
  if (!profile) return [];

  const excludedCategories: ("calisthenics" | "gym")[] = [];
  if (!profile.wantsCalisthenics) excludedCategories.push("calisthenics");
  if (!profile.wantsGym) excludedCategories.push("gym");
  if (excludedCategories.length === 0) return [];

  const excludedRows = await db
    .select({ id: exercises.id })
    .from(exercises)
    .where(and(isNull(exercises.userId), inArray(exercises.category, excludedCategories)));
  if (excludedRows.length === 0) return [];

  const trainedRows = await db
    .select({ exerciseId: sets.exerciseId })
    .from(sets)
    .where(
      and(
        eq(sets.userId, userId),
        inArray(
          sets.exerciseId,
          excludedRows.map((r) => r.id),
        ),
      ),
    )
    .groupBy(sets.exerciseId);
  const trainedIds = new Set(trainedRows.map((r) => r.exerciseId));

  return excludedRows.map((r) => r.id).filter((id) => !trainedIds.has(id));
}

// The exercises a given user sees: their own plus every standard one, minus
// any standard exercise they've personally forked away (see updateStandard)
// or excluded via their exercise-category preference (see
// getCategoryHiddenIds). Exported so community.ts can build the same list
// for a friend's profile, after checking friendship — this has no access
// control of its own.
export async function listVisibleExercises(userId: string) {
  const [forkedAwayIds, categoryHiddenIds] = await Promise.all([
    getForkedAwayStandardIds(userId),
    getCategoryHiddenIds(userId),
  ]);
  const hiddenIds = [...forkedAwayIds, ...categoryHiddenIds];

  const rows = await db
    .select()
    .from(exercises)
    .where(
      and(
        or(eq(exercises.userId, userId), isNull(exercises.userId)),
        hiddenIds.length > 0 ? notInArray(exercises.id, hiddenIds) : undefined,
      ),
    )
    .orderBy(exercises.name);

  const groupIdsByExercise = await getGroupIdsByExercise(rows.map((r) => r.id), userId);
  return rows.map((row) => ({ ...row, groupIds: groupIdsByExercise.get(row.id) ?? [] }));
}

export const exerciseRouter = router({
  list: readProcedure.query(({ ctx }) => listVisibleExercises(ctx.viewUserId)),

  getById: readProcedure.input(z.object({ id: z.string().uuid() })).query(async ({ ctx, input }) => {
    const exerciseQuery = (async () => {
      const [forkedAwayIds, categoryHiddenIds] = await Promise.all([
        getForkedAwayStandardIds(ctx.viewUserId),
        getCategoryHiddenIds(ctx.viewUserId),
      ]);
      const hiddenIds = [...forkedAwayIds, ...categoryHiddenIds];

      const [exercise] = await db
        .select()
        .from(exercises)
        .where(
          and(
            eq(exercises.id, input.id),
            or(eq(exercises.userId, ctx.viewUserId), isNull(exercises.userId)),
            hiddenIds.length > 0 ? notInArray(exercises.id, hiddenIds) : undefined,
          ),
        );
      return exercise;
    })();

    // setsCount and groupIds only need input.id, known upfront — run
    // alongside the exercise lookup above instead of waiting on it.
    const [exercise, [setsCountRow], groupIdsByExercise, storedPrFields] = await Promise.all([
      exerciseQuery,
      // Scoped to this user's own sets — a standard exercise can be shared
      // with sets logged by other users too, which aren't this viewer's to count.
      db.select({ value: count() }).from(sets).where(and(eq(sets.exerciseId, input.id), eq(sets.userId, ctx.viewUserId))),
      getGroupIdsByExercise([input.id], ctx.viewUserId),
      getStoredPrFields(ctx.viewUserId, [input.id]),
    ]);

    if (!exercise) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }

    return {
      ...exercise,
      setsCount: setsCountRow.value,
      groupIds: groupIdsByExercise.get(exercise.id) ?? [],
      // The raw stored choice (null = never chosen); the page resolves it
      // against whatever tracked fields its form currently has.
      prFields: storedPrFields.get(exercise.id) ?? null,
    };
  }),

  create: writeProcedure.input(createExerciseInput).mutation(async ({ ctx, input }) => {
    const { groupIds: chosenGroupIds, newGroupNames, prFields, ...values } = input;
    await assertOwnsGroups(chosenGroupIds, ctx.userId);

    try {
      return await db.transaction(async (tx) => {
        const groupIds = await withNewGroups(tx, ctx.userId, chosenGroupIds, newGroupNames);
        const [exercise] = await tx
          .insert(exercises)
          .values({ ...values, userId: ctx.userId })
          .returning();

        if (groupIds.length > 0) {
          await tx.insert(exerciseGroupMembers).values(groupIds.map((groupId) => ({ exerciseId: exercise.id, groupId })));
        }
        await savePrFields(tx, ctx.userId, exercise, prFields);

        return { ...exercise, groupIds };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new TRPCError({ code: "CONFLICT", message: "An exercise with this name already exists." });
      }
      throw error;
    }
  }),

  // Standard (userId-null) exercises are never editable this way — the name
  // and description have to stay identical for everyone so training on them
  // stays comparable. Only a user's own exercises can be renamed/redescribed;
  // see updateStandard for what a standard exercise's own page can change.
  update: writeProcedure.input(updateExerciseInput).mutation(async ({ ctx, input }) => {
    const { id, groupIds: chosenGroupIds, newGroupNames, prFields, ...values } = input;
    await assertOwnsGroups(chosenGroupIds, ctx.userId);

    try {
      return await db.transaction(async (tx) => {
        const groupIds = await withNewGroups(tx, ctx.userId, chosenGroupIds, newGroupNames);
        const [exercise] = await tx
          .update(exercises)
          .set(values)
          .where(and(eq(exercises.id, id), eq(exercises.userId, ctx.userId)))
          .returning();

        if (!exercise) {
          throw new TRPCError({ code: "NOT_FOUND" });
        }

        await tx.delete(exerciseGroupMembers).where(eq(exerciseGroupMembers.exerciseId, id));
        if (groupIds.length > 0) {
          await tx.insert(exerciseGroupMembers).values(groupIds.map((groupId) => ({ exerciseId: id, groupId })));
        }
        await savePrFields(tx, ctx.userId, exercise, prFields);

        return { ...exercise, groupIds };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new TRPCError({ code: "CONFLICT", message: "An exercise with this name already exists." });
      }
      throw error;
    }
  }),

  // What a standard exercise's own page can change: this user's grouping of
  // it, always; and its tracked fields, by forking. The shared definition
  // itself must stay identical for everyone, so a different reps/time/weight
  // combo becomes this user's own exercise instead — same name, taking over
  // their past sets on it — rather than changing the standard for everyone.
  // See restoreStandard to undo a fork.
  updateStandard: writeProcedure
    .input(
      z
        .object({
          id: z.string().uuid(),
          groupIds: z.array(z.string().uuid()).default([]),
          newGroupNames: newGroupNamesInput,
          tracksReps: z.boolean(),
          tracksTime: z.boolean(),
          tracksWeight: z.boolean(),
          prFields: prFieldsInput,
        })
        .refine(hasTrackedField, trackedFieldIssue),
    )
    .mutation(async ({ ctx, input }) => {
      const { id, groupIds: chosenGroupIds, newGroupNames, tracksReps, tracksTime, tracksWeight, prFields } = input;
      await assertOwnsGroups(chosenGroupIds, ctx.userId);

      const [standard] = await db
        .select()
        .from(exercises)
        .where(and(eq(exercises.id, id), isNull(exercises.userId)));
      if (!standard) {
        throw new TRPCError({ code: "NOT_FOUND" });
      }

      const typeUnchanged =
        tracksReps === standard.tracksReps &&
        tracksTime === standard.tracksTime &&
        tracksWeight === standard.tracksWeight;

      if (typeUnchanged) {
        const ownGroups = await db
          .select({ id: exerciseGroups.id })
          .from(exerciseGroups)
          .where(eq(exerciseGroups.userId, ctx.userId));
        const ownGroupIds = ownGroups.map((g) => g.id);

        await db.transaction(async (tx) => {
          const groupIds = await withNewGroups(tx, ctx.userId, chosenGroupIds, newGroupNames);
          if (ownGroupIds.length > 0) {
            await tx
              .delete(exerciseGroupMembers)
              .where(and(eq(exerciseGroupMembers.exerciseId, id), inArray(exerciseGroupMembers.groupId, ownGroupIds)));
          }
          if (groupIds.length > 0) {
            await tx.insert(exerciseGroupMembers).values(groupIds.map((groupId) => ({ exerciseId: id, groupId })));
          }
          await savePrFields(tx, ctx.userId, standard, prFields);
        });

        return { forked: false as const, exerciseId: id };
      }

      try {
        const fork = await db.transaction(async (tx) => {
          const groupIds = await withNewGroups(tx, ctx.userId, chosenGroupIds, newGroupNames);
          const [fork] = await tx
            .insert(exercises)
            .values({
              userId: ctx.userId,
              name: standard.name,
              description: standard.description,
              tracksReps,
              tracksTime,
              tracksWeight,
              forkedFromId: standard.id,
            })
            .returning();

          await tx
            .update(sets)
            .set({ exerciseId: fork.id })
            .where(and(eq(sets.exerciseId, standard.id), eq(sets.userId, ctx.userId)));

          // Same move for this user's own workout slots — without it, a
          // workout built around the standard exercise would keep pointing
          // at the one just forked away from, so sets logged through it
          // would land under the wrong exercise's history.
          const ownWorkouts = await tx.select({ id: workouts.id }).from(workouts).where(eq(workouts.userId, ctx.userId));
          if (ownWorkouts.length > 0) {
            await tx
              .update(workoutExercises)
              .set({ exerciseId: fork.id })
              .where(
                and(
                  eq(workoutExercises.exerciseId, standard.id),
                  inArray(
                    workoutExercises.workoutId,
                    ownWorkouts.map((w) => w.id),
                  ),
                ),
              );
          }

          if (groupIds.length > 0) {
            await tx.insert(exerciseGroupMembers).values(groupIds.map((groupId) => ({ exerciseId: fork.id, groupId })));
          }

          // The PR choice belongs to this user's view of the exercise, so
          // like their sets it moves to the fork. The standard's own row (if
          // any) is left alone, like its grouping, for restoreStandard.
          if (prFields) {
            await savePrFields(tx, ctx.userId, fork, prFields);
          } else {
            const [existing] = await tx
              .select({ prFields: exercisePrSettings.prFields })
              .from(exercisePrSettings)
              .where(and(eq(exercisePrSettings.userId, ctx.userId), eq(exercisePrSettings.exerciseId, standard.id)));
            if (existing) await savePrFields(tx, ctx.userId, fork, existing.prFields);
          }

          return fork;
        });

        return { forked: true as const, exerciseId: fork.id };
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new TRPCError({ code: "CONFLICT", message: "You already have an exercise with this name." });
        }
        throw error;
      }
    }),

  // Undoes a fork created by updateStandard: moves this user's sets back
  // onto the standard exercise and removes the personal fork, which brings
  // the standard back into their lists (with its grouping as it was before).
  restoreStandard: writeProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
    const [fork] = await db
      .select()
      .from(exercises)
      .where(and(eq(exercises.id, input.id), eq(exercises.userId, ctx.userId)));

    if (!fork || !fork.forkedFromId) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    const forkedFromId = fork.forkedFromId;

    await db.transaction(async (tx) => {
      await tx
        .update(sets)
        .set({ exerciseId: forkedFromId })
        .where(and(eq(sets.exerciseId, fork.id), eq(sets.userId, ctx.userId)));

      const ownWorkouts = await tx.select({ id: workouts.id }).from(workouts).where(eq(workouts.userId, ctx.userId));
      if (ownWorkouts.length > 0) {
        await tx
          .update(workoutExercises)
          .set({ exerciseId: forkedFromId })
          .where(
            and(
              eq(workoutExercises.exerciseId, fork.id),
              inArray(
                workoutExercises.workoutId,
                ownWorkouts.map((w) => w.id),
              ),
            ),
          );
      }

      await tx.delete(exercises).where(eq(exercises.id, fork.id));
    });

    return { exerciseId: forkedFromId };
  }),

  delete: writeProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
    // eq(userId, ctx.userId) already excludes standard (userId-null) exercises —
    // SQL equality never matches NULL, so there's nothing shared to accidentally delete here.
    const [deleted] = await db
      .delete(exercises)
      .where(and(eq(exercises.id, input.id), eq(exercises.userId, ctx.userId)))
      .returning({ id: exercises.id });

    if (!deleted) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }

    return deleted;
  }),
});
