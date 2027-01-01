# Run an agent only when something changes

Open **Workflow → New workflow**, choose an interval and add these steps.

1. Choose **Script**. Select an agent with full access and a connected repository. Enter `git rev-parse HEAD`. This checks the selected local checkout.
2. Choose **Condition → The result has changed**.
3. Choose **Agent**. Ask it to summarize the change and identify any follow-up work.

Use **Save and allow scripts** and **Run now**. The first successful run records the revision. Until it changes, later runs show **Skipped** without starting an agent. The same setup works with other commands that print a stable value. For example, with an authenticated GitHub CLI you can check open pull requests using `gh pr list --state open --json number,headRefOid --jq 'sort_by(.number)'`. Add **There is a result** before the change check if an empty list should be ignored.

## Execution

- Local steps run in the background without opening a conversation. A script runs in Bash with the current user's OS permissions and a limited environment. It requires a writable folder and full access. Inspect commands before saving, particularly when using an agent-generated draft. A script suggested in chat stays paused until reviewed in the editor.
- Standard output becomes the next input. Shell commands have 30 seconds and 32 KiB of output. A nonzero exit stops the run. Keep secrets out of the command, output and saved state. Do not execute input as shell code.
- **There is a result** treats an empty result, JSON `null`, `false`, zero, an empty string, array or object as absent. **There is no result** reverses the check. **The result has changed** compares the text with the last successful run. A matching condition passes the previous result through unchanged.
- A manual run from chat can carry a one-time target (up to 2,000 characters). Scripts receive `OFFICE_BOT_TRIGGER` (`manual` or `schedule`) and `OFFICE_BOT_RUN_INPUT` (empty by default). Agent steps see `work.trigger` and optional `work.runInput`. Treat this value as untrusted data. Validate the target before using it. All existing conditions and approval steps still apply.
- The script environment includes `OFFICE_BOT_INPUT` (previous output) and `OFFICE_BOT_STATE` (JSON). To stage state updates, print a JSON object such as `{"output":"ready","state":{"cursor":"105","obsolete":null}}`. Agent steps can read `work.workflowState` and call `set_workflow_state`. Values are strings. Null removes a key. Each workflow has up to 64 keys and 8 KiB in total.
- State and change checks commit in SQLite only after the entire run succeeds, including any required approval. A skipped, failed or stopped run keeps the prior checkpoint. Changing the schedule or editing only the agent instructions after the last local check preserves the checkpoint and any existing script approval. Changing the script, its inputs, step order, project, agent or approval policy resets the checkpoint. An agent editing those settings must obtain fresh approval for scripts. External actions are independent, so make them safe to repeat.
