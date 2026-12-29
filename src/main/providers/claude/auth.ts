import { createHash } from "node:crypto";
import { callCli } from "../cli/cli-command";
import { fields } from "../cli/provider-process";
import { ConfigurationFailure, ProviderFailure } from "../contract";

// Match the settings scope of the invocation whose subscription we verify.
export async function checkClaude(
  file: string,
  directory: string,
  signal: AbortSignal,
  userSettings = false,
) {
  const { stdout } = await callCli(
    file,
    [
      "--setting-sources",
      userSettings ? "user" : "",
      "--settings",
      '{"disableAllHooks":true}',
      "auth",
      "status",
      "--json",
    ],
    directory,
    signal,
  );
  let account;
  try {
    account = fields(JSON.parse(stdout));
  } catch {
    throw new ProviderFailure("invalidResponse");
  }
  if (account.loggedIn === false || account.authMethod === "none")
    throw new ProviderFailure("login");
  if (account.loggedIn !== true || !account.authMethod)
    throw new ProviderFailure("invalidResponse");
  if (
    account.authMethod !== "claude.ai" ||
    account.apiProvider !== "firstParty" ||
    typeof account.subscriptionType !== "string" ||
    !account.subscriptionType.trim()
  )
    throw new ConfigurationFailure();

  return createHash("sha256")
    .update(
      JSON.stringify([
        account.email,
        account.orgId,
        account.configDirectory,
        account.subscriptionType,
      ]),
    )
    .digest("hex");
}
