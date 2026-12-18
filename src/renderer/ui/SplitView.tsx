import { useState, type ReactNode } from "react";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";

interface SplitViewProps {
  left: ReactNode;
  right: ReactNode;
  label: string;
}

const chatWidthKey = "office-chat-width-percent";

function readChatWidth() {
  const width = Number(localStorage.getItem(chatWidthKey));

  return width > 0 && width < 100 ? width : null;
}

function saveChatWidth(width: number) {
  try {
    localStorage.setItem(chatWidthKey, String(width));
  } catch (error) {
    console.warn("Could not save chat width", error);
  }
}

export function SplitView({ left, right, label }: SplitViewProps) {
  const [initialChatWidth] = useState(readChatWidth);
  // Let the panel group restore older profiles on their first launch after upgrading.
  const legacyLayout = initialChatWidth === null ? "office-layout-v1" : null;
  const chatWidth = initialChatWidth ?? 34;

  return (
    <PanelGroup
      direction="horizontal"
      autoSaveId={legacyLayout}
      keyboardResizeBy={2}
    >
      <Panel id="office" order={1} defaultSize={100 - chatWidth} minSize={32}>
        {left}
      </Panel>
      <PanelResizeHandle
        aria-label={label}
        hitAreaMargins={{ coarse: 6, fine: 2 }}
        className="group relative z-10 -ml-7 w-7 shrink-0 focus-visible:outline-none"
      >
        <span className="split-grip absolute top-1/2 right-0 h-[120px] w-[29px] -translate-y-1/2 translate-x-px bg-panel" />
        <span className="absolute top-1/2 right-2 h-7 w-[3px] -translate-y-1/2 rounded-full bg-muted/60 group-hover:bg-ink group-focus-visible:bg-accent group-data-[resize-handle-active]:bg-accent" />
      </PanelResizeHandle>
      <Panel
        id="desk"
        order={2}
        defaultSize={chatWidth}
        minSize={30}
        onResize={saveChatWidth}
      >
        {right}
      </Panel>
    </PanelGroup>
  );
}
