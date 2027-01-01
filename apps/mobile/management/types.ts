import type { OfficeClient } from "@office-bot/client";
import type { Management, ManagementCommand } from "@office-bot/shared";
import type { Live } from "../data";

export interface Tools {
  client: OfficeClient;
  live: Live;
  state: Management;
  busy: boolean;
  run: (
    command: ManagementCommand,
    description: string,
    remove?: boolean,
    revision?: string,
  ) => void;
}
