# Contributing to Office Bot

Start with the [feature map](docs/feature-map.md) and [repository guide](AGENTS.md). Use the [pull request checklist](docs/REVIEW.md) before submitting or reviewing a change. Use the issue forms for reproducible bugs or proposals. Follow [private reporting](SECURITY.md) for vulnerabilities.

## Local checks

Use macOS 13 or later for desktop checks, Node.js 24.24.0 from `.node-version` and pnpm 10.32.1 from `package.json`. In a clean checkout run

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
```

`check` runs TypeScript, lint, dependency rules, unit tests and formatting. Run `pnpm start` to preview the build in a separate account. `pnpm dev` adds live reloading. Configure optional tools through the provider CLI. Keep sensitive windows and real data out of development profiles.

For packaging, main-process or preload changes, also run `pnpm package`, launch the unpacked app on a disposable profile and run `pnpm test:desktop` on macOS. The desktop suite uses a test package and simulated providers. See [packaging](docs/mac-packaging.md) before changing release files.

## Making a change

1. Describe a specific failure or user goal. Read the feature and its callers. Keep OS operations in main, IPC narrow and typed, and decisions independent of animations. See [agent execution](docs/agent-execution.md).
2. Keep English as the default. Update Polish translations in `src/renderer/i18n`. Preserve saved IDs, preferences and user text.
3. Exercise the affected path and a boundary case. Cover observable behavior with focused tests. Check mouse and keyboard interaction and accessible names in Chromium where relevant.
4. For new dependencies and assets, document origin and license, update the lockfile where needed and verify [notices](THIRD_PARTY_NOTICES.md) in both packages. Regenerate the [source kit](docs/ffmpeg.md) when Electron changes.
5. Keep each verified milestone in a focused commit. In the pull request describe testing, simulations, failures and omissions. Use synthetic data for screenshots. Exclude local reports, secrets, profiles and generated binaries.

Use English for code, documentation and examples. Submit only material you can share under the [project license](LICENSE) or clearly documented compatible third-party terms.
