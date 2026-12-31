import { ConnectionDialog, readConnection } from "./Connections";
import { useWorkspaceQuery } from "../../shared/workspace/useWorkspaceQuery";
import {
  Check,
  ChevronRight,
  Laptop,
  Cloud,
  CloudOff,
  ChevronsUpDown,
  LoaderCircle,
  Pencil,
  Plus,
} from "lucide-react";
import { Popover } from "radix-ui";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  nameIssue,
  workspaceNameLimit,
  type WorkspaceChange,
  type Directory,
} from "#shared/workspace/directory";
import { DeleteButton } from "../../ui/DeleteButton";
import { Button } from "../../ui/Controls";

interface NameFormProps {
  directory: Directory;
  editing: boolean;
  busy: boolean;
  onCancel: () => void;
  onSave: (command: WorkspaceChange) => void;
}

function NameForm({
  directory,
  editing,
  busy,
  onCancel,
  onSave,
}: NameFormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(editing ? directory.current.name : "");
  const issue = nameIssue(directory, name, editing);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!issue && !busy) {
      onSave({ type: editing ? "rename" : "create", name: name.trim() });
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 p-2">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-9 place-items-center rounded-xl bg-accent/15 font-semibold uppercase text-accent"
        >
          {Array.from(name.trim())[0] ?? <Plus size={18} />}
        </span>
        <h2 className="text-base font-semibold">
          {t(editing ? "spaces.rename" : "spaces.create")}
        </h2>
      </div>
      {!editing && (
        <p className="text-[13px] leading-5 text-muted">
          {directory.remote ?? t("spaces.intro")}
        </p>
      )}
      <label className="block text-xs text-muted">
        {t("spaces.name")}
        <input
          ref={focusName}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={workspaceNameLimit}
          required
          className="mt-1.5 block h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm text-ink"
          placeholder={t("spaces.example")}
        />
      </label>
      {issue === "duplicate" && (
        <p role="alert" className="text-xs text-coral">
          {t("spaces.duplicate")}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button disabled={busy} onClick={onCancel}>
          {t("station.cancel")}
        </Button>
        <Button disabled={busy || !!issue} tone="primary" type="submit">
          {busy && <LoaderCircle className="motion-safe:animate-spin" />}
          {t(editing ? "station.save" : "spaces.submit")}
        </Button>
      </div>
    </form>
  );
}

function focusName(input: HTMLInputElement | null) {
  input?.select();
}

const badges = [
  "bg-accent/15 text-accent",
  "bg-lilac/15 text-lilac",
  "bg-usage/15 text-usage",
  "bg-review-blue/15 text-review-blue",
];
const row =
  "flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-sm hover:bg-raised";

interface WorkspaceSwitcherProps {
  directory: Directory;
  setDirectory: (directory: Directory) => void;
}

const connectionIndicators = {
  online: { Icon: Cloud, color: "text-mint" },
  connecting: { Icon: LoaderCircle, color: "text-muted" },
  offline: { Icon: CloudOff, color: "text-coral" },
  denied: { Icon: CloudOff, color: "text-coral" },
};

function RemoteIndicator({ showState = false }: { showState?: boolean }) {
  const { t } = useTranslation();
  const { data } = useWorkspaceQuery("desktop", readConnection);
  const state = data?.state ?? "connecting";
  const label = t(`remote.${state}`);
  const { Icon, color } = connectionIndicators[state];

  return (
    <span
      role="status"
      title={label}
      className={"inline-flex min-w-0 items-center gap-1.5 " + color}
    >
      <Icon
        size={showState ? 15 : 13}
        className={state === "connecting" ? "motion-safe:animate-spin" : ""}
      />
      {showState && label}
    </span>
  );
}

export function WorkspaceSwitcher({
  directory,
  setDirectory,
}: WorkspaceSwitcherProps) {
  const { t } = useTranslation();
  const [connections, setConnections] = useState(false);
  const [mode, setMode] = useState<"list" | "create" | "rename">("list");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  function toggle(next: boolean) {
    if (busy) {
      return;
    }
    setOpen(next);
    setMode("list");
    setFailed(false);
  }

  async function apply(command: WorkspaceChange) {
    if (busy) {
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      const next = await window.officeBot.changeWorkspace(command);
      if (next.current.id !== directory.current.id) {
        return;
      }
      setDirectory(next);
      setMode("list");
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <title>{directory.current.name + " · Office Bot"}</title>
      <ConnectionDialog
        open={connections}
        onOpenChange={setConnections}
        office={directory.current.name}
        remote={!!directory.remote}
      />
      <Popover.Root open={open} onOpenChange={toggle}>
        <Popover.Trigger asChild>
          <button
            type="button"
            className="relative mb-1 size-9 rounded-xl transition-transform hover:scale-105 active:scale-95"
            title={[directory.current.name, directory.remote]
              .filter(Boolean)
              .join(" · ")}
            aria-label={t("spaces.switch", { name: directory.current.name })}
          >
            <img alt="" src="./icon.png" className="size-full" />
            <span className="absolute -right-1 -bottom-0.5 grid place-items-center rounded-full bg-raised p-0.5 text-ink ring-2 ring-rail">
              {directory.remote ? (
                <RemoteIndicator />
              ) : (
                <ChevronsUpDown size={11} />
              )}
            </span>
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side="right"
            align="start"
            sideOffset={12}
            collisionPadding={12}
            aria-label={t("spaces.title")}
            className="motion-safe:animate-space-in z-50 w-[336px] rounded-2xl border border-line bg-panel p-2 shadow-2xl"
          >
            {mode === "list" ? (
              <>
                <div className="flex min-h-9 items-center justify-between px-2">
                  <h2 className="text-sm font-semibold text-ink">
                    {t("spaces.title")}
                  </h2>
                  {!directory.remote && (
                    <>
                      <button
                        type="button"
                        className="ml-auto grid size-8 place-items-center rounded-lg text-muted hover:bg-hover hover:text-ink"
                        title={t("spaces.rename")}
                        aria-label={t("spaces.rename")}
                        disabled={busy}
                        onClick={() => setMode("rename")}
                      >
                        <Pencil size={15} />
                      </button>
                      <DeleteButton
                        name={directory.current.name}
                        label={t("removal.workspace")}
                        disabled={busy}
                        description={[
                          t("removal.officeDetail"),
                          directory.entries.length === 1 && t("removal.last"),
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        onConfirm={() =>
                          window.officeBot.removeWorkspace(directory.current.id)
                        }
                      />
                    </>
                  )}
                </div>
                <div className="my-1 max-h-[42vh] overflow-auto">
                  {directory.entries.map(({ id, name }, index) => {
                    const active = id === directory.current.id;

                    return (
                      <button
                        key={id}
                        type="button"
                        aria-current={active}
                        disabled={busy}
                        className={row + " aria-[current=true]:bg-raised"}
                        onClick={() =>
                          active
                            ? toggle(false)
                            : void apply({ type: "switch", id })
                        }
                      >
                        <span
                          aria-hidden="true"
                          className={`grid size-7 shrink-0 place-items-center rounded-lg font-semibold uppercase ${badges[index % badges.length]}`}
                        >
                          {Array.from(name)[0]}
                        </span>
                        <span className="truncate">{name}</span>
                        {active && (
                          <Check
                            size={16}
                            className="ml-auto shrink-0 text-accent"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="space-y-2 border-t border-line pt-1.5">
                  <button
                    type="button"
                    className={row}
                    disabled={busy}
                    onClick={() => setMode("create")}
                  >
                    <span className="grid size-7 place-items-center rounded-lg border border-dashed border-muted/50">
                      <Plus size={16} />
                    </span>
                    {t("spaces.create")}
                  </button>
                  <button
                    type="button"
                    aria-label={t("remote.title")}
                    className="flex w-full items-center gap-3 rounded-xl bg-stage px-3 py-3 text-left hover:bg-hover"
                    disabled={busy}
                    onClick={() => {
                      toggle(false);
                      setConnections(true);
                    }}
                  >
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex items-center gap-2 text-[13px] font-medium">
                        {t("remote.title")}
                      </span>
                      <span className="flex items-center gap-2 text-xs text-muted">
                        {directory.remote ? (
                          <RemoteIndicator showState />
                        ) : (
                          <>
                            <Laptop size={15} />
                            {t("remote.computer")}
                          </>
                        )}
                        {directory.timeZone && (
                          <span className="truncate">
                            · {directory.timeZone}
                          </span>
                        )}
                      </span>
                      {directory.remote && (
                        <span
                          className="block truncate text-xs text-muted"
                          title={directory.remote}
                        >
                          {directory.remote}
                        </span>
                      )}
                    </span>
                    <ChevronRight className="text-muted" size={16} />
                  </button>
                </div>
              </>
            ) : (
              <NameForm
                editing={mode === "rename"}
                directory={directory}
                busy={busy}
                onCancel={() => setMode("list")}
                onSave={(command) => void apply(command)}
              />
            )}
            {failed && (
              <p role="alert" className="p-2 text-xs text-coral">
                {t("live.storageError")}
              </p>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </>
  );
}
