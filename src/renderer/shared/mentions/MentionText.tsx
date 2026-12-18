import { UserRound } from "lucide-react";
import { officeOwnerId } from "#shared/office/team";
import { createContext, useContext } from "react";
import { Tooltip } from "radix-ui";
import { useTranslation } from "react-i18next";
import {
  currentMentions,
  resolveMention,
  endOf,
  type Mention,
  type WithMentions,
} from "#shared/office/mentions";
import type { Office } from "#shared/office/team";
import { PetPortrait } from "../avatars/PetPortrait";

export const MentionOffice = createContext<Office>({
  teams: [],
  assignments: [],
});

export function useMentionText(text: string, mentions?: Mention[]) {
  return currentMentions(text, mentions, useContext(MentionOffice));
}

export function AgentMention({
  mention,
}: {
  mention: Pick<Mention, "agentId" | "name">;
}) {
  const { t } = useTranslation();
  const office = useContext(MentionOffice);
  const { member, name } = resolveMention(office, mention);
  const mine = mention.agentId === officeOwnerId;
  const role = member ? member.agent.jobTitle : t("jobs.agentUnavailable");
  const detail = mine ? t("jobs.officeOwner") : role;

  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        type="button"
        className="relative z-10 rounded font-bold hover:bg-ink/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        @{name}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          sideOffset={7}
          collisionPadding={10}
          className="z-50 flex max-w-64 items-center gap-2 rounded-xl border border-line bg-panel p-2.5 text-sm text-ink shadow-lg"
        >
          {mine && <UserRound size={20} />}
          {member && (
            <PetPortrait
              index={member.avatarIndex}
              className="size-8 shrink-0 object-contain"
            />
          )}
          <span className="min-w-0 wrap-anywhere">
            <span className="block font-medium">{name}</span>
            {detail && (
              <span className="block text-xs text-muted">{detail}</span>
            )}
          </span>
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

interface MentionTextProps extends WithMentions {
  text: string;
}

export function MentionText({ text, mentions }: MentionTextProps) {
  if (!mentions?.length) {
    return text;
  }
  const parts = [];
  let cursor = 0;
  for (const mention of mentions) {
    parts.push(
      text.slice(cursor, mention.start),
      <AgentMention key={mention.start} mention={mention} />,
    );
    cursor = endOf(mention);
  }

  return (
    <>
      {parts}
      {text.slice(cursor)}
    </>
  );
}
