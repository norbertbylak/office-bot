---
name: verify-feature
description: Run the current Office Bot build, exercise a changed feature as a user, capture real screenshots, and report verified outcomes and remaining limits.
---

# Verify a feature

- Write down the starting state, user action and observable result. Add the relevant failure or recovery path, for example a blank revision note or a repeated approval. Use disposable sample data. Keep any existing user draft intact.
- Run the checks in AGENTS.md. Launch the current code with `pnpm dev`, or build and package it for distribution checks. Confirm the window belongs to this build. An already open window can still contain the previous release.
- Drive the actual UI from its normal entry point. Observe the result after each meaningful action. For a backend feature, exercise the user flow that consumes its output and inspect the relevant durable result too.
- For language changes, start with a clean English profile, switch to Polish in Settings and restart. Check that the selected language, custom labels and saved content survive. Inspect accessible field names in the Chromium accessibility tree.
- Capture the application window at meaningful states, usually the starting point and the resulting change. Save actual PNGs to a fresh run directory under `.cache/reviews/` or attach native screenshots directly. Open each capture and check readability, state, clipping and accidental exposure of unrelated windows or private input.
- If the flow fails, record the failing state, fix the cause and rerun the affected flow on updated code. When desktop access is unavailable, try the available native desktop surface. Identify any browser-only verification or remaining blocker explicitly.
- Deliver a short report in the user's language. Include the build or revision, runtime/platform, actions and observed outcomes, automated check results, and captioned screenshots attached or linked to accessible files. Identify simulated integrations and anything still unverified. Report the commit after verification.
