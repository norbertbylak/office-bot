import { Tabs } from "radix-ui";
import { Hint } from "./Hint";
import type { ComponentProps } from "react";

export const TabsRoot = Tabs.Root;

export const TabsList = Tabs.List;

interface TabButtonProps {
  children: React.ReactNode;
  label: string;
  value: string;
}

export function TabButton({ children, label, value }: TabButtonProps) {
  return (
    <Hint label={label}>
      <Tabs.Trigger
        value={value}
        aria-label={label}
        className="relative grid size-8 place-items-center rounded-lg text-muted hover:text-ink aria-selected:bg-hover aria-selected:text-ink [&_svg]:size-[17px]"
      >
        {children}
      </Tabs.Trigger>
    </Hint>
  );
}

export function TabPanel({
  children,
  value,
}: ComponentProps<typeof Tabs.Content>) {
  return (
    <Tabs.Content
      forceMount
      value={value}
      className="min-h-0 flex-1 outline-none focus-visible:outline-offset-[-3px] data-[state=inactive]:hidden"
    >
      {children}
    </Tabs.Content>
  );
}
