// The weekly coach's only access to the database: read one account's training
// as a report, and write back a validated plan + review. Only ever touches
// accounts with profiles.coach_enabled, and never their logged sets.
//
//   node scripts/coach.mjs report <username>
//   node scripts/coach.mjs apply <username> <plan.json> [--dry-run]
//   node scripts/coach.mjs voice <username> <folder>
//   node scripts/coach.mjs voice-done <username> <folder>
//   node scripts/coach.mjs enable <username> [true|false]
//
// "voice" downloads the recorded comments and transcribes them on this computer
// (transcribe.py) into <folder>/notes.json. After correcting the texts there,
// "voice-done" adds them to the exercise comments and deletes the recordings.
//
// The plan format is planSchema below. The coaching rules and personal goals
// are in coach.local.md, which is deliberately not in the (public) repository.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import postgres from "postgres";
import { z } from "zod";

config({ path: ".env.local", quiet: true });

const TIME_ZONE = "Europe/Berlin";
const PLAN_NAME = "Coach-Plan";
const WORKOUT_PREFIX = "Coach: ";
const REPORT_WEEKS = 12;

const target = z.array(z.number().min(0).nullable());
const planSchema = z.object({
  summary: z.string().trim().min(1).max(3000),
  stepGoal: z.number().int().min(2000).max(20000),
  newExercises: z
    .array(
      z
        .object({
          name: z.string().trim().min(1).max(100),
          description: z.string().trim().min(1).max(1000),
          tracksReps: z.boolean(),
          tracksTime: z.boolean(),
          tracksWeight: z.boolean(),
        })
        .refine((e) => e.tracksReps || e.tracksTime || e.tracksWeight),
    )
    .max(5)
    .default([]),
  workouts: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        // JS weekday: 0 = Sunday .. 6 = Saturday
        weekday: z.number().int().min(0).max(6),
        exercises: z
          .array(
            z
              .object({
                name: z.string(),
                sets: z.number().int().min(1).max(6),
                reps: target.optional(),
                timeSeconds: target.optional(),
                weightKg: target.optional(),
                restSeconds: z.number().int().min(0).max(600).optional(),
              })
              .refine((e) => [e.reps, e.timeSeconds, e.weightKg].every((v) => !v || v.length === e.sets), {
                message: "each target needs exactly one entry per set",
              }),
          )
          .min(1)
          .max(10)
          .refine((list) => list.reduce((sum, e) => sum + e.sets, 0) <= 25, { message: "more than 25 sets" })
          .refine((list) => new Set(list.map((e) => e.name)).size === list.length, { message: "duplicate exercise" }),
      }),
    )
    .min(1)
    .max(6)
    .refine((list) => new Set(list.map((w) => w.weekday)).size === list.length, { message: "duplicate weekday" })
    .refine((list) => new Set(list.map((w) => w.name.toLowerCase())).size === list.length, { message: "duplicate name" }),
});

const [command, username, ...rest] = process.argv.slice(2);
if (!["report", "apply", "voice", "voice-done", "enable"].includes(command) || !username) {
  console.error("Usage: node scripts/coach.mjs report|apply|voice|voice-done|enable <username> [...]");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });

async function findUser(tx) {
  const [profile] = await tx`
    select user_id, coach_enabled from profiles where lower(username) = lower(${username})`;
  if (!profile) throw new Error(`No user called ${username}`);
  return profile;
}

async function coachedUserId(tx) {
  const profile = await findUser(tx);
  if (!profile.coach_enabled) throw new Error(`The coach features are not enabled for ${username}`);
  return profile.user_id;
}

// Personal exercises win over a standard one of the same name (a fork).
async function exerciseCatalog(tx, userId) {
  const rows = await tx`
    select id, name, description, user_id is not null as personal, category, tracks_reps, tracks_time, tracks_weight
    from exercises where user_id = ${userId} or user_id is null
    order by (user_id is not null), name`;
  return new Map(rows.map((row) => [row.name.toLowerCase(), row]));
}

async function currentPlan(tx, userId) {
  return tx`
    select tp.name as plan, tpw.weekday, w.name as workout, e.name as exercise, we.sets_count as sets,
           we.target_reps as reps, we.target_time_seconds as "timeSeconds", we.target_weight_kg as "weightKg",
           we.rest_seconds as "restSeconds"
    from training_plans tp
    join training_plan_workouts tpw on tpw.training_plan_id = tp.id
    join workouts w on w.id = tpw.workout_id
    join workout_exercises we on we.workout_id = w.id
    join exercises e on e.id = we.exercise_id
    where tp.user_id = ${userId} and tp.is_active
    order by tpw.weekday, we.position`;
}

async function report() {
  const result = await sql.begin("read only", async (tx) => {
    const userId = await coachedUserId(tx);
    const sets = await tx`
      select to_char(s.performed_at at time zone ${TIME_ZONE}, 'YYYY-MM-DD') as day,
             to_char(s.performed_at at time zone ${TIME_ZONE}, 'HH24:MI') as time,
             e.name as exercise, s.reps, s.time_seconds as "timeSeconds", s.weight_kg::float as "weightKg",
             -- Seconds since the previous set of any exercise; only 30..1200 is plausibly rest.
             round(extract(epoch from s.performed_at - lag(s.performed_at) over (order by s.performed_at)))::int
               as "secondsSincePreviousSet"
      from sets s join exercises e on e.id = s.exercise_id
      where s.user_id = ${userId} and s.performed_at > now() - make_interval(weeks => ${REPORT_WEEKS})
      order by s.performed_at`;
    const bests = await tx`
      select e.name as exercise, max(reps) as reps, max(time_seconds) as "timeSeconds",
             max(weight_kg)::float as "weightKg", count(*)::int as sets,
             to_char(max(performed_at) at time zone ${TIME_ZONE}, 'YYYY-MM-DD') as "lastDone"
      from sets s join exercises e on e.id = s.exercise_id where s.user_id = ${userId}
      group by e.name order by e.name`;
    const checkins = await tx`
      select day::text, soreness, steps from daily_checkins
      where user_id = ${userId} and day > current_date - ${REPORT_WEEKS * 7}::int order by day`;
    const skips = await tx`
      select p.day::text, e.name as exercise, p.reason from plan_skips p join exercises e on e.id = p.exercise_id
      where p.user_id = ${userId} and p.day > current_date - ${REPORT_WEEKS * 7}::int order by p.day`;
    const comments = await tx`
      select c.day::text, e.name as exercise, c.body as comment from exercise_comments c
      join exercises e on e.id = c.exercise_id
      where c.user_id = ${userId} and c.day > current_date - ${REPORT_WEEKS * 7}::int order by c.day`;
    const pendingVoiceNotes = await tx`
      select v.day::text, e.name as exercise, v.seconds from voice_notes v
      join exercises e on e.id = v.exercise_id where v.user_id = ${userId} order by v.created_at`;
    const reviews = await tx`
      select day::text, summary, step_goal as "stepGoal", plan from coach_reviews
      where user_id = ${userId} order by day desc limit 4`;
    const catalog = [...(await exerciseCatalog(tx, userId)).values()].map((e) => ({
      name: e.name,
      personal: e.personal,
      category: e.category,
      tracks: ["reps", "time", "weight"].filter((field) => e[`tracks_${field}`]),
    }));
    return { generatedAt: new Date(), activePlan: await currentPlan(tx, userId), reviews, checkins, skips, comments, pendingVoiceNotes, bests, sets, catalog };
  });

  // One entry per line: compact, but still readable in a terminal.
  for (const [key, value] of Object.entries(result)) {
    console.log(`\n## ${key}`);
    for (const row of Array.isArray(value) ? value : [value]) console.log(JSON.stringify(row));
  }
}

async function apply() {
  const file = rest.find((arg) => !arg.startsWith("--"));
  if (!file) throw new Error("Missing the plan file");
  const plan = planSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  const dryRun = rest.includes("--dry-run");
  const DRY_RUN = Symbol("dry run");

  try {
    await sql.begin(async (tx) => {
      const userId = await coachedUserId(tx);

      for (const e of plan.newExercises) {
        if ((await exerciseCatalog(tx, userId)).has(e.name.toLowerCase())) continue;
        await tx`
          insert into exercises (user_id, name, description, tracks_reps, tracks_time, tracks_weight)
          values (${userId}, ${e.name}, ${e.description}, ${e.tracksReps}, ${e.tracksTime}, ${e.tracksWeight})`;
      }
      const catalog = await exerciseCatalog(tx, userId);

      // Take over the plan slot: at most one plan may be active per user, and
      // the user's own plans are only deactivated, never changed.
      await tx`update training_plans set is_active = false where user_id = ${userId} and is_active`;
      const [{ id: planId }] = await tx`
        insert into training_plans (user_id, name, is_active) values (${userId}, ${PLAN_NAME}, true)
        on conflict (user_id, lower(name)) do update set is_active = true returning id`;
      await tx`delete from training_plan_workouts where training_plan_id = ${planId}`;

      const keptIds = [];
      for (const workout of plan.workouts) {
        const [{ id: workoutId }] = await tx`
          insert into workouts (user_id, name) values (${userId}, ${WORKOUT_PREFIX + workout.name})
          on conflict (user_id, lower(name)) do update set name = excluded.name returning id`;
        keptIds.push(workoutId);
        await tx`delete from workout_exercises where workout_id = ${workoutId}`;

        for (const [position, e] of workout.exercises.entries()) {
          const exercise = catalog.get(e.name.toLowerCase());
          if (!exercise) throw new Error(`Unknown exercise "${e.name}"`);
          for (const [value, field] of [[e.reps, "reps"], [e.timeSeconds, "time"], [e.weightKg, "weight"]]) {
            if (value && !exercise[`tracks_${field}`]) throw new Error(`"${e.name}" doesn't track ${field}`);
          }
          await tx`
            insert into workout_exercises
              (workout_id, exercise_id, position, sets_count, target_reps, target_time_seconds, target_weight_kg, rest_seconds)
            values (${workoutId}, ${exercise.id}, ${position}, ${e.sets}, ${e.reps ? tx.json(e.reps) : null},
              ${e.timeSeconds ? tx.json(e.timeSeconds) : null}, ${e.weightKg ? tx.json(e.weightKg) : null},
              ${e.restSeconds ?? null})`;
        }
        await tx`
          insert into training_plan_workouts (training_plan_id, weekday, workout_id)
          values (${planId}, ${workout.weekday}, ${workoutId})`;
      }

      // Coach workouts from an earlier week that this plan no longer uses.
      // Anything the user scheduled in a plan of their own stays.
      await tx`
        delete from workouts w where w.user_id = ${userId} and starts_with(w.name, ${WORKOUT_PREFIX})
          and w.id <> all(${keptIds})
          and not exists (select 1 from training_plan_workouts tpw where tpw.workout_id = w.id)`;

      await tx`
        insert into coach_reviews (user_id, day, summary, step_goal, plan)
        values (${userId}, (now() at time zone ${TIME_ZONE})::date, ${plan.summary}, ${plan.stepGoal}, ${tx.json(plan)})
        on conflict (user_id, day) do update
          set summary = excluded.summary, step_goal = excluded.step_goal, plan = excluded.plan, created_at = now()`;

      for (const row of await currentPlan(tx, userId)) console.log(JSON.stringify(row));
      if (dryRun) throw DRY_RUN;
    });
    console.log("Applied.");
  } catch (error) {
    if (error !== DRY_RUN) throw error;
    console.log("Dry run: valid, nothing saved.");
  }
}

const notesSchema = z.array(
  z.object({ id: z.uuid(), day: z.string(), exercise: z.string(), seconds: z.number(), text: z.string().trim() }),
);

function voiceFolder() {
  if (!rest[0]) throw new Error("Missing the folder for the recordings");
  return rest[0];
}

async function voice() {
  const folder = voiceFolder();
  const rows = await sql.begin("read only", async (tx) => {
    const userId = await coachedUserId(tx);
    return tx`
      select v.id, v.day::text, e.name as exercise, v.seconds, v.audio from voice_notes v
      join exercises e on e.id = v.exercise_id where v.user_id = ${userId} order by v.created_at`;
  });
  if (rows.length === 0) return console.log("No voice notes waiting.");

  mkdirSync(folder, { recursive: true });
  const files = rows.map((row) => join(folder, `${row.id}.audio`));
  rows.forEach((row, i) => writeFileSync(files[i], row.audio));
  // Takes a few minutes without a GPU, most of it for loading the model.
  const output = execFileSync("python", [fileURLToPath(new URL("transcribe.py", import.meta.url)), ...files], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  const texts = new Map(output.trim().split(/\r?\n/).map((line) => JSON.parse(line)).map((r) => [r.file, r.text]));
  const notes = rows.map(({ id, day, exercise, seconds }, i) => ({ id, day, exercise, seconds, text: texts.get(files[i]) ?? "" }));
  writeFileSync(join(folder, "notes.json"), JSON.stringify(notes, null, 2));
  for (const note of notes) console.log(JSON.stringify(note));
}

async function voiceDone() {
  const folder = voiceFolder();
  const notes = notesSchema.parse(JSON.parse(readFileSync(join(folder, "notes.json"), "utf8")));
  await sql.begin(async (tx) => {
    const userId = await coachedUserId(tx);
    for (const { id, day, exercise, text } of notes) {
      if (text === "") {
        console.log(`Kept, because its text is empty: ${exercise} (${day})`);
        continue;
      }
      // Deleted in the same transaction, so a note is never lost or added twice.
      const [note] = await tx`
        delete from voice_notes where id = ${id} and user_id = ${userId} returning day::text, exercise_id`;
      if (!note) continue;
      await tx`
        insert into exercise_comments (user_id, day, exercise_id, body)
        values (${userId}, ${note.day}, ${note.exercise_id}, ${text})
        on conflict (user_id, day, exercise_id) do update
          set body = exercise_comments.body || E'\\n' || excluded.body, updated_at = now()`;
      rmSync(join(folder, `${id}.audio`), { force: true });
      console.log(`Added to the comment and deleted: ${exercise} (${day})`);
    }
  });
}

async function enable() {
  const value = rest[0] !== "false";
  const { user_id: userId } = await findUser(sql);
  await sql`update profiles set coach_enabled = ${value} where user_id = ${userId}`;
  console.log(`coach_enabled = ${value} for ${username}`);
}

try {
  await { report, apply, voice, "voice-done": voiceDone, enable }[command]();
} catch (error) {
  console.error(error instanceof z.ZodError ? z.prettifyError(error) : error.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
