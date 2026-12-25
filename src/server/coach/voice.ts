import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { exerciseComments, exercises, voiceNotes } from "@/server/db/schema";
import { MAX_NOTE_LENGTH } from "@/lib/coach";

export function pendingVoiceNotes(userId: string) {
  return db
    .select({ id: voiceNotes.id, day: voiceNotes.day, exercise: exercises.name, seconds: voiceNotes.seconds })
    .from(voiceNotes)
    .innerJoin(exercises, eq(exercises.id, voiceNotes.exerciseId))
    .where(eq(voiceNotes.userId, userId))
    .orderBy(asc(voiceNotes.createdAt));
}

export async function voiceNoteAudio(userId: string, id: string) {
  const [note] = await db
    .select({ mimeType: voiceNotes.mimeType, audio: voiceNotes.audio })
    .from(voiceNotes)
    .where(and(eq(voiceNotes.id, id), eq(voiceNotes.userId, userId)));
  return note ?? null;
}

// Adds the text to that day's comment and deletes the recording, in one
// transaction, so a note is never lost or added twice. False if it's gone.
export async function saveTranscript(userId: string, id: string, text: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [note] = await tx
      .delete(voiceNotes)
      .where(and(eq(voiceNotes.id, id), eq(voiceNotes.userId, userId)))
      .returning({ day: voiceNotes.day, exerciseId: voiceNotes.exerciseId });
    if (!note) return false;
    await tx
      .insert(exerciseComments)
      .values({ userId, ...note, body: text })
      .onConflictDoUpdate({
        target: [exerciseComments.userId, exerciseComments.day, exerciseComments.exerciseId],
        set: { body: sql`left(${exerciseComments.body} || E'\n' || excluded.body, ${MAX_NOTE_LENGTH})`, updatedAt: new Date() },
      });
    return true;
  });
}
