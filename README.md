<h1 align="center">
  <br>
  <img src="docs/media/github-preview.png" width="100%" alt="Office Bot — Give your AI team a workflow and a schedule. Works with Codex and Claude Code.">
</h1>
<p align="center">
  <img src="src/renderer/public/icon.png" width="92" alt="">
</p>
<p align="center">
  <strong>Build your own AI office.</strong> Open-source automation for macOS.<br>
  Start with Mira, your office manager. Create agents for the work you do and give them a schedule.<br>
  Use your existing ChatGPT or Claude subscription. No extra cost within your plan’s limits.
</p>
<p align="center">
  <a href="#run-on-macos">Run on macOS</a> ·
  <a href="docs/self-hosting.md">Pair your phone · Wi-Fi or server</a> ·
  <a href="#answer-when-you-have-time">Explore tickets</a> ·
  <a href="#try-a-morning-brief">Try a morning brief</a> ·
  <a href="CONTRIBUTING.md">Contribute</a> ·
  <a href="LICENSE">MIT license</a>
</p>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/collaboration.png">
  <img src="docs/media/office-bot.gif" width="100%" alt="In our demo office, Mira consults Ada about a regression and creates two backlog tickets for Theo.">
</picture>

<p align="center">
  <a href="docs/media/walkthrough.mp4">Watch in full resolution</a> ·
  <a href="docs/media/chat.png">See the plan</a> ·
  <a href="docs/media/tickets.png">Open the board</a>
</p>

## Who would you add to your office?

Every new office starts with just **Mira**. We added **Ada** and **Theo** for this demo. You can build the same team by asking Mira in chat.

> Add Ada, a QA engineer who reproduces bugs and tests fixes, and Theo, a developer who investigates and fixes bugs.

Ask Mira to suggest a specialist for a task or hire one by name, for example “Hire a Feedback Analyst named Nora.” You can also open **Team → Add new** to browse the same specialists, customize their instructions or start from scratch. Open a new specialist’s chat to edit or discard their first suggested assignment before sending it.

Specialists recommend [optional tools and skills](docs/getting-started.md#optional-cli-tools). Configure them in Codex or Claude Code. The CLI controls availability and authentication.

## Answer when you have time

Mira asks Ada to check the latest build and turns her findings into two tickets for Theo. You start both. On **TASK-1**, Theo needs to know when to discard an unsent draft. He leaves the question in **Needs your answer** and starts **TASK-2**, a keyboard focus fix.

[![The ticket board shows TASK-1 waiting for you while Theo works on TASK-2](docs/media/ticket-board.png)](docs/media/tickets.png)

Pick a suggestion, write a reply or do both. Your answer puts **TASK-1** [back in Theo’s queue](docs/media/queued.png). When he’s free, he picks up the same conversation with your decision attached.

![Theo asks when to discard a draft. The user selects a suggestion and adds a note to keep each conversation’s draft separate.](docs/media/ticket-detail.png)

## What would you like to wake up to?

> Every weekday at 9, have Ada review new bug reports, Theo check the code and Mira draft a brief for my approval.

In our demo office, Ada groups duplicate reports. Theo checks the likely causes. Mira turns their findings into a short list of fixes. You open **Tickets** to approve the draft or ask for a change. The conversation, evidence and next step stay together.

[![The Morning brief workflow runs on weekdays at 09:00 and waits for review after Mira’s step](docs/media/workflow.png)](docs/media/decision.png)

**Run workflows around the clock.** Choose an interval, a daily time or weekdays. You can close the window and leave Office Bot running. For 24/7 schedules, keep your Mac awake, the app running and your CLI connected. Provider limits still apply. Missed intervals collapse into one run.

<sub>Recorded in Office Bot with a furnished demo office, sample tickets and simulated CLI replies. [See the approval screen](docs/media/decision.png).</sub>

## Connect another computer or a phone

**iPhone on a Mac** · A [free Apple Account](docs/self-hosting.md#iphone-with-a-free-apple-account) is enough to test chats and tickets. After the one-time signing setup, connect the phone by USB and run `pnpm --filter @office-bot/mobile ios --device`. The command prepares the Xcode project automatically.

**On the same Wi-Fi**, open your local office, click the workspace icon → **Connections → Devices → Pair a phone**, then scan the code in the Office Bot [mobile development build](docs/self-hosting.md#install-the-phone-app). The first phone to scan gets access to this office. Keep the QR private and the computer awake.

[Step-by-step Wi-Fi setup](docs/self-hosting.md#pair-over-wi-fi) · [Tailscale or private HTTPS](docs/self-hosting.md#make-the-host-reachable) · [Run a Linux host](docs/self-hosting.md#run-on-linux) · [Architecture and release checks](docs/remote-workspaces.md)

## Run on macOS

This is a **source preview** for macOS 13+. Install Node.js **24.24.0**, pnpm **10.32.1** and one of the following CLIs. Office Bot uses your local sign-in and doesn’t need an API key.

- **[Codex CLI](https://developers.openai.com/codex/cli/)** — Run `codex login`, choose ChatGPT and check `codex login status`.
- **[Claude Code](https://code.claude.com/docs/en/quickstart)** (experimental) — Run `claude auth login`, choose your Claude subscription and check `claude auth status`.

Download the source or clone the repository. In its root directory, run

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

If `pnpm start` fails with `Error: Electron uninstall`, your npm or pnpm settings skipped the install scripts, for example through `ignore-scripts=true` in `~/.npmrc`. Run `pnpm exec install-electron` once to download Electron, then run `pnpm start` again.

Open Office Bot, select **Continue** and name your workspace. Review **Agent access** before selecting **Open office**. [Setup and troubleshooting](docs/getting-started.md)

> [!IMPORTANT]
> Before your first message, expand **Agent access**. The defaults are **Full access** and **Automatic**. An agent can change or delete files outside its folder and use integrations already authorized in your CLI. For a first trial choose **Workspace** and **Ask when needed**. The CLI can send content to its provider. [How access and data sharing work](PRIVACY.md)

## Try a morning brief

Start with Mira alone. No repository or extra agents needed. Paste this into chat.

```text
Create a paused weekday workflow called Morning brief for 09:00.
Have Mira review my open tickets and tell me what changed, what’s
blocked and which decision would unblock the most work.
If there are no open tickets, say so. Make no changes.
```

Open the workflow card, check the steps and select **Run now**. Read the result in **Run history**. Choose **Enable schedule** when you want it to repeat.

| When you want to…    | Try asking your team                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Spot a pattern       | “Compare the last two reports in Shared. Which complaints are new, and which keep coming back? Quote the evidence.” |
| Delegate a fix       | “Create a backlog ticket for the draft bug. Ask my developer to fix it and hand it to my QA engineer for testing.”  |
| Prepare for a review | “Read the changes in this project. Draft release notes for users and flag anything that still needs a decision.”    |

Agents can remember preferences, consult each other and use documents in **Files**. [Explore the demo team](docs/media/office.png) · [Review code changes](docs/code-review.md) · [Connect a project](docs/getting-started.md#connect-a-project)

## Build it with us

Office Bot is open source under the [MIT license](LICENSE). We’d love to hear about a routine you still do by hand. Share a small example in **Issues** with what should run automatically and where you want the agent to stop. Use fictional data.

The desktop app uses Electron, React and Three.js. SQLite keeps your workspaces on your Mac. Both CLI adapters use the same [tool catalog](src/main/tools/catalog/) and [agent instructions](src/main/chat/prompts/). A good first contribution is a small workflow, a reproducible bug or a missing [behavioral eval](evals/README.md).

[Contributing](CONTRIBUTING.md) · [Feature map](docs/feature-map.md) · [Agent execution](docs/agent-execution.md) · [Changelog](CHANGELOG.md) · [Report a vulnerability privately](SECURITY.md)

Office Bot is independent of OpenAI and Anthropic. [Third-party notices](THIRD_PARTY_NOTICES.md) · [FFmpeg source](docs/ffmpeg.md)
