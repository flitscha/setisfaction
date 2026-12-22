import { useMemo } from "react";
import { toLocalDateKey, useNow } from "@/lib/date";
import { trpc } from "@/lib/trpc/client";

// The last seven local days, oldest first — also the overview's date range.
export function lastSevenDays(now: Date): string[] {
  return Array.from({ length: 7 }, (_, i) =>
    toLocalDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i)),
  );
}

// `data` is null for an account without the coach features.
export function useCoachOverview() {
  const now = useNow();
  const days = useMemo(() => lastSevenDays(now), [now]);
  return trpc.coach.overview.useQuery({ from: days[0], to: days[6] });
}
