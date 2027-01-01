# Run a private office and connect a phone

This source preview is for one owner using trusted devices. Choose the computer that will run the agents. It keeps the database, project files, CLI credentials and schedules. A Linux host can keep working when both clients quit. An embedded office needs an awake computer with Office Bot running. A separate office starts empty. No database or project sync runs between computers.

## Pair over Wi-Fi

Use this route for an office running inside the desktop app. You need a trusted local network that lets devices talk to each other. The computer can also use Ethernet on that LAN. You can leave the router settings alone.

1. Open a terminal in the repository root. Follow [Run on macOS](../README.md#run-on-macos) to sign in to a CLI and start the desktop. Open a local workspace. For a test office choose **Workspace** and **Ask when needed** under **Agent access**.
2. Connect your phone to the same Wi-Fi and [install the phone app](#install-the-phone-app). Leave the desktop and Metro running.
3. On the computer click the workspace icon at the top left → **Connections → Devices → Pair a phone**. Allow local network access if prompted. If you already share through a proxy, read [switching routes](#switching-routes) first.
4. In Office Bot on the phone tap **Scan QR code**. Allow camera and local network access if prompted. Scan the code in the desktop window. The office opens automatically. The terminal QR from Metro opens the development build and cannot pair an office.
5. Check that the phone appears under **Paired devices**. Create a backlog ticket on the phone and check it on the computer. Reopen the mobile app to check reconnection.

**Keep the QR private.** Anyone who can reach the computer and scan the code first gets access to this office, including the ability to start agents. The code works once for up to two minutes. Close the pairing dialog to cancel a visible Wi-Fi invitation. Under **Devices**, use **Revoke** to remove a paired phone.

![Local pairing in the desktop Devices tab](media/wifi-pairing.png)

## Install the phone app

The source preview uses a native [Expo development build](https://docs.expo.dev/guides/local-app-development/). Expo Go lacks the native Wi-Fi module. From the repository root, run `pnpm install --frozen-lockfile` after updating the checkout. Use a second terminal for the phone while the desktop stays open.

### iPhone with a free Apple Account

You can test pairing, chats, tickets and live updates on your iPhone with an [Apple Personal Team](https://developer.apple.com/help/account/basics/about-your-developer-account/#enable-a-personal-team-in-xcode). Push notifications are off by default. You do not need a paid membership, an Expo account or TestFlight.

1. **Once on the Mac**, install Xcode and open it to finish setup. In **Xcode → Settings → Apple Accounts**, sign in and select your Personal Team. If you have no valid **Apple Development** certificate, use [Manage Certificates → + → Apple Development](https://help.apple.com/xcode/mac/current/en.lproj/dev154b28f09.html). You can close Xcode after this.
2. Connect the unlocked iPhone by USB, trust the Mac and enable [Developer Mode](https://docs.expo.dev/guides/ios-developer-mode/). Keep both devices on the same trusted Wi-Fi.
3. **Install or update**, including after an earlier failed build. Run this from the repository root and select your iPhone. Choose your Personal Team if Expo lists several signing identities.

   ```sh
   pnpm --filter @office-bot/mobile ios --device
   ```

4. Allow any macOS signing prompts. Once Office Bot opens, leave Metro running and [scan the QR in the desktop app](#pair-over-wi-fi).

The command refreshes the generated project in place before running Expo. It removes stale push entitlements and declares the Metro address file (`ip.txt`) as a build output. It disables Xcode's script sandbox for the app target so CocoaPods can write its temporary resource list under `Pods`. The raw `expo run:ios` command skips this refresh on an existing project.

**If installation fails**

- **No code signing certificates** — run `security find-identity -p codesigning -v` on the Mac. Look for an Apple Development identity. If missing, complete step 1 and retry.
- **Bundle identifier unavailable** — set a unique ID in `apps/mobile/.env.local`, for example `OFFICE_IOS_BUNDLE_ID=com.example.myoffice` with your own identifier. Run the install command again. Keep the same ID for updates. A different ID installs a separate app that needs pairing again.
- **Personal Team does not support Push Notifications** — remove any `OFFICE_IOS_PUSH=1` override from the shell and local environment files, then use the install command above. Android notification settings are independent.
- **App stops opening after a week** — Apple Personal Team profiles expire after seven days. Reconnect by USB and run the same install command to renew the profile.

### Android

Install the Android toolchain, enable [USB debugging](https://developer.android.com/studio/run/device), connect by USB and authorize the computer. If you generated an Android project before Wi-Fi pairing, refresh it with `pnpm --filter @office-bot/mobile exec expo prebuild --platform android --no-clean`.

```sh
pnpm --filter @office-bot/mobile android --device
```

### Later launches

Run `pnpm mobile` and open Office Bot on the phone. Keep Metro on a trusted development network. The development build must reach Metro to load its code, separately from the connection to the office. The repository does not ship a signed mobile app.

To pair another workspace, tap the current office name and choose **Connect another office**. A Personal Team profile hides the push registration button.

<img src="media/mobile-offices.png" alt="Offices menu in a component preview with a simulated Personal Team profile" width="393" />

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
3. **Chats** lets you select an agent, send a message or file, follow a reply and stop it. **Tickets** prioritizes pending questions. Create, edit, assign, start, pause, comment and respond to a specific result. Check the destination below the agent’s name. If the desktop moves the conversation while you type, review the new destination before sending. A provider permission request still requires desktop. A phone can trigger real changes through the office's agents.
4. Tap the office header to add or switch offices. A phone grant applies to a single office. Each upload is limited to 6 MiB over the remote connection. Draft text is kept in memory during editing. Do not rely on unsent edits surviving navigation or restart. Commands are never queued for automatic delivery while offline.

![Devices in an example office after pairing a phone on a loopback test host](media/remote-devices.png)

Optional ticket notifications need a development or production build configured with your Expo project and [push credentials](https://docs.expo.dev/push-notifications/push-notifications-setup/). On iOS, only teams with the push capability should set `OFFICE_IOS_PUSH=1` in `apps/mobile/.env.local` and rebuild. The iPhone app checks the installed profile before offering registration. No credentials ship with the project. Enabling notifications sends a device token, generic alert and routing IDs to the [Expo push service](https://docs.expo.dev/push-notifications/sending-notifications/). Opening an alert fetches the ticket with the current grant. Delivery is best effort. Check Tickets for pending work.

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
