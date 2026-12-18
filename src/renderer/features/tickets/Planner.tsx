import { DropdownMenu } from "radix-ui";
import { useTranslation } from "react-i18next";
import { ChevronDown, Sparkles } from "lucide-react";
import type { Assignment } from "#shared/office/team";
import { Button } from "../../ui/Controls";
import { agentChoices, ChoiceLabel } from "../../shared/work/WorkSelect";

interface PlannerProps {
  assignments: readonly Assignment[];
  onPlan: (agentId: string) => void;
}

export function Planner({ assignments, onPlan }: PlannerProps) {
  const { t } = useTranslation();

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button>
          <Sparkles />
          {t("jobs.plan")}
          <ChevronDown />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          sideOffset={8}
          collisionPadding={10}
          align="start"
          className="z-40 max-h-80 w-60 overflow-y-auto rounded-2xl border border-line bg-panel p-1.5 shadow-xl scrollbar-none"
        >
          {agentChoices(assignments).map(({ label, detail, icon, value }) => (
            <DropdownMenu.Item
              key={value}
              className="flex cursor-pointer items-center gap-2 rounded-xl px-2 py-2 text-sm outline-none data-highlighted:bg-hover"
              onSelect={() => onPlan(value)}
            >
              {icon}
              <ChoiceLabel label={label} detail={detail} />
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
