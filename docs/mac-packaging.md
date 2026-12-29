# macOS packaging

Use the Node version from `.node-version` and the pnpm version from `package.json`. Run `pnpm install --frozen-lockfile` and `pnpm check`. The app version in `package.json` determines the display version and DMG filenames. Use a new version for each release. Electron Builder may append the CI build number to the bundle version.

- `pnpm package` builds an unpacked application for the host. On macOS, `pnpm test:desktop` then repackages the build under `release/desktop/` with the Node inspector enabled for Playwright. Keep that directory out of distribution.
- `pnpm package:mac` builds both trial DMGs under `release/`. The apps are signed ad hoc. The images are unsigned. Gatekeeper can reject these builds.
- `pnpm package:mac:signed` requires a Developer ID Application certificate with its private key in the signing keychain. Set `CSC_NAME` to the certificate's SHA-1 fingerprint. Use a trusted macOS signing environment. The command builds both architectures in `release/signed/`, enables Hardened Runtime and checks nested signatures, Developer ID and timestamps. It signs and verifies the disk images. The command never submits an image for notarization or publishes artifacts.

Mount each image read-only and verify the installed copy in Applications on a fresh profile. Check the process architecture independently. Record translated x64 runs separately from native Intel runs. Recompute SHA-256 after any change to an image.

Review `Resources/THIRD_PARTY_NOTICES.md`, the generated bundle inventories in `Resources/licenses/` and the corresponding FFmpeg source and patches before distribution. Refresh them when dependencies change. The optional Cua desktop driver is omitted from packaged apps. To test Office Bot’s own Computer Use feature on macOS, run `node scripts/install-computer-use.mjs` explicitly before `pnpm dev`. Normal startup leaves the driver untouched. Computer Use preferences are preserved.

## Distribution materials

Supply the [FFmpeg source kit](ffmpeg.md) and its checksum alongside both images. Compare the packaged notices with the exact source checkout and generated inventories. Keep all of the following outside ASAR under `Contents/Resources/`.

- `LICENSE`, `THIRD_PARTY_NOTICES.md`, `LICENSE.electron.txt` and `LICENSES.chromium.html`
- `licenses/{main,preload,renderer}.json` from the build and `licenses/Tailwind.txt` from the installed package
- Every text file from `build/licenses/` under `licenses/`, including LGPL, FFmpeg credits and the supplemental runtime notices
- `licenses/models/SOURCES.md`, `licenses/models/pets/cube-pets-license.txt` and `licenses/models/room/furniture-license.txt`

Verify that no driver is present. If adding one, first verify all linked dependency licenses for both slices and include the Cua notice and dependency texts. Confirm provider availability, codec rights and installer status before updating the README. Check the planned repository, Releases link, private reporting channel, issue forms, rendered media and asset downloads once available. Use the [social preview](media/github-preview.png) for the repository card.
