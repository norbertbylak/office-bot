import { Tooltip } from "radix-ui";
import type { ReactElement } from "react";

interface HintProps {
  label: string;
  children: ReactElement;
  side?: "top" | "right";
}

export function Hint({ label, children, side = "top" }: HintProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={side}
          sideOffset={7}
          collisionPadding={8}
          className="z-50 rounded-md border border-line bg-raised px-2 py-1 text-xs text-ink shadow-lg"
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
