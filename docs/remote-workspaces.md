# Remote workspaces and native mobile

**Architecture and release checklist** · One owner, several devices, any number of local or self-hosted offices. [Run the source preview](self-hosting.md).

The desktop and Linux entry points import the same runtime from `src/main`. The portable protocol, connection and network listener live under `packages/`. Existing domain modules stay in `src/shared` and are reused directly. The table below describes the target boundaries as the code moves. The delivery stages describe acceptance criteria, including work that still needs a physical device or a signed build.

The preview supports desktop administration on Linux and phone access to a Linux or embedded office. Embedded hosts issue phone grants only. Mobile shows recent conversations, ticket pages and recent activity. Remote administration is for the trusted owner. The first release still needs physical phone testing across networks, signed artifacts, push delivery verification and restore drills.

**First useful release.** From desktop, create a workspace on Linux. Pair a phone, send Mira a message over cellular and close both apps. The agent finishes on the server. Reopen either app and see the same conversation. Repeat in an existing local office while the Mac stays awake.

| [Stage](#delivery-order) | Demonstrable result                                                                           |
| ------------------------ | --------------------------------------------------------------------------------------------- |
| 0 · Connection           | A real iPhone and Android phone can connect to a Mac and Linux from outside the home network. |
| 1 · Host                 | The existing desktop and a headless server run the same office code.                          |
| 2 · First useful release | Create a remote office, pair once, send a real message and reconnect without repeating work.  |
| 3 · Mobile               | Manage tickets, answer agents and review results from the phone.                              |
| 4 · Desktop              | Operate the full team and workflow UI against a remote office.                                |
| 5 · Release              | Install, upgrade, recover and receive notifications on supported devices.                     |

## What users do

| Where the office runs | How the owner connects                                                                                                      | What keeps working                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| This Mac              | Open the desktop as usual. Choose **Connect a device** to allow remote access.                                              | Local use needs no inbound network connection. Remote use requires an awake, reachable Mac with Office Bot running. |
| Linux server          | Start the host under a dedicated OS user. Pair a desktop from the host terminal. Choose **New workspace → On this server**. | The host runs agents and schedules independently of the desktop and phone.                                          |
| Either host           | Scan a one-time invitation on the phone and confirm it on a trusted device or in the host terminal.                         | The phone opens the chosen office directly and reconnects on return.                                                |

The desktop switcher groups offices by host, with a connection state and a clear destination when creating an office. Each device remembers its own selection. Removing a connection leaves the remote office intact. An unavailable office stays visible with a reconnect action. Never send work to a different machine as a fallback.

**Desktop** keeps the 3D office, team, projects, workflows, review and settings. **Mobile** has two native tabs, **Chats** and **Tickets**. Put pending questions and approvals first in Tickets. A notification opens the exact conversation or ticket in its original office. Leave administrative changes and permanent access grants on desktop.

## Pairing and reachability

Treat finding a route to the machine and granting a device access as separate problems. A QR code handles enrollment. It cannot make a sleeping Mac or a private address reachable over cellular.

1. **Make the host reachable.** Remote access is opt-in. Start with one HTTPS address per host. For the pilot, bind the service to loopback and use [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) on a private network. Both devices must join that network. An operator can supply an equivalent trusted HTTPS reverse proxy with WebSocket support. Keep the network provider out of the protocol and product data.
2. **Invite a device.** A local owner or paired desktop with the appropriate grant selects the workspace and access scope. Show a short-lived, single-use QR code and a pasteable invitation for a computer without a camera. The Linux terminal supports first pairing and recovery without a GUI. The invitation carries the endpoint and a temporary challenge. Never embed a reusable session credential or CLI secret.
3. **Confirm once.** Show the host, office, device and requested access. Verify a matching code on both sides and require explicit approval on the trusted side. Expire unused attempts and limit retries. Issue a revocable device session scoped to the approved resources. Pair once per host and show only authorized offices. Creating new offices requires a separate host permission.
4. **Return automatically.** Keep credentials in protected OS storage, using [SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/) on mobile. Show recovery actions for an unreachable host, expired invitation, revoked device or incompatible version. Revocation ends live subscriptions and rejects further requests. A changed host identity requires fresh confirmation.

**Connection test.** Measure setup from a clean device separately from pairing on an existing network. Target under a minute from showing the invitation to the first message on a reachable host, with no address entry or router changes. Test camera denial, an expired invitation, Wi-Fi to cellular, app suspension and a lost phone. These are targets to validate.

If installing a network client is a blocker for first-time users, prioritize a route that works with outbound connections from the host before wider release. Evaluate an established tunnel or relay on real phones, including who can see content, operating cost and recovery. Keep the invitation and workspace API unchanged. The private-network pilot does require that extra setup.

## One runtime and one client

```mermaid
flowchart LR
    Desktop[Electron renderer] -->|typed IPC| D[Shared client in Electron main]
    Mobile[React Native UI] --> M[Shared client on phone]
    D -->|in process| Local[Embedded host on Mac]
    D -->|HTTPS and WSS| Server[Linux host]
    M -->|HTTPS and WSS| Local
    M -->|HTTPS and WSS| Server
    Local --> Mac[Mac workspace data and CLIs]
    Server --> Linux[Server workspace data and CLIs]
```

The diagram shows two copies of the same client package. The desktop connects to a standalone host. Local phone sharing uses the same API. Local calls go directly to the host without opening a port. One process owns the SQLite files, queue and provider sessions for a data directory. Each workspace has one authoritative store and dispatcher. Guard against starting a second owner. Keep projects, worktrees, skills, credentials and provider approval checks on the executing machine. Follow the [provider boundary](agent-execution.md#provider-boundary).

### Monorepo boundaries

Extend the existing [pnpm workspace](../pnpm-workspace.yaml) with [workspace dependencies](https://pnpm.io/workspaces). Use one lockfile and the existing TypeScript and dependency checks. Keep the desktop at the repository root during migration so its build, release and signing paths remain stable. Extract a package when a second consumer needs it.

| Location          | Owns                                                                                                                                                                       | Existing starting point                                                                                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/shared` | Portable domain rules, command and response schemas, events, error codes, shared message keys. Infer wire types from schemas.                                              | [Decisions](../src/shared/work/decision.ts), [revisions](../src/shared/work/revision.ts) and portable parts of [workspace types](../src/shared/workspace/bridge.ts)                     |
| `packages/host`   | Node runtime, authorized workspace operations, remote API, SQLite, queue, provider adapters and filesystem policy.                                                         | [WorkspaceHost](../src/main/workspace/host.ts), [chat](../src/main/chat/chat-service.ts), [dispatcher](../src/main/work/dispatcher.ts) and [validation](../src/main/work/validation.ts) |
| `packages/client` | Typed requests, connection lifecycle, subscriptions, refresh, pending commands and consistent error handling. Accept transport and credential storage at the app boundary. | [Workspace queries](../src/renderer/shared/workspace/useWorkspaceQuery.ts) and the portable operations currently exposed by preload                                                     |
| Desktop at root   | Electron lifecycle, typed preload, native file dialogs, local credential storage, React DOM, Three.js and desktop navigation.                                              | [IPC handlers](../src/main/workspace/workspace-ipc.ts) and [preload](../src/preload/index.ts)                                                                                           |
| `apps/server`     | Headless startup, data directory, device management, health checks and shutdown.                                                                                           | Reuse the host startup path. The [eval runtime](../evals/runtime/office.ts) already exercises the services without Electron.                                                            |
| `apps/mobile`     | React Native with Expo development builds, navigation, native lists and composer, camera, media picker, secure storage and notifications.                                  | New native screens consuming the shared client                                                                                                                                          |

Enforce dependencies in [architecture checks](../.dependency-cruiser.cjs). Host and client depend on shared. Shared stays free of Node, DOM, Electron and React Native. Hosts never import client views. Mobile never bundles host code. Both UI stacks share behavior and language resources where the meaning matches. Each owns its controls, gestures, layout and accessibility. Follow [Expo's monorepo guidance](https://docs.expo.dev/guides/monorepos/) and verify one React instance per app and compatible native dependencies.

**Example change.** Both clients submit the existing [`answerTicket` command](../src/shared/work/board.ts) with the displayed revision. The local adapter calls the host directly. The remote adapter serializes that same command. Both reach the same permission check, decision rule and database write. The client refreshes after a conflict. Each UI owns the way it presents the updated result.

Keep the current preload interface as a compatibility adapter while migrating one operation at a time. Never publish the entire bridge as a network API. A purely desktop action such as opening Finder stays in Electron. A new workspace action needs one schema, one handler and one behavior test exercised against both adapters.

## Rules for simultaneous clients

- **Address work explicitly.** Key navigation, cache entries, subscriptions and pending commands by host ID and workspace ID. Every host can have an office called `home`. Replace the global active office in [the host](../src/main/workspace/host.ts) with a selection per client. Keep the [existing selection](../src/main/workspace/directory.ts) as the initial desktop preference. Check the original scope on every command and discard late responses after a switch. Isolate unsent drafts and staged uploads by device. Keep existing desktop drafts.
- **Keep the API narrow.** Use explicit operations over HTTPS and [WebSocket](https://reactnative.dev/docs/network#websocket-support) events for live updates. Start with a protocol version and supported operations. A client on an incompatible version should show which side needs an update. Validate inputs and results. Expose bounded pages of chats and tickets instead of sending the entire board on every change. Subscribe before reading a snapshot, coalesce invalidations and refresh after reconnect or foregrounding.
- **Make retries predictable.** Reuse message IDs and ticket revisions. Record a command ID and its accepted result with the state change in SQLite. Retrying the same command returns the recorded outcome. Reject reuse with a changed payload. When two devices approve a version, the first valid answer wins and the other sees the updated ticket. If an external effect is uncertain, reconcile the recorded run before offering retry. Offline clients can save drafts but never silently submit them.
- **Enforce access on the host.** Authorize requests, events and subscriptions against device and workspace grants. Restrict Office Bot tools for phone-originated chat too, including delegated actions. A hidden settings button cannot enforce this. Agent work can still change files through the host CLI under its existing execution policy. Explain that during pairing. Keep ticket approval distinct from provider permission and permanent project access. Show where a blocked provider request must be resolved. Follow [OWASP's API](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) and [WebSocket guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html).
- **Keep machines separate.** A host can list configured projects by ID and label. Resolve paths on the host. Upload selected files explicitly with size limits and workspace ownership checks. Remote messages cannot instruct Electron to open local paths, invoke arbitrary IPC or launch a local CLI. Keep session secrets out of renderer state, URLs, logs and notifications.

## Delivery order

Each stage ends in a demonstration. Split mechanical file moves from behavior changes. Keep local-only operation available throughout.

### 0 · Prove the connection first

Add a minimal [Expo development build](https://docs.expo.dev/develop/development-builds/introduction/) and a Node endpoint serving synthetic data. Use the existing pnpm workspace. Start the shared pairing and connection code here. Test QR and paste, confirmation, one authenticated read, one live update and revocation. No CLI, project data or production credentials are needed.

**Exit test.** On physical iOS and Android devices, connect to a Mac and a Linux machine from outside their LAN. Record setup steps, elapsed time and failure messages. Repeat after changing networks. Use the results to decide whether the pilot route is sufficient before building more screens.

### 1 · Extract the host while keeping the desktop working

Separate the portable handlers from Electron in small moves. Start with chat and tickets. Reuse the same startup and shutdown logic in the embedded host and Linux service. Move existing sources with their tests. Update boundary rules, project instructions, eval imports and packaging paths in the same moves. Preserve the existing profile and database locations.

**Exit test.** Run the same conversation, ticket and scheduled job with simulated providers on both entry points. Restart during work, preserve the interrupted state and reject a second process opening the same profile. Check a disposable copy of a pre-migration desktop profile. With remote access disabled, no network listener starts.

### 2 · Deliver one real conversation end to end

Connect the stage 0 client to the real host, replacing only the synthetic endpoint. Add remote workspace creation and selection to desktop without requiring a local provider login. Select a provider already configured on the Linux host. Ship one read and send path from the native composer to the existing host chat service. Use a disposable office and verify an actual Codex exchange after deterministic tests.

**Exit test.** Send a message from the phone and disconnect after the host accepts it but before the reply arrives. Reopen on both clients. Verify a single provider run, identical history and a completed reply. Repeat against Linux while the Mac is off. Revoke the phone while its socket is open.

### 3 · Manage tickets and unblock agents

Add the native ticket list, filters, details, create, edit, assign, start, pause, comment, answer, approve and request changes. Complete chat history, streaming, stop and attachments. Use native navigation, keyboard handling, accessible actions and a clear pending state. Keep English and Polish support.

**Exit test.** Start a task from the phone, answer an agent and review a specific result. Race an approval against a revision on desktop, then reconnect with the old screen open. Only a current decision can continue work. Switch between hosts that both have `home` and `TASK-1` and verify drafts, attachments and activity stay separate.

### 4 · Complete the remote desktop experience

Extend the existing desktop UI to remote teams, workflows, review, project selection and the 3D view. Surface the host's schedule time zone. Mark operations requiring physical host access clearly.

**Exit test.** Create an office on Linux from desktop, assign a host project, pair the phone, run a scheduled workflow and quit desktop. Answer the ticket on mobile. Reopen desktop and verify the outcome and office activity. Removing the saved connection must leave the Linux office running.

### 5 · Prepare distribution and notifications

Document Linux service installation, upgrades, backup and recovery. Exercise mixed client and host versions and handle lost devices. Verify signed desktop packaging and native builds. Evaluate push delivery separately for self-hosted offices, including the service that holds delivery credentials. Keep notification content minimal and fetch the result after authorization.

**Exit test.** A fresh installation can follow the setup guide. A returning owner reconnects without pairing again. Opening a notification after access was revoked reveals no office data. Verify recovery after host restart, interrupted upload and a failed upgrade.

## What stays out of the first release

Shared ownership between different people, replication between hosts, automatic migration of local repositories, offline execution queues, a hosted Office Bot account service and a mobile workflow editor can wait. A new remote workspace starts with the projects and CLI access available on that host.
