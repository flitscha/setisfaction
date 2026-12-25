"use client";

import { useState } from "react";
import { Footprints } from "lucide-react";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/trpc/routers/_app";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { MUSCLES, type Muscle } from "@/lib/coach";
import { useLocale, useT } from "@/lib/i18n/context";
import { trpc } from "@/lib/trpc/client";
import { usePlatform } from "@/lib/use-platform";
import { AiCoachCard } from "./ai-coach-card";
import { StepCounterConnection } from "./step-counter-connection";
import { lastSevenDays, useCoachOverview } from "./use-coach-overview";
import { useVoiceUpload } from "./use-voice-notes";

type Overview = NonNullable<inferRouterOutputs<AppRouter>["coach"]["overview"]>;
type Checkin = Overview["checkins"][number];
type Soreness = Partial<Record<Muscle, number>>;

const LEVEL_CLASS: Record<number, string> = {
  0: "border-card-border text-muted",
  1: "border-amber-500 bg-amber-500/15",
  2: "border-orange-500 bg-orange-500/25",
  3: "border-red-500 bg-red-500/35",
};

const inputClass = "border border-card-border rounded-lg px-3 py-2 bg-transparent w-full";

// Everything on the Today page that isn't about logging sets: steps, the
// coach's review and the check-in.
export function CoachSection({ now, isReadOnly }: { now: Date; isReadOnly: boolean }) {
  const t = useT();
  const { data } = useCoachOverview();
  const { data: me } = trpc.auth.me.useQuery();
  useVoiceUpload(data && !isReadOnly ? me?.username : undefined);
  const days = lastSevenDays(now);
  const platform = usePlatform();
  const [day, setDay] = useState<"today" | "yesterday">("today");
  if (!data) return null;

  const dayKey = day === "today" ? days[6] : days[5];
  const lastStepSyncAt = data.lastStepSyncAt ?? null;
  // An empty week would only be in the way for someone who doesn't count steps.
  const countsSteps = lastStepSyncAt !== null || data.checkins.some((c) => c.steps !== null && days.includes(c.day));
  // The step app is Android only.
  const canConnectSteps = !isReadOnly && platform !== "ios" && platform !== "server";
  const checkin = data.checkins.find((c) => c.day === dayKey);

  // Steps alone don't count: the phone reports those by itself.
  const checkedInToday = data.checkins.some((c) => c.day === days[6] && c.soreness !== null);

  // Collapsed by default so the day's workout stays near the top of the page,
  // except the steps: hidden in the check-in, connecting the phone wasn't found.
  return (
    <div className="flex flex-col gap-3">
      {(countsSteps || canConnectSteps) && (
        <Card className="flex flex-col gap-3">
          {countsSteps && <StepsWeek overview={data} days={days} />}
          {canConnectSteps && <StepCounterConnection lastSyncAt={lastStepSyncAt} now={now} isAndroid={platform === "android"} />}
        </Card>
      )}

      {!isReadOnly && <AiCoachCard now={now} lastReviewDay={data.review?.day ?? null} />}

      {data.review && (
        <CollapsibleSection
          title={t("coach.review")}
          defaultOpen={false}
          storageKey={`coach-review-${data.review.day}`}
        >
          <Card>
            <p className="text-sm whitespace-pre-line">{data.review.summary}</p>
          </Card>
        </CollapsibleSection>
      )}

      <CollapsibleSection
        title={checkedInToday ? `${t("coach.checkin")} ✓` : t("coach.checkin")}
        defaultOpen={false}
        storageKey="coach-checkin"
      >
        <Card className="flex flex-col gap-4">
          {!isReadOnly && (
            <>
              <div className="flex gap-2">
                {(["today", "yesterday"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={day === option}
                    onClick={() => setDay(option)}
                    className={`flex-1 rounded-lg border py-2 text-sm font-medium ${
                      day === option ? "border-accent text-accent" : "border-card-border text-muted"
                    }`}
                  >
                    {t(`coach.${option}`)}
                  </button>
                ))}
              </div>
              {/* Remounts when a different day or a newer saved version
                  arrives, but not on a refetch that changed nothing — that
                  would wipe what's being typed. */}
              <CheckinForm
                key={`${dayKey}-${checkin?.updatedAt.getTime() ?? 0}`}
                day={dayKey}
                checkin={checkin}
              />
            </>
          )}

          {data.medianRestSeconds !== null && (
            <p className="text-xs text-muted">
              {t("coach.medianRest", {
                time: `${Math.floor(data.medianRestSeconds / 60)}:${String(data.medianRestSeconds % 60).padStart(2, "0")}`,
              })}
            </p>
          )}
        </Card>
      </CollapsibleSection>
    </div>
  );
}

function StepsWeek({ overview, days }: { overview: Overview; days: string[] }) {
  const t = useT();
  const { locale } = useLocale();
  const dateLocale = locale === "de" ? "de-DE" : "en-US";
  const goal = overview.stepGoal;
  const steps = days.map((day) => overview.checkins.find((c) => c.day === day)?.steps ?? null);
  const max = Math.max(goal, ...steps.map((s) => s ?? 0));

  return (
    <div className="flex flex-col gap-2">
      <p className="font-medium flex items-center gap-2">
        <Footprints size={18} className="text-accent" />
        {t("coach.stepsOfGoal", {
          steps: (steps[6] ?? 0).toLocaleString(dateLocale),
          goal: goal.toLocaleString(dateLocale),
        })}
      </p>
      <div className="flex items-end gap-2" role="img" aria-label={`${t("coach.lastSevenDays")}: ${steps.map((s) => s ?? "–").join(", ")}`}>
        {days.map((day, i) => (
          <div key={day} className="flex-1 flex flex-col items-center gap-1">
            <div className="h-12 w-full flex items-end rounded bg-black/5 dark:bg-white/5">
              <div
                className={`w-full rounded ${(steps[i] ?? 0) >= goal ? "bg-accent" : "bg-accent/40"}`}
                style={{ height: `${((steps[i] ?? 0) / max) * 100}%` }}
              />
            </div>
            <span className="text-xs text-muted">
              {new Date(`${day}T12:00:00`).toLocaleDateString(dateLocale, { weekday: "short" })}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function CheckinForm({ day, checkin }: { day: string; checkin: Checkin | undefined }) {
  const t = useT();
  const utils = trpc.useUtils();
  // null = untouched: shows (and keeps following) the saved value.
  const [typedSteps, setTypedSteps] = useState<string | null>(null);
  const steps = typedSteps ?? (checkin?.steps != null ? String(checkin.steps) : "");
  // null = not answered yet, {} = explicitly not sore.
  const [soreness, setSoreness] = useState<Soreness | null>(checkin?.soreness ?? null);

  const save = trpc.coach.saveCheckin.useMutation({ onSuccess: () => utils.coach.overview.invalidate() });

  function cycle(muscle: Muscle) {
    setSoreness((prev) => {
      const next = { ...prev };
      const level = ((next[muscle] ?? 0) + 1) % 4;
      if (level === 0) delete next[muscle];
      else next[muscle] = level;
      return next;
    });
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({
          day,
          soreness,
          steps: typedSteps === null ? undefined : typedSteps === "" ? null : Number(typedSteps),
        });
      }}
    >
      <label className="flex flex-col gap-1 text-sm">
        {t("coach.steps")}
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={200000}
          value={steps}
          onChange={(e) => setTypedSteps(e.target.value)}
          className={inputClass}
        />
      </label>

      <div className="flex flex-col gap-2">
        <p className="text-sm">{t("coach.soreness")}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={soreness !== null && Object.keys(soreness).length === 0}
            onClick={() => setSoreness({})}
            className={`rounded-full border px-3 py-1.5 text-sm ${
              soreness !== null && Object.keys(soreness).length === 0
                ? "border-accent bg-accent text-accent-foreground"
                : "border-card-border text-muted"
            }`}
          >
            {t("coach.notSore")}
          </button>
          {MUSCLES.map((muscle) => {
            const level = soreness?.[muscle] ?? 0;
            return (
              <button
                key={muscle}
                type="button"
                aria-pressed={level > 0}
                onClick={() => cycle(muscle)}
                className={`rounded-full border px-3 py-1.5 text-sm ${LEVEL_CLASS[level]}`}
              >
                {t(`coach.muscle.${muscle}`)}
                {level > 0 && ` · ${t(`coach.level.${level as 1 | 2 | 3}`)}`}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted">{t("coach.sorenessHint")}</p>
      </div>

      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? t("common.saving") : t("common.save")}
      </Button>
      {save.isSuccess && <p className="text-sm text-accent">{t("common.saved")}</p>}
      {save.isError && <p className="text-sm text-red-600">{t("coach.saveFailed")}</p>}
    </form>
  );
}
