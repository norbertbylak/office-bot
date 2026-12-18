import { Popover } from "radix-ui";
import type { ReactElement, ReactNode } from "react";

interface RailPopoverProps {
  title: string;
  trigger: ReactElement;
  children: ReactNode;
}

export function RailPopover({ title, trigger, children }: RailPopoverProps) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="right"
          align="end"
          sideOffset={10}
          collisionPadding={12}
          aria-label={title}
          className="z-40 w-64 rounded-xl border border-line bg-panel p-4 text-sm shadow-xl"
        >
          <h2 className="mb-3 font-semibold">{title}</h2>
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
