import { X } from "lucide-react";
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
import { specialists } from "#shared/office/specialists";
import { SpecialistPicker, type ProfileChoice } from "./SpecialistPicker";
import { Button } from "../../ui/Controls";
import { avatarModels } from "#shared/office/avatars";
import { PetPortrait } from "../../shared/avatars/PetPortrait";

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
  const [choice, setChoice] = useState<ProfileChoice>("custom");
  const [drafts, setDrafts] = useState<
    Partial<Record<ProfileChoice, AgentProfile>>
  >({
    custom: initial,
  });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const profile = drafts[choice]!;
  const { name, jobTitle = "", instructions = "", avatarIndex } = profile;
  const duplicate = nameTaken(assignments, name, agentId);
  const addLabel = choice === "custom" ? t("station.addAgent") : t("hire.hire");
  const limit = Math.max(
    profileLimits.instructions,
    initial.instructions?.length ?? 0,
  );

  function selectProfile(next: ProfileChoice) {
    setFailed(false);
    if (next !== "custom" && !drafts[next]) {
      const template = specialists[next];
      let candidate = template.name;
      for (let i = 2; nameTaken(assignments, candidate); i++) {
        candidate = `${template.name} ${i}`;
      }
      setDrafts({
        ...drafts,
        [next]: {
          ...template,
          specialist: next,
          name: candidate,
          avatarIndex: initial.avatarIndex,
        },
      });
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
    <div className={mode === "add" ? "flex min-h-0 flex-1" : ""}>
      {mode === "add" && (
        <SpecialistPicker choice={choice} onSelect={selectProfile} />
      )}
      <form
        onSubmit={(event) => void submit(event)}
        className="flex min-w-0 flex-1 flex-col"
      >
        <div
          key={choice}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5 [scrollbar-width:thin]"
        >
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
            <p className="-mt-3 text-xs text-muted">{t("station.fixedName")}</p>
          )}
          <RadioGroup.Root
            value={String(avatarIndex % avatarModels.length)}
            onValueChange={(value) => update({ avatarIndex: Number(value) })}
            aria-label={t("station.animal")}
            className="grid grid-cols-5 gap-2"
          >
            {avatarModels.map((model, i) => (
              <RadioGroup.Item
                key={model}
                value={String(i)}
                className="flex flex-col items-center gap-1 rounded-xl border border-transparent bg-raised py-2 text-[11px] text-muted hover:bg-hover data-[state=checked]:border-accent/70 data-[state=checked]:bg-accent/10 data-[state=checked]:text-accent"
              >
                <PetPortrait index={i} className="size-10 object-contain" />
                {t(`station.${model}`)}
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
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
              onChange={(event) => update({ instructions: event.target.value })}
              className="min-h-48 w-full flex-auto resize-y rounded-xl border border-line bg-raised p-3.5 text-sm leading-relaxed text-ink placeholder:text-muted"
            />
          </div>
          {choice !== "custom" && (
            <div className="space-y-2 border-l-2 border-accent/60 pl-3 text-[13px] leading-relaxed">
              <p>
                <span className="mr-2 font-medium text-accent">
                  {t("hire.firstTask")}{" "}
                </span>
                {t(`specialists.${choice}.task`)}
              </p>
              <p className="text-muted">
                <span className="mr-2 font-medium text-ink">
                  {t("hire.example")}{" "}
                </span>
                {t(`specialists.${choice}.example`)}
              </p>
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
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
          <Dialog.Close asChild>
            <Button>{t("station.cancel")}</Button>
          </Dialog.Close>
          <Button
            type="submit"
            tone="primary"
            disabled={!name.trim() || duplicate || saving}
          >
            {mode === "edit" ? t("station.save") : addLabel}
          </Button>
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
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          className={`fixed top-1/2 left-1/2 z-50 flex max-h-[94vh] -translate-1/2 flex-col rounded-2xl border border-line bg-panel text-ink shadow-2xl ${mode === "add" ? "h-[min(752px,94vh)] w-[min(980px,96vw)] overflow-hidden" : "w-[min(680px,94vw)] overflow-y-auto"}`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-line px-6 py-4">
            <Dialog.Title className="text-base font-semibold">
              {t(
                mode === "edit" ? "station.agentSettings" : "station.addAgent",
              )}
            </Dialog.Title>
            <Dialog.Close
              aria-label={t("live.close")}
              className="grid size-8 place-items-center rounded-lg text-muted hover:bg-hover hover:text-ink"
            >
              <X size={18} />
            </Dialog.Close>
          </div>
          {memory ? (
            <Tabs.Root defaultValue="profile">
              <Tabs.List
                aria-label={t("station.agentSettings")}
                className="mx-6 mt-5 flex gap-1 rounded-lg bg-raised p-1"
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
              <Tabs.Content value="access" className="p-6">
                {access}
              </Tabs.Content>
              <Tabs.Content
                value="profile"
                forceMount
                className="data-[state=inactive]:hidden"
              >
                {form}
              </Tabs.Content>
              <Tabs.Content value="memory" className="p-6 text-sm">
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
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
