import { ArrowUpRight, ChevronDown } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { providerIds } from "#shared/chat/providers";
import {
  recommendations,
  type Recommendation,
} from "#shared/office/specialists";
import { providerDetails } from "../../shared/providers/providerDetails";

const guides = {
  codex: {
    mcp: "https://developers.openai.com/codex/mcp/",
    skill: "https://developers.openai.com/codex/skills/",
  },
  claude: {
    mcp: "https://code.claude.com/docs/en/mcp",
    skill: "https://code.claude.com/docs/en/skills",
  },
};

export function ToolGuide({ tool }: { tool: Recommendation }) {
  const { t } = useTranslation();
  const { name: defaultValue, kind } = recommendations[tool];
  const name = t(`toolNames.${tool}`, { defaultValue });
  const [failedUrl, setFailedUrl] = useState("");

  function openGuide(url: string) {
    setFailedUrl("");
    void window.officeBot.openWebLink(url).catch(() => setFailedUrl(url));
  }

  return (
    <Popover.Root>
      <Popover.Trigger
        type="button"
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-raised/60 px-2.5 py-1.5 text-[13px] transition-colors hover:bg-hover data-[state=open]:bg-hover"
      >
        {name}
        <ChevronDown size={13} className="text-muted" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={name}
          sideOffset={8}
          collisionPadding={14}
          className="z-[60] w-80 space-y-3 rounded-2xl border border-line bg-raised p-4 text-[13px] leading-relaxed text-ink shadow-2xl"
        >
          <p className="font-semibold">{name}</p>
          <p>{t(`toolGuide.${tool}`)}</p>
          <p className="text-muted">{t(`toolGuide.${kind}`)}</p>
          <div className="flex gap-4">
            {providerIds.map((id) => (
              <button
                key={id}
                type="button"
                className="inline-flex items-center gap-1 text-accent hover:underline"
                onClick={() => openGuide(guides[id][kind])}
              >
                {providerDetails[id].cli}
                <ArrowUpRight size={14} />
              </button>
            ))}
          </div>
          {failedUrl && (
            <p role="alert" className="select-all break-all text-muted">
              {failedUrl}
            </p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
