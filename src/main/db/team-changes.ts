import { randomUUID } from "node:crypto";
import { z } from "zod";
import { chatLimits } from "#shared/chat/conversation";
import { specialists, specialistIds } from "#shared/office/specialists";
import {
  changeOffice,
  profileLimits,
  officeManager,
  type Office,
} from "#shared/office/team";

const name = z
  .string()
  .trim()
  .min(1)
  .max(profileLimits.agentName)
  .regex(/^[^\r\n]+$/);
const profiles = z
  .array(
    z.union([
      z.strictObject({ name, specialist: z.enum(specialistIds) }),
      z.strictObject({
        name,
        jobTitle: z.string().trim().max(profileLimits.jobTitle),
        instructions: z.string().trim().max(profileLimits.instructions),
      }),
    ]),
  )
  .min(1)
  .max(chatLimits.agentsPerCall);

// Construct the entire change against the latest roster before persisting anything.
// Providers never supply IDs, permissions, model choices or manager privileges.
export function addProfiles(office: Office, actorId: string, input: unknown) {
  const manager = officeManager(office.assignments);
  if (manager.id !== actorId) throw new Error("Manager required");
  const teamId = office.assignments.find(
    ({ agent }) => agent.id === manager.id,
  )!.teamId;
  const additions = profiles.parse(input);
  let next = office;
  for (const profile of additions) {
    next = changeOffice(next, {
      type: "addAgent",
      teamId,
      agent: {
        ...("specialist" in profile && specialists[profile.specialist]),
        ...profile,
        id: randomUUID(),
      },
    });
  }
  return {
    office: next,
    added: next.assignments
      .slice(office.assignments.length)
      .map(({ agent }) => agent),
  };
}
