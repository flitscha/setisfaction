import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { dailyCheckins, profiles, stepDevices } from "@/server/db/schema";
import { hashStepToken } from "@/server/db/step-token";

const body = z.object({
  days: z.array(z.object({ day: z.iso.date(), steps: z.number().int().min(0).max(200_000) })).max(10),
});

// Called hourly by the step counter app (android/), which has no Supabase
// session — hence a plain route with its own token instead of tRPC, exempted
// from the login redirect in src/proxy.ts.
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return new Response(null, { status: 401 });

  const [device] = await db
    .select({ userId: stepDevices.userId })
    .from(stepDevices)
    .innerJoin(profiles, and(eq(profiles.userId, stepDevices.userId), eq(profiles.coachEnabled, true)))
    .where(eq(stepDevices.tokenHash, hashStepToken(token)));
  if (!device) return new Response(null, { status: 401 });

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  // A repeated day would make the upsert below touch the same row twice.
  const days = new Map(parsed.data.days.map((d) => [d.day, d.steps]));

  // Just a check that the token works, sent when the phone can't count yet.
  // Doesn't touch lastSyncAt, or the web app would claim it's counting.
  if (days.size === 0) return Response.json({ success: true });

  await db.transaction(async (tx) => {
    await tx
      .insert(dailyCheckins)
      .values([...days].map(([day, steps]) => ({ userId: device.userId, day, steps })))
      // Never lowers a day: the phone only knows the steps since it was
      // connected, which can be fewer than what was typed in before.
      // updatedAt stays, since it marks edits made in the check-in form.
      .onConflictDoUpdate({
        target: [dailyCheckins.userId, dailyCheckins.day],
        set: { steps: sql`greatest(${dailyCheckins.steps}, excluded.steps)` },
      });
    await tx.update(stepDevices).set({ lastSyncAt: new Date() }).where(eq(stepDevices.userId, device.userId));
  });
  return Response.json({ success: true });
}
