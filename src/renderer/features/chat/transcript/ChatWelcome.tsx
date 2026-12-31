import { useTranslation } from "react-i18next";
import { ArrowUpRight } from "lucide-react";
import type { Agent } from "#shared/office/team";
import {
  specialistIds,
  specialistProfile,
  specialists,
} from "#shared/office/specialists";
import { Companion, specialistTone } from "../../../shared/avatars/Companion";
import { ConversationMark } from "./ConversationMark";

interface WelcomeProps {
  agent: Agent;
  avatarIndex: number;
  suggestHires: boolean;
  onSuggest: (text: string) => void;
}

export function ChatWelcome({
  agent,
  avatarIndex,
  suggestHires,
  onSuggest,
}: WelcomeProps) {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-1 overflow-y-auto p-4 text-center">
      {agent.specialist || suggestHires ? (
        <Companion
          avatarIndex={avatarIndex}
          className={`mb-1 size-20 ${agent.specialist ? specialistTone[agent.specialist] : ""}`}
        />
      ) : (
        <ConversationMark />
      )}
      <h2 className="font-medium">
        {t("station.chatWith", { name: agent.name })}
      </h2>
      {suggestHires && (
        <div className="mt-4 w-full max-w-80 space-y-2 text-left">
          <p className="mb-2 text-center text-xs text-muted">
            {t("hire.discover")}
          </p>
          {specialistIds.slice(0, 3).map((id) => (
            <button
              type="button"
              key={id}
              className={`${specialistTone[id]} flex w-full items-center gap-3 rounded-2xl border border-line/60 bg-raised/60 px-3 py-2.5 text-left text-[13px] transition-colors hover:border-tint/40 hover:bg-tint/10`}
              onClick={() =>
                onSuggest(t("hire.ask", { role: specialists[id].jobTitle }))
              }
            >
              <Companion
                avatarIndex={specialistProfile(id).avatarIndex}
                className="size-9 shrink-0"
              />
              <span className="flex-1">
                {t(`specialists.${id}.hint`)}
                <span className="mt-0.5 block text-xs text-muted">
                  {specialists[id].jobTitle}
                </span>
              </span>
              <ArrowUpRight size={15} className="shrink-0 text-muted" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
