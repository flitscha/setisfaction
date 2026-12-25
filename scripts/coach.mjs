// The coach on the command line, for whoever has .env.local. Does the same as
// the AI access in the app (src/server/coach, src/app/api/mcp) with the same
// code, plus transcribing voice notes on this computer.
//
//   node scripts/coach.mjs report <username>
//   node scripts/coach.mjs apply <username> <plan.json> [--dry-run]
//   node scripts/coach.mjs voice <username> <folder>
//   node scripts/coach.mjs voice-done <username> <folder>
//
// "voice" downloads the recorded comments and transcribes them (transcribe.py)
// into <folder>/notes.json. After correcting the texts there, "voice-done" adds
// them to the exercise comments and deletes the recordings.
//
// The plan format is planSchema in src/server/coach/plan.ts. Personal goals are
// in coach.local.md, which is deliberately not in the (public) repository.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { register } from "tsx/cjs/api";
import { z } from "zod";

config({ path: fileURLToPath(new URL("../.env.local", import.meta.url)), quiet: true });
register();
const require = createRequire(import.meta.url);

const { db } = require("../src/server/db/index.ts");
const { applyPlan, planSchema } = require("../src/server/coach/plan.ts");
const { buildReport, listCoachExercises } = require("../src/server/coach/report.ts");
const { getCoachSettings } = require("../src/server/coach/settings.ts");
const { pendingVoiceNotes, saveTranscript, voiceNoteAudio } = require("../src/server/coach/voice.ts");

const REPORT_WEEKS = 12;
const [command, username, ...rest] = process.argv.slice(2);

async function findUserId() {
  const [profile] = await db.execute(sql`select user_id from profiles where lower(username) = lower(${username})`);
  if (!profile) throw new Error(`No user called ${username}`);
  return profile.user_id;
}

function printRows(rows) {
  for (const row of rows) console.log(typeof row === "string" ? row : JSON.stringify(row));
}

async function report(userId) {
  const result = { ...(await buildReport(userId, REPORT_WEEKS)), catalog: await listCoachExercises(userId) };
  for (const [key, value] of Object.entries(result)) {
    console.log(`\n## ${key}`);
    printRows(Array.isArray(value) ? value : [value]);
  }
}

async function apply(userId) {
  const file = rest.find((arg) => !arg.startsWith("--"));
  if (!file) throw new Error("Missing the plan file");
  const plan = planSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  const dryRun = rest.includes("--dry-run");
  const { timeZone } = await getCoachSettings(userId);
  printRows((await applyPlan(userId, plan, { timeZone, dryRun })).plan);
  console.log(dryRun ? "Dry run: valid, nothing saved." : "Applied.");
}

const notesSchema = z.array(z.object({ id: z.uuid(), day: z.string(), exercise: z.string(), text: z.string().trim() }));

function voiceFolder() {
  if (!rest[0]) throw new Error("Missing the folder for the recordings");
  return rest[0];
}

async function voice(userId) {
  const folder = voiceFolder();
  const pending = await pendingVoiceNotes(userId);
  if (pending.length === 0) return console.log("No voice notes waiting.");

  mkdirSync(folder, { recursive: true });
  const files = [];
  for (const { id } of pending) {
    const file = join(folder, `${id}.audio`);
    writeFileSync(file, (await voiceNoteAudio(userId, id)).audio);
    files.push(file);
  }
  // Takes a few minutes without a GPU, most of it for loading the model.
  const output = execFileSync("python", [fileURLToPath(new URL("transcribe.py", import.meta.url)), ...files], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  const texts = new Map(output.trim().split(/\r?\n/).map((line) => JSON.parse(line)).map((r) => [r.file, r.text]));
  const notes = pending.map((note, i) => ({ ...note, text: texts.get(files[i]) ?? "" }));
  writeFileSync(join(folder, "notes.json"), JSON.stringify(notes, null, 2));
  printRows(notes);
}

async function voiceDone(userId) {
  const folder = voiceFolder();
  for (const { id, day, exercise, text } of notesSchema.parse(JSON.parse(readFileSync(join(folder, "notes.json"), "utf8")))) {
    if (text === "") {
      console.log(`Kept, because its text is empty: ${exercise} (${day})`);
    } else if (await saveTranscript(userId, id, text)) {
      rmSync(join(folder, `${id}.audio`), { force: true });
      console.log(`Added to the comment and deleted: ${exercise} (${day})`);
    }
  }
}

const commands = { report, apply, voice, "voice-done": voiceDone };
try {
  if (!Object.hasOwn(commands, command ?? "") || !username) {
    throw new Error("Usage: node scripts/coach.mjs report|apply|voice|voice-done <username> [...]");
  }
  await commands[command](await findUserId());
} catch (error) {
  console.error(error instanceof z.ZodError ? z.prettifyError(error) : error.message);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
