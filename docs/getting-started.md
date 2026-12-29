# Your first office

## Set up the CLI

1. Install [Codex CLI](https://developers.openai.com/codex/cli/) and run `codex login`. Choose ChatGPT and check [the active authentication method](https://developers.openai.com/codex/cli/reference/) with `codex login status`. You need model access through your own account. Scheduled and manual runs draw on that account.
2. Follow [Run on macOS](../README.md#run-on-macos). The local build can open an existing Office Bot profile. For an isolated trial, quit Office Bot first, then replace `pnpm start` with the two commands below. Keep the temporary path if you plan to reopen the same trial.
3. Choose **Check again** if the CLI has just been installed. One connected provider is enough. Select **Continue**, name the office and choose the provider if prompted.
4. Expand **Agent access**. New offices default to Full access and Automatic. For this trial choose **Workspace** and **Ask when needed**. Select **Open office**. Read [Privacy and access](../PRIVACY.md) before sharing documents.

```sh
trial="$(mktemp -d)"
pnpm exec electron . --user-data-dir="$trial"
```

The temporary profile separates Office Bot records. It still uses your macOS account and CLI. Keep confidential data out of the trial. A temporary directory can be removed by macOS.

The source also contains an experimental Claude Code adapter. The preview instructions cover Codex. Check [Anthropic’s current authentication rules](https://code.claude.com/docs/en/legal-and-compliance) before considering a distribution that uses Claude subscriptions.

## Hire a specialist

Open **Team → Add new** and choose **Product Designer**. Review [Luna’s profile](media/specialists.png), including methods, optional tools and a sample conversation. Choose **Hire Luna** to start immediately, or **Customize profile** to edit the name, avatar and instructions first. Changes you make while comparing roles stay in the dialog until you close it.

You can also ask Mira to “Hire a Product Designer named Luna.” Open the teammate in Mira’s reply to see the same suggested assignment. The suggestion is an editable draft. Attach a mockup and screenshot before sending, or clear the text and ask something else.

Use **Agent settings → Profile** to review methods and change instructions later. Hiring preserves office permissions. A custom agent starts without specialist methods.

## Optional CLI tools

Select a suggested tool in a specialist’s profile for a description and setup links. A suggestion is optional and does not indicate a connection. A Product Designer can start from an exported mockup and screenshot even without Figma.

Configure and authorize tools in the CLI you use with that agent. Use the same CLI account and profile that Office Bot starts. For Claude Code, use the user scope. The app excludes project and local settings sources.

- Codex guides for [MCP](https://developers.openai.com/codex/mcp/) and [skills](https://developers.openai.com/codex/skills/).
- Claude Code guides for [MCP](https://code.claude.com/docs/en/mcp) and [skills](https://code.claude.com/docs/en/skills).

Restart Office Bot after changing CLI setup to discard cached processes. Full-access sessions can use integrations the provider exposes. Review the CLI’s permissions, especially before scheduled work. Automatic mode never approves an explicit third-party tool prompt on your behalf. Use **Ask when needed** for interactive requests. For restricted work, share an export or attach the relevant files instead. Never paste credentials into chat.

## Try a ticket

1. Open **Tickets → New ticket**. Enter “Suggest three titles for a beginner’s field guide to clouds. Reply without editing files.” Assign it to Mira, select **Backlog** and create it.
2. Inspect the title and description, then select **Start**. Answer any questions on the ticket. When Mira finishes, open **Done** to see the result and conversation link.
3. Ask Mira to create a second agent who reviews writing. Start a chat and ask Mira to consult that agent on the three titles. Include the ticket using **+ → Ticket**.
4. Use **Team** to reopen the conversation or filter by agent. To change the interface language choose **Settings → Language → Polski**.

## Connect a project

Work on a disposable project first. In the chat folder menu choose **Add project folder**. Check the audience and access level before confirming. The project points at real files. Review defaults in **Settings → Projects** and individual overrides in [Agent settings → Access](media/access.png). Use **Files** for copies that all agents in the office should see.

## Put work on a schedule

Start with a [paused workflow](../README.md#try-a-morning-brief) and run it once. Each step receives the previous result. Enable approval on a step to send that version to **Tickets** before continuing. You can approve, reject or request a revision. A comment alone never approves anything.

A workflow runs locally. The macOS app keeps processing schedules when you switch offices or close its window. Use **Pause schedule** to prevent future starts, **Stop** for a running job and **⌘Q** to quit the whole app. A stop cannot undo completed actions.

## Troubleshooting

| Symptom                            | Next step                                                                                                                                                                                              |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CLI missing or sign-in fails       | Check `codex --version` and `codex login status` in Terminal. A shell alias alone will not work. Make the executable available to the app, restart and choose **Check again**.                         |
| Setup needs another pass           | Select **Settings → Show setup on next launch**, quit with ⌘Q and reopen. This keeps your workspaces.                                                                                                  |
| Ticket stays in Backlog or waits   | Check assignee, **Start**, unfinished dependencies and outstanding questions. A ticket assigned to **Me** needs human action.                                                                          |
| The app cannot open a workspace    | Quit, preserve the complete data directory and check that the app version matches the database. Avoid deleting SQLite files or forcing a downgrade.                                                    |
| Interrupted work or missing result | Inspect files, ticket activity and external effects before retrying. **Stop** cannot undo completed actions.                                                                                           |
| Live app checks unavailable        | Check that your CLI exposes a suitable browser or desktop tool in this session and review its permissions. A provider’s desktop app may offer different tools. Share a screenshot for a visual review. |
