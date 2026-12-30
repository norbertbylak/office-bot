import type { Trial } from "./trial";
import { readFileSync } from "node:fs";

const style = readFileSync(new URL("./report.css", import.meta.url), "utf8");

// The report only interpolates untrusted material in text nodes.
function text(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function conversation(turn: Trial["turns"][number]) {
  const files = turn.changes?.files
    .map((file) => {
      const body = file.blocks
        .map(
          (block) =>
            `<span class="${block.kind}">${text(block.text.slice(0, 4000))}</span>`,
        )
        .join("");
      return `<details><summary>${text(file.path)} <small>+${file.added} −${file.removed}</small></summary><pre>${body}</pre></details>`;
    })
    .join("");
  return `<article><b>${text(turn.agent)}</b> <small>· ${text(turn.status)}</small>
    <p>${text(turn.text)}</p><p>${text(turn.reply)}</p>${files ?? ""}</article>`;
}

function usage(summary: Trial["summary"]) {
  const { first, continuation, measuredCalls } = summary.tokens;
  if (!measuredCalls) return "<p>Token usage unavailable</p>";
  const row = (name: string, counts: typeof first) =>
    `<p>${name} · ${counts.modelCalls} model calls · ${counts.uncached} uncached input · ${counts.cached} cached input · ${counts.output} output</p>`;
  return (
    `<p>Token usage reported for ${measuredCalls} of ${summary.calls} CLI calls</p>` +
    row("Session starts", first) +
    row("Continuations", continuation)
  );
}

export function trialRow(result: Trial, round: number) {
  const { summary, turns, checkpoints } = result;
  const { scenario, status, reason, ms, calls, consultations, interventions } =
    summary;
  const timeline = checkpoints
    .map(
      (step) =>
        `<li><strong>${text(step.action)}</strong><small>${[...step.tickets, ...step.runs].map(text).join("<br>")}</small></li>`,
    )
    .join("");
  return `<details class="trial" ${status === "pass" ? "" : "open"}>
    <summary class="grid">
      <strong>${scenario.replaceAll("-", " ")} <small>· ${round}</small></strong>
      <span class="${status}">${status}</span>
      <span>${calls}</span><span>${consultations}</span><span>${interventions}</span>
      <span>${(ms / 1000).toFixed(1)}s</span>
    </summary>
    <section>
      ${reason ? `<pre class="${status}">${text(reason)}</pre>` : ""}
      ${summary.retries ? `<p>CLI retries: ${summary.retries} · Rate limits: ${summary.rateLimits}</p>` : ""}
      <p>CLI input · ${summary.promptBytes} prompt bytes · ${summary.schemaBytes} schema bytes</p>
      ${usage(summary)}
      <ol>${timeline}</ol>
      <details><summary>Conversation &amp; files</summary>${turns.map(conversation).join("")}</details>
      <a href="./${round}-${scenario}.json">Full trace ↗</a>
    </section>
  </details>`;
}

export function report(
  results: Trial["summary"][],
  total: number,
  rows: string[],
) {
  const passed = results.filter((r) => r.status === "pass").length;
  const calls = results.reduce((sum, r) => sum + r.calls, 0);
  const duration = Math.round(results.reduce((sum, r) => sum + r.ms, 0) / 1000);
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <title>Office Bot · Agent evaluations</title><style>${style}</style>
    <main>
      <header><b>Office Bot</b> / Agent evaluations <time>${new Date().toLocaleString("en-GB")}</time></header>
      <h1>${passed} of ${results.length} passed</h1>
      <p>${results[0]?.provider} · ${calls} calls · ${duration}s · ${total - results.length} skipped</p>
      <div class="grid"><span>Scenario · trial</span><span>Outcome</span><span>Calls</span><span>Consults</span><span>Human</span><span>Time</span></div>
      ${rows.join("")}
      <footer>Human counts scripted replies and approvals. Consultation scenarios start with a seeded ticket and planning message.</footer>
    </main></html>`;
}
