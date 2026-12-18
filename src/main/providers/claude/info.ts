import { checkClaude } from "./auth";
import { discover, limitWindow } from "../discovery";
import { fields } from "../cli/provider-process";
import { readModels } from "../models";

export function modelsFrom(data: unknown) {
  return readModels(data, (row) => ({
    id: row.value,
    efforts: row.supportedEffortLevels,
    isDefault: row.value === "default",
    supportsFast: false,
  }));
}

export function readInfo(signal: AbortSignal) {
  return discover(
    "claude",
    signal,
    [
      "--setting-sources",
      "",
      "--settings",
      '{"disableAllHooks":true}',
      "--strict-mcp-config",
      "--tools",
      "",
      "--no-session-persistence",
      "-p",
      "--verbose",
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
    ],
    async (stream, info) => {
      let sequence = 0;
      async function request(
        method: string,
        params: Record<string, unknown> = {},
      ) {
        const id = String(++sequence);
        stream.write({
          type: "control_request",
          request_id: id,
          request: { subtype: method, ...params },
        });
        for (;;) {
          const event = await stream.next();
          const response = fields(event.response);
          if (response.request_id === id) return fields(response.response);
        }
      }
      const init = await request("initialize");
      info.models = modelsFrom(init.models);
      const usage = await request("get_usage", { skip_behaviors: true });
      const windows = fields(usage.rate_limits);
      for (const [key, period] of [
        ["five_hour", "fiveHours"],
        ["seven_day", "week"],
      ] as const) {
        const row = fields(windows[key]);
        info.windows.push(
          ...limitWindow(period, row.utilization, row.resets_at),
        );
      }
    },
    checkClaude,
  );
}
