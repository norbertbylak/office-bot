import { z } from "zod";
import { endOf, trimmedMentions } from "#shared/office/mentions";
import { profileLimits } from "#shared/office/team";

const ranges = z.array(
  z.object({
    start: z.int().nonnegative(),
    agentId: z.string().min(1).max(200),
    name: z.string().min(1).max(profileLimits.agentName),
  }),
);

export function validateMentions(text: string, input: unknown) {
  if (input === undefined) return;
  if (!Array.isArray(input) || input.length > text.length / 2)
    throw new Error("Invalid mentions");
  const items = ranges.parse(input);
  let cursor = 0;
  for (const item of items) {
    if (item.start < cursor || !text.startsWith("@" + item.name, item.start))
      throw new Error("Invalid mention position");
    cursor = endOf(item);
  }
  return items.length ? items : undefined;
}

export function trimWithMentions(text: string, input: unknown) {
  const mentions = trimmedMentions(text, validateMentions(text, input));
  return mentions ? { mentions } : {};
}
