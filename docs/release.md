# Preparing an Office Bot release

## Start with a source preview

1. Review the tree, license notices, contributor credits and contact details. If the development repository contains private history or personal author addresses, start the public repository from a reviewed snapshot with a public author identity. Do not mirror the development remote. `export-ignore` only affects archives.
2. Run the checks below. Export the verified tree, unpack it into an empty directory and follow [Run on macOS](../README.md#run-on-macos) there. Check the archive for secrets, internal research, test profiles and machine-specific paths. Scan the new repository before making it public.
3. Enable Issues and [private vulnerability reporting](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository). Upload [the repository preview image](media/github-preview.png) under repository settings. Verify the README, links and animation on GitHub.
4. Invite a small group of Mac users to [try the morning brief](../README.md#try-a-morning-brief) with sample data. Ask where they got stuck, whether they found the output and how they stopped the schedule. Collect the OS, processor and CLI version. Keep private data out of feedback.
5. The preview walkthrough uses Codex. Review [Claude Code authentication and integration terms](https://code.claude.com/docs/en/legal-and-compliance) before offering the Claude subscription integration to others.

```sh
mkdir -p release
git archive --format=zip --prefix=office-bot/ --output=release/office-bot-source.zip HEAD
shasum -a 256 release/office-bot-source.zip
```

## Distributing macOS builds

A source preview can ship independently of a disk image. For public downloads, complete the signing, [notarization](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution) and downloaded-image checks below.

## Build and review

Use a reviewed commit on protected `main` in a personal repository. Require review of changes to the workflows, release scripts, dependencies and lockfile. Allow only the reviewed actions pinned by commit. Restrict default token permissions to read. Keep signing and Apple credentials out of repository and organization secrets, caches, self-hosted runners and PRs. Never enable debug tracing with credentials present.

1. Choose a new semantic version in `package.json`. Update the changelog, notices and matching FFmpeg source kit. Reserve `v<version>` for this commit. Check for an existing tag, draft or release before starting. Never reuse an issued version.
2. Run the [packaging checks](mac-packaging.md) on a clean checkout. Use `pnpm test:desktop arm64` or `pnpm test:desktop x64` on a supported Mac. The command packages a separate inspector-enabled app, launches it on a disposable profile with simulated providers and checks the Electron main process architecture. A translated x64 run on Apple Silicon still needs Intel coverage.
3. Pull requests and pushes to `main` run on Ubuntu. They scan Git history with Gitleaks, verify the pinned toolchain and frozen install, audit dependencies, run `pnpm check` and build the app. High and critical audit findings block CI. Review lower severities separately.
4. To test a candidate before signing, choose **Actions → Check desktop app → Run workflow** and select the branch. Linux runs the static checks once. Both macOS runners run the tests on their own architecture, verify the build, package contents, licenses, ASAR integrity, fuses and signatures, then run the desktop suite with simulated providers. Local runs save screenshots for review. CI captures the failure state only and uploads no artifacts during a manual check. Never upload test profiles or logs. Investigate scan failures privately and rotate exposed credentials.
5. Before dispatching a release, confirm authorization to store the code and builds on GitHub. People with repository read access may be able to download workflow artifacts, including signed images. Keep unreleased material private. Use the local procedure if this visibility is inappropriate.

## Configure the gates

Create [protected environments](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) for `mac-sign` and `apple-notary`. Restrict both to the protected `main` branch. Require the repository owner as sole reviewer and disable admin bypass. Allow the owner to review their own dispatch. Verify enforcement with dummy data before provisioning keys. If the plan or repository cannot enforce this, keep keys offline and use the local procedure.

- In `mac-sign` store `MAC_CERT_P12_BASE64` and `MAC_CERT_PASSWORD` for one Developer ID Application identity and private key. Use a unique export password.
- In `apple-notary` store `ASC_P8_BASE64`, `ASC_KEY_ID` and `ASC_ISSUER_ID` for a dedicated App Store Connect team API key. Keep secure backups. Encode files as single-line Base64 in a trusted environment. Never print or commit values.

The owner dispatches **Prepare macOS release** once on the selected commit. Check the SHA shown by GitHub. Each job uses a fresh runner. The build reuses the check workflow and transfers the compiled output from arm64. The signing job installs locked dependencies before importing the certificate into a short-lived keychain, signs both apps with hardened runtime and both DMGs with timestamps, and inspects the mounted images. The builder has automatic notarization disabled. The keychain and key files are removed on exit. Only compiled output (two days), signed images and manifest, and final images and manifest (seven days each) are retained.

## Authorize one Apple submission per image

Review the signed manifest in the job summary. Verify the commit, version, both architectures, filenames and SHA-256 values against the signed artifact. Review the intended upload with the owner. Stop on any discrepancy.

Only the owner may approve deployment to `apple-notary`. The approval comment must be exactly `notarize <manifest-sha256>` using the 64 lowercase hexadecimal digits displayed for the **signed manifest**. Reject or leave pending to withhold permission. The [run review history](https://docs.github.com/en/rest/actions/workflow-runs#get-the-review-history-for-a-workflow-run) must contain a single matching approval for this environment. Failure to read or verify it stops the job. No job has repository write access.

The Apple runner installs no project dependencies and launches no app. It recomputes both hashes and the manifest from its checkout and downloaded images before the first upload. It checks each image again immediately before submission. It records the submission ID before waiting, checks that ID after a failed wait and stops on any unresolved result. Only two matching `Accepted` results allow stapling, validation, deep signature and Gatekeeper checks and a new final manifest. Download the `stapled` artifact and verify the **new** hashes. Perform clean-profile installation and launch tests on both architectures and the minimum supported macOS.

## Interruption or rejection

Do not rerun or redispatch to retry an uncertain upload. Workflow reruns are disabled by the job conditions. A fresh dispatch creates a distinct build. Recover the ID from the log or privately inspect `xcrun notarytool history --keychain-profile "$PROFILE"`. Match the filename and upload time. If ambiguous, stop and resolve with the owner. Use `xcrun notarytool info "$ID" --keychain-profile "$PROFILE"` or `wait` for that ID. A pending submission needs no further upload. For an invalid result inspect `notarytool log` privately. Correct the cause and obtain a new decision for any new submission. For accepted work continue locally with the matching original bytes. Never delete the submission marker to force a retry.

## Local procedure

Use a trusted Mac with an isolated account, locked keychain and a clean checkout. Keep the API key offline during builds. Use a dedicated Keychain profile with `xcrun notarytool store-credentials` following [Apple’s notarization workflow](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow). Avoid shell history, command tracing and shared directories for credentials. Do not run the CI keychain script on a personal account.

1. Verify `git status --porcelain` is empty, the remote and commit are correct and no old output is present. Use the pinned tools, `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm build`, `pnpm package` and the desktop suite. Set `CSC_NAME` to the certificate fingerprint and run `pnpm package:mac:signed`. Lock the signing keychain. Run `node scripts/release.mjs manifest`. Preserve an independent read-only copy of the signed manifest.
2. Obtain an explicit owner decision for the commit, version, architectures and both signed hashes. Without that decision, or on refusal, stop. Before any upload compare `git rev-parse HEAD`, `shasum -a 256 release/signed/manifest.json` and `shasum -a 256 release/signed/*.dmg` to the approved values. Check both images with `codesign --verify --strict`. Stop if anything changed.
3. For each authorized, previously unsubmitted image, verify its hash again and run `xcrun notarytool submit "$IMAGE" --keychain-profile "$PROFILE" --output-format json`. Preserve the ID privately. Run `xcrun notarytool wait "$ID" --keychain-profile "$PROFILE" --output-format json`. Follow the interruption procedure if needed.
4. After both acceptances, copy the approved originals into an empty `release/final`. Run `xcrun stapler staple` and `xcrun stapler validate` on each copy. Verify each DMG with `codesign --verify --strict` and `spctl --assess --type open --context context:primary-signature`. Mount read-only, run `codesign --verify --deep --strict` and `spctl --assess --type execute` on the app, then eject. Generate the final manifest with `node scripts/release.mjs final-manifest`. Record the final hashes and repeat installation tests. Lock the keychain and securely remove temporary credentials.

## Draft and withdrawal

Only with separate authorization to upload the final files, verify `gh repo view`, the remote commit, version and absence of an existing tag or release. Place the two stapled DMGs and their final manifest in `release/final`. Run `node scripts/release.mjs draft <final-manifest-sha256>` on the reviewed Mac. This checks the files again and requests a GitHub Release draft. Inspect the draft before any retry. Add the reviewed release notes, checksums, license materials and corresponding FFmpeg source archive under the same authorization. Publication requires a separate owner decision.

For a defective candidate stop the workflow and quarantine the draft and artifacts. For a published defect notify the owner, preserve identifiers, hashes and evidence, and obtain authorization to withdraw affected downloads and publish a warning. Point users to the last verified compatible version. Back up profiles first and check database compatibility before downgrading. Never move a published tag. Ship the fix under a new version with fresh checks, signatures, notarization and decisions.
