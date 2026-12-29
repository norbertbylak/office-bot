import { Check, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  specialistIds,
  specialists,
  specialistProfile,
  type SpecialistId,
} from "#shared/office/specialists";
import { Companion, specialistTone } from "../../shared/avatars/Companion";

export type ProfileChoice = "custom" | SpecialistId;

interface SpecialistPickerProps {
  choice: ProfileChoice;
  onSelect: (choice: ProfileChoice) => void;
}

export function SpecialistPicker({ choice, onSelect }: SpecialistPickerProps) {
  const { t } = useTranslation();

  function radio(id: ProfileChoice, title: string) {
    return (
      <input
        type="radio"
        name="specialist"
        value={id}
        checked={id === choice}
        onChange={() => onSelect(id)}
        aria-label={title}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label={t("hire.specialists")}
      className="flex w-[27%] min-w-[228px] shrink-0 flex-col border-r border-line/60 bg-rail"
    >
      <div className="flex items-center justify-between px-6 pt-6 pb-3.5">
        <h2 className="text-[17px] font-semibold tracking-tight">
          {t("hire.specialists")}
        </h2>
        <span className="text-xs font-medium text-muted">
          {specialistIds.length}
        </span>
      </div>
      <div className="min-h-0 flex-1 space-y-px overflow-y-auto px-3 pb-2 [scrollbar-width:thin]">
        {specialistIds.map((id) => {
          const { name, jobTitle } = specialists[id];

          return (
            <label
              key={id}
              className={`${specialistTone[id]} relative flex items-center gap-3 rounded-xl border border-transparent px-3 py-2 transition-colors hover:bg-raised has-checked:border-tint/25 has-checked:bg-tint/10 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-tint`}
            >
              {radio(id, jobTitle)}
              <Companion
                avatarIndex={specialistProfile(id).avatarIndex}
                className="size-10 shrink-0"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{name}</span>
                <span className="block truncate text-[13px] text-muted">
                  {jobTitle}
                </span>
              </span>
              {choice === id && (
                <Check
                  size={16}
                  className="absolute right-3 top-2.5 text-tint"
                />
              )}
            </label>
          );
        })}
      </div>
      <div className="p-3">
        <label className="relative flex items-center justify-center gap-2 rounded-xl border border-line py-3.5 text-[13px] font-medium hover:bg-raised has-checked:border-accent/50 has-checked:text-accent has-focus-visible:outline-2 has-focus-visible:outline-accent">
          {radio("custom", t("hire.custom"))}
          <Plus size={16} />
          {t("hire.custom")}
        </label>
      </div>
    </div>
  );
}
