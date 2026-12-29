import {
  Braces,
  ChartColumn,
  ClipboardCheck,
  FilePenLine,
  Headphones,
  ListChecks,
  MessagesSquare,
  Newspaper,
  PanelsTopLeft,
  PencilLine,
  Telescope,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  specialistIds,
  specialists,
  type SpecialistId,
} from "#shared/office/specialists";

const icons = {
  designer: PanelsTopLeft,
  feedback: MessagesSquare,
  coordinator: ListChecks,
  developer: Braces,
  qa: ClipboardCheck,
  researcher: Telescope,
  writer: FilePenLine,
  data: ChartColumn,
  support: Headphones,
  release: Newspaper,
};

export type ProfileChoice = "custom" | SpecialistId;

interface SpecialistPickerProps {
  choice: ProfileChoice;
  onSelect: (choice: ProfileChoice) => void;
}

export function SpecialistPicker({ choice, onSelect }: SpecialistPickerProps) {
  const { t } = useTranslation();

  function option(id: ProfileChoice) {
    const Icon = id === "custom" ? PencilLine : icons[id];
    const title = id === "custom" ? t("hire.custom") : specialists[id].jobTitle;
    const hint =
      id === "custom" ? t("hire.customHint") : t(`specialists.${id}.hint`);

    return (
      <label
        key={id}
        className="group relative flex items-center gap-3 rounded-xl px-3 py-2 text-ink transition-colors hover:bg-hover has-checked:bg-accent/10 has-checked:text-accent has-focus-visible:outline-2 has-focus-visible:outline-accent"
      >
        <input
          type="radio"
          name="specialist"
          value={id}
          checked={id === choice}
          onChange={() => onSelect(id)}
          aria-label={title}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
        <Icon
          size={18}
          className="shrink-0 text-muted group-has-checked:text-accent"
        />
        <span>
          <span className="block text-[13px] font-medium">{title}</span>
          <span className="mt-0.5 block text-xs text-muted">{hint}</span>
        </span>
      </label>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label={t("hire.specialists")}
      className="w-[30%] shrink-0 space-y-0.5 overflow-y-auto border-r border-line bg-rail p-3 [scrollbar-width:thin]"
    >
      {option("custom")}
      <div className="px-3 pt-4 pb-2 text-[11px] font-semibold tracking-wider text-muted uppercase">
        {t("hire.specialists")} · {specialistIds.length}
      </div>
      {specialistIds.map(option)}
    </div>
  );
}
