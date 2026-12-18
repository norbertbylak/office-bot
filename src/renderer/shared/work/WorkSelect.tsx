import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { Select } from "radix-ui";
import type { ReactNode } from "react";
import type { Assignment } from "#shared/office/team";
import { PetPortrait } from "../avatars/PetPortrait";

export interface Choice {
  value: string;
  label: string;
  detail?: string | undefined;
  icon: ReactNode;
}

export function agentChoices(assignments: readonly Assignment[]): Choice[] {
  return assignments.map(({ agent, avatarIndex }) => ({
    value: agent.id,
    label: agent.name,
    detail: agent.jobTitle,
    icon: <PetPortrait index={avatarIndex} className="size-7 object-contain" />,
  }));
}

export function ChoiceLabel({
  label,
  detail,
}: Pick<Choice, "label" | "detail">) {
  return (
    <span
      className="block min-w-0 text-left"
      title={detail ? label + " · " + detail : label}
    >
      <span className="block truncate">{label}</span>
      {detail && (
        <span className="block truncate text-xs font-normal text-muted">
          {detail}
        </span>
      )}
    </span>
  );
}

interface WorkSelectProps {
  label: string;
  value: string;
  choices: Choice[];
  onChange: (value: string) => void;
  disabled?: boolean;
  compact?: boolean;
}

export function WorkSelect({
  label,
  value,
  choices,
  onChange,
  disabled = false,
  compact = false,
}: WorkSelectProps) {
  const selected = choices.find((choice) => choice.value === value);

  return (
    <Select.Root
      disabled={disabled}
      value={"v:" + value}
      onValueChange={(next) => onChange(next.slice(2))}
    >
      <Select.Trigger
        aria-label={label}
        className={`group flex w-full min-w-0 items-center gap-2 rounded-xl border border-line/80 px-2.5 text-[13px] font-medium text-ink transition-colors hover:bg-hover focus-visible:outline-offset-1 disabled:cursor-default disabled:opacity-70 data-[state=open]:border-muted/60 ${compact ? "h-9 bg-stage" : "min-h-11 bg-raised/80 py-2"}`}
      >
        {selected && (
          <>
            <span
              className={`grid shrink-0 place-items-center text-muted ${compact ? "size-5 [&_img]:size-5" : "w-7"}`}
            >
              {selected.icon}
            </span>
            <ChoiceLabel
              label={selected.label}
              detail={compact ? undefined : selected.detail}
            />
          </>
        )}
        <Select.Icon className="ml-auto shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180">
          <ChevronDown size={15} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          sideOffset={5}
          collisionPadding={12}
          align="end"
          className="z-50 max-h-[min(22rem,var(--radix-select-content-available-height))] w-[max(15rem,var(--radix-select-trigger-width))] overflow-hidden rounded-2xl border border-line bg-raised shadow-2xl"
        >
          <Select.ScrollUpButton className="flex justify-center py-1 text-muted">
            <ChevronUp size={14} />
          </Select.ScrollUpButton>
          <Select.Viewport className="p-1.5">
            {choices.map(({ value, label, icon, detail }) => (
              <Select.Item
                key={value}
                value={"v:" + value}
                textValue={label}
                className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] font-medium text-ink outline-none select-none data-highlighted:bg-hover data-[state=checked]:bg-hover/60"
              >
                <span className="grid w-7 shrink-0 place-items-center text-muted">
                  {icon}
                </span>
                <span className="min-w-0 flex-1">
                  <Select.ItemText>
                    <ChoiceLabel label={label} detail={detail} />
                  </Select.ItemText>
                </span>
                <Select.ItemIndicator>
                  <Check size={15} className="text-accent" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className="flex justify-center py-1 text-muted">
            <ChevronDown size={14} />
          </Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
