import { eq, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { coachSettings } from "@/server/db/schema";
import { createToken, hashToken } from "@/server/db/token";

const DEFAULT_TIME_ZONE = "Europe/Berlin";

export async function getCoachSettings(userId: string) {
  const [row] = await db.select().from(coachSettings).where(eq(coachSettings.userId, userId));
  return {
    notes: row?.notes ?? "",
    timeZone: row?.timeZone ?? DEFAULT_TIME_ZONE,
    hasLink: row?.tokenHash != null,
    lastUsedAt: row?.lastUsedAt ?? null,
  };
}

export async function saveCoachNotes(userId: string, notes: string) {
  await db
    .insert(coachSettings)
    .values({ userId, notes })
    .onConflictDoUpdate({ target: coachSettings.userId, set: { notes } });
}

// Replaces any earlier link. The token is only ever returned here, never stored.
export async function createCoachToken(userId: string, timeZone: string) {
  const token = createToken();
  const values = { tokenHash: hashToken(token), timeZone, lastUsedAt: null };
  await db
    .insert(coachSettings)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: coachSettings.userId, set: values });
  return token;
}

export async function removeCoachToken(userId: string) {
  await db.update(coachSettings).set({ tokenHash: null, lastUsedAt: null }).where(eq(coachSettings.userId, userId));
}

// The user a link belongs to, or null if it isn't valid (any more).
export async function resolveCoachToken(token: string): Promise<string | null> {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const [row] = await db
    .update(coachSettings)
    .set({ lastUsedAt: sql`now()` })
    .where(eq(coachSettings.tokenHash, hashToken(token)))
    .returning({ userId: coachSettings.userId });
  return row?.userId ?? null;
}
