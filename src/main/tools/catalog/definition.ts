import { z } from "zod";

// Both CLI adapters receive the description and arguments from this schema.
// The same schema rejects stray fields before dispatch.
export function tool<const Name extends string, Fields extends z.ZodRawShape>(
  name: Name,
  description: string,
  fields: Fields,
) {
  return z
    .strictObject({ name: z.literal(name), ...fields })
    .describe(description);
}

export const text = z.string();
export const id = z.int();
export const optionalText = text.nullable();
export const page = { query: text, offset: id };
