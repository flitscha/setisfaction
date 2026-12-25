import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { MAX_COACH_NOTES_LENGTH, MAX_NOTE_LENGTH } from "@/lib/coach";
import { CoachError } from "./error";
import { COACH_GUIDE } from "./guide";
import { applyPlan, planSchema } from "./plan";
import { buildReport, listCoachExercises } from "./report";
import { getCoachSettings, saveCoachNotes } from "./settings";
import { pendingVoiceNotes, saveTranscript } from "./voice";

const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

// One row per line: an AI reads it as easily as indented JSON, at half the size.
function toText(result: Record<string, unknown>) {
  return Object.entries(result)
    .map(([key, value]) =>
      Array.isArray(value)
        ? `## ${key}\n${value.length > 0 ? value.map((row) => JSON.stringify(row)).join("\n") : "(none)"}`
        : `## ${key}\n${typeof value === "string" ? value || "(empty)" : JSON.stringify(value)}`,
    )
    .join("\n\n");
}

async function answer(work: () => Promise<string>) {
  try {
    return { content: [{ type: "text" as const, text: await work() }] };
  } catch (error) {
    if (!(error instanceof CoachError)) console.error("Coach tool failed", error);
    const text = error instanceof CoachError ? error.message : "Something went wrong in Setisfaction. Nothing was saved.";
    return { content: [{ type: "text" as const, text }], isError: true };
  }
}

// A fresh server per request, bound to the one user the link belongs to. No
// tool takes a user id, so there is nothing to get wrong.
export function createCoachServer(userId: string, linkUrl: string) {
  const server = new McpServer({ name: "setisfaction", title: "Setisfaction", version: "1.0.0" }, { instructions: COACH_GUIDE });

  server.registerTool(
    "get_training_data",
    {
      title: "Read training data",
      description:
        "Start here. The user's logged training, active plan, goals, comments, skip reasons, soreness, steps and earlier reviews, plus the coaching rules to follow.",
      inputSchema: { weeks: z.number().int().min(1).max(26).default(6).describe("How many weeks back") },
      annotations: READ,
    },
    ({ weeks }) => answer(async () => toText({ coachingRules: COACH_GUIDE, ...(await buildReport(userId, weeks)) })),
  );

  server.registerTool(
    "list_exercises",
    {
      title: "List exercises",
      description: "All exercises that can be used in a plan, with their exact names and what each one tracks.",
      inputSchema: {},
      annotations: READ,
    },
    () => answer(async () => toText({ exercises: await listCoachExercises(userId) })),
  );

  server.registerTool(
    "save_coach_notes",
    {
      title: "Save goals and notes",
      description:
        "Replaces the user's goals and notes (goals, equipment, training days, injuries, preferences). The user can read and edit them in the app.",
      inputSchema: { notes: z.string().trim().max(MAX_COACH_NOTES_LENGTH) },
      annotations: { ...WRITE, destructiveHint: true },
    },
    ({ notes }) =>
      answer(async () => {
        await saveCoachNotes(userId, notes);
        return "Saved.";
      }),
  );

  server.registerTool(
    "apply_training_plan",
    {
      title: "Set the training plan",
      description:
        "Replaces the coach's weekly plan in the app and shows the summary to the user. Always send the complete week. Use preview: true to check a plan without saving it.",
      inputSchema: { ...planSchema.shape, preview: z.boolean().default(false).describe("Only check, save nothing") },
      annotations: { ...WRITE, destructiveHint: true },
    },
    ({ preview, ...plan }) =>
      answer(async () => {
        const { timeZone } = await getCoachSettings(userId);
        const result = await applyPlan(userId, plan, { timeZone, dryRun: preview });
        const note = result.trainedToday
          ? "\n\nThe user already trained today: anything new in today's workout now shows as not done."
          : "";
        return `${preview ? "Valid. Nothing saved yet." : "Saved. The plan is active in the app."}${note}\n\n${toText({ plan: result.plan })}`;
      }),
  );

  server.registerTool(
    "get_voice_recordings",
    {
      title: "Get voice notes",
      description:
        "Download links for recordings that still have to be transcribed. Only useful if you can download files and run speech recognition on the user's computer.",
      inputSchema: {},
      annotations: READ,
    },
    () =>
      answer(async () => {
        const notes = await pendingVoiceNotes(userId);
        return toText({ recordings: notes.map((note) => ({ ...note, url: `${linkUrl}/voice/${note.id}` })) });
      }),
  );

  server.registerTool(
    "save_voice_transcripts",
    {
      title: "Save transcribed voice notes",
      description:
        "Adds the text to that day's exercise comment and deletes the recording for good. Only send what was really said; leave out recordings you couldn't understand.",
      inputSchema: {
        transcripts: z
          .array(z.object({ id: z.uuid(), text: z.string().trim().min(1).max(MAX_NOTE_LENGTH) }))
          .min(1)
          .max(50),
      },
      annotations: { ...WRITE, destructiveHint: true },
    },
    ({ transcripts }) =>
      answer(async () => {
        let saved = 0;
        for (const { id, text } of transcripts) if (await saveTranscript(userId, id, text)) saved++;
        return `${saved} saved, ${transcripts.length - saved} not found (already done or deleted).`;
      }),
  );

  return server;
}
