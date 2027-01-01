# Third-party notices for Office Bot 0.1.0

The MIT license in LICENSE covers original Office Bot code. Third-party components retain their copyright, license and warranty terms. No trademark rights or endorsement are implied. In the installed app, choose **Show Package Contents → Contents → Resources** to find the files named here. They are outside app.asar.

## Electron and FFmpeg

Electron 43.9.2 ships with its MIT notice in `LICENSE.electron.txt`. See `LICENSES.chromium.html` for Chromium 150.0.7871.250, Node.js, framework dependencies and other included notices. Keep both files with the application.

Office Bot uses FFmpeg through Electron’s dynamically linked `libffmpeg.dylib`. FFmpeg is distributed under the GNU Lesser General Public License version 2.1 or later, without warranty. See `licenses/LGPL-2.1.txt` and `licenses/FFmpeg-CREDITS.txt`. You may modify and replace the library with an interface-compatible version and reverse engineer the application to debug those modifications.

Obtain `Office-Bot-0.1.0-FFmpeg-source.tar.gz` alongside either DMG from the same distributor. The archive includes the [Chromium fork at ad41607](https://chromium.googlesource.com/chromium/third_party/ffmpeg/+/ad41607c61898cf7150e0fb20fe4bbabd44922a3/), [all five Electron patches](https://github.com/electron/electron/tree/v43.9.2/patches/ffmpeg), their order, build settings and instructions in README.md. Office Bot makes no further source changes. The LGPL grant does not establish rights to use patented codecs in every jurisdiction.

## Self-hosted and mobile source previews

Desktop Wi-Fi sharing creates a local certificate with [node-forge](https://github.com/digitalbazaar/forge) under its BSD-3-Clause option. See `licenses/main.json`. The Android client uses [OkHttp](https://square.github.io/okhttp/) under Apache-2.0.

The Node server build produces `out/server/licenses.json`, including notices for the bundled WebSocket and QR code libraries. Keep the inventory with the server. The React Native source uses Expo, React Native and Feather icons from Expo Vector Icons. Preserve the upstream packages' license files and generate a complete native dependency inventory before distributing signed mobile builds.

## JavaScript and CSS

The build produces `licenses/main.json`, `licenses/preload.json` and `licenses/renderer.json`. Look up a module by name and version. The `identifier` field gives the declared license and `text` gives its terms where included upstream. These inventories describe bundled modules. An empty inventory means the bundler identified no packages in that output.

Additional notices in `licenses/` cover separately supplied texts, generated code and code nested inside other packages.

| Component                                                                                                                               | Notice and scope                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [React Three Fiber 9.8.2](https://github.com/pmndrs/react-three-fiber/blob/v9.8.2/LICENSE)                                              | `react-three-fiber.txt`, MIT, Poimandres. Upstream license supplied separately from npm.        |
| [React Resizable Panels 3.0.6](https://github.com/bvaughn/react-resizable-panels/blob/43a071df6bb96d54e8b81a6be0e2d453af45cc4b/LICENSE) | `react-resizable-panels.txt`, MIT, Brian Vaughn. Upstream license supplied separately from npm. |
| React, React DOM, Scheduler and React reconciler code within Fiber                                                                      | `React.txt`, MIT, Meta Platforms, Inc. and affiliates                                           |
| Tailwind CSS                                                                                                                            | `Tailwind.txt`, MIT, including generated CSS                                                    |
| Lucide React                                                                                                                            | `Lucide.txt`, ISC and the included Feather MIT notice                                           |
| DOMPurify                                                                                                                               | `DOMPurify-Apache-2.0.txt`. Office Bot uses the Apache-2.0 option.                              |
| Three.js                                                                                                                                | MIT in renderer.json, plus the upstream MaterialX disclaimer in `MaterialX.txt`                 |
| TypeScript helpers                                                                                                                      | tslib 0BSD in renderer.json and `tslib-CopyrightNotice.txt`                                     |
| Build helpers and generated runtime code                                                                                                | MIT notices in `Vite.txt`, `Rollup.txt`, `esbuild.txt` and `Babel.txt`                          |

Keep the full inventories including the BSD terms for diff and highlight.js, the ISC notice for @ungap/structured-clone and the remaining module notices. Development tools and platform variants in the lockfile are not an inventory of the shipped application.

## Artwork

- The [OpenAI](https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.107.0/icons/openai.svg) and [Claude](https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.107.0/icons/claude.svg) provider icons come from Lobe Icons 1.107.0. See `licenses/lobe-icons.txt` for the LobeHub MIT notice.
- Kenney’s Cube Pets 1.0 and palette, Furniture Pack 1.0, and the Open Barn by Quaternius are [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). See `licenses/models/SOURCES.md` for sources and adaptations, `licenses/models/pets/cube-pets-license.txt` and `licenses/models/room/furniture-license.txt` for original notices.
- The five project portraits depict the corresponding Cube Pets characters. The application icons in `build/icon.png`, `build/mac-icon.png` and `src/renderer/public/icon.png` are project branding assets supplied by the project owner. The owner confirmed rights to the project artwork. The project does not claim ownership of the underlying CC0 models. The original icon design files and portrait rendering steps are not recorded here.
- The repository’s demo media shows Office Bot using synthetic examples. The walkthrough records a furnished demo office with simulated CLI replies. The social preview uses the application icon and project portraits. Provider names and icons identify integrations only. Fonts come from the system.

## Separately installed software

Codex CLI and Claude Code are external programs. Their services and accounts have separate terms. Provider tools and their licenses are managed separately from Office Bot.
