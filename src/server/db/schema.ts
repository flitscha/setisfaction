import {
  type AnyPgColumn,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { Muscle } from "../../lib/coach";

// Every table must end in .enableRLS(), with no policies. Supabase exposes the
// public schema through its Data API to anyone holding the anon key, which
// ships in our client bundle; RLS without policies shuts that door. The app
// itself connects as `postgres`, which bypasses RLS, so nothing else changes.

// One row per auth user, created on registration. Holds app-level flags that
// don't belong in Supabase Auth itself (admin status), plus the username.
//
// Username used to be embedded in a synthetic email (`{username}@setisfaction.local`)
// so login could stay username-only without Supabase's email-based auth ever
// knowing about usernames — see CLAUDE.md's "Auth" section. Now that
// registration collects a real, verified email, username needs its own
// column instead: nullable at the DB level (existing accounts are backfilled
// by a one-off script, not a migration, since it needs to read each
// account's current synthetic email) but every account ends up with one —
// filled in by that backfill for pre-existing accounts, or by
// auth.ensureRegistration for new ones.
export const profiles = pgTable(
  "profiles",
  {
    userId: uuid("user_id").primaryKey(),
    username: text("username"),
    isAdmin: boolean("is_admin").notNull().default(false),
    // Which parts of the shared exercise catalog this user sees by default —
    // chosen once during onboarding (src/app/onboarding),
    // changeable any time in Settings. Purely a visibility filter over the
    // standard catalog (see exercise.ts's getCategoryHiddenIds): never
    // affects a user's own personal exercises, and never hides a standard
    // exercise they've already logged a set against, so turning a category
    // off only declutters what they've never touched — nothing is ever lost.
    // Defaults match the app's original calisthenics-only catalog, so
    // existing accounts (created before this existed) see exactly what they
    // always have.
    wantsCalisthenics: boolean("wants_calisthenics").notNull().default(true),
    wantsGym: boolean("wants_gym").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("profiles_lower_username_idx").on(sql`lower(${table.username})`)],
).enableRLS();

export const exercises = pgTable(
  "exercises",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Null = a standard/shared exercise visible to every user, not owned by
    // anyone, and read-only (see CLAUDE.md's "Shared exercise catalog") —
    // only its own name/description/tracked fields are locked; group
    // membership is still per-user. Set = a personal exercise, fully owned
    // and editable by that user.
    userId: uuid("user_id"),
    name: text("name").notNull(),
    description: text("description"),
    tracksReps: boolean("tracks_reps").notNull().default(true),
    tracksTime: boolean("tracks_time").notNull().default(false),
    tracksWeight: boolean("tracks_weight").notNull().default(false),
    // Which training style a standard exercise belongs to — used to filter
    // the catalog by the viewer's profiles.wantsCalisthenics/wantsGym (see
    // exercise.ts's getCategoryHiddenIds). Null for every personal exercise
    // (always visible to its owner regardless, category doesn't apply).
    category: text("category").$type<"calisthenics" | "gym">(),
    // Set only on a personal exercise created by forking a standard one to
    // change its tracked fields (see CLAUDE.md's "Shared exercise catalog").
    // Points at the standard exercise it replaces for this user; that
    // standard exercise is hidden from the user's lists while this exists.
    forkedFromId: uuid("forked_from_id").references((): AnyPgColumn => exercises.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Case-insensitive uniqueness per user, so "Pull-Up" and "pull-up" can't both exist.
    uniqueIndex("exercises_user_id_lower_name_idx").on(table.userId, sql`lower(${table.name})`),
    // Same, among standard (userId-null) exercises — a plain unique index on
    // userId doesn't cover this because SQL never considers NULL = NULL.
    uniqueIndex("exercises_standard_lower_name_idx")
      .on(sql`lower(${table.name})`)
      .where(sql`${table.userId} is null`),
    index("exercises_user_id_name_idx").on(table.userId, table.name),
    index("exercises_forked_from_id_idx").on(table.forkedFromId),
  ],
).enableRLS();

// Which fields earn a set the PR star, per user per exercise — per user
// because a standard exercise's id is shared, like its group membership. No
// row means the default from lib/pr.ts's defaultPrFields; a stored choice is
// re-narrowed to the exercise's current tracked fields at read time
// (effectivePrFields), so it never needs fixing up when those change.
export const exercisePrSettings = pgTable(
  "exercise_pr_settings",
  {
    userId: uuid("user_id").notNull(),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    prFields: jsonb("pr_fields").$type<("reps" | "time" | "weight" | "volume")[]>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.exerciseId] })],
).enableRLS();

// A user-defined grouping (e.g. "Push", "Legs") that exercises can optionally belong to,
// many-to-many, purely for organizing/filtering and aggregate stats — not a real hierarchy.
export const exerciseGroups = pgTable(
  "exercise_groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("exercise_groups_user_id_lower_name_idx").on(table.userId, sql`lower(${table.name})`)],
).enableRLS();

export const exerciseGroupMembers = pgTable(
  "exercise_group_members",
  {
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    groupId: uuid("group_id")
      .notNull()
      .references(() => exerciseGroups.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.exerciseId, table.groupId] }),
    index("exercise_group_members_group_id_idx").on(table.groupId),
  ],
).enableRLS();

// A pending friend request from one user to another. Deleted once accepted
// (replaced by a `friendships` row) or declined/cancelled.
export const friendRequests = pgTable(
  "friend_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromUserId: uuid("from_user_id").notNull(),
    toUserId: uuid("to_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("friend_requests_from_to_idx").on(table.fromUserId, table.toUserId),
    index("friend_requests_to_user_id_idx").on(table.toUserId),
  ],
).enableRLS();

// An accepted friendship. Always stored with userIdA < userIdB (by plain
// string comparison, enforced in application code, not a DB constraint) so a
// pair is never represented by two rows or an ambiguous direction.
export const friendships = pgTable(
  "friendships",
  {
    userIdA: uuid("user_id_a").notNull(),
    userIdB: uuid("user_id_b").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userIdA, table.userIdB] }),
    index("friendships_user_id_b_idx").on(table.userIdB),
  ],
).enableRLS();

// A global chat visible to every registered user. Only the most recent 100
// rows are kept — see chat.send in community's chat router — so this never
// grows into something that needs its own retention/archival strategy.
export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chat_messages_created_at_idx").on(table.createdAt)],
).enableRLS();

// A reusable workout template (e.g. "Pull Day") — the exercises/sets/targets
// to do, not tied to any specific calendar date. Called "workout" rather
// than "training day" specifically to not collide with that phrase's
// existing meaning elsewhere (a calendar date with at least one logged set —
// see stats.aggregates' totalTrainingDays).
export const workouts = pgTable(
  "workouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("workouts_user_id_lower_name_idx").on(table.userId, sql`lower(${table.name})`)],
).enableRLS();

// One exercise slot within a workout. Each target field, when set at all, is
// an array with one entry per set (length === setsCount) rather than a single
// number — this is what lets a plan define a pyramid like reps 10/8/6 instead
// of the same number for every set. A null *entry* means "not fixed for that
// particular set, log it during the workout instead"; the whole column being
// null means the field was never defined for this exercise at all (every set
// behaves as if to muscle failure). Same independent-and-optional shape as
// sets.reps/timeSeconds/weightKg, just per-set. restSeconds stays a single
// value (not per-set) — null means "no fixed rest between sets of this
// exercise, rest as long as you want" (the "define pause" checkbox
// unchecked, in the UI).
export const workoutExercises = pgTable(
  "workout_exercises",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    setsCount: integer("sets_count").notNull(),
    targetReps: jsonb("target_reps").$type<(number | null)[]>(),
    targetTimeSeconds: jsonb("target_time_seconds").$type<(number | null)[]>(),
    targetWeightKg: jsonb("target_weight_kg").$type<(number | null)[]>(),
    restSeconds: integer("rest_seconds"),
  },
  (table) => [index("workout_exercises_workout_id_idx").on(table.workoutId)],
).enableRLS();

// A named weekly schedule of workouts. A user can have several (e.g. a
// "deload" week alongside their normal one) but at most one active at a
// time — enforced by the partial unique index below, not just app code.
export const trainingPlans = pgTable(
  "training_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    name: text("name").notNull(),
    isActive: boolean("is_active").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("training_plans_user_id_lower_name_idx").on(table.userId, sql`lower(${table.name})`),
    uniqueIndex("training_plans_one_active_per_user_idx").on(table.userId).where(sql`${table.isActive}`),
  ],
).enableRLS();

// Which workout (if any) falls on which weekday of a plan — a weekday with
// no row here is a rest day. weekday matches JS's Date#getDay() (0 = Sunday
// .. 6 = Saturday) so the Today page can look itself up with no translation.
export const trainingPlanWorkouts = pgTable(
  "training_plan_workouts",
  {
    trainingPlanId: uuid("training_plan_id")
      .notNull()
      .references(() => trainingPlans.id, { onDelete: "cascade" }),
    weekday: integer("weekday").notNull(),
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.trainingPlanId, table.weekday] })],
).enableRLS();

export const sets = pgTable(
  "sets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Denormalized from exercises.userId so set queries don't need a join to filter by owner.
    userId: uuid("user_id").notNull(),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    performedAt: timestamp("performed_at", { withTimezone: true }).notNull().defaultNow(),
    reps: integer("reps"),
    timeSeconds: integer("time_seconds"),
    weightKg: numeric("weight_kg", { precision: 6, scale: 2, mode: "number" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sets_user_id_performed_at_idx").on(table.userId, table.performedAt),
    index("sets_user_id_exercise_id_performed_at_idx").on(table.userId, table.exerciseId, table.performedAt),
  ],
).enableRLS();

// One row per user per local calendar day (the client supplies the date,
// since the server doesn't know its timezone). Every value is optional.
// soreness: null = not answered, {} = explicitly "not sore", otherwise
// muscle -> 1..3 (see lib/coach.ts).
export const dailyCheckins = pgTable(
  "daily_checkins",
  {
    userId: uuid("user_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    soreness: jsonb("soreness").$type<Partial<Record<Muscle, number>>>(),
    steps: integer("steps"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day] })],
).enableRLS();

// Why a planned exercise was left out on a given day. `day` is the day the
// workout was scheduled for, so a skipped catch-up counts toward yesterday.
export const planSkips = pgTable(
  "plan_skips",
  {
    userId: uuid("user_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    // Free text: read by the weekly analysis, not grouped or counted.
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day, table.exerciseId] })],
).enableRLS();

// A free-text remark about an exercise on one day ("elbow felt off", "too
// easy"), whether or not it was part of the plan.
export const exerciseComments = pgTable(
  "exercise_comments",
  {
    userId: uuid("user_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day, table.exerciseId] })],
).enableRLS();

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

// Spoken comments, only until the coach has turned them into text: then the
// text joins exercise_comments and the recording is deleted.
export const voiceNotes = pgTable(
  "voice_notes",
  {
    // Chosen by the phone, so uploading the same recording twice is harmless.
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    seconds: integer("seconds").notNull(),
    mimeType: text("mime_type").notNull(),
    audio: bytea("audio").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("voice_notes_user_id_day_idx").on(table.userId, table.day)],
).enableRLS();

// The phone running the step counter app (android/), one per user. Holds only
// a hash of its token, which can do nothing except report steps.
export const stepDevices = pgTable(
  "step_devices",
  {
    userId: uuid("user_id").primaryKey(),
    tokenHash: text("token_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("step_devices_token_hash_idx").on(table.tokenHash)],
).enableRLS();

// What an AI coach works with (see src/server/coach), one row per user, only
// once there is something to store. The personal link contains a token, of
// which only a hash is kept; null = no link.
export const coachSettings = pgTable(
  "coach_settings",
  {
    userId: uuid("user_id").primaryKey(),
    // Goals, equipment, available days, injuries: written by the user or the
    // coach, and the coach's only memory between two conversations.
    notes: text("notes").notNull().default(""),
    // IANA name, from the browser that created the link. Null = the default.
    timeZone: text("time_zone"),
    tokenHash: text("token_hash"),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("coach_settings_token_hash_idx").on(table.tokenHash)],
).enableRLS();

// Written by the coach (applyPlan in src/server/coach/plan.ts), only ever read
// by the app. `plan` is a snapshot of what was applied, so an earlier week's
// plan can be restored.
export const coachReviews = pgTable(
  "coach_reviews",
  {
    userId: uuid("user_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    summary: text("summary").notNull(),
    stepGoal: integer("step_goal").notNull(),
    plan: jsonb("plan").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day] })],
).enableRLS();
