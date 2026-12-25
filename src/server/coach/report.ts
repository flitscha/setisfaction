import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { MAX_REST_SECONDS, MIN_REST_SECONDS } from "@/lib/coach";
import { getExerciseAnimation } from "@/lib/exercise-animations/exercises";
import { EXERCISE_NAME_DE } from "@/lib/i18n/exercise-names-de";
import { db } from "@/server/db";
import { coachReviews, dailyCheckins, exerciseComments, exercises, planSkips, profiles, sets } from "@/server/db/schema";
import { activePlan, exerciseCatalog, type Plan } from "./plan";
import { getCoachSettings } from "./settings";
import { pendingVoiceNotes } from "./voice";

type LoggedSet = { reps: number | null; timeSeconds: number | null; weightKg: number | null };

function formatSet({ reps, timeSeconds, weightKg }: LoggedSet) {
  const parts = [reps !== null && `${reps}`, timeSeconds !== null && `${timeSeconds}s`, weightKg !== null && `${weightKg}kg`];
  return parts.filter(Boolean).join(" x ") || "done";
}

// Everything needed to judge an account's training, compact enough to fit in
// one answer: sets are grouped by day and exercise.
export async function buildReport(userId: string, weeks: number) {
  const { notes, timeZone } = await getCoachSettings(userId);
  const localDay = sql<string>`to_char(${sets.performedAt} at time zone ${timeZone}, 'YYYY-MM-DD')`;
  const firstDay = sql`(now() at time zone ${timeZone})::date - ${weeks * 7 - 1}::int`;

  const [[clock], [profile], plan, reviews, checkins, skips, comments, voice, bests, rows] = await Promise.all([
    db.execute<{ today: string; weekday: string }>(
      sql`select to_char(now() at time zone ${timeZone}, 'YYYY-MM-DD') as today, trim(to_char(now() at time zone ${timeZone}, 'Day')) as weekday`,
    ),
    db
      .select({ username: profiles.username, calisthenics: profiles.wantsCalisthenics, gym: profiles.wantsGym })
      .from(profiles)
      .where(eq(profiles.userId, userId)),
    activePlan(db, userId),
    db
      .select({ day: coachReviews.day, summary: coachReviews.summary, stepGoal: coachReviews.stepGoal, plan: coachReviews.plan })
      .from(coachReviews)
      .where(eq(coachReviews.userId, userId))
      .orderBy(desc(coachReviews.day))
      .limit(4),
    db
      .select({ day: dailyCheckins.day, soreness: dailyCheckins.soreness, steps: dailyCheckins.steps })
      .from(dailyCheckins)
      .where(and(eq(dailyCheckins.userId, userId), gte(dailyCheckins.day, firstDay)))
      .orderBy(asc(dailyCheckins.day)),
    db
      .select({ day: planSkips.day, exercise: exercises.name, reason: planSkips.reason })
      .from(planSkips)
      .innerJoin(exercises, eq(exercises.id, planSkips.exerciseId))
      .where(and(eq(planSkips.userId, userId), gte(planSkips.day, firstDay)))
      .orderBy(asc(planSkips.day)),
    db
      .select({ day: exerciseComments.day, exercise: exercises.name, comment: exerciseComments.body })
      .from(exerciseComments)
      .innerJoin(exercises, eq(exercises.id, exerciseComments.exerciseId))
      .where(and(eq(exerciseComments.userId, userId), gte(exerciseComments.day, firstDay)))
      .orderBy(asc(exerciseComments.day)),
    pendingVoiceNotes(userId),
    db
      .select({
        exercise: exercises.name,
        reps: sql<number | null>`max(${sets.reps})`,
        timeSeconds: sql<number | null>`max(${sets.timeSeconds})`,
        weightKg: sql<number | null>`max(${sets.weightKg})::float`,
        sets: sql<number>`count(*)::int`,
        lastDone: sql<string>`max(${localDay})`,
      })
      .from(sets)
      .innerJoin(exercises, eq(exercises.id, sets.exerciseId))
      .where(eq(sets.userId, userId))
      .groupBy(exercises.name)
      .orderBy(exercises.name),
    db
      .select({
        day: localDay,
        time: sql<string>`to_char(${sets.performedAt} at time zone ${timeZone}, 'HH24:MI')`,
        performedAt: sets.performedAt,
        exercise: exercises.name,
        reps: sets.reps,
        timeSeconds: sets.timeSeconds,
        weightKg: sets.weightKg,
      })
      .from(sets)
      .innerJoin(exercises, eq(exercises.id, sets.exerciseId))
      .where(and(eq(sets.userId, userId), sql`(${sets.performedAt} at time zone ${timeZone})::date >= ${firstDay}`))
      .orderBy(asc(sets.performedAt)),
  ]);

  type Entry = { day: string; start: string; exercise: string; sets: string[]; restBefore: (number | null)[] };
  const training = new Map<string, Entry>();
  rows.forEach((row, i) => {
    const key = `${row.day}|${row.exercise}`;
    const entry = training.get(key) ?? { day: row.day, start: row.time, exercise: row.exercise, sets: [], restBefore: [] };
    const gap = i > 0 ? Math.round((row.performedAt.getTime() - rows[i - 1].performedAt.getTime()) / 1000) : null;
    entry.sets.push(formatSet(row));
    // Seconds since the previous set of any exercise, null when that can't be rest.
    entry.restBefore.push(gap !== null && gap >= MIN_REST_SECONDS && gap <= MAX_REST_SECONDS ? gap : null);
    training.set(key, entry);
  });

  return {
    today: `${clock.today} (${clock.weekday})`,
    user: { username: profile?.username ?? null, prefers: { calisthenics: profile?.calisthenics, gym: profile?.gym } },
    goalsAndNotes: notes,
    activePlan: plan,
    // The plan's own copy of the summary would only repeat it.
    reviews: reviews.map(({ plan: applied, ...review }) => ({ ...review, plan: { ...(applied as Plan), summary: undefined } })),
    checkins,
    skips,
    comments,
    pendingVoiceNotes: voice,
    bests,
    training: [...training.values()],
  };
}

export async function listCoachExercises(userId: string) {
  return [...(await exerciseCatalog(db, userId)).values()].map((e) => ({
    name: e.name,
    german: e.userId === null ? EXERCISE_NAME_DE[e.name] : undefined,
    tracks: [e.tracksReps && "reps", e.tracksTime && "time", e.tracksWeight && "weight"].filter(Boolean),
    type: e.userId === null ? e.category : "personal",
    animation: getExerciseAnimation(e.name) !== undefined,
  }));
}
