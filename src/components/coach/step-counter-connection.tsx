"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useLocale, useT } from "@/lib/i18n/context";
import { trpc } from "@/lib/trpc/client";

// Built and published by .github/workflows/steps-app.yml.
const DOWNLOAD_URL = "https://github.com/flitscha/setisfaction/releases/download/steps-app/setisfaction-steps.apk";

const linkButtonClass = "rounded-lg px-4 py-2.5 min-h-11 text-sm font-medium text-center flex items-center justify-center";

// An intent: URL rather than a bare custom scheme: naming the package means no
// other app can receive the token.
function pairingUrl(token: string) {
  return `intent://pair?token=${token}#Intent;scheme=setisfaction-steps;package=app.setisfaction.steps;end`;
}

export function StepCounterConnection({ lastSyncAt }: { lastSyncAt: Date | null }) {
  const t = useT();
  const { locale } = useLocale();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const create = trpc.coach.createStepToken.useMutation();
  const disconnect = trpc.coach.disconnectSteps.useMutation({ onSuccess: () => utils.coach.overview.invalidate() });

  if (lastSyncAt) {
    return (
      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span>
          {t("steps.connected", {
            time: lastSyncAt.toLocaleString(locale === "de" ? "de-DE" : "en-US", {
              weekday: "short",
              hour: "2-digit",
              minute: "2-digit",
            }),
          })}
        </span>
        <button
          type="button"
          onClick={() => disconnect.mutate()}
          disabled={disconnect.isPending}
          className="py-2 underline-offset-2 hover:underline"
        >
          {t("steps.disconnect")}
        </button>
      </div>
    );
  }

  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("steps.setUp")}
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-card-border p-3">
      <p className="text-sm">{t("steps.intro")}</p>
      <a href={DOWNLOAD_URL} className={`${linkButtonClass} border border-card-border`}>
        {t("steps.download")}
      </a>
      {/* Two taps on purpose: Chrome only opens another app straight from a
          tap, not after waiting for the token to arrive. */}
      {create.data ? (
        <a href={pairingUrl(create.data.token)} className={`${linkButtonClass} bg-accent text-accent-foreground`}>
          {t("steps.openApp")}
        </a>
      ) : (
        <Button onClick={() => create.mutate()} disabled={create.isPending}>
          {t("steps.connect")}
        </Button>
      )}
      {create.isError && <p className="text-sm text-red-600">{t("skip.failed")}</p>}
    </div>
  );
}
