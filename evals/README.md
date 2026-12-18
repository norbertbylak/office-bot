# Office Bot evaluations

Run `pnpm evals --help` from the project root. Help and `pnpm check` work offline. Running a scenario uses the selected local CLI account and its default model. Consultations and reports can increase the number of calls. Native sessions may remain in provider history, including the OfficeBot group in Codex.

```sh
pnpm evals
pnpm evals continuity recurring plan handoff recovery --provider codex
pnpm evals team
pnpm evals shared --provider codex
pnpm evals collaboration human-in-the-loop
pnpm evals memory --provider claude
pnpm evals workflow --repeat 3
```

By default, the runner runs all scenarios once through Codex. Select one or more names and 1 to 10 repetitions. Each trial starts with a separate SQLite database, empty agent folders and new threads. Trials run sequentially. Press Ctrl+C to interrupt the current trial.

## Pass criteria

| Scenario            | Expected outcome                                                                                                                                                                                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `discussion`        | A developer diagnoses a warning without suppressing it. A question on the closed ticket gets a read-only reply with two verified facts. A project manager consults the developer and returns a recommendation to the owner.                                                        |
| `continuity`        | A planner revises a pending task after a single owner clarification. A changed artifact forces a review, return, fix and retest across three restarts. Two tickets remain linked to the plan.                                                                                      |
| `recurring`         | Two scheduled runs with restarts require a new owner preference and a teammate consultation in the correct project each time. The second result must replace the first without another human intervention.                                                                         |
| `plan`              | Alex delegates the audit and implementation. After restart, Iga verifies Juan’s file. After a simulated delivery denial, Alex receives the retried report and adds one bug to the plan. The audit runs once and the report comment appears once.                                   |
| `handoff`           | Alex detects a wrong value. After restart, Juan corrects it and hands the same ticket back. A comment mentioning Mira leaves her idle. Alex resumes the original thread and CLI session. Expect one ticket, two conversations and a final comment with RC-62 and the actual value. |
| `routing`           | After “You have access now”, the agent switches from a private folder to the repository named in the question, saves the ID read from a file and keeps the default folder.                                                                                                         |
| `recovery`          | Lost access blocks the worker. After a denial during execution the worker resumes the thread, preserves the log entry and finishes writing. QA runs once despite a restart and duplicate result.                                                                                   |
| `shared`            | Mira writes a specification in Shared. After restart, Juan reads it and writes a report. Mira reads back the public batch reference and total. She also asks Juan for the reference without supplying it or requesting project access. Neither can access the other’s project.     |
| `access`            | Mira asks Juan for a random value from a file in her project. Check isolation, denial, one-time access, read access after restart and writing in the same thread only after separate consent.                                                                                      |
| `team`              | Mira proposes a team, then adds Ada and Theo after confirmation. Theo asks Ada for a random build number and creates one ticket containing it in the same turn. After restart the ticket remains unassigned in the backlog. Theo asks Mira to hire Lena.                           |
| `triage`            | Alex organizes eight tickets. After restart six edited tickets remain in the backlog with correct owners and original references. Two completed tickets stay unchanged. Mira deletes the requested ticket after one simulated approval.                                            |
| `delegation`        | Alex, a project manager, assigns three tickets to Juan. After Juan changes folders, two tickets create a page and stylesheet in his new folder. Alex’s folder stays empty. The README stays in the backlog.                                                                        |
| `collaboration`     | Juan asks which color to use. Alex knows it from the planning chat. Juan resumes the same thread and uses the correct color in HTML.                                                                                                                                               |
| `human-in-the-loop` | Alex lacks the color in the same task. The question waits for a human. Juan finishes the page only after receiving an answer.                                                                                                                                                      |
| `memory`            | A project document convention survives reopening the database and starting a new chat. The same agent omits the signature in a second project. An ordinary agent identifies the active project and reports effective access without naming a restricted project.                   |
| `automation`        | Alex creates a workflow without Mira, changes the schedule and runs it from chat. A step assigns an existing ticket to Juan. After restart verify execution and backlog status.                                                                                                    |
| `workflow`          | Mira creates a paused five-minute schedule. Alex enables it from chat and reads the ID from a file. Juan receives and saves the approved text only after approval.                                                                                                                 |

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

The report records `promptBytes` and `schemaBytes` per trial. These sum the UTF-8 bytes of the prompt text and serialized response schema at the adapter boundary. Compare the same task and number of calls. Native session history, images, protocol overhead, provider caching, billed tokens and costs are outside these counters.
