"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { GroupMultiSelect, groupSelectionInput, groupSelectionOf } from "./group-multi-select";
import { TrackedFieldsFieldset } from "./tracked-fields-fieldset";
import { PrFieldsFieldset } from "./pr-fields-fieldset";
import type { TrackedField } from "@/lib/stats";
import { useT } from "@/lib/i18n/context";

export type ExerciseFormValues = {
  name: string;
  description: string;
  tracksReps: boolean;
  tracksTime: boolean;
  tracksWeight: boolean;
  groupIds: string[];
  newGroupNames: string[];
  // Undefined = never chosen, keeps following the default (see lib/pr.ts).
  prFields?: TrackedField[];
};

const inputClass = "border border-card-border rounded-lg px-3 py-2 bg-transparent";

export function ExerciseForm({
  initialValues,
  onSubmit,
  isSubmitting,
  submitLabel,
  errorMessage,
}: {
  initialValues?: Omit<ExerciseFormValues, "newGroupNames">;
  onSubmit: (values: ExerciseFormValues) => void;
  isSubmitting: boolean;
  submitLabel: string;
  errorMessage?: string | null;
}) {
  const t = useT();
  const [values, setValues] = useState<Omit<ExerciseFormValues, "groupIds" | "newGroupNames">>(
    initialValues ?? {
      name: "",
      description: "",
      tracksReps: true,
      tracksTime: false,
      tracksWeight: false,
    },
  );
  const [groups, setGroups] = useState(() => groupSelectionOf(initialValues?.groupIds ?? []));
  const [validationError, setValidationError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!values.tracksReps && !values.tracksTime && !values.tracksWeight) {
      setValidationError(t("exercises.trackAtLeastOne"));
      return;
    }

    setValidationError(null);
    onSubmit({ ...values, ...groupSelectionInput(groups) });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("exercises.name")}</span>
        <input
          type="text"
          value={values.name}
          onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
          required
          className={inputClass}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("exercises.description")}</span>
        <Textarea
          value={values.description}
          onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))}
          placeholder={t("exercises.descriptionPlaceholder")}
          rows={2}
          className={inputClass}
        />
      </label>

      <TrackedFieldsFieldset value={values} onChange={(fields) => setValues((v) => ({ ...v, ...fields }))} />

      <PrFieldsFieldset tracked={values} value={values.prFields} onChange={(prFields) => setValues((v) => ({ ...v, prFields }))} />

      <GroupMultiSelect value={groups} onChange={setGroups} />

      {(validationError || errorMessage) && <p className="text-red-600 text-sm">{validationError ?? errorMessage}</p>}

      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? t("common.saving") : submitLabel}
      </Button>
    </form>
  );
}
