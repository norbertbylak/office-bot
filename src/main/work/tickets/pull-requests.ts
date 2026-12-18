import { homedir } from "node:os";
import { callCli } from "../../providers/cli/cli-command";
import { findExecutable } from "../../providers/cli/local-cli";

const githubPull =
  /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)$/;

// Only a single unambiguous PR may advance a ticket automatically.
export function reviewLink(text: string) {
  const links = new Set<string>();
  for (const [url] of text.matchAll(
    /(?:^|(?<=[\s(<]))https:\/\/github\.com\/[^\s<>()]+/g,
  )) {
    const link = url
      .split(/[?#]/, 1)[0]!
      .replace(/[.,;:!]+$/, "")
      .replace(/\/$/, "");
    if (githubPull.test(link)) links.add(link);
  }
  return links.size === 1 ? [...links][0] : undefined;
}

export async function reviewStatus(pr: string) {
  const match = githubPull.exec(pr);
  if (!match) throw new Error("Invalid PR");
  const { stdout } = await callCli(
    await findExecutable("gh"),
    [
      "pr",
      "view",
      match[2]!,
      "--repo",
      "github.com/" + match[1]!,
      "--json",
      "reviewDecision,state,isDraft",
    ],
    homedir(),
    AbortSignal.timeout(15000),
  );
  const data = JSON.parse(stdout) as {
    state: string;
    reviewDecision: string;
    isDraft: boolean;
  };
  if (data.state === "MERGED") return "done";
  if (data.state === "CLOSED" || data.reviewDecision === "CHANGES_REQUESTED")
    return "blocked";
  if (
    data.state === "OPEN" &&
    data.isDraft === false &&
    data.reviewDecision === "APPROVED"
  )
    return "merge";
  return "review";
}
