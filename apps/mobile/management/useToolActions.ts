import { useState } from "react";
import { RemoteError, type ManagementCommand } from "@office-bot/shared";
import { t, explain } from "../strings";
import { confirm } from "../ui/confirm";
import type { Tools } from "./types";

interface ActionOptions extends Pick<Tools, "client" | "live" | "busy"> {
  state?: Tools["state"];
  title: string;
  office: string;
  onSaved?: () => void;
}

export function useToolActions({
  client,
  live,
  state,
  busy,
  title,
  office,
  onSaved,
}: ActionOptions) {
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState("");
  async function execute(command: ManagementCommand, revision: string) {
    setWorking(true);
    setFailure("");
    try {
      await client.manage(command, revision);
      if (command.type !== "selectProvider") onSaved?.();
      setFailure(t.received);
    } catch (error) {
      setFailure(
        error instanceof RemoteError && error.reason === "offline"
          ? t.unknown
          : explain(error),
      );
    } finally {
      setWorking(false);
      live.refresh();
    }
  }
  const tools: Tools | undefined = state && {
    state,
    client,
    live,
    busy: busy || working,
    run(command, description, remove, revision = state.revision) {
      if (working || busy) {
        return;
      }
      confirm(
        office + " · " + title,
        description + "\n" + t.manageHint,
        () => void execute(command, revision),
        remove,
      );
    },
  };

  return { tools, failure, clearFailure: () => setFailure("") };
}
