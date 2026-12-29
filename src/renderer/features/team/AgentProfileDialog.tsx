import { ArrowLeft, ArrowRight, PencilLine, X } from "lucide-react";
import { Dialog, RadioGroup, Tabs } from "radix-ui";
import {
  useState,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import {
  nameTaken,
  type Assignment,
  profileLimits,
  type AgentProfile,
} from "#shared/office/team";
import {
  specialistIds,
  specialists,
  specialistProfile,
  type SpecialistId,
} from "#shared/office/specialists";
import { PetPortrait } from "../../shared/avatars/PetPortrait";
import { specialistTone } from "../../shared/avatars/Companion";
import { SpecialistPreview, SpecialistSkills } from "./SpecialistPreview";
import { SpecialistPicker, type ProfileChoice } from "./SpecialistPicker";
import { Button } from "../../ui/Controls";
import { avatarModels } from "#shared/office/avatars";

import { DeleteAgent } from "./DeleteAgent";
import type { DeleteResult } from "../../ui/DeleteButton";

interface ProfileDialogProps {
  assignments: readonly Assignment[];
  agentId?: string | undefined;
  onRemove?: (() => Promise<DeleteResult>) | undefined;
  initial: AgentProfile;
  fixedName?: boolean;
  mode: "add" | "edit";
  trigger: ReactElement;
  access?: ReactNode;
  memory?: ReactNode;
  onSave: (profile: AgentProfile) => Promise<boolean>;
}

function candidate(id: SpecialistId, team: readonly Assignment[]) {
  const profile = specialistProfile(id);
  const base = profile.name;
  for (let i = 2; nameTaken(team, profile.name); i++) {
    profile.name = `${base} ${i}`;
  }

  return profile;
}

function ProfileForm({
  assignments,
  agentId,
  initial,
  fixedName,
  mode,
  onRemove,
  onSave,
}: Pick<
  ProfileDialogProps,
  | "assignments"
  | "agentId"
  | "fixedName"
  | "initial"
  | "mode"
  | "onSave"
  | "onRemove"
>) {
  const { t } = useTranslation();
  const adding = mode === "add";
  const first = specialistIds[0]!;
  const [choice, setChoice] = useState<ProfileChoice>(
    adding ? first : "custom",
  );
  const [customizing, setCustomizing] = useState(false);
  const [drafts, setDrafts] = useState<
    Partial<Record<ProfileChoice, AgentProfile>>
  >(() => ({
    custom: initial,
    ...(adding && { [first]: candidate(first, assignments) }),
  }));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const profile = drafts[choice]!;
  const { name, jobTitle = "", instructions = "", avatarIndex } = profile;
  const duplicate = nameTaken(assignments, name, agentId);
  const preview = choice !== "custom" && !customizing;
  const tone = profile.specialist ? specialistTone[profile.specialist] : "";
  const addLabel =
    choice === "custom"
      ? t("station.addAgent")
      : t("hire.hire", { name: name.trim() || specialists[choice].name });
  const limit = Math.max(
    profileLimits.instructions,
    initial.instructions?.length ?? 0,
  );

  function selectProfile(next: ProfileChoice) {
    setFailed(false);
    setCustomizing(false);
    if (next !== "custom" && !drafts[next]) {
      setDrafts({ ...drafts, [next]: candidate(next, assignments) });
    }
    setChoice(next);
  }

  function update(fields: Partial<AgentProfile>) {
    setFailed(false);
    setDrafts({ ...drafts, [choice]: { ...profile, ...fields } });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || duplicate || saving) {
      return;
    }
    setSaving(true);
    const saved = await onSave({
      name: name.trim(),
      avatarIndex,
      jobTitle: jobTitle.trim(),
      ...(profile.specialist && { specialist: profile.specialist }),
      ...(instructions !== (initial.instructions ?? "") && {
        instructions: instructions.trim(),
      }),
    });
    setFailed(!saved);
    setSaving(false);
  }

  return (
    <div className="flex min-h-0 flex-1">
      {adding && <SpecialistPicker choice={choice} onSelect={selectProfile} />}
      <form
        onSubmit={(event) => void submit(event)}
        className={`${tone} flex min-w-0 flex-1 flex-col`}
      >
        {preview ? (
          <SpecialistPreview key={choice} id={choice} profile={profile} />
        ) : (
          <div
            key={choice}
            className={`flex min-h-0 flex-1 flex-col overflow-y-auto px-7 [scrollbar-width:thin] ${adding ? "gap-5 py-6" : "gap-4 py-5"}`}
          >
            {adding && (
              <h2 className="pr-10 text-xl font-semibold tracking-tight">
                {choice === "custom" ? t("hire.custom") : t("hire.customize")}
              </h2>
            )}
            <RadioGroup.Root
              value={String(avatarIndex % avatarModels.length)}
              onValueChange={(value) => update({ avatarIndex: Number(value) })}
              aria-label={t("station.animal")}
              className="flex gap-2"
            >
              {avatarModels.map((model, i) => (
                <RadioGroup.Item
                  key={model}
                  value={String(i)}
                  aria-label={t(`station.${model}`)}
                  title={t(`station.${model}`)}
                  className="grid size-14 place-items-center rounded-2xl border border-transparent bg-raised transition-colors hover:bg-hover data-[state=checked]:border-tint data-[state=checked]:bg-tint/10"
                >
                  <PetPortrait index={i} className="size-11 object-contain" />
                </RadioGroup.Item>
              ))}
            </RadioGroup.Root>
            <div className="grid grid-cols-2 gap-4">
              <label className="text-xs font-medium text-muted">
                {t("station.agentName")}
                <input
                  value={name}
                  aria-invalid={duplicate}
                  aria-describedby={duplicate ? "name-conflict" : undefined}
                  readOnly={fixedName}
                  onChange={(event) => update({ name: event.target.value })}
                  maxLength={profileLimits.agentName}
                  required
                  className="mt-2 block h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm text-ink read-only:bg-transparent read-only:text-muted"
                />
              </label>
              <label className="text-xs font-medium text-muted">
                {t("station.jobTitle")}
                <input
                  value={jobTitle}
                  maxLength={profileLimits.jobTitle}
                  placeholder={t("station.jobTitleExample")}
                  onChange={(event) => update({ jobTitle: event.target.value })}
                  className="mt-2 block h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm text-ink placeholder:text-muted"
                />
              </label>
            </div>
            {duplicate && (
              <p id="name-conflict" className="-mt-3 text-xs text-coral">
                {t("station.nameTaken")}
              </p>
            )}
            {fixedName && (
              <p className="-mt-3 text-xs text-muted">
                {t("station.fixedName")}
              </p>
            )}
            {profile.specialist && <SpecialistSkills id={profile.specialist} />}
            <div className="flex flex-1 flex-col gap-2">
              <div className="flex justify-between text-xs text-muted">
                <label htmlFor="agent-instructions" className="font-medium">
                  {t("live.instructions")}
                </label>
                <span className="tabular-nums">
                  {instructions.length} / {limit}
                </span>
              </div>
              <textarea
                id="agent-instructions"
                rows={10}
                maxLength={limit}
                value={instructions}
                placeholder={t("live.instructionsExample")}
                onChange={(event) =>
                  update({ instructions: event.target.value })
                }
                className="min-h-48 w-full flex-auto resize-y rounded-xl border border-line bg-raised p-3.5 text-sm leading-relaxed text-ink placeholder:text-muted"
              />
            </div>
          </div>
        )}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line/60 px-7 py-5">
          {choice !== "custom" && (
            <button
              type="button"
              className="inline-flex shrink-0 items-center gap-2 rounded-xl px-2 py-2.5 text-sm font-medium hover:bg-hover disabled:opacity-40"
              disabled={customizing && (!name.trim() || duplicate)}
              onClick={() => setCustomizing(!customizing)}
            >
              {customizing ? <ArrowLeft size={16} /> : <PencilLine size={16} />}
              {t(customizing ? "hire.preview" : "hire.customize")}
            </button>
          )}
          {preview && duplicate && (
            <p role="alert" className="text-xs text-coral">
              {t("station.nameTaken")}
            </p>
          )}
          {failed && (
            <p role="alert" className="mr-auto text-xs text-coral">
              {t("hire.failed")}
            </p>
          )}
          {onRemove && !fixedName && mode === "edit" && (
            <div className="mr-auto">
              <DeleteAgent name={initial.name} onConfirm={onRemove} />
            </div>
          )}
          {choice === "custom" && (
            <Dialog.Close asChild>
              <Button tone="ghost" className="ml-auto">
                {t("station.cancel")}
              </Button>
            </Dialog.Close>
          )}
          <button
            type="submit"
            className="inline-flex min-w-0 items-center justify-center gap-3 rounded-xl bg-tint px-6 py-3 text-sm font-semibold text-stage transition hover:brightness-110 active:scale-[.98] disabled:opacity-40"
            disabled={!name.trim() || duplicate || saving}
          >
            <span className="truncate">
              {adding ? addLabel : t("station.save")}
            </span>
            {adding && <ArrowRight size={17} className="shrink-0" />}
          </button>
        </div>
      </form>
    </div>
  );
}

const settingsTab =
  "flex-1 rounded-md px-3 py-1.5 text-sm font-medium text-muted hover:text-ink data-[state=active]:bg-hover data-[state=active]:text-ink";

export function AgentProfileDialog({
  assignments,
  agentId,
  initial,
  fixedName = false,
  mode,
  onRemove,
  onSave,
  trigger,
  memory,
  access,
}: ProfileDialogProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  const form = (
    <ProfileForm
      assignments={assignments}
      agentId={agentId}
      fixedName={fixedName}
      initial={initial}
      onRemove={onRemove}
      mode={mode}
      onSave={async (profile) => {
        const saved = await onSave(profile);
        if (saved) {
          setOpen(false);
        }

        return saved;
      }}
    />
  );

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm" />
        <Dialog.Content
          aria-describedby={undefined}
          className={`fixed top-1/2 left-1/2 z-50 flex max-h-[94vh] -translate-1/2 flex-col overflow-hidden rounded-3xl border border-line bg-panel text-ink shadow-2xl ${mode === "add" ? "h-[min(748px,94vh)] w-[min(1024px,96vw)]" : "w-[min(700px,94vw)]"}`}
        >
          <Dialog.Title
            className={
              mode === "add"
                ? "sr-only"
                : "px-7 pt-6 pr-16 text-lg font-semibold"
            }
          >
            {t(mode === "edit" ? "station.agentSettings" : "station.addAgent")}
          </Dialog.Title>
          {memory ? (
            <Tabs.Root defaultValue="profile" className="flex min-h-0 flex-col">
              <Tabs.List
                aria-label={t("station.agentSettings")}
                className="mx-6 mt-5 flex shrink-0 gap-1 rounded-lg bg-raised p-1"
              >
                <Tabs.Trigger value="profile" className={settingsTab}>
                  {t("station.profile")}
                </Tabs.Trigger>
                <Tabs.Trigger value="memory" className={settingsTab}>
                  {t("live.memory")}
                </Tabs.Trigger>
                {access && (
                  <Tabs.Trigger value="access" className={settingsTab}>
                    {t("access.tab")}
                  </Tabs.Trigger>
                )}
              </Tabs.List>
              <Tabs.Content value="access" className="overflow-y-auto p-6">
                {access}
              </Tabs.Content>
              <Tabs.Content
                value="profile"
                forceMount
                className="flex h-[620px] min-h-0 flex-col data-[state=inactive]:hidden"
              >
                {form}
              </Tabs.Content>
              <Tabs.Content
                value="memory"
                className="overflow-y-auto p-6 text-sm"
              >
                {memory}
                <div className="flex justify-end">
                  <Dialog.Close asChild>
                    <Button>{t("live.close")}</Button>
                  </Dialog.Close>
                </div>
              </Tabs.Content>
            </Tabs.Root>
          ) : (
            form
          )}
          <Dialog.Close
            aria-label={t("live.close")}
            className="absolute top-4 right-4 z-10 grid size-8 place-items-center rounded-full bg-shadow/35 text-ink/80 hover:bg-hover hover:text-ink"
          >
            <X size={17} />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
