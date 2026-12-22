"use client";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { SKIP_REASONS } from "@/lib/coach";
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
  const skip = trpc.coach.skipExercises.useMutation({
    onSuccess: async () => {
      await utils.trainingPlan.todayWorkout.invalidate();
      onClose();
    },
  });

  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-muted mb-3">{t("skip.why")}</p>
      <div className="flex flex-col gap-2">
        {SKIP_REASONS.map((reason) => (
          <Button
            key={reason}
            variant="secondary"
            disabled={skip.isPending}
            onClick={() => skip.mutate({ day, exerciseIds, reason })}
          >
            {t(`skip.reason.${reason}`)}
          </Button>
        ))}
      </div>
      {skip.isError && <p className="text-sm text-red-600 mt-3">{t("skip.failed")}</p>}
    </Modal>
  );
}
