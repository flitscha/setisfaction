"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Pencil } from "lucide-react";
import { useViewAsUser } from "@/components/admin/view-as-context";
import { CustomBadge } from "@/components/exercises/custom-badge";
import { ExerciseDemo } from "@/components/exercises/exercise-title";
import { useT } from "@/lib/i18n/context";

export function ExerciseCard({
  exercise,
  groupNames,
}: {
  exercise: {
    id: string;
    userId: string | null;
    // Already the name to display (translated for a standard exercise, if
    // applicable) — see translateExerciseName in lib/i18n/exercise-names.ts.
    name: string;
    originalName: string;
    description: string | null;
    tracksReps: boolean;
    tracksTime: boolean;
    tracksWeight: boolean;
  };
  groupNames: string[];
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const isReadOnly = useViewAsUser() !== null;

  const trackedLabels = [
    exercise.tracksReps && t("exercises.trackReps"),
    exercise.tracksTime && t("exercises.trackTime"),
    exercise.tracksWeight && t("exercises.trackWeight"),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="rounded-2xl border border-card-border bg-card shadow-sm">
      <button
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full pl-4 pr-3 py-3 flex items-center justify-between gap-2 text-left"
      >
        <div className="flex-1 min-w-0">
          <p className="font-medium flex items-center gap-2">
            <span className="truncate">{exercise.name}</span>
            {exercise.userId !== null && <CustomBadge />}
          </p>
          {groupNames.length > 0 && <p className="text-sm text-muted">{groupNames.join(" · ")}</p>}
        </div>
        <ChevronDown
          size={20}
          className={`shrink-0 text-muted transition-transform ${expanded ? "rotate-180" : ""}`}
        />
      </button>

      {expanded && (
        <div className="px-4 pb-3 flex flex-col gap-2 border-t border-card-border pt-3">
          <ExerciseDemo name={exercise.originalName} />
          {exercise.description && (
            <p className="text-sm text-muted whitespace-pre-wrap">{exercise.description}</p>
          )}

          <div className="flex items-center justify-between gap-2">
            <p className="text-muted text-sm">{t("exercises.typeLabel", { fields: trackedLabels })}</p>

            {!isReadOnly && (
              <Link
                href={`/exercises/${exercise.id}`}
                className="flex items-center gap-1.5 rounded-lg border border-card-border px-3 py-2 text-sm"
              >
                <Pencil size={14} />
                {t("common.edit")}
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
