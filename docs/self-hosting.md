# Run a private office and connect a phone

This source preview is for one owner using trusted devices. Choose the computer that will run the agents. It keeps the database, project files, CLI credentials and schedules. A Linux host can keep working when both clients quit. An embedded office needs an awake computer with Office Bot running. A separate office starts empty. No database or project sync runs between computers.

## Pair over Wi-Fi

Use this route for an office running inside the desktop app. You need a trusted local network that lets devices talk to each other. The computer can also use Ethernet on that LAN. You can leave the router settings alone.

1. Open a terminal in the repository root. Follow [Run on macOS](../README.md#run-on-macos) to sign in to a CLI and start the desktop. Open a local workspace. For a test office choose **Workspace** and **Ask when needed** under **Agent access**.
2. Connect your phone to the same Wi-Fi and [install the phone app](#install-the-phone-app). Keep the desktop app running.
3. On the computer click the workspace icon at the top left → **Connections → Devices → Pair a phone**. Allow local network access if prompted. If you already share through a proxy, read [switching routes](#switching-routes) first.
4. In Office Bot on the phone tap **Scan QR code**. Allow camera and local network access if prompted. Scan the code in the desktop window. The office opens automatically.
5. Check that the phone appears under **Paired devices**. Create a backlog ticket on the phone and check it on the computer. Reopen the mobile app to check reconnection.

**Keep the QR private.** Anyone who can reach the computer and scan the code first gets access to this office, including the ability to start agents. The code works once for up to two minutes. Close the pairing dialog to cancel a visible Wi-Fi invitation. Under **Devices**, use **Revoke** to remove a paired phone.

![Local pairing in the desktop Devices tab](media/wifi-pairing.png)

## Install the phone app

We plan to distribute the iPhone app through TestFlight. Once you have an invitation, install Office Bot from TestFlight and [pair over Wi-Fi](#pair-over-wi-fi).

For Android development, connect your phone by USB with USB debugging enabled and run `pnpm --filter @office-bot/mobile android --device`. Keep Metro running while using the development build.

## Switching routes

A desktop shares through one route at a time. **Stop sharing this computer** turns off the listener for all local offices. Choose **Pair a phone** for Wi-Fi or open **Advanced** to use a private HTTPS address. Pair again when switching routes. Stopping the listener preserves device grants. Revoke old grants before switching if you want to remove access.

When you restart Office Bot it resumes the selected route once a local provider is ready. Keep the computer awake. A local office retains its existing execution settings, including full access if enabled.

## Make the host reachable

For access away from the LAN or for the standalone Linux server, configure a private HTTPS proxy. Skip this section for [local Wi-Fi pairing](#pair-over-wi-fi).

Keep the service on loopback. On the host, forward a **private HTTPS origin** to `http://127.0.0.1:4781`, including WebSocket upgrades. Use a valid certificate and a dedicated origin without a path, redirects or public ingress. Keep request bodies and authorization headers out of proxy logs. Limit network access to your devices.

One option is [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve). Join the host and the clients to your private network. Run `tailscale serve --bg 4781` on the host. Use the resulting HTTPS origin in place of `https://office.example.ts.net` below. The QR code grants access after confirmation. It does not configure the network.

## Choose a host

### Run on Linux

Use a dedicated unprivileged user with a private home folder. Install the Node version from [the version file](../.node-version) and pnpm from [package.json](../package.json). Install and sign in to Codex or Claude Code as the user that runs the service. Configure tools and connectors in that CLI. Verify the executable is on the service's PATH.

From the repository root, build and start the host.

```sh
pnpm install --frozen-lockfile
pnpm build:server
node out/server/index.cjs --origin https://office.example.ts.net --provider codex
```

The default profile is `~/.office-bot` with mode 0700. Use `--data /absolute/private/path` for another profile and include that flag on every control command. Use `--port` to change the loopback port and update your proxy to match. Plain HTTP origins are accepted only for single-machine tests at `http://127.0.0.1:PORT`.

- `--provider claude` changes the default for agents without a saved provider. A new server office starts with **Workspace** and **Ask when needed**. Existing policies are preserved.
- Repeat `--project /absolute/path` for each server directory you want to offer. Use the desktop project picker to add one to a particular office and set its access. Removing a startup option does not revoke existing grants. Review them in Settings. A project list cannot restrict a CLI running with full access.
- `--probe` offers a synthetic office with live updates and mobile pairing. It uses a separate profile under `probe/` and starts no provider or dispatcher. Include `--probe` in the control commands too.

In a second terminal under the same account, request a desktop invitation.

```sh
node out/server/index.cjs invite desktop
```

1. On a new desktop choose **Connect to a server**. In an open office choose the workspace icon → **Connections → Servers**. If you already have a saved server, select **Add a server**. Paste only the invitation JSON.
2. Run `node out/server/index.cjs pending`. Compare the six digits on both screens. Check the role, office and device. Run `node out/server/index.cjs approve CODE` with the matching code. For a mismatch run `node out/server/index.cjs cancel`.
3. Check the server address and time zone in the workspace menu. **New workspace** creates an office on the selected server. Use **Connections → Servers** to switch machines or return to this computer.

The same commands work directly in the foreground server terminal without the Node prefix. The private control socket lives under the profile. Pair a desktop only from the host terminal. It gives the owner administrative access to **all offices** on that host. Remote desktop settings use the host's provider accounts. CLI login, opening host folders and setup must happen on that machine. Remote office deletion and renaming are unavailable in this preview.

### Run in the desktop app

Open the local office. Click the workspace icon → **Connections → Devices → Advanced**. Paste your private HTTPS address and choose **Use HTTPS**. This starts the loopback listener and displays the first invitation. If Advanced is hidden, check [switching routes](#switching-routes).

## Pair an iPhone or Android phone

For direct access, follow [Pair over Wi-Fi](#pair-over-wi-fi). For proxy access, [install the phone app](#install-the-phone-app) and join the same private network as the host.

1. Use the invitation already on screen. For another one, choose **Connections → Devices → Pair a phone**. Alternatively use `node out/server/index.cjs offices` and `node out/server/index.cjs invite mobile WORKSPACE_ID` on Linux.
2. On the phone, tap **Scan QR code** or **Paste an invitation** and enter the invitation JSON. A host has one current invitation. It expires after two minutes. Compare the code, then approve on desktop or in the host terminal. Never share the invitation or a screenshot of the code.
3. **Chats** lets you select an agent, send a message or file, follow a reply and stop it. **Tickets** prioritizes pending questions. Create, edit, assign, start, pause, comment and respond to a specific result. Check the destination below the agent’s name. If the desktop moves the conversation while you type, review the new destination before sending. Provider authentication and CLI approvals stay with the host provider. A phone can trigger real changes through the office's agents.
4. Tap the office header to add or switch offices. A phone grant applies to a single office. Each upload is limited to 6 MiB over the remote connection. The phone saves drafts by office, conversation, ticket and question in local secure storage. You can keep writing offline. After reconnecting, wait for the current state before deciding. For an unconfirmed ticket action use **Check delivery** before retrying. Nothing sends automatically.

### Allow a phone to manage an office

Match the device ID under **Chats → Office tools** with **Connections → Devices** on desktop. Choose **Allow management** and confirm the scope. On a standalone host use `node out/server/index.cjs devices` and `node out/server/index.cjs manage DEVICE_ID on`. Grant this only to a trusted owner. The phone can delete tickets, change agent and project access, respond to office permission requests and schedule workflows that execute on the host. Its chat can use the same office tools as desktop.

Use **Stop management** or `node out/server/index.cjs manage DEVICE_ID off` to return to standard phone access. Stopping the listener also clears management. Review previously started work separately. An embedded desktop must confirm workspace and language changes locally. A new office requires a separate pairing.

![Devices in an example office after pairing a phone on a loopback test host](media/remote-devices.png)

Ticket notifications are optional and available on supported builds. Enabling them sends a device token, generic alert and routing IDs to the [Expo push service](https://docs.expo.dev/push-notifications/sending-notifications/). Opening an alert fetches the ticket with the current grant. Check Tickets for pending work.

## Run as a service

After verifying the foreground setup, use the same OS account, profile, executable paths and environment. For example, adapt this systemd user unit in `~/.config/systemd/user/office-bot.service` to the actual installation.

```ini
[Unit]
Description=Office Bot host
After=network.target

[Service]
WorkingDirectory=%h/office-bot
Environment=PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=/usr/bin/node %h/office-bot/out/server/index.cjs --origin https://office.example.ts.net --provider codex
Restart=on-failure
UMask=0077

[Install]
WantedBy=default.target
```

Stop the foreground process. Run `systemctl --user daemon-reload` and `systemctl --user enable --now office-bot`. Check `systemctl --user status office-bot`. For unattended operation ensure the user manager runs after logout. Keep the binary and the generated `out/server/licenses.json` together.

## Recovery

- **Wi-Fi pairing failed.** Check local network permissions, the computer firewall and TCP port 4781. The desktop needs a private IPv4 address on a physical interface. Some guest networks isolate clients. Use a fresh code on a trusted network. After a DHCP address change the phone can also try the Mac’s Bonjour name. If that name is unavailable, scan a new code. Wi-Fi access alone cannot reach your office over cellular.
- **Proxy connection failed.** Check the private network, exact HTTPS origin, certificate, port and WebSocket forwarding. Test with the probe on a separate port or stop the service first. Update the clients and host together if protocol versions differ.
- **Lost device.** In the office's Devices tab revoke the phone. For any Linux grant, run `node out/server/index.cjs devices` then `node out/server/index.cjs revoke ID`. This disconnects its live socket. Forgetting a connection offline removes the local copy only. Review jobs already started and revoke access on the host.
- **Upgrade or recover.** Stop new work, wait for running jobs, then stop the host. Back up the entire private data directory, including SQLite sidecar files, and back up external projects separately. Protect the backup as office data. Keep the previous build. Rebuild, restart and verify the office list, one conversation and the next scheduled run. On failure stop the service and restore the matching profile and build together. Restoring `devices.sqlite` can restore revoked grants. Recheck devices before exposing the service. Never run two copies of a restored host identity.
- **Interrupted run.** Inspect the transcript, project and external effects before retrying. An unchanged retry from the same open ticket or workflow form reuses the submission ID. The host records it alongside the change. Editing the request or reopening the form can start new work.

Run `pnpm check`, `pnpm build`, `pnpm test:server` and `pnpm --filter @office-bot/mobile export` to verify the source and bundles. The [delivery plan](remote-workspaces.md) lists the remaining physical-device and release checks.
