import { validModelId, type AvailableModel } from "#shared/chat/providers";
import { fields } from "./cli/provider-process";

interface ModelFields {
  id: unknown;
  efforts: unknown;
  isDefault: boolean;
  supportsFast: boolean;
}

function isEffort(value: unknown): value is string {
  return typeof value === "string" && /^[a-z]{1,16}$/.test(value);
}

// Adapters own the CLI field names. The model picker receives the same
// validated IDs and effort vocabulary regardless of provider.
export function readModels(
  data: unknown,
  describe: (row: Record<string, unknown>) => ModelFields,
): AvailableModel[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((entry: unknown) => {
    const row = fields(entry);
    if (row.hidden === true || typeof row.displayName !== "string") return [];
    const { id, efforts, isDefault, supportsFast } = describe(row);
    if (!validModelId(id)) return [];
    return [
      {
        id,
        label: row.displayName,
        efforts: Array.isArray(efforts) ? efforts.filter(isEffort) : [],
        isDefault,
        defaultEffort: isEffort(row.defaultReasoningEffort)
          ? row.defaultReasoningEffort
          : "",
        supportsFast,
      },
    ];
  });
}
