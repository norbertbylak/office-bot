import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, ChevronDown, SlidersHorizontal } from "lucide-react";
import { officeManager } from "#shared/office/team";
import type { Provider } from "#shared/chat/providers";
import type { Workspace } from "#shared/workspace/bridge";
import { nameIssue, workspaceNameLimit } from "#shared/workspace/directory";
import {
  hasRestrictedFolders,
  executionPolicy,
} from "#shared/workspace/locations";
import { providerDetails } from "../shared/providers/providerDetails";
import { WorkSelect } from "../shared/work/WorkSelect";
import { PetPortrait } from "../shared/avatars/PetPortrait";
import { ProviderMark } from "../shared/providers/ProviderMark";
import { Button } from "../ui/Controls";
import { ExecutionSettings } from "../features/workspaces/ExecutionSettings";

interface SetupProps {
  workspace: Workspace;
  providers: Provider[];
  onOpen: (workspace: Workspace) => void;
}

const field =
  "mt-1.5 block w-full rounded-lg border border-line bg-stage px-3 py-2 text-sm text-ink";

export function OfficeSetup({ workspace, providers, onOpen }: SetupProps) {
  const { t } = useTranslation();
  const { directory, office } = workspace;
  const agent = officeManager(office.assignments);
  const member = office.assignments.find((entry) => entry.agent === agent)!;
  const [name, setName] = useState(directory.current.name);
  const [provider, setProvider] = useState(
    agent.provider && providers.includes(agent.provider)
      ? agent.provider
      : providers[0]!,
  );
  const [locations, setLocations] = useState(workspace.locations);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const issue = nameIssue(directory, name, true);
  const policy = executionPolicy(locations, agent.id);
  const individual =
    locations.execution.overrides[agent.id] ||
    hasRestrictedFolders(locations, agent.id);

  async function save(change: () => Promise<void>) {
    setError(false);
    setBusy(true);
    try {
      await change();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    if (name.trim() !== directory.current.name) {
      await window.officeBot.changeWorkspace({ type: "rename", name });
    }
    onOpen(await window.officeBot.finishSetup(provider));
  }

  return (
    <main className="dawn fixed inset-0 grid overflow-y-auto p-5">
      <form
        className="welcome-in m-auto w-full max-w-[420px] space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !issue) {
            void save(finish);
          }
        }}
      >
        <header className="text-center">
          <PetPortrait
            index={member.avatarIndex}
            className="mx-auto mb-2 size-20 object-contain"
          />
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("setup.title", { name: agent.name })}
          </h1>
          <p className="mt-1 text-sm text-muted">{t("setup.welcome")}</p>
        </header>
        <label className="block text-xs text-muted">
          {t("setup.workspace")}
          <input
            className={field}
            disabled={busy}
            maxLength={workspaceNameLimit}
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(issue)}
          />
          {issue === "duplicate" && (
            <span role="alert">{t("spaces.duplicate")}</span>
          )}
        </label>
        {providers.length > 1 && (
          <WorkSelect
            label={t("live.provider")}
            disabled={busy}
            value={provider}
            choices={providers.map((id) => ({
              value: id,
              label: providerDetails[id].signIn,
              icon: <ProviderMark provider={id} />,
            }))}
            onChange={(value) => {
              const next = providers.find((id) => id === value);
              if (next) {
                setProvider(next);
              }
            }}
          />
        )}
        <section className="space-y-2 text-xs leading-relaxed text-muted">
          <details className="group peer">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg py-1 text-[13px] text-ink">
              <SlidersHorizontal size={15} className="text-accent" />
              {t("setup.access")}
              <span className="ml-auto text-muted">
                {t(
                  policy.fullAccess ? "execution.full" : "execution.workspace",
                )}{" "}
                · {t(policy.automatic ? "execution.auto" : "execution.ask")}
              </span>
              <ChevronDown size={14} className="group-open:rotate-180" />
            </summary>
            <ExecutionSettings
              locations={locations}
              disabled={busy}
              {...(individual && { agentId: agent.id })}
              onChange={(change) =>
                save(async () => {
                  setLocations(await window.officeBot.changeAccess(change));
                })
              }
            />
          </details>
          {policy.fullAccess && (
            <p className="text-accent peer-open:hidden">
              {t("execution.fullHint")}
            </p>
          )}
          <p>{t("setup.data", { provider: providerDetails[provider].name })}</p>
        </section>
        {error && (
          <p role="alert" className="text-sm text-coral">
            {t("setup.error")}
          </p>
        )}
        <Button
          type="submit"
          className="h-11 w-full"
          tone="primary"
          disabled={busy || Boolean(issue)}
        >
          {t("setup.open")} <ArrowRight />
        </Button>
      </form>
    </main>
  );
}
