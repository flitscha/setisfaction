import { z } from "zod";
import { resolveCoachToken } from "@/server/coach/settings";
import { voiceNoteAudio } from "@/server/coach/voice";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const userId = await resolveCoachToken(token);
  const note = userId && z.uuid().safeParse(id).success ? await voiceNoteAudio(userId, id) : null;
  if (!note) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(note.audio), {
    headers: { "Content-Type": note.mimeType, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
