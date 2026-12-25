"use client";

import { X } from "lucide-react";
import { trpc } from "@/lib/trpc/client";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/context";

export type GroupSelection = {
  groupIds: string[];
  // Created together with the exercise, not when "Add" is tapped, so leaving
  // the form without saving leaves no empty groups behind.
  newGroupNames: string[];
  // Still in the text field. Counts as a new group on save too: forgetting to
  // tap "Add" first used to drop it without a word.
  typedGroupName: string;
};

export function groupSelectionOf(groupIds: string[]): GroupSelection {
  return { groupIds, newGroupNames: [], typedGroupName: "" };
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// What the server gets.
export function groupSelectionInput({ groupIds, newGroupNames, typedGroupName }: GroupSelection) {
  const typed = typedGroupName.trim();
  const names = typed && !newGroupNames.some((name) => sameName(name, typed)) ? [...newGroupNames, typed] : newGroupNames;
  return { groupIds, newGroupNames: names };
}

export function GroupMultiSelect({
  value,
  onChange,
}: {
  value: GroupSelection;
  onChange: (value: GroupSelection) => void;
}) {
  const t = useT();
  const { data: groups } = trpc.group.list.useQuery();
  const { groupIds, newGroupNames, typedGroupName } = value;

  function toggle(groupId: string) {
    onChange({
      ...value,
      groupIds: groupIds.includes(groupId) ? groupIds.filter((id) => id !== groupId) : [...groupIds, groupId],
    });
  }

  function addTyped() {
    if (typedGroupName.trim() === "") return;
    const existing = groups?.find((group) => sameName(group.name, typedGroupName));
    if (existing) {
      onChange({ ...value, typedGroupName: "", groupIds: [...new Set([...groupIds, existing.id])] });
    } else {
      onChange({ ...groupSelectionInput(value), typedGroupName: "" });
    }
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium mb-1">{t("exercises.groupsOptional")}</legend>

      {((groups && groups.length > 0) || newGroupNames.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {groups?.map((group) => {
            const isSelected = groupIds.includes(group.id);
            return (
              <button
                key={group.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => toggle(group.id)}
                className={`text-sm rounded-lg px-3 py-1 border border-card-border ${
                  isSelected ? "bg-accent text-accent-foreground border-transparent" : ""
                }`}
              >
                {group.name}
              </button>
            );
          })}
          {newGroupNames.map((name) => (
            <button
              key={`new-${name}`}
              type="button"
              aria-label={t("exercises.removeNewGroup", { name })}
              onClick={() => onChange({ ...value, newGroupNames: newGroupNames.filter((other) => other !== name) })}
              className="flex items-center gap-1 text-sm rounded-lg px-3 py-1 border border-transparent bg-accent text-accent-foreground"
            >
              {name}
              <X size={14} />
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={typedGroupName}
          maxLength={50}
          onChange={(e) => onChange({ ...value, typedGroupName: e.target.value })}
          onKeyDown={(e) => {
            // Otherwise Enter would submit the whole exercise form.
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            addTyped();
          }}
          placeholder={t("exercises.newGroupName")}
          aria-label={t("exercises.newGroupName")}
          className="border border-card-border rounded-lg px-3 py-2 bg-transparent flex-1 min-w-0 text-sm"
        />
        <Button type="button" variant="secondary" disabled={typedGroupName.trim() === ""} onClick={addTyped}>
          {t("common.add")}
        </Button>
      </div>
    </fieldset>
  );
}
