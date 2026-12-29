import {
  FolderOpen,
  Image,
  Monitor,
  Paperclip,
  Sparkles,
  UserRound,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { toolsForSkills } from "#shared/office/skills";
import { specialists, type SpecialistId } from "#shared/office/specialists";
import type { AgentProfile } from "#shared/office/team";
import { Companion } from "../../shared/avatars/Companion";
import { Studio } from "./Studio";

const icons = {
  files: Paperclip,
  images: Image,
  project: FolderOpen,
  desktop: Monitor,
};

export function SpecialistSkills({ id }: { id: SpecialistId }) {
  const { t } = useTranslation();
  const { skills } = specialists[id];

  return (
    <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-3 text-sm">
      <dt className="text-muted">{t("hire.skills")}</dt>
      <dd className="flex flex-wrap gap-2">
        {skills.map((skill) => (
          <span
            key={skill}
            className="inline-flex items-center gap-1.5 rounded-lg bg-tint/10 px-2.5 py-1.5 font-medium text-tint"
          >
            <Sparkles size={14} />
            {t(`skillNames.${skill}`)}
          </span>
        ))}
      </dd>
      <dt className="text-muted">{t("hire.tools")}</dt>
      <dd className="flex flex-wrap gap-x-5 gap-y-2">
        {toolsForSkills(skills).map((tool) => {
          const Icon = icons[tool];

          return (
            <span key={tool} className="inline-flex items-center gap-1.5">
              <Icon size={15} className="text-muted" />
              {t(`skillTools.${tool}`)}
            </span>
          );
        })}
      </dd>
    </dl>
  );
}

interface SpecialistPreviewProps {
  id: SpecialistId;
  profile: AgentProfile;
}

export function SpecialistPreview({ id, profile }: SpecialistPreviewProps) {
  const { t } = useTranslation();
  const { name, jobTitle, avatarIndex } = profile;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto motion-safe:animate-space-in [scrollbar-width:thin]">
      <div className="studio-sky relative flex min-h-68 items-center overflow-hidden border-b border-tint/15 px-8 py-8">
        <div className="w-[50%]">
          <p className="text-sm font-semibold text-tint [overflow-wrap:anywhere]">
            {jobTitle}
          </p>
          <h2 className="mt-1 mb-4 text-5xl font-semibold tracking-tight [overflow-wrap:anywhere]">
            {name.trim() || specialists[id].name}
          </h2>
          <p className="text-[15px] leading-relaxed text-ink/85">
            {t(`specialists.${id}.intro`)}
          </p>
        </div>
        <Studio specialist={id} avatarIndex={avatarIndex} />
      </div>
      <div className="px-8">
        <div className="border-b border-line/70 py-7">
          <SpecialistSkills id={id} />
        </div>
        <section className="pt-7 pb-5">
          <h3 className="mb-4 text-[15px] font-semibold">{t("hire.sample")}</h3>
          <div className="flex items-start gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-muted">
              <UserRound size={16} />
            </span>
            <p className="max-w-[88%] pt-1 text-[15px] leading-relaxed text-ink/80">
              {t(`specialists.${id}.task`)}
            </p>
          </div>
          <div className="mt-5 flex items-start gap-3">
            <Companion avatarIndex={avatarIndex} className="size-8 shrink-0" />
            <p className="rounded-2xl rounded-tl-sm bg-tint/[.075] px-4 py-3 text-[15px] leading-relaxed">
              {t(`specialists.${id}.example`)}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
