import { accountWindows } from "./usage";
import { discover } from "../discovery";
import { fields } from "../cli/provider-process";
import { readModels } from "../models";
import { codexRpc } from "./rpc";

export function modelsFrom(data: unknown) {
  return readModels(data, (row) => ({
    id: row.model,
    efforts: Array.isArray(row.supportedReasoningEfforts)
      ? row.supportedReasoningEfforts.map(
          (item: unknown) => fields(item).reasoningEffort,
        )
      : [],
    isDefault: row.isDefault === true,
    supportsFast:
      (Array.isArray(row.additionalSpeedTiers) &&
        row.additionalSpeedTiers.includes("fast")) ||
      (Array.isArray(row.serviceTiers) &&
        row.serviceTiers.some(
          (tier: unknown) => fields(tier).id === "priority",
        )),
  }));
}

export function readInfo(signal: AbortSignal) {
  return discover(
    "codex",
    signal,
    ["app-server", "--listen", "stdio://"],
    async (stream, info) => {
      const { request, initialize } = codexRpc(stream);
      await initialize();
      let cursor: string | null = null;
      do {
        const page = await request("model/list", { limit: 100, cursor });
        info.models.push(...modelsFrom(page.data));
        cursor = typeof page.nextCursor === "string" ? page.nextCursor : null;
      } while (cursor);
      const usage = await request("account/rateLimits/read");
      info.windows = accountWindows(usage);
    },
  );
}
