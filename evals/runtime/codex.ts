import { tmpdir } from "node:os";
import { executable } from "../../src/main/providers/cli/local-cli";
import { openStream } from "../../src/main/providers/cli/provider-process";
import { codexRpc } from "../../src/main/providers/codex/rpc";

// A trial can outlive a provider process or switch folders. Use a fresh
// connection and only the IDs returned by thread/start during this trial.
export async function archiveCodexThreads(ids: ReadonlySet<string>) {
  if (!ids.size) return;
  let remaining = ids.size;
  try {
    const stream = openStream(
      await executable("codex"),
      ["app-server", "--listen", "stdio://"],
      tmpdir(),
      AbortSignal.timeout(30_000),
    );
    const rpc = codexRpc(stream);
    try {
      await rpc.initialize();
      const results = await Promise.allSettled(
        [...ids].map((threadId) => rpc.request("thread/archive", { threadId })),
      );
      remaining = results.filter(
        (result) => result.status === "rejected",
      ).length;
    } finally {
      rpc.close();
    }
  } catch {
    // A missing or disconnected CLI must not mask the scenario result.
  }
  if (remaining)
    console.warn(`Could not archive ${remaining} Codex evaluation thread(s).`);
}
