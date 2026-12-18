import { findAndReplace } from "mdast-util-find-and-replace";
import type { Link, Root } from "mdast";
import { CONTINUE, SKIP, visit } from "unist-util-visit";

// Recognize standalone office references in prose. Markdown links handle paths
// containing spaces and punctuation. Leave code blocks and existing links intact.
const reference =
  /(?<![\p{L}\p{N}_./-])(?:TASK-[1-9]\d*|Shared\/[\p{L}\p{M}\p{N}_./%-]*[\p{L}\p{M}\p{N}_%-])(?=$|[\s)\]}"'»]|[.,;:!?](?=\s|$))/gu;

function officeLink(value: string): Link {
  return { type: "link", url: value, children: [{ type: "text", value }] };
}

export function remarkReplyReferences() {
  return (tree: Root) => {
    // Agents often put the entire report path in backticks.
    visit(tree, (node, index, parent) => {
      if (node.type === "link" || node.type === "linkReference") return SKIP;
      if (
        node.type === "inlineCode" &&
        parent &&
        index !== undefined &&
        /^Shared\/[\p{L}\p{M}\p{N}_./% -]+$/u.test(node.value)
      ) {
        parent.children[index] = officeLink(node.value);
      }
      return CONTINUE;
    });
    findAndReplace(tree, [reference, officeLink], {
      ignore: ["link", "linkReference"],
    });
  };
}
