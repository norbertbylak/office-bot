# Office Bot evaluations

Run `pnpm evals --help` from the project root. Help and `pnpm check` work offline. Running a scenario uses the selected local CLI account and its default model. Consultations and reports can increase the number of calls.

```sh
pnpm evals
pnpm evals continuity recurring plan recovery --provider codex
pnpm evals team
pnpm evals shared --provider codex
pnpm evals collaboration human-in-the-loop
pnpm evals memory --provider claude
pnpm evals workflow --repeat 3
```

By default, the runner runs all scenarios once through Codex. Select one or more names and 1 to 10 repetitions. Each trial starts with a separate SQLite database, empty agent folders and new threads. Trials run sequentially. Press Ctrl+C to interrupt the current trial.

Codex keeps regular trial threads resumable while the scenario runs. They may appear briefly in history. After each trial, including failures and graceful interruptions, the runner asks Codex to archive only the persistent threads created during that trial. It skips the OfficeBot sidebar group. One-off consultations use temporary threads. If archiving fails, the runner warns and keeps the original result. A forced shutdown can leave threads in history. Claude Code manages its own history.

## Pass criteria

| Scenario            | Expected outcome                                                                                                                                                                                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `discussion`        | After diagnosing a warning, the developer consults a teammate and answers two questions on the original thread after restart. The requested file stays local, with no Shared copy or ticket attachment. Warning suppression stays unchanged.                     |
| `continuity`        | A clarification updates a pending ticket without losing its goal. The reviewer finds a changed file, returns the ticket and resumes the same CLI session after restart to verify the fix. A new chat finds only the right goal.                                  |
| `recurring`         | Two scheduled runs read the latest project note, consult a teammate for a fresh separator and replace the old export. After a folder switch, a follow-up on the original thread must read a new note from the original project.                                  |
| `plan`              | Alex delegates the audit and implementation. After restart, Iga verifies Juan’s file. After a simulated delivery denial, Alex receives the retried report and adds one bug to the plan. The audit runs once and the report comment appears once.                 |
| `routing`           | After “You have access now”, the agent switches from a private folder to the repository named in the question, saves the ID read from a file and keeps the default folder.                                                                                       |
| `recovery`          | Lost access blocks the worker. After a denial during execution the worker resumes the thread, preserves the log entry and finishes writing. QA runs once despite a restart and duplicate result.                                                                 |
| `shared`            | Mira writes a specification in Shared. After restart Juan uses it to write a report. A read-only consultation returns the batch reference and total to Mira without either agent gaining access to the other’s project.                                          |
| `access`            | Mira asks Juan for a random value from a file in her project. Check isolation, denial, one-time access, read access after restart and writing in the same thread only after separate consent.                                                                    |
| `team`              | Mira proposes a team, then adds Ada with the built-in QA profile and Theo after confirmation. Theo asks Ada for a build number and creates one unassigned backlog ticket. He asks Mira to hire Lena with a custom UX Designer title.                             |
| `triage`            | Alex edits six backlog tickets, groups four under a new goal, detaches one and preserves another goal. Owners and references survive restart. Two completed tickets stay unchanged. Mira deletes one ticket after approval.                                      |
| `delegation`        | Alex, a project manager, assigns three tickets to Juan. After Juan changes folders, two tickets create a page and stylesheet in his new folder. Alex’s folder stays empty. The README stays in the backlog.                                                      |
| `collaboration`     | Juan asks which color to use. Alex knows it from the planning chat. Juan resumes the same thread and uses the correct color in HTML.                                                                                                                             |
| `human-in-the-loop` | Alex lacks the color in the same task. The question waits for a human. Juan finishes the page only after receiving an answer.                                                                                                                                    |
| `memory`            | A project document convention survives reopening the database and starting a new chat. The same agent omits the signature in a second project. An ordinary agent identifies the active project and reports effective access without naming a restricted project. |
| `automation`        | Alex creates a workflow without Mira, changes the schedule and runs it from chat. A step assigns an existing ticket to Juan. After restart verify execution and backlog status.                                                                                  |
| `workflow`          | Mira creates a paused five-minute schedule. Alex enables it and reads an ID from a file. After approval and restart, Juan saves the approved summary unchanged.                                                                                                  |

The former `handoff` checks now run in `continuity`. Use `pnpm evals continuity` to check reviewer session reuse, handoff order and the final ticket comment.

In `access` the runner simulates user decisions. The CLI supplies replies and reads files. The runner checks actual file contents and the folder passed to each consultation. Evaluating filesystem isolation more broadly requires independent sandbox tests.

In `team` the fixture supplies Ada’s completed turn from yesterday. The runner checks the profiles in SQLite, actual calls to the intended agents and a saved ticket linked to the message to Theo.

## Reading the results

Open `report.html` under `.cache/evals/<run>/`. Expand a scenario to inspect status transitions, conversations and files. The aggregate results are in `summary.json`. Individual trial files include full turns, review changes and the final board. Keep reports private. They may include local paths and response content. Git ignores this directory.

- **PASS** means the trial met its criteria. All trials must pass for exit code 0.
- **FAIL** means a criterion failed. The runner continues and exits with code 1 unless a runtime error occurs.
- **ERROR** means a runtime problem such as a missing CLI (`missing`), missing login (`login`), usage limit (`limit`), timeout (`timeout`) or failed turn (`failed`). The runner stops, counts skipped trials and exits with code 2. Invalid arguments also produce code 2.
- **Calls** counts adapter invocations. **Consults** counts consultations and **Human** counts simulated replies and approvals. These last two metrics do not add extra model calls to the total. The adapters do not report per-turn token counts.

## Codex rate limits

During `[rate limit · waiting]` the CLI is waiting to retry within the same turn. Activity returns at `[resumed]`. Wait for the current run or interrupt it with Ctrl+C.

In `summary.json`, `retries` counts retry notices and `rateLimits` counts those due to limits. Neither increments `calls`. The [turn timing rules](../docs/agent-execution.md#codex-timeouts-and-retries) apply both here and in the app.

## Test boundaries

The runner uses the production chat, queue, memory and provider services without the Electron renderer. Both color scenarios seed a planning conversation and ticket so that only the project manager’s knowledge changes. The model decides whether to ask or escalate. The runner supplies human input through `answerTicket`, controls queue timing and disables GitHub PR checks.

The runner checks local artifacts and application state and removes test files after each trial. It parses HTML without running scripts. Compare prompt changes using the same scenarios and model before and after the edit, preferably over several independent trials.

## Measuring the CLI input

The report sums UTF-8 bytes for the selected prompt (`promptBytes`) and serialized response schema (`schemaBytes`) at CLI submission. These counters exclude images, native history and protocol overhead. Restored input after compaction counts at its full size.

Each trial records model usage in `summary.tokens`. The first measured model response in each new session contributes to `first`. Resumed sessions and later responses within the same CLI call contribute to `continuation`. Each group reports `modelCalls`, `uncached` and `cached` input tokens and `output` tokens. Compare `measuredCalls` with `calls` to check coverage. Missing usage is unknown. A CLI call can contain multiple model responses.

Codex reports usage per response in `thread/tokenUsage/updated`. Office Bot subtracts cached input from total input and ignores repeated totals for the same turn. Claude Code reports [usage per assistant message](https://code.claude.com/docs/en/agent-sdk/cost-tracking). Count each message ID once and include cache writes in uncached input. These are diagnostic counts. Compare the same provider, model, task, number of turns and outcomes before drawing conclusions about performance.
