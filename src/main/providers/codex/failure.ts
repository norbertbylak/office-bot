import { ProviderFailure } from "../contract";
import { failure, fields } from "../cli/provider-process";

// The same error can arrive in an RPC rejection, a retry notice or a failed turn.
export function codexFailure(value: unknown) {
  const { code, data, message, additionalDetails, codexErrorInfo } =
    fields(value);
  const info = codexErrorInfo ?? fields(data).codexErrorInfo;
  if (info === "usageLimitExceeded") return new ProviderFailure("limit");
  if (
    code === 429 ||
    info === "rateLimitExceeded" ||
    Object.values(fields(info)).some(
      (detail) => fields(detail).httpStatusCode === 429,
    )
  )
    return new ProviderFailure("throttled");
  if (info === "unauthorized") return new ProviderFailure("login");
  const description = [message, additionalDetails]
    .filter((value) => typeof value === "string")
    .join(" ");
  if (/\b429\b/.test(description)) return new ProviderFailure("throttled");
  return failure(description);
}
