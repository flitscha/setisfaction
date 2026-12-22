import { randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_STEP_GOAL, MAX_NOTE_LENGTH, MUSCLES, medianRestSeconds } from "@/lib/coach";
import { db } from "@/server/db";
import {
  coachReviews,
  dailyCheckins,
  exerciseComments,
  exercises,
  planSkips,
  profiles,
  sets,
  stepDevices,
} from "@/server/db/schema";
import { hashStepToken } from "@/server/db/step-token";
import { readProcedure, router, writeProcedure } from "../trpc";

const dayKey = z.iso.date();
const REST_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

async function isCoachEnabled(userId: string): Promise<boolean> {
  const [profile] = await db
    .select({ coachEnabled: profiles.coachEnabled })
    .from(profiles)
    .where(eq(profiles.userId, userId));
  return profile?.coachEnabled ?? false;
}

async function assertCanUseExercises(exerciseIds: string[], userId: string) {
  const found = await db
    .select({ userId: exercises.userId })
    .from(exercises)
    .where(inArray(exercises.id, exerciseIds));
  if (found.length !== exerciseIds.length || found.some((e) => e.userId !== null && e.userId !== userId)) {
    throw new TRPCError({ code: "NOT_FOUND" });
  }
}

// The UI hides everything for other accounts; this is the actual gate.
const coachWriteProcedure = writeProcedure.use(async ({ ctx, next }) => {
  if (!(await isCoachEnabled(ctx.userId))) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next({ ctx });
});

export const coachRouter = router({
  // Null for an account without the coach features — the one signal the UI
  // uses to decide whether to show any of them.
  overview: readProcedure.input(z.object({ from: dayKey, to: dayKey })).query(async ({ ctx, input }) => {
    if (!(await isCoachEnabled(ctx.viewUserId))) return null;

    const [checkins, [review], recentSets, comments, [device]] = await Promise.all([
      db
        .select()
        .from(dailyCheckins)
        .where(
          and(
            eq(dailyCheckins.userId, ctx.viewUserId),
            gte(dailyCheckins.day, input.from),
            lte(dailyCheckins.day, input.to),
          ),
        )
        .orderBy(asc(dailyCheckins.day)),
      db
        .select({ day: coachReviews.day, summary: coachReviews.summary, stepGoal: coachReviews.stepGoal })
        .from(coachReviews)
        .where(eq(coachReviews.userId, ctx.viewUserId))
        .orderBy(desc(coachReviews.day))
        .limit(1),
      db
        .select({ performedAt: sets.performedAt })
        .from(sets)
        .where(and(eq(sets.userId, ctx.viewUserId), gte(sets.performedAt, new Date(Date.now() - REST_WINDOW_MS))))
        .orderBy(asc(sets.performedAt)),
      // Only the last day of the range ("today"), the one the UI can edit.
      db
        .select({ exerciseId: exerciseComments.exerciseId, body: exerciseComments.body })
        .from(exerciseComments)
        .where(and(eq(exerciseComments.userId, ctx.viewUserId), eq(exerciseComments.day, input.to))),
      db
        .select({ lastSyncAt: stepDevices.lastSyncAt })
        .from(stepDevices)
        .where(eq(stepDevices.userId, ctx.viewUserId)),
    ]);

    return {
      checkins,
      comments,
      // Set once the phone has reported steps at least once.
      lastStepSyncAt: device?.lastSyncAt ?? null,
      review: review ?? null,
      stepGoal: review?.stepGoal ?? DEFAULT_STEP_GOAL,
      medianRestSeconds: medianRestSeconds(recentSets.map((s) => s.performedAt)),
    };
  }),

  saveCheckin: coachWriteProcedure
    .input(
      z.object({
        day: dayKey,
        soreness: z.partialRecord(z.enum(MUSCLES), z.number().int().min(1).max(3)).nullable(),
        // Left out when the user didn't touch it, so saving the form never
        // overwrites a newer count the phone reported in the meantime.
        steps: z.number().int().min(0).max(200_000).nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { day, ...values } = input;
      const updated = { ...values, updatedAt: new Date() };
      await db
        .insert(dailyCheckins)
        .values({ userId: ctx.userId, day, ...updated })
        .onConflictDoUpdate({ target: [dailyCheckins.userId, dailyCheckins.day], set: updated });
      return { success: true };
    }),

  skipExercises: coachWriteProcedure
    .input(z.object({ day: dayKey, exerciseIds: z.array(z.string().uuid()).min(1).max(50), reason: z.string().trim().min(1).max(MAX_NOTE_LENGTH) }))
    .mutation(async ({ ctx, input }) => {
      const exerciseIds = [...new Set(input.exerciseIds)];
      await assertCanUseExercises(exerciseIds, ctx.userId);
      await db
        .insert(planSkips)
        .values(exerciseIds.map((exerciseId) => ({ userId: ctx.userId, day: input.day, exerciseId, reason: input.reason })))
        .onConflictDoUpdate({
          target: [planSkips.userId, planSkips.day, planSkips.exerciseId],
          set: { reason: input.reason },
        });
      return { success: true };
    }),

  unskipExercise: coachWriteProcedure
    .input(z.object({ day: dayKey, exerciseId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await db
        .delete(planSkips)
        .where(
          and(
            eq(planSkips.userId, ctx.userId),
            eq(planSkips.day, input.day),
            eq(planSkips.exerciseId, input.exerciseId),
          ),
        );
      return { success: true };
    }),

  // One comment per exercise and day; saving it empty removes it.
  saveComment: coachWriteProcedure
    .input(z.object({ day: dayKey, exerciseId: z.string().uuid(), body: z.string().trim().max(MAX_NOTE_LENGTH) }))
    .mutation(async ({ ctx, input }) => {
      const { day, exerciseId, body } = input;
      if (body === "") {
        await db
          .delete(exerciseComments)
          .where(
            and(
              eq(exerciseComments.userId, ctx.userId),
              eq(exerciseComments.day, day),
              eq(exerciseComments.exerciseId, exerciseId),
            ),
          );
        return { success: true };
      }
      await assertCanUseExercises([exerciseId], ctx.userId);
      await db
        .insert(exerciseComments)
        .values({ userId: ctx.userId, day, exerciseId, body })
        .onConflictDoUpdate({
          target: [exerciseComments.userId, exerciseComments.day, exerciseComments.exerciseId],
          set: { body, updatedAt: new Date() },
        });
      return { success: true };
    }),

  // Replaces any earlier token, so connecting a new phone cuts off the old
  // one. The token itself is only ever returned here, never stored.
  createStepToken: coachWriteProcedure.mutation(async ({ ctx }) => {
    const token = randomBytes(32).toString("base64url");
    const values = { tokenHash: hashStepToken(token), createdAt: new Date(), lastSyncAt: null };
    await db
      .insert(stepDevices)
      .values({ userId: ctx.userId, ...values })
      .onConflictDoUpdate({ target: stepDevices.userId, set: values });
    return { token };
  }),

  disconnectSteps: coachWriteProcedure.mutation(async ({ ctx }) => {
    await db.delete(stepDevices).where(eq(stepDevices.userId, ctx.userId));
    return { success: true };
  }),
});
