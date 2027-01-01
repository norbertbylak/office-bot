# Privacy and access in Office Bot

**Keep passwords, private keys, tokens and sensitive documents out of messages, tickets, attachments, Shared and visible windows.** Check the folder and provider before sending. A local app and a local CLI can still send information over the network.

## Remote offices and phones

Local use starts no remote listener by default. When you [enable remote access](docs/self-hosting.md), the host stores office data and executes requests. Paired clients transfer the selected messages, files and decisions over the configured connection. A trusted HTTPS proxy can see this traffic. The host stores a device name, role, office, credential digest and optional push token in `devices.sqlite`. A desktop remembers grants in `paired-hosts.bin` using Electron safe storage when available. The phone uses Expo SecureStore. The desktop stores the sharing mode or proxy origin in `sharing.json`. Wi-Fi sharing opens a listener on a private IPv4 address, stores a local certificate and private key in `wifi.pem` and resumes on network changes. The QR contains an address, optional Bonjour name, certificate fingerprint and one-time invitation. Treat it as access to the office. Remote uploads and staged files can remain on the host.

A phone is limited to chats and tickets in the paired office. Agents can still act with the permissions of that office and its CLI. A paired desktop has administrative access across that server. New standalone offices start with **Workspace** and **Ask when needed**. The defaults below apply to local desktop offices. Check older offices before sharing them.

Ticket alerts are opt-in. The host sends Expo the push token, a generic alert, host and workspace identifiers and a ticket number. The push infrastructure includes Apple or Google. Message bodies, ticket titles and login credentials are excluded. Disable alerts in the phone's office picker or revoke the device at the host. A queued alert can still arrive.

## Who can reach a file?

An office is a workspace with its own team and records. An agent starts in its own folder unless you choose a project. A project points to your original files. Two offices that use the same path can change the same files.

- **Full access** is the default for chats, tickets and workflows. The CLI can read, change or delete files available to your macOS account, including other offices and files outside the selected folder. This also applies without a connected project.
- **Workspace** requests a CLI sandbox around the active folder, Shared, accessible attachment copies and necessary runtime files. Restricting writes does not prevent information from being sent to a provider. For sensitive work use a separate OS account and a disposable copy.
- In **Settings → Projects**, assign **Read & write**, **Read only** or **No access**. Agent overrides take precedence. One restricted project limits that agent’s CLI and restricts provider integrations across the office. An accessible project can be selected for one turn without changing the saved working folder. Removing access cannot recall data already sent.
- **Automatic** is on by default. The CLI can act within its permissions without prompts. **Ask when needed** allows prompts for some actions. Routine commands may still run. Inspect the exact operation and path.
- **Shared** is available to every agent in that office, even during individual chats. Read-only runs and consultations cannot write there. **Files → Add files** copies a file. **Add to chat** references a Shared path whose contents can change before it is read. Share only material meant for the whole team.

## Questions, decisions and background work

Tickets and regular workflow steps use the same execution settings as the assigned agent’s chat. Full access and Automatic allow background work to change files without a prompt. Restrict an agent before starting work. Consultations and reports use separate read-only sessions.

Only the human owner can approve a pending decision. A comment, an advisor’s answer or a status change cannot substitute. **Reject** blocks that request. Approving a draft applies to its displayed version. Approving a ticket decision does not change CLI permissions. A separate CLI prompt, when required by the provider, applies only to the live request. Text in a ticket cannot grant access.

Switching offices or closing a window can leave jobs and schedules running. **Stop** interrupts work but cannot undo a write or an external action. Check for partial results before retrying. A retry can resend earlier input and attachments.

## Browser and desktop access

Office Bot has no desktop driver. The selected CLI can offer tools that control a browser or other applications. Review tool permissions in that CLI and your operating system before running agents. Those tools can act outside a project folder, access signed-in accounts and expose screen contents. Close private windows before authorizing a visual check. An older office’s desktop preference has no effect on provider tools.

## What can leave your Mac?

Office Bot starts local CLI processes for account checks, model discovery and agent work. The CLI can contact its service under your account. Codex uses a local app server. Office Bot requires ChatGPT or a first-party Claude subscription. Office Bot filters API keys and cloud credentials out of the parent environment. During full-access work, Codex can load its configured integrations and Claude Code can load user settings, including credentials and permissions provided by those settings. Office Bot excludes Claude project and local settings sources. It disables CLI hooks. Sign in through the relevant client. Review its settings, data policy, account limits and any organization rules.

**Full access** also applies to existing agents, including scheduled work. Native skills, plugins, connectors and MCP servers may read data or perform actions on external accounts under their own permissions. Review them in the CLI before running work. A specialist’s recommendations neither connect those services nor limit the CLI to the listed tools. Workspace-limited and read-only sessions restrict provider integrations.

A request can include your message, profile instructions, roster, project names and access levels, local paths, selected conversation history, saved memories, ticket summaries, referenced ticket text, answers, activity, prior workflow output, images, file contents and tool results. The CLI can read additional files allowed by its permissions. Other commands or integrations can contact their own services. For example, review monitoring uses the GitHub CLI to query a linked repository and pull request.

Owner comments and clarification answers can inform related tasks. Agents can search them within the project. This shared guidance excludes approval decisions and requests for materials.

A consultation sends a question and relevant context to another agent in a separate read-only session. That agent may use a different service. The answer can return to the first model and appear in a ticket. Switching providers, resuming after interruption or changing folders may carry earlier conversation text into a new session. Start a fresh conversation and review memory when changing confidentiality boundaries.

## Local storage and retention

The Electron user data directory on macOS is under `~/Library/Application Support/`. The profile name can vary by build, for example `office-bot`. Identify the correct directory by its workspace index before copying anything. Treat this as readable local data. Office Bot does not encrypt the workspace database itself.

| Location within the profile                                                 | Contents                                                                                                                                                                     |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `directory.sqlite`                                                          | Office list, active office and setup state                                                                                                                                   |
| `workspace.sqlite` or `workspaces/<id>/workspace.sqlite`                    | Original or additional office data, including preferences, agents, project paths, drafts, chats, CLI session IDs, memories, tickets, decisions, workflows and change history |
| `agents/`, `Shared/`, `consultations/` and `attachments/` under each office | Agent folders, team documents, consultation working space and imported file copies, including files selected for drafts                                                      |

SQLite journals, WAL and SHM files, Electron caches, temporary files and backups may contain additional copies. Quit fully before making a protected backup of the complete profile. Keep external projects separately.

There is no general automatic expiration for saved office data. Discard drafts you no longer want. Removing a draft reference or deleting an original file is not a guarantee that every imported copy is gone.

- Review or delete saved entries in **Agent settings → Memory**. Deleting a memory leaves its source conversation and any previous uses intact.
- Removing an agent removes its local chats, memories, associated private files and attachments selected for cleanup. Its tickets can remain for reassignment. Shared documents and other agents’ copies can persist.
- Stop active work and use the workspace menu to delete an office and its local database and folders, including Shared. The workspace index and application profile can remain. Uninstalling the app alone may leave the profile behind.
- Cleanup is not secure erasure. Interrupted removal, database pages, caches and backups may retain data. Office deletion does not delete external projects, reverse edits, sign you out of CLIs or erase their histories, remote service records or copies held by recipients. Manage those separately with the provider or administrator.

If a secret may have been exposed, revoke or rotate it at the source. Follow the [security reporting instructions](SECURITY.md) without sending the secret.
