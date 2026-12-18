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
  onSave: (profile: AgentProfile) => void;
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
  const [name, setName] = useState(initial.name);
  const [jobTitle, setJobTitle] = useState(initial.jobTitle ?? "");
  const [index, setIndex] = useState(initial.avatarIndex % avatarModels.length);
  const [instructions, setInstructions] = useState(initial.instructions ?? "");
  const duplicate = nameTaken(assignments, name, agentId);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() && !duplicate) {
      onSave({
        name: name.trim(),
        avatarIndex: index,
        jobTitle: jobTitle.trim(),
        ...(instructions !== (initial.instructions ?? "") && {
          instructions: instructions.trim(),
        }),
      });
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <label className="block text-xs font-medium text-muted">
        {t("station.agentName")}
        <input
          value={name}
          aria-invalid={duplicate}
          aria-describedby={duplicate ? "name-conflict" : undefined}
          readOnly={fixedName}
          onChange={(e) => setName(e.target.value)}
          maxLength={profileLimits.agentName}
          required
          className="mt-2 block h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm text-ink read-only:bg-transparent read-only:text-muted"
        />
      </label>
      {duplicate && (
        <p id="name-conflict" role="alert" className="-mt-3 text-xs text-coral">
          {t("station.nameTaken")}
        </p>
      )}
      {fixedName && (
        <p className="-mt-3 text-xs text-muted">{t("station.fixedName")}</p>
      )}
      <label className="block text-xs font-medium text-muted">
        {t("station.jobTitle")}
        <input
          value={jobTitle}
          maxLength={profileLimits.jobTitle}
          placeholder={t("station.jobTitleExample")}
          onChange={(event) => setJobTitle(event.target.value)}
          className="mt-2 block h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm text-ink placeholder:text-muted"
        />
      </label>
      <div>
        <p className="mb-2 text-xs font-medium text-muted">
          {t("station.animal")}
        </p>
        <RadioGroup.Root
          value={String(index)}
          onValueChange={(v) => setIndex(Number(v))}
          aria-label={t("station.animal")}
          className="grid grid-cols-5 gap-1.5"
        >
          {avatarModels.map((model, i) => (
            <RadioGroup.Item
              key={model}
              value={String(i)}
              className="flex flex-col items-center gap-1 rounded-xl border border-transparent bg-raised px-1 py-2 text-[11px] text-muted transition-colors hover:bg-hover data-[state=checked]:border-accent/70 data-[state=checked]:bg-accent/10 data-[state=checked]:text-ink"
            >
              <PetPortrait index={i} className="size-10 object-contain" />
              {t(`station.${model}`)}
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      </div>
      <label className="block text-xs font-medium text-muted">
        {t("live.instructions")}
        <textarea
          rows={3}
          maxLength={Math.max(
            profileLimits.instructions,
            initial.instructions?.length ?? 0,
          )}
          value={instructions}
          placeholder={t("live.instructionsExample")}
          onChange={(event) => setInstructions(event.target.value)}
          className="mt-2 block w-full resize-y rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink placeholder:text-muted"
        />
      </label>
      <div className="flex justify-end gap-2">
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
          disabled={!name.trim() || duplicate}
        >
          {t(mode === "edit" ? "station.save" : "station.addAgent")}
        </Button>
      </div>
    </form>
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
      onSave={(profile) => {
        onSave(profile);
        setOpen(false);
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
          className="fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[min(440px,92vw)] -translate-1/2 overflow-y-auto rounded-2xl border border-line bg-panel p-5 text-ink shadow-2xl"
        >
          <Dialog.Title className="mb-5 text-base font-semibold">
            {t(mode === "edit" ? "station.agentSettings" : "station.addAgent")}
          </Dialog.Title>
          {memory ? (
            <Tabs.Root defaultValue="profile">
              <Tabs.List
                aria-label={t("station.agentSettings")}
                className="mb-5 flex gap-1 rounded-lg bg-raised p-1"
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
              <Tabs.Content value="access">{access}</Tabs.Content>
              <Tabs.Content
                value="profile"
                forceMount
                className="data-[state=inactive]:hidden"
              >
                {form}
              </Tabs.Content>
              <Tabs.Content value="memory" className="text-sm">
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
