import type { Office } from "./team";

// Offsets use the same UTF-16 indices as textarea.selectionStart.
export interface Mention {
  start: number;
  agentId: string;
  name: string;
}

export interface WithMentions {
  mentions?: Mention[] | undefined;
}

export function endOf(mention: Mention) {
  return mention.start + 1 + mention.name.length;
}

export function trimmedMentions(text: string, mentions?: Mention[]) {
  const offset = text.length - text.trimStart().length;
  return mentions?.map((item) => ({ ...item, start: item.start - offset }));
}

// Keep only ranges outside the replacement. The caret disambiguates edits
// between two identical names, where a text diff alone could swap identities.
export function editMentions(
  before: string,
  after: string,
  caret: number,
  mentions: Mention[] = [],
) {
  const delta = after.length - before.length;
  let start = 0;
  while (
    start < Math.min(caret, caret - delta) &&
    before[start] === after[start]
  )
    start++;
  const end = caret - delta;
  return mentions.flatMap((item) => {
    if (endOf(item) <= start) return [item];
    if (
      item.start >= end &&
      after.startsWith("@" + item.name, item.start + delta)
    )
      return [{ ...item, start: item.start + delta }];
    return [];
  });
}

export function resolveMention(
  office: Office,
  item: Pick<Mention, "agentId" | "name">,
) {
  const member = office.assignments.find(
    ({ agent }) => agent.id === item.agentId,
  );
  const removed = office.removedNames;
  const fallback =
    removed && Object.hasOwn(removed, item.agentId)
      ? removed[item.agentId]
      : undefined;
  return { member, name: member?.agent.name ?? fallback ?? item.name };
}

export function currentMentions(
  text: string,
  mentions: Mention[] | undefined,
  office: Office,
) {
  if (!mentions?.length) return { text, mentions };
  let cursor = 0;
  let result = "";
  const updated: Mention[] = [];
  for (const item of mentions) {
    if (item.start < cursor || !text.startsWith("@" + item.name, item.start))
      continue;
    const { name } = resolveMention(office, item);
    result += text.slice(cursor, item.start);
    updated.push({ ...item, name, start: result.length });
    result += "@" + name;
    cursor = endOf(item);
  }
  return { text: result + text.slice(cursor), mentions: updated };
}
