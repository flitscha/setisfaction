"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ExternalLink } from "lucide-react";
import { useViewAsUser } from "@/components/admin/view-as-context";
import { CLAUDE_CONNECTORS_URL, claudeChatUrl } from "@/components/coach/coach-links";
import { CopyButton } from "@/components/coach/copy-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { MAX_COACH_NOTES_LENGTH } from "@/lib/coach";
import { useLocale, useT } from "@/lib/i18n/context";
import { trpc } from "@/lib/trpc/client";

const linkButtonClass =
  "rounded-lg px-4 py-2.5 min-h-11 text-sm font-medium flex items-center justify-center gap-2 transition-colors";
const primaryLinkClass = `${linkButtonClass} bg-accent text-accent-foreground hover:brightness-110`;
const secondaryLinkClass = `${linkButtonClass} border border-card-border hover:bg-black/5 dark:hover:bg-white/10`;

function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="shrink-0 w-6 h-6 rounded-full bg-accent/15 text-accent text-sm font-semibold flex items-center justify-center">
        {number}
      </span>
      <div className="flex-1 min-w-0 flex flex-col gap-2">
        <p className="text-sm font-medium pt-0.5">{title}</p>
        {children}
      </div>
    </li>
  );
}

// Lets any user have an AI assistant as a coach: one personal link to paste
// (see src/app/api/mcp), and the goals the coach works from.
export default function CoachPage() {
  const router = useRouter();
  const t = useT();
  const isReadOnly = useViewAsUser() !== null;
  // Refetches when the user comes back from Claude, which is when "connected"
  // appears; the interval covers a computer where both are visible at once.
  const { data: settings } = trpc.coach.settings.useQuery(undefined, {
    refetchInterval: (query) => (query.state.data?.hasLink && !query.state.data.lastUsedAt ? 5000 : false),
  });

  return (
    <main className="flex-1 p-4 pb-24 max-w-md mx-auto w-full flex flex-col gap-5">
      <button
        type="button"
        onClick={() => router.back()}
        className="flex items-center gap-1.5 py-2 -my-2 text-sm text-muted hover:text-foreground w-fit"
      >
        <ArrowLeft size={18} />
        {t("common.back")}
      </button>

      <div className="px-1 flex flex-col gap-1">
        <h1 className="text-xl font-semibold">{t("aiCoach.title")}</h1>
        <p className="text-sm text-muted">{t("aiCoach.intro")}</p>
      </div>

      {!settings && <p className="text-sm text-muted px-1">{t("common.loading")}</p>}
      {settings && !isReadOnly && <Connection hasLink={settings.hasLink} lastUsedAt={settings.lastUsedAt} />}
      {settings && <Notes saved={settings.notes} isReadOnly={isReadOnly} />}

      {!isReadOnly && (
        <div className="flex flex-col gap-2 px-1 text-xs text-muted">
          <p>{t("aiCoach.privacy")}</p>
          <p>{t("aiCoach.otherAi")}</p>
        </div>
      )}
    </main>
  );
}

function Connection({ hasLink, lastUsedAt }: { hasLink: boolean; lastUsedAt: Date | null }) {
  const t = useT();
  const { locale } = useLocale();
  const utils = trpc.useUtils();
  const [confirming, setConfirming] = useState<"replace" | "remove" | null>(null);
  const refresh = () => utils.coach.settings.invalidate();
  const create = trpc.coach.createLink.useMutation({
    onSuccess: async () => {
      setConfirming(null);
      await refresh();
    },
  });
  const remove = trpc.coach.removeLink.useMutation({
    onSuccess: async () => {
      create.reset();
      setConfirming(null);
      await refresh();
    },
  });
  const createLink = () => create.mutate({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Berlin" });

  const failed = (create.isError || remove.isError) && <p className="text-sm text-red-600">{t("skip.failed")}</p>;
  const link = create.data && `${window.location.origin}/api/mcp/${create.data.token}`;

  const manage = hasLink && (
    <div className="flex flex-col gap-2 border-t border-card-border pt-3">
      {confirming ? (
        <>
          <p className="text-sm">{t(confirming === "replace" ? "aiCoach.confirmReplace" : "aiCoach.confirmRemove")}</p>
          <div className="flex gap-2">
            <Button
              onClick={() => (confirming === "replace" ? createLink() : remove.mutate())}
              disabled={create.isPending || remove.isPending}
            >
              {t("common.confirm")}
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(null)}>
              {t("common.cancel")}
            </Button>
          </div>
        </>
      ) : (
        <div className="flex justify-between gap-2 text-xs text-muted">
          <button type="button" className="py-2 hover:underline" onClick={() => setConfirming("replace")}>
            {t("aiCoach.newLink")}
          </button>
          <button type="button" className="py-2 hover:underline" onClick={() => setConfirming("remove")}>
            {t("aiCoach.disconnect")}
          </button>
        </div>
      )}
      {failed}
    </div>
  );

  if (lastUsedAt) {
    const time = lastUsedAt.toLocaleString(locale === "de" ? "de-DE" : "en-US", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
    return (
      <Card className="flex flex-col gap-3">
        <p className="flex items-center gap-2 font-medium">
          <Check size={18} className="text-accent" />
          {t("aiCoach.connected")}
        </p>
        <p className="text-xs text-muted -mt-2">{t("aiCoach.lastUsed", { time })}</p>
        <a href={claudeChatUrl(t("aiCoach.promptStart"))} target="_blank" rel="noreferrer" className={primaryLinkClass}>
          {t("aiCoach.openFirst")} <ExternalLink size={16} />
        </a>
        <a href={claudeChatUrl(t("aiCoach.promptWeekly"))} target="_blank" rel="noreferrer" className={secondaryLinkClass}>
          {t("aiCoach.openWeekly")} <ExternalLink size={16} />
        </a>
        <div className="flex flex-col gap-2">
          <p className="text-sm">{t("aiCoach.automatic")}</p>
          <CopyButton text={t("aiCoach.promptAutomatic")} label={t("aiCoach.copyAutomatic")} variant="secondary" />
        </div>
        {manage}
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-4">
      <ol className="flex flex-col gap-5">
        <Step number={1} title={t("aiCoach.step1")}>
          {link ? (
            <CopyButton text={link} label={t("aiCoach.copyLink")} />
          ) : hasLink ? (
            <p className="text-sm text-muted">{t("aiCoach.linkCreated")}</p>
          ) : (
            <Button onClick={createLink} disabled={create.isPending}>
              {t("aiCoach.createLink")}
            </Button>
          )}
          {link && (
            <p className="text-xs text-muted break-all select-all rounded-lg border border-card-border p-2">{link}</p>
          )}
        </Step>
        <Step number={2} title={t("aiCoach.step2")}>
          <a href={CLAUDE_CONNECTORS_URL} target="_blank" rel="noreferrer" className={secondaryLinkClass}>
            {t("aiCoach.openConnectors")} <ExternalLink size={16} />
          </a>
          <p className="text-sm text-muted whitespace-pre-line">{t("aiCoach.step2Details")}</p>
          <p className="text-xs text-muted">{t("aiCoach.step2Computer")}</p>
        </Step>
        <Step number={3} title={t("aiCoach.step3")}>
          <a href={claudeChatUrl(t("aiCoach.promptStart"))} target="_blank" rel="noreferrer" className={secondaryLinkClass}>
            {t("aiCoach.openFirst")} <ExternalLink size={16} />
          </a>
          <p className="text-sm text-muted">{t("aiCoach.step3Details")}</p>
        </Step>
      </ol>
      {hasLink ? manage : failed}
    </Card>
  );
}

function Notes({ saved, isReadOnly }: { saved: string; isReadOnly: boolean }) {
  const t = useT();
  const utils = trpc.useUtils();
  // null = untouched, so notes the coach saves meanwhile still show up.
  const [draft, setDraft] = useState<string | null>(null);
  const save = trpc.coach.saveNotes.useMutation({
    onSuccess: async () => {
      await utils.coach.settings.invalidate();
      setDraft(null);
    },
  });
  const isUnchanged = draft === null || draft.trim() === saved;

  return (
    <section className="flex flex-col gap-2">
      <div className="px-1">
        <h2 className="text-sm font-medium">{t("aiCoach.goals")}</h2>
        <p className="text-sm text-muted">{t("aiCoach.goalsHint")}</p>
      </div>
      {isReadOnly ? (
        <p className="text-sm px-1 whitespace-pre-line">{saved || "–"}</p>
      ) : (
        <>
          <Textarea
            rows={5}
            maxLength={MAX_COACH_NOTES_LENGTH}
            value={draft ?? saved}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t("aiCoach.goalsPlaceholder")}
            aria-label={t("aiCoach.goals")}
            className="border border-card-border rounded-lg px-3 py-2 bg-transparent w-full text-sm"
          />
          <Button onClick={() => save.mutate({ notes: draft ?? saved })} disabled={save.isPending || isUnchanged}>
            {save.isPending ? t("common.saving") : t("common.save")}
          </Button>
          {save.isSuccess && isUnchanged && <p className="text-sm text-accent px-1">{t("common.saved")}</p>}
          {save.isError && <p className="text-sm text-red-600">{t("skip.failed")}</p>}
        </>
      )}
    </section>
  );
}
