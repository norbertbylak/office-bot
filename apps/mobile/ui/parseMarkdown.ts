import type { RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";

const options = { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] };

export function parseMarkdown(text: string): RootContent[] {
  try {
    return fromMarkdown(text, options).children;
  } catch {
    // A deeply nested or incomplete response must still be readable.
    return [{ type: "text" as const, value: text }];
  }
}

export function webLink(url: string) {
  if (
    !/^https?:\/\/[^/?#@\s\\]+(?:[/?#]|$)/i.test(url) ||
    /[\s\\\p{Cc}\p{Cf}]/u.test(url)
  ) {
    return;
  }
  try {
    const link = new URL(url);
    return link.hostname && !link.username && !link.password
      ? link.href
      : undefined;
  } catch {
    return;
  }
}
