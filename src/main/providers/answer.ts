import { officeTools } from "../tools/registry";
import { workflow } from "../tools/catalog/interactive";
import { z } from "zod";

import { ProviderFailure, type AgentAnswer } from "./contract";

// Both CLIs and the local decoder use this wire format. Domain validators
// still own roster membership, command limits and legal state transitions.
const ticket = z.strictObject({
  title: z.string(),
  description: z.string(),
  agentId: z.string().nullable(),
  backlog: z.boolean(),
  after: z.array(z.string()),
});

const question = z.strictObject({
  text: z.string(),
  suggestions: z.array(z.string()),
  humanOnly: z.boolean(),
});

const reply = z.string();
const tickets = z.array(ticket);
const chat = {
  workflow: workflow.nullable(),
  reply,
  memories: z.array(
    z.strictObject({
      scope: z.enum(["agent", "project"]),
      text: z.string(),
    }),
  ),
  tickets,
  approvalTitle: z.string().nullable(),
};
const step = { reply, outcome: z.enum(["done", "blocked"]) };
const revision = { ...step, question: question.nullable() };
const replyOnly = format(z.strictObject({ reply }));

export const answerFormats = {
  repair: format(
    z.strictObject({ reply, dependencies: z.array(z.array(z.string())) }),
  ),
  chat: format(z.strictObject({ ...chat, tool: officeTools.chat })),
  manager: format(
    z.strictObject({
      ...chat,
      tool: officeTools.manager,
    }),
  ),
  delegated: format(
    z.strictObject({
      reply,
      tool: officeTools.delegated,
    }),
  ),
  peer: replyOnly,
  reply: replyOnly,
  consultation: format(
    z.strictObject({
      reply,
      consultation: z.enum(["answer", "escalate"]),
    }),
  ),
  report: format(z.strictObject({ reply, tickets })),
  ticket: format(
    z.strictObject({
      ...revision,
      question: question
        .extend({
          requestType: z
            .enum(["question", "materials", "decision"])
            .describe(
              "question routes missing requirements to the ticket creator with planning history. Use materials for owner-supplied inputs, decision for authorization.",
            ),
        })
        .nullable(),
      tool: officeTools.ticket,
      handoffTo: z.string().nullable(),
      askAgentId: z.string().nullable(),
      outcome: z.enum(["handoff", "review", "done", "blocked"]),
      tickets,
    }),
  ),
  revision: format(z.strictObject(revision)),
  workflow: format(
    z.strictObject({ ...step, tickets, tool: officeTools.workflow }),
  ),
  approval: format(z.strictObject(step)),
};

function format(answer: z.ZodType<AgentAnswer>) {
  const schema = z.toJSONSchema(answer, {
    target: "draft-7",
    // Claude's structured output subset does not support numeric bounds.
    override({ jsonSchema }) {
      if (jsonSchema.type === "integer") {
        delete jsonSchema.minimum;
        delete jsonSchema.maximum;
      }
    },
  });
  delete schema.$schema;
  return {
    schema,
    parse: (value: unknown) => {
      const parsed = answer.safeParse(value);
      if (!parsed.success) throw new ProviderFailure("invalidResponse");
      const result = parsed.data;
      // A structured call may carry no prose. Final text answers still need content.
      if (!result.reply.trim() && !result.tool)
        throw new ProviderFailure("invalidResponse");
      return result;
    },
  };
}
