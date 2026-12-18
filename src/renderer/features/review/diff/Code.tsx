import { memo, type ReactNode } from "react";
import { common, createLowlight } from "lowlight";
import { diffWordsWithSpace } from "diff";

const highlighter = createLowlight(common);
const aliases: Record<string, string> = {
  tsx: "typescript",
  jsx: "javascript",
  vue: "xml",
  svelte: "xml",
  sh: "bash",
  mjs: "javascript",
  cjs: "javascript",
  scss: "css",
  mdx: "markdown",
};

interface CodeProps {
  path: string;
  text: string;
  other?: string | undefined;
}

function tokens(path: string, text: string) {
  const ext = path.split(".").at(-1)?.toLowerCase() ?? "";
  const language = aliases[ext] ?? ext;
  if (!highlighter.registered(language)) {
    return [{ text, style: "" }];
  }
  const spans: { text: string; style: string }[] = [];
  type Node = ReturnType<typeof highlighter.highlight>["children"][number];
  function visit(node: Node, style: string) {
    if (node.type === "text") {
      spans.push({ text: node.value, style });
    } else if (node.type === "element") {
      const names = node.properties.className;
      const next = Array.isArray(names) ? names.join(" ") : style;
      for (const child of node.children) {
        visit(child, next);
      }
    }
  }
  for (const child of highlighter.highlight(language, text).children) {
    visit(child, "");
  }

  return spans;
}

function changedWords(text: string, other: string | undefined) {
  if (!other || text.length + other.length > 700) {
    return [];
  }
  const changes = diffWordsWithSpace(other, text, { maxEditLength: 80 }) ?? [];
  const ranges = [];
  let offset = 0;
  for (const change of changes) {
    if (change.removed) {
      continue;
    }
    const end = offset + change.value.length;
    if (change.added && change.value.length < text.length) {
      ranges.push({ start: offset, end });
    }
    offset = end;
  }

  return ranges;
}

export const Code = memo(function Code({ path, text, other }: CodeProps) {
  if (text.length > 800 || !text) {
    return <>{text}</>;
  }
  const ranges = changedWords(text, other);
  const fragments: ReactNode[] = [];
  let start = 0;
  for (const span of tokens(path, text)) {
    const end = start + span.text.length;
    while (start < end) {
      const range = ranges.find((item) => item.end > start);
      const marked = range && range.start <= start;
      const boundary = marked ? range.end : (range?.start ?? end);
      const stop = Math.min(end, boundary);
      fragments.push(
        <span key={start} className={span.style + (marked ? " word-edit" : "")}>
          {text.slice(start, stop)}
        </span>,
      );
      start = stop;
    }
  }

  return <>{fragments}</>;
});
