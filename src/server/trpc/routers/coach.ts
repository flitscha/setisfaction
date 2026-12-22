import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_STEP_GOAL, MUSCLES, SKIP_REASONS, medianRestSeconds } from "@/lib/coach";
import { db } from "@/server/db";
import { coachReviews, dailyCheckins, exercises, planSkips, profiles, sets } from "@/server/db/schema";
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

    const [checkins, [review], recentSets] = await Promise.all([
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
    ]);

    return {
      checkins,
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
        steps: z.number().int().min(0).max(200_000).nullable(),
        bodyWeightKg: z.number().min(20).max(400).nullable(),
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
    .input(z.object({ day: dayKey, exerciseIds: z.array(z.string().uuid()).min(1).max(50), reason: z.enum(SKIP_REASONS) }))
    .mutation(async ({ ctx, input }) => {
      const exerciseIds = [...new Set(input.exerciseIds)];
      const found = await db
        .select({ id: exercises.id, userId: exercises.userId })
        .from(exercises)
        .where(inArray(exercises.id, exerciseIds));
      if (found.length !== exerciseIds.length || found.some((e) => e.userId !== null && e.userId !== ctx.userId)) {
        throw new TRPCError({ code: "NOT_FOUND" });
      }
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
});
