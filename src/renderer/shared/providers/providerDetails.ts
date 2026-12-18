import type { Provider } from "#shared/chat/providers";

export const providerDetails = {
  codex: {
    name: "ChatGPT",
    cli: "Codex",
    signIn: "Codex · ChatGPT",
    login: "codex login",
  },
  claude: {
    name: "Claude",
    cli: "Claude Code",
    signIn: "Claude Code",
    login: "claude auth login",
  },
} satisfies Record<
  Provider,
  {
    name: string;
    cli: string;
    signIn: string;
    login: string;
  }
>;
