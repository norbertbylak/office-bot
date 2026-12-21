import type { WithMentions } from "#shared/office/mentions";
import { AgentMention } from "../mentions/MentionText";
import { remarkMentions } from "./remarkMentions";
import { memo } from "react";
import Markdown, { type Components } from "react-markdown";
import { ReplyLink } from "./ReplyLink";
import { remarkReplyReferences } from "./replyReferences";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { CodeBlock } from "./CodeBlock";
import "./markdown.css";

const components: Components = {
  pre: CodeBlock,
  button: ({ value, title }) => (
    <AgentMention mention={{ agentId: String(value), name: title! }} />
  ),
  a: ReplyLink,
  img: ({ alt }) => <span>{alt}</span>,
  table: ({ children }) => (
    <div className="max-w-full overflow-x-auto overscroll-x-contain scrollbar-none">
      <table>{children}</table>
    </div>
  ),
};

interface MarkdownReplyProps extends WithMentions {
  text: string;
  inline?: boolean;
  linkOfficeReferences?: boolean;
}

export const MarkdownReply = memo(function MarkdownReply({
  text,
  mentions,
  inline = false,
  linkOfficeReferences = !inline,
}: MarkdownReplyProps) {
  // Previews inside buttons and summaries must never add interactive children.
  const Container = inline ? "span" : "div";

  return (
    <Container
      className={inline ? undefined : "chat-markdown min-w-0 wrap-anywhere"}
    >
      <Markdown
        remarkPlugins={[
          remarkGfm,
          ...(!inline && mentions?.length
            ? [() => remarkMentions(text, mentions)]
            : []),
          ...(linkOfficeReferences ? [remarkReplyReferences] : []),
        ]}
        allowedElements={
          inline ? ["strong", "em", "del", "code", "img"] : undefined
        }
        unwrapDisallowed={inline}
        rehypePlugins={inline ? [] : [rehypeHighlight]}
        components={components}
      >
        {text}
      </Markdown>
    </Container>
  );
});
