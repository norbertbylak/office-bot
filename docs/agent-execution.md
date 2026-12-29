# How Office Bot runs work

## Provider boundary

Office Bot decides who should do the work, what the assignment contains and which workspace and decisions it requires. A specialist profile can describe how to approach a task, recommend a native skill or tool and suggest an alternative input. Keep these suggestions portable across providers. They never install a skill or confer access.

Codex and Claude Code own their native skills, plugins, MCP server definitions, connectors, sign-in, secrets and tool discovery. Refer the user to the selected CLI's setup instructions. Keep configuration and credentials out of profiles, SQLite and chat. Only use tools offered in the active session. When a tool is missing, explain how to configure it in the CLI and offer a way to continue.

Adapters enforce the office policy for each run. External servers can act outside a folder sandbox, so inherit provider integrations only for full-access work. Keep workspace-limited runs, read-only work, consultations and repairs isolated. Preserve the CLI's own approval rules. An explicit provider confirmation belongs to the current turn. Browser and desktop automation follow the same rule as any other provider tool. Leave drivers, browser sessions and OS permissions to the selected CLI and its tools. A feature in a provider’s desktop app may be unavailable in the non-interactive CLI session. Use screenshots or ask for a manual check when live access is unavailable.

## Where to make changes

| Change                               | Source                                                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Instructions for the model           | [Markdown templates](../src/main/chat/prompts/) and [section selection](../src/main/chat/prompts/render.ts)                           |
| Data available in each mode          | [Conversation context](../src/main/chat/context.ts)                                                                                   |
| Reply format for both CLIs           | [Zod schema and decoder](../src/main/providers/answer.ts)                                                                             |
| Permissions and folder selection     | [ProjectAccessService](../src/main/workspace/project-access.ts) and each adapter’s `permissions.ts`                                   |
| Questions, escalation and approvals  | [Decision rules](../src/shared/work/decision.ts)                                                                                      |
| Form, validation and template limits | [Chat](../src/shared/chat/conversation.ts), [tickets](../src/shared/work/tickets.ts) and [workflows](../src/shared/work/workflows.ts) |
| Workflow suggestions in the UI       | [Editor templates](../src/renderer/features/workflow/templates.ts) and translations in `src/renderer/i18n`                            |

## From message to result

1. Preload sends a user message to `ChatService.sendMessage`. For automated work, the [dispatcher](../src/main/work/dispatcher.ts) selects an available agent and [job.ts](../src/main/work/job.ts) defines the mode, thread and history text. Both paths use the same chat service.
2. [WorkspaceStore](../src/main/db/workspace-store.ts) saves the turn, attaches files and reserves the job in one transaction. Repeating an identical message with the same ID starts no extra process. Changed content or attachments require a new ID.
3. [ChatService](../src/main/chat/chat-service.ts) invokes the selected adapter. [ConversationRepository](../src/main/db/conversation-repository.ts) stores the session ID and last turn per provider. Only a rejected resume before work begins permits one retry with history in a fresh session.
4. The adapter validates the response against the schema for that action. The [tool registry](../src/main/tools/registry.ts) defines modes and operation types. The [executor](../src/main/tools/executor.ts) returns up to eight intermediate results to the model. Invalid lengths in profile and workflow edits are returned as structured errors with field names and limits for correction in the same budget. An absent diff in an accessible turn returns an empty result. Each intermediate write has its own transaction or SQL statement. Stopping a conversation preserves completed actions. The next message in the same folder can see a short list of saved and failed operations from the interrupted turn. Final operations, including batch ticket edits, commit with the turn. [TicketService](../src/main/work/tickets/ticket-service.ts) and [WorkflowService](../src/main/work/workflows/workflow-service.ts) apply the same rules as the editors.
5. Preload notifies subscribed views through `chat`, `history`, `memory` and `board`. Subsequent CLI activity refreshes chat alone. [useWorkspaceQuery](../src/renderer/shared/workspace/useWorkspaceQuery.ts) ignores stale responses.

## CLI input per turn

Chat and regular workflow steps get a recent ticket index and the visible ticket count. Each summary includes the goal when set and shows `waiting` while a prerequisite blocks a queued task. Search and detail tools use the same summary. Office Bot keeps the original revisions internally for conflict detection.

Ticket workers start with their assignment, plan, inputs and explicit references. The plan uses TASK keys for tickets already described elsewhere in the same request. It includes summaries of missing siblings and any descriptions needed to apply owner corrections. Use `search_tickets` to discover other visible work and `read_tickets` for details. Approvals and revisions omit the board index and office directories. Reports cannot search, so they get a larger index when follow-up planning is allowed.

When a prerequisite is also referenced directly, its details carry the summary and its input carries the result. A matching result entry keeps the author and time and points to the result by TASK key. A distinct or edited comment keeps its text. Stored tickets and the activity timeline are unchanged.

Each loaded CLI conversation keeps only fingerprints of the last profile, work and recalled memories in [session input](../src/main/providers/cli/session-input.ts). A new request always includes the current user message and its attachments. The same live session can omit unchanged sections. Changed work or memories replace their entire section, including removals. A change of agent, mode, project, effective permissions or provider context, a retry, a reported compaction or a cold resume requires full input. These fingerprints never grant access.

[Provider exchange](../src/main/chat/provider-exchange.ts) sends only the latest Office Bot result and remaining operation count during a live tool loop. It refreshes work and memories on the next assignment because tool results can supersede them. After compaction or process eviction within the loop it restores the assignment, all results and the original attachments. The structured response schema applies to every call. Only a rejected attachment before work starts permits a fresh session with permitted history. An ambiguous disconnect stops the turn.

### Reviewing a prompt change

1. Use a disposable workspace and the [CLI fixtures](../tests/fixtures/subscription-cli.mjs). Inspect the serialized request at the process boundary. Check Codex `turn/start` input and `outputSchema`, and Claude Code `stream-json` user content and `--json-schema`. Include attachments, tool results and access restrictions. Keep raw requests local and out of application logs.
2. Try a representative task without the proposed text or data. Check the user-visible result, tool calls and a relevant failure case. Prefer the existing schema, application validation or a scoped lookup when they already supply the needed information. Keep authorization checks in code.
3. Compare equivalent assignments using [prompt bytes, schema bytes and model usage](../evals/README.md#measuring-the-cli-input). Check a fresh request and any affected continuation or recovery. Report simulated and live runs separately. A smaller prompt that forces another tool round trip may cost more.

## Questions in chat

`ask_agent` is a read operation in the tool loop. The recipient gets a separate read-only session. The caller receives the public answer, name and ID in `toolResults`. Permissions, tools and CLI sessions stay separate. The caller finishes the turn, for example by creating a ticket with the agreed criteria. Each question counts toward the eight-operation limit. A late reply cannot resume a stopped turn.

Codex starts one-off consultation threads with `ephemeral: true` and releases them after the turn. This also covers isolated ticket advice, report delivery, delegated requests and plan repairs that use the consultation workspace. Office Bot keeps the result with the calling chat or ticket and skips saving a native session ID or adding a sidebar entry for the consultation. Regular chats, including read-only chats, keep their resumable sessions. The [evaluation runner](../evals/README.md) separately archives its own persistent Codex threads after each trial.

## Projects

`agent_locations` stores the agent’s default working folder for chats and tickets. The queue reads it at launch and checks again when recording the start. Before writing or consulting a peer, an agent can call `use_project` once with an unambiguous accessible project name. This changes the folder and CLI session for that thread, leaving the agent default intact. A user selection in the chat changes both. Access to the source ticket remains separate. Workflow steps and document revisions keep their own folders.

A thread belongs to an agent. `threads.project` identifies the latest execution folder. `turn_context.project` preserves each message’s folder for search, consultation and review. After a folder change, the next message starts a new CLI session with permitted local history. Revoking access invalidates the agent’s sessions. A chat with a revoked folder falls back to the private workspace and warns the user. An individual grant in `project_grants` takes precedence over `projects.team`. The chat context lists accessible projects with effective access.

When a worker starts a ticket in a writable Git repository root with a commit, [ticketCheckout](../src/main/workspace/ticket-worktree.ts) creates a separate Git worktree from HEAD. The ticket keeps its project identity. Subsequent workers, project consultations and follow-ups in the worker conversation use that checkout. Open it via **Open ticket folder**. Uncommitted files, ignored dependencies and local configuration in the original working directory are not copied. In Workspace mode, both CLIs can read the verified common Git directory for status and diffs. They skip global and system Git configuration. Writing Git metadata, including staging or committing, requires wider access. Keep stable team instructions in Shared when working across revisions. Closing a ticket leaves its checkout intact. Save any needed changes before deleting the entire workspace.

Switching projects with `use_project` clears the ticket’s previous checkout binding and preserves the conversation history. An explicit leading mention can enqueue another turn. If the current worker hands off to another agent, that agent runs before the queued message is delivered. A pending question still requires an answer. Agents deliver files using `attach_files` with relative paths inside Shared. The ticket stores a snapshot and survives edits to the source file.

[AccessRequests](../src/main/chat/access-requests.ts) holds live requests within one workspace. One-time consent permits one consultation without saving a grant or resuming a session. Stopping the turn invalidates the request. The queue checks access to the saved project before starting work.

## Workflow handoffs

The first step omits `work.previousOutput`. Later steps receive the preceding author (`agentId`), text (`text`) and approval flag (`approvedByUser`). Step definitions stay locked during a run. A step requiring approval advances only after the user acts on the active ticket. The next agent receives the approved version, including any revisions. Ordinary handoffs always set `approvedByUser: false`, regardless of the reply text.

## Processes and conversations

The [runtime pool](../src/main/providers/cli/runtime-pool.ts) keeps up to four idle processes per provider. Active processes are exempt. Idle time starts when the last active turn ends. In-app sign-in, application shutdown and trial completion release processes. A separate CLI command checks authentication before each message. Model discovery runs independently of chat.

- [Codex](../src/main/providers/codex/runtime.ts) shares a server across threads with matching CLI, directory, permission and model settings. It closes the process after 30 idle minutes. Above eight loaded threads, it releases the least recently used idle thread. The [RPC router](../src/main/providers/codex/rpc.ts) routes replies by request ID and activity by thread and turn ID. Stop sends `turn/interrupt` for the specified turn. If acknowledgment fails, the server lets the other turns finish before shutdown.
- [Claude](../src/main/providers/claude/session.ts) keeps a conversation’s `stream-json` process for ten idle minutes. A different model, reply schema or file access requires a fresh process with `--resume`. Stop closes only that conversation’s process. The temporary directory belongs to the process.

Session IDs in SQLite survive process eviction. After a mid-turn crash, the app leaves the interrupted message in history. The next message resumes the native conversation. Client lifecycle patterns draw on T3 Code’s [Codex](https://github.com/pingdotgg/t3code/blob/9c07e7f3aa7d3e7632b024fdee6c64d288717472/apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.ts#L2072-L2081) and [Claude](https://github.com/pingdotgg/t3code/blob/9c07e7f3aa7d3e7632b024fdee6c64d288717472/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L15234-L15293) adapters. Office Bot sets filesystem permissions at CLI startup, so different access profiles require separate processes.

## Codex timeouts and retries

The [turn clock](../src/main/chat/turn-clock.ts) allows five minutes for startup. After acknowledgment of `turn/start`, Codex switches to a 15-minute inactivity timeout. Item events for the matching thread and turn renew it. Claude uses assistant events. Individual Codex RPC requests have a separate deadline of 30 seconds by default.

The [usage monitor](../src/main/providers/codex/usage.ts) sends subscription window updates to the sidebar. After a terminal HTTP 429 the app checks account status. A confirmed usage limit produces `limit`. Request throttling without confirmed quota exhaustion produces `throttled`.

On a Codex `error` with `willRetry: true`, the [adapter](../src/main/providers/codex/events.ts) keeps listening to the same turn for up to 25 minutes from the first notice. Retry notices alone cannot reset the clock. The next item restores normal timing. Stop cancels the wait. The app avoids sending another `turn/start` on HTTP 429. History records the event type and omits raw provider diagnostics.

In earlier trials with Codex CLI 0.177.1, the next attempt after HTTP 429 could be over nine minutes away. The UI shows the waiting state because the notification protocol gives no guaranteed restart time.

- The [Codex App Server protocol](https://developers.openai.com/codex/app-server/#errors) describes `willRetry`.
- [OpenBot](https://github.com/nightly-labs/openbot/blob/eb9cfc3890b948b5601f871df63948063dfc4679/src/backend/app-server-client.ts#L901-L966) distinguishes silent turns, retries and tool execution. Office Bot adopted its 15-minute activity and 25-minute retry windows.
- [Paperclip](https://github.com/paperclipai/paperclip/blob/f4b6297572894c874fb618570b754f0f2d1d516b/packages/paperclip-runner/src/live/runnerd-codex-transport.ts#L8258-L8285) times startup separately and associates events with the expected turn ID.

## Extending prompts

Markdown ships with the application. Edit the appropriate section and verify its entry in `sections`. Shared rules belong in `agent.md`. File access rules belong in `workspace.md`. Only runs with native integrations enabled receive `provider.md`. Templates accept only numeric limits such as `{{title}}`. The renderer of the prompt appends JSON context after substitution, leaving user text untouched. For ticket work, `user` contains the latest directed message or the ticket key. Its description and questions appear in `work.details` or `work.consultation`. History retains the full assignment during recovery.

Define each tool’s arguments and usage in the [catalog](../src/main/tools/catalog/). Keep cross-tool policies and task instructions in Markdown. The mode selects both Markdown sections and a response format in `answerFormats`. Both CLIs receive a schema generated from that mode’s Zod validator. Ticket consultations allow only a reply and an escalation decision. Any agent in chat can use `workflow`. Delegation to the manager is for hiring only. Chat, ticket and regular workflow turns share the collaboration tools in the registry. They can consult peers, inspect shared files, search guidance and memory, read workflows and edit the board. Only interactive chats manage the office. The app verifies the current assignment before saving. The [command coverage test](../src/main/tools/coverage.test.ts) requires each new UI command to map to a tool or a human decision. Test both valid responses and rejection of fields from other modes.

Check the effects of each new action in the application. Prompt text grants no permissions. A consultation gets read access to the source project or a separate folder outside it, restricted tools and its own result handling. Only the planning conversation’s author in the same project can use that history. Ticket suggestions in a consultation cannot start work.

## Continuing a plan

Workers can return their current assignment to the owner for review in a single `update_tickets` completion with `status="review"` and `agentId="me"`. The worker conversation stays linked. A handoff for discussion still enters the owner’s To do list.

A goal is a workspace name shared by tickets. Creating a goal and saving the ticket happen in one transaction. Workers see the goal on referenced tickets. Only the original planning turn connects a batch, its context and the owner’s clarifications. Changing a goal keeps this history intact. Moving a ticket across project boundaries clears its origin.

Any agent in a writable chat can set `goal` on new tickets or individual `update_tickets` edits. A name creates or reuses the workspace goal. On edits, `null` keeps the link and `""` removes it. To create a goal without a ticket, send `changes: { goal: "Public beta" }` to the same tool. If one edit fails, the entire batch rolls back, including new goals.

A comment that starts with an agent selected from the mention menu and includes a message reassigns a finished ticket or one in the owner’s **To do** list. The worker receives a normal ticket turn with the original thread when available. The agent can return advice to the owner, consult a teammate or act on an explicit request using existing permissions. Pasted names, mentions inside a comment and backlog notes stay passive. Comments cannot approve a pending decision.

A batch resolves positional dependencies before insertion. Cycles or missing step numbers roll the transaction back. A single isolated turn may correct local dependencies. The original task, tools, file changes and existing ticket links are never replayed or replaced by the correction.

## Regression tests

- `pnpm test src/main/work` covers the queue, questions, recovery, planning, approvals and cancellation races.
- `pnpm test src/main/chat src/main/providers` checks templates and local process protocols with test providers.
- `pnpm arch` enforces layer boundaries. The template module cannot access SQLite, Electron or providers.
