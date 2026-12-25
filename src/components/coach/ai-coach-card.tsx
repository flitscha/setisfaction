"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ChevronRight, Sparkles, X } from "lucide-react";
import { useT } from "@/lib/i18n/context";
import { trpc } from "@/lib/trpc/client";
import { claudeChatUrl } from "./coach-links";

const DISMISSED_KEY = "aiCoachHintDismissed";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const subscribeNever = () => () => {};

function readDismissed() {
  try {
    return localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

const cardClass = "flex items-center gap-3 rounded-2xl border border-card-border bg-card p-3";

// On Today: an invitation until a coach has written its first review, and for
// someone using the AI link, a reminder once the last review is a week old.
export function AiCoachCard({ now, lastReviewDay }: { now: Date; lastReviewDay: string | null }) {
  const t = useT();
  const { data: settings } = trpc.coach.settings.useQuery();
  const storedDismissed = useSyncExternalStore(subscribeNever, readDismissed, () => true);
  const [dismissed, setDismissed] = useState(false);
  if (!settings) return null;

  if (lastReviewDay !== null) {
    const isDue = now.getTime() - new Date(`${lastReviewDay}T00:00:00`).getTime() >= WEEK_MS;
    if (!isDue || !settings.hasLink) return null;
    return (
      <a href={claudeChatUrl(t("aiCoach.promptWeekly"))} target="_blank" rel="noreferrer" className={cardClass}>
        <Sparkles size={20} className="shrink-0 text-accent" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium">{t("aiCoach.reviewDue")}</span>
          <span className="block text-xs text-muted">{t("aiCoach.reviewDueHint")}</span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-muted" />
      </a>
    );
  }

  if (storedDismissed || dismissed) return null;
  return (
    <div className={cardClass}>
      <Sparkles size={20} className="shrink-0 text-accent" />
      <Link href="/coach" className="flex-1 min-w-0">
        <span className="block text-sm font-medium">{t("aiCoach.teaser")}</span>
        <span className="block text-xs text-muted">{t("aiCoach.teaserHint")}</span>
      </Link>
      <button
        type="button"
        aria-label={t("aiCoach.dismiss")}
        className="p-2 -m-1 text-muted"
        onClick={() => {
          try {
            localStorage.setItem(DISMISSED_KEY, "1");
          } catch {
            // Hidden for this visit only.
          }
          setDismissed(true);
        }}
      >
        <X size={16} />
      </button>
    </div>
  );
}
