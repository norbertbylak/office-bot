import type { Provider } from "#shared/chat/providers";
import claude from "./marks/claude.svg";
import openai from "./marks/openai.svg";

const marks = {
  codex: { icon: openai, color: "bg-ink" },
  claude: { icon: claude, color: "bg-claude" },
};

interface ProviderMarkProps {
  provider: Provider;
  className?: string;
}

export function ProviderMark({
  provider,
  className = "size-4",
}: ProviderMarkProps) {
  const { icon, color } = marks[provider];

  return (
    <span
      aria-hidden
      className={`${className} ${color} shrink-0 mask-contain mask-center mask-no-repeat`}
      style={{ maskImage: `url("${icon}")` }}
    />
  );
}
