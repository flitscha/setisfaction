"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/context";

export function CopyButton({ text, label, variant }: { text: string; label: string; variant?: "primary" | "secondary" }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
      setTimeout(() => setState("idle"), 2500);
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Button type="button" variant={variant} onClick={copy} className="flex items-center justify-center gap-2">
        {state === "copied" ? <Check size={16} /> : <Copy size={16} />}
        {state === "copied" ? t("aiCoach.copied") : label}
      </Button>
      {state === "failed" && <p className="text-sm text-muted">{t("aiCoach.copyFailed")}</p>}
    </div>
  );
}
