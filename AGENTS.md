# Office Bot

Office Bot is an Electron desktop workspace for AI teams. It runs local CLI providers, stores workspace data in SQLite and supports chat, tickets, workflows and a 3D office. Implement changes in this repository's own code.

## Office Bot and provider CLIs

- Office Bot owns the team, role instructions, suggested methods and tools, delegation, workflows, project access and human decisions. A specialist can recommend a tool and explain a fallback. Hiring grants no permissions.
- Delegate execution capabilities to the selected CLI, including browser and desktop automation. Keep drivers, installation, OS permissions and tool discovery with the provider and its tools. Do not promise that a desktop app feature is available in a CLI session.
- The selected CLI owns its native skills, plugins, MCP servers, connectors, authentication and credentials. Direct users to that CLI for setup. Never install or configure provider extensions, edit CLI settings, collect tokens or build a parallel connector manager.
- Let the CLI expose its available tools within the effective workspace policy. A recommendation is never proof of availability or authorization. Keep restricted runs isolated and preserve provider approval requirements. See [agent execution](docs/agent-execution.md#provider-boundary).
- When changing agent behavior, inspect the [actual input to Codex and Claude Code](docs/agent-execution.md#cli-input-per-turn) on a disposable task, including the response schema. For each new instruction or field, name the decision it changes and try the task without it. Keep only general rules and data the current mode needs. Avoid repeating schema descriptions, CLI defaults or examples tailored to an eval.

## Code ownership

- Maintain one office runtime for the embedded desktop and headless Linux hosts. Keep Electron out of the services imported by apps/server. Share protocol schemas in packages/shared, request and subscription behavior in packages/client and the network listener and device grants in packages/host. Keep apps/mobile native and limited to chats and tickets. Reuse domain rules and check permissions on the host.
- Keep Electron and desktop operating-system access in src/main. Expose a narrow, typed operation from src/preload when a real desktop feature requires it.
- Keep src/shared platform-independent. The decision module owns the rules for answering questions and approving work.
- Compose features in src/renderer/app. Keep Three.js objects in features/office and change review in features/review. Use disposable profiles and simulated providers for deterministic tests.
- Read the feature and its callers before adding an abstraction. Use local React state for local interactions.
- An animation may reflect a decision. Its completion must never commit a decision.

## React components

- Before writing JSX, decide which component owns each interaction and which state should survive switching items. Keep shared UI state in the closest common parent.
- Keep simple event bindings inline. Use named handlers for multi-step actions. Route equivalent inputs such as a button and a keyboard shortcut through the same action.
- Write formatted, readable code from the first edit. Separate imports, props, handlers and the rendered view. Use named types for multi-field props. Use names that describe what an event changes.
- Handle user input with React event props on the owning element. Derive values during render. Use an Effect for synchronization with an external system when React event handlers and render logic cannot express the behavior.
- Put draft state with its input and extract a component when it owns a distinct interaction.
- Keep desktop tokens in the Tailwind theme. In `apps/mobile`, group screens and hooks by feature, define static styles with `StyleSheet.create` beside the component and keep shared controls and tokens in `ui/`.
- Verify event changes through their actual input device or keyboard path, including the boundary or failure case.

## Verification

- For desktop acceptance tests, check accessible field names in the running app’s Chromium accessibility tree. Do not launch Orca or VoiceOver.
- Reuse the running Office Bot window when it contains the current build. For packaged desktop tests, use the product name, app ID and release directory from package.json to target the same application across runs.
- Install the pinned toolchain from package.json and .node-version. Use pnpm install --frozen-lockfile on an existing checkout.
- Run pnpm check and pnpm build before completing a change. For packaging, main-process or preload changes also run pnpm package and launch the unpacked application when graphical access is available.
- After remote transport changes, run pnpm test:server against the built bundle. For mobile changes also run pnpm --filter @office-bot/mobile export. Report device, network and push checks independently from compilation.
- Name a specific regression before adding a test. Test observable transitions, stale commands, retries and important process boundaries. Avoid snapshots of component internals and tests of static labels.
- Use one local commit per verified milestone. Report failed or unexecuted checks precisely.

## Pull requests

- Before opening or updating a PR, check that its title follows Conventional Commits (`type(scope): summary` or `type: summary`). Choose the type that best describes the main change and write a short English summary in the imperative, e.g. `perf(agents): reduce repeated context`.

## Language and documentation

- Use English for project documentation, code, diagnostics, prompts and sample data. Keep English as the default UI language and Polish as an option in src/renderer/i18n. Preserve saved preferences, identifiers and user content across language changes.
- Keep contributor guides in docs/. Exclude internal/ research notes and local test reports from the public release. Preserve asset sources and original license notices.

## Feature workflow

For product changes, follow [implementation](skills/implement-feature/SKILL.md) and then [runtime verification](skills/verify-feature/SKILL.md). For acceptance testing of an existing feature, start with runtime verification. Include real screenshots and a short test report in the handoff for each feature.
