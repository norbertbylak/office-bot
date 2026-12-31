import { ConnectionDialog } from "../features/workspaces/Connections";
import { Tooltip } from "radix-ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LaunchResult } from "#shared/workspace/bridge";
import { OfficeMorning } from "../features/startup/OfficeMorning";
import { OfficeSetup } from "./OfficeSetup";
import { Requirements } from "../features/startup/Requirements";
import { Button } from "../ui/Controls";
import { App } from "./App";

type LaunchState = LaunchResult | { step: "checking" } | { step: "error" };

export function Launch() {
  const { t } = useTranslation();
  const [connections, setConnections] = useState(false);
  const [state, setState] = useState<LaunchState>({ step: "checking" });
  const splash = useRef<HTMLDivElement>(null);
  const [introDone, setIntroDone] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const pending = useRef<Promise<void> | null>(null);

  const check = useCallback((action: "check" | "continue" = "check") => {
    if (pending.current) {
      return pending.current;
    }
    async function load() {
      try {
        const result = await window.officeBot.open(action);
        // A late sign-in from another provider must not reopen setup over the editor.
        if (result.step === "setup") {
          pending.current = null;
        }
        setState(result);
      } catch {
        pending.current = null;
        setState({ step: "error" });
      }
    }
    pending.current = load();

    return pending.current;
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  useEffect(() => {
    // Await the actual entrance, including the ear flick and progress bar.
    // The breathing, steam and sparkle loops continue while the CLI is busy.
    const animations = splash.current?.getAnimations({ subtree: true }) ?? [];
    const entrance = animations.filter(
      (animation) => animation.effect?.getTiming().iterations !== Infinity,
    );
    void Promise.allSettled(
      entrance.map((animation) => animation.finished),
    ).then(() => setIntroDone(true));
  }, []);

  if (introDone && state.step === "configure") {
    return (
      <Tooltip.Provider>
        <OfficeSetup
          workspace={state.workspace}
          providers={state.providers}
          onOpen={(workspace) => {
            setDismissed(true);
            setState({ step: "open", workspace });
          }}
        />
      </Tooltip.Provider>
    );
  }

  const open = introDone && state.step === "open";

  return (
    <>
      {open && <App initial={state.workspace} />}
      <Tooltip.Provider>
        <ConnectionDialog open={connections} onOpenChange={setConnections} />
      </Tooltip.Provider>
      {!dismissed && (
        <div
          ref={splash}
          aria-hidden={open}
          inert={open}
          onAnimationEnd={(event) => {
            if (event.animationName === "depart") {
              setDismissed(true);
            }
          }}
          className={`dawn fixed inset-0 z-50 grid overflow-auto text-center ${open ? "welcome-out pointer-events-none motion-reduce:hidden" : ""}`}
        >
          <div className="relative m-auto w-full max-w-[470px] px-5 py-3">
            <OfficeMorning />
            {introDone && state.step === "setup" && (
              <Tooltip.Provider>
                <Requirements
                  connections={state.connections}
                  key={
                    state.connections.some((row) => row.state === "ready")
                      ? "ready"
                      : "setup"
                  }
                  firstRun={state.firstRun}
                  onCheck={check}
                />
              </Tooltip.Provider>
            )}
            {introDone &&
              (state.step === "setup" || state.step === "error") && (
                <Button
                  tone="ghost"
                  className="mt-3"
                  onClick={() => setConnections(true)}
                >
                  {t("remote.connect")}
                </Button>
              )}
            {introDone && state.step === "error" && (
              <>
                <p role="alert" className="my-4 text-muted">
                  {t("live.storageError")}
                </p>
                <Button onClick={() => void check()}>{t("live.retry")}</Button>
              </>
            )}
            {(!introDone || state.step === "checking" || open) && (
              <div
                role="status"
                className="mt-1 text-2xl font-semibold tracking-tight"
              >
                Office Bot
                <div className="mx-auto mt-5 h-1 w-24 overflow-hidden rounded-full bg-line">
                  <div className="loading-trail h-full rounded-full bg-accent" />
                </div>
                <span className="sr-only">{t("startup.checking")}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
