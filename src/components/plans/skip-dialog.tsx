"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { MAX_NOTE_LENGTH, SKIP_REASONS } from "@/lib/coach";
import { useT } from "@/lib/i18n/context";
import { trpc } from "@/lib/trpc/client";

export function SkipDialog({
  day,
  exerciseIds,
  title,
  onClose,
}: {
  day: string;
  exerciseIds: string[];
  title: string;
  onClose: () => void;
}) {
  const t = useT();
  const utils = trpc.useUtils();
  const [reason, setReason] = useState("");
  const skip = trpc.coach.skipExercises.useMutation({
    onSuccess: async () => {
      await utils.trainingPlan.todayWorkout.invalidate();
      onClose();
    },
  });

  // Appends, so a suggestion can be combined with what's already typed.
  function addSuggestion(text: string) {
    setReason((prev) => (prev.trim() === "" ? text : `${prev.trimEnd()}, ${text}`).slice(0, MAX_NOTE_LENGTH));
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          skip.mutate({ day, exerciseIds, reason });
        }}
      >
        <label className="flex flex-col gap-2 text-sm">
          {t("skip.why")}
          <Textarea
            rows={3}
            className="border border-card-border rounded-lg px-3 py-2 bg-transparent w-full text-sm"
            maxLength={MAX_NOTE_LENGTH}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("skip.placeholder")}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          {SKIP_REASONS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => addSuggestion(t(`skip.reason.${key}`))}
              className="rounded-full border border-card-border px-3 py-1.5 text-sm text-muted"
            >
              {t(`skip.reason.${key}`)}
            </button>
          ))}
        </div>
        <Button type="submit" disabled={skip.isPending || reason.trim() === ""}>
          {t("skip.skip")}
        </Button>
        {skip.isError && <p className="text-sm text-red-600">{t("skip.failed")}</p>}
      </form>
    </Modal>
  );
}
