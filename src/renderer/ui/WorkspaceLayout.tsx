import type { ReactNode } from "react";
import { SplitView } from "./SplitView";

interface WorkspaceLayoutProps {
  navigation: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  resizeLabel: string;
}

export function WorkspaceLayout({
  navigation,
  children,
  actions,
  resizeLabel,
}: WorkspaceLayoutProps) {
  return (
    <main className="flex h-dvh gap-1 overflow-hidden bg-rail pl-1">
      {navigation}
      <div className="min-w-0 flex-1 overflow-hidden rounded-l-workspace bg-panel">
        <SplitView
          label={resizeLabel}
          left={
            <div className="relative h-full overflow-hidden rounded-r-workspace bg-stage">
              {children}
            </div>
          }
          right={actions}
        />
      </div>
    </main>
  );
}
