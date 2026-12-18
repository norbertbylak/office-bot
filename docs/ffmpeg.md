# FFmpeg for Office Bot 0.1.0

The companion archive `Office-Bot-0.1.0-FFmpeg-source.tar.gz` serves both macOS disk images. Supply it with the images, under the same access conditions, together with a SHA-256 manifest. Include these instructions as README.md. The binaries use a separate LGPL-2.1-or-later library. Preserve the [LGPL](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.en.html), the credits and the right to replace the library and debug changes. See the [FFmpeg distribution guidance](https://ffmpeg.org/legal.html).

## Exact inputs

- [Electron 43.9.2 DEPS](https://github.com/electron/electron/blob/v43.9.2/DEPS) selects [Chromium 150.0.7871.250](https://github.com/chromium/chromium/blob/150.0.7871.250/DEPS).
- `ffmpeg/` contains the unmodified [Chromium FFmpeg checkout](https://chromium.googlesource.com/chromium/third_party/ffmpeg/+/ad41607c61898cf7150e0fb20fe4bbabd44922a3/), commit `ad41607c61898cf7150e0fb20fe4bbabd44922a3`, Git tree `a9be7747b4fa194379b40c1b4f8a999fcad8dfdf`. Keep its GN files, generated configurations, LICENSE files, `COPYING.LGPLv2.1` and `CREDITS.chromium`.
- `electron-patches/patches` lists the [Electron patches](https://github.com/electron/electron/tree/v43.9.2/patches/ffmpeg) in upstream `.patches` order. One changes the loader path and four are cherry-picks. Office Bot adds no patches.
- `electron-build/` includes Electron’s license, DEPS and the [release](https://github.com/electron/electron/blob/v43.9.2/build/args/release.gn) and [common](https://github.com/electron/electron/blob/v43.9.2/build/args/all.gn) GN arguments for reference. The release configuration sets `is_component_ffmpeg = true`, `ffmpeg_branding = "Chrome"` and `proprietary_codecs = true`. The matching generated headers are under `chromium/config/Chrome/mac/{arm64,x64}` and report `git-2026-05-18-f9a9429269`. Check applicable codec rights separately before distribution.

## Prepare a working copy

Check the archive against the distributor’s SHA-256. Extract it into an empty directory, open the extracted folder in Terminal and run the following once. Keep the unpatched directory for comparison.

```sh
set -e
kit="$PWD"
(cd electron-patches && shasum -a 256 -c SHA256SUMS)
test ! -e patched
cp -R ffmpeg patched
(
  cd patched
  while IFS= read -r patch; do
    git apply --no-index --whitespace=nowarn "$kit/electron-patches/$patch"
  done < "$kit/electron-patches/patches"
)
```

## Build the shared library

Use a separate, large macOS build volume with Xcode, its command-line tools, Python 3, Git and Chromium depot_tools on PATH. The archive supplies FFmpeg and its modifications. The complete Electron/Chromium toolchain and SDKs require additional downloads. Follow the [versioned Electron build prerequisites](https://github.com/electron/electron/blob/v43.9.2/docs/development/build-instructions-gn.md). Use a new directory outside the kit and any existing Git worktree. Keep `kit` set to the absolute path above.

```sh
gclient config --name src/electron --unmanaged https://github.com/electron/electron
git clone --branch v43.9.2 --single-branch https://github.com/electron/electron src/electron
gclient sync -f --with_branch_heads --with_tags
cd src
git -C electron describe --tags --exact-match
```

Confirm the tag is `v43.9.2`. The sync hooks already apply the Electron patches. Compare the patched files before overwriting or editing anything. Stop if the hunks differ. Copy just the source files, preserving checkout metadata. Do not reapply the patches after sync.

```sh
for file in $(grep -h '^+++ b/' "$kit"/electron-patches/*.patch | cut -c7- | sort -u); do
  cmp "$kit/patched/$file" "third_party/ffmpeg/$file"
done
cp -R "$kit/patched/." third_party/ffmpeg/
for cpu in arm64 x64; do
  out="out/Release-$cpu"
  gn gen "$out" --args="import(\"//electron/build/args/release.gn\") target_cpu=\"$cpu\""
  autoninja -C "$out" third_party/ffmpeg:ffmpeg
  file "$out/libffmpeg.dylib"
  otool -D "$out/libffmpeg.dylib"
done
```

Make library changes in `third_party/ffmpeg` and rerun the corresponding build command. Verify the architecture, exported ABI and install name `@loader_path/libffmpeg.dylib`. This procedure targets compatibility. Compiler versions, build profiles and signatures can change the binary hash.

## Try a compatible replacement locally

Quit the app. Work on a separate writable copy of the ad hoc beta and retain the original. Set `app` to the copy and `replacement` to the matching rebuilt library. Replace the nested library, then sign inside out with a local ad hoc identity.

```sh
framework="$app/Contents/Frameworks/Electron Framework.framework"
library="$framework/Versions/A/Libraries/libffmpeg.dylib"
cp "$replacement" "$library"
codesign --force --sign - "$library"
codesign --force --sign - "$framework"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
```

Use a disposable profile for the test. Confirm the running process maps the intended library with `lsof -p PID` and exercise playback. Changing code invalidates its original signature. Local re-signing does not retain the publisher’s identity or notarization. Never distribute the test copy as an official build or disable system protections. Recheck compatibility for a future Developer ID and Hardened Runtime build.

## Refreshing the kit

For a dependency update, resolve the Electron and Chromium DEPS again, export the complete FFmpeg tree and compare its Git tree ID with the commit. Download the matching patch series and GN arguments from that Electron tag. Refresh the license texts, checksums and instructions. Test a clean extraction and patch application, then compare both packaged libraries to the matching Electron distributions before shipping.
