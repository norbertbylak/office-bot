import type { Root, PhrasingContent } from "mdast";
import { decodeString } from "micromark-util-decode-string";
import { SKIP, visit } from "unist-util-visit";
import { endOf, type Mention } from "#shared/office/mentions";

// Work from source positions, before automatic TASK and file links split prose.
// Never turn an unmarked occurrence of the same name into a profile.
export function remarkMentions(source: string, mentions: Mention[]) {
  return (tree: Root) => {
    let next = 0;
    visit(tree, (node, index, parent) => {
      if (node.type === "link" || node.type === "linkReference") return SKIP;
      if (
        node.type !== "text" ||
        !node.position ||
        !parent ||
        index === undefined
      )
        return;
      const start = node.position.start.offset;
      const end = node.position.end.offset;
      if (start === undefined || end === undefined) return;
      const parts: PhrasingContent[] = [];
      let sourceCursor = start;
      let renderedCursor = 0;
      while (next < mentions.length && mentions[next]!.start < end) {
        const mention = mentions[next++]!;
        if (mention.start < sourceCursor || endOf(mention) > end) continue;

        // Source positions include escapes and entities that the parser already
        // decoded in node.value. Advance each cursor in its own coordinate space.
        const prefix = decodeString(source.slice(sourceCursor, mention.start));
        const label = "@" + mention.name;
        if (
          !source.startsWith(label, mention.start) ||
          !node.value.startsWith(prefix + label, renderedCursor)
        )
          continue;
        if (prefix) parts.push({ type: "text", value: prefix });
        parts.push({
          type: "strong",
          data: {
            hName: "button",
            hProperties: { value: mention.agentId, title: mention.name },
          },
          children: [],
        });
        sourceCursor = endOf(mention);
        renderedCursor += prefix.length + label.length;
      }
      if (!parts.length) return;
      if (renderedCursor < node.value.length)
        parts.push({ type: "text", value: node.value.slice(renderedCursor) });
      parent.children.splice(index, 1, ...parts);
      return index + parts.length;
    });
  };
}
