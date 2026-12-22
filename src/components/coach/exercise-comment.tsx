"use client";

import { useState } from "react";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_NOTE_LENGTH } from "@/lib/coach";
import { toLocalDateKey } from "@/lib/date";
import { useT } from "@/lib/i18n/context";
import { trpc } from "@/lib/trpc/client";
import { useCoachOverview } from "./use-coach-overview";

// Today's free-text comment on one exercise, for the weekly analysis to read.
// Renders nothing for an account without the coach features.
export function ExerciseComment({ exerciseId, isReadOnly }: { exerciseId: string; isReadOnly: boolean }) {
  const t = useT();
  const utils = trpc.useUtils();
  const { data } = useCoachOverview();
  const [draft, setDraft] = useState<string | null>(null);
  const save = trpc.coach.saveComment.useMutation({
    onSuccess: async () => {
      await utils.coach.overview.invalidate();
      setDraft(null);
    },
  });
  if (!data) return null;

  // Optional: a cached overview from before comments existed doesn't have it.
  const saved = data.comments?.find((c) => c.exerciseId === exerciseId)?.body;

  if (draft !== null) {
    return (
      <div className="flex flex-col gap-2">
        <Textarea
          autoFocus
          rows={3}
          className="border border-card-border rounded-lg px-3 py-2 bg-transparent w-full text-sm"
          maxLength={MAX_NOTE_LENGTH}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t("comment.placeholder")}
          aria-label={t("comment.add")}
        />
        <div className="flex gap-2">
          <Button
            className="flex-1"
            disabled={save.isPending}
            onClick={() => save.mutate({ day: toLocalDateKey(new Date()), exerciseId, body: draft })}
          >
            {save.isPending ? t("common.saving") : t("common.save")}
          </Button>
          <Button variant="ghost" onClick={() => setDraft(null)} disabled={save.isPending}>
            {t("common.cancel")}
          </Button>
        </div>
        {save.isError && <p className="text-sm text-red-600">{t("skip.failed")}</p>}
      </div>
    );
  }

  if (isReadOnly) return saved ? <p className="text-sm text-muted whitespace-pre-line">{saved}</p> : null;

  return (
    <button
      type="button"
      onClick={() => setDraft(saved ?? "")}
      className="flex items-start gap-1.5 py-1.5 text-sm text-muted text-left hover:text-foreground w-fit"
    >
      <MessageSquare size={16} className="shrink-0 mt-0.5" />
      <span className="whitespace-pre-line break-words min-w-0">{saved ?? t("comment.add")}</span>
    </button>
  );
}
