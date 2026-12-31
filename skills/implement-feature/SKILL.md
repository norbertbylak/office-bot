---
name: implement-feature
description: Implement or change an Office Bot feature across its Electron, React and domain boundaries. Use when changing product behavior.
---

# Implement a feature

1. Trace the existing user action from the renderer through its state owner to the visible result. Read the closest implementation, its callers and relevant tests. State the observable acceptance condition and the failure case most likely to matter.
2. Keep a single owner for each decision. A document transition belongs in the shared domain when multiple entry points rely on it. For UI changes, use the [React component rules](../../AGENTS.md#react-components) to place state and event handlers before writing JSX. Keep scene animation independent of persistence or task completion.
3. Build the smallest complete change through the normal entry point. Reuse an existing component if its behavior fits. Extract when a responsibility has its own lifecycle, rules or callers. Keep simulated provider behavior in test fixtures. Add visible strings to the English and Polish resources in `src/renderer/i18n`. Preserve user-authored text and stored identifiers.
4. Choose a test by the bug it would catch. For a stale signature, exercise the transition with an old version. For a wiring error, exercise the UI action. For an IPC change, cross the real bridge. Reuse existing coverage where it already guards the change.
5. Review the diff against the acceptance condition. Remove unused scaffolding, duplicated rules and unrelated churn. Then run [feature verification](../verify-feature/SKILL.md) before handing over the result.
