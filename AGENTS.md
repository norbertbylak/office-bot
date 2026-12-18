# Office Bot

Office Bot is an Electron desktop workspace for AI teams. It runs local CLI providers, stores workspace data in SQLite and supports chat, tickets, workflows and a 3D office. Implement changes in this repository's own code.

## Code ownership

- Keep Electron and operating-system access in src/main. Expose a narrow, typed operation from src/preload when a real desktop feature requires it.
- Keep src/shared platform-independent. The decision module owns the rules for answering questions and approving work.
- Compose features in src/renderer/app. Keep Three.js objects in features/office and change review in features/review. Use disposable profiles and simulated providers for deterministic tests.
- Read the feature and its callers before adding an abstraction. Use local React state for local interactions.
- An animation may reflect a decision. Its completion must never commit a decision.

## React components

- Write formatted, readable code from the first edit. Separate imports, props, handlers and the rendered view. Use named types for multi-field props. Use names that describe what an event changes.
- Handle user input with React event props on the owning element. Derive values during render. Use an Effect for synchronization with an external system when React event handlers and render logic cannot express the behavior.
- Keep token definitions in the Tailwind theme. Put draft state with its input and extract a component when it owns a distinct interaction.
- Verify event changes through their actual input device or keyboard path, including the boundary or failure case.

## Verification

- For desktop acceptance tests, check accessible field names in the running app’s Chromium accessibility tree. Do not launch Orca or VoiceOver.
- Reuse the running Office Bot window when it contains the current build. For packaged desktop tests, use the product name, app ID and release directory from package.json to target the same application across runs.
- Install the pinned toolchain from package.json and .node-version. Use pnpm install --frozen-lockfile on an existing checkout.
- Run pnpm check and pnpm build before completing a change. For packaging, main-process or preload changes also run pnpm package and launch the unpacked application when graphical access is available.
- Name a specific regression before adding a test. Test observable transitions, stale commands, retries and important process boundaries. Avoid snapshots of component internals and tests of static labels.
- Use one local commit per verified milestone. Report failed or unexecuted checks precisely.

## Language and documentation

- Use English for project documentation, code, diagnostics, prompts and sample data. Keep English as the default UI language and Polish as an option in src/renderer/i18n. Preserve saved preferences, identifiers and user content across language changes.
- Keep contributor guides in docs/. Exclude internal/ research notes and local test reports from the public release. Preserve asset sources and original license notices.

## Feature workflow

For product changes, follow [implementation](skills/implement-feature/SKILL.md) and then [runtime verification](skills/verify-feature/SKILL.md). For acceptance testing of an existing feature, start with runtime verification. Include real screenshots and a short test report in the handoff for each feature.
