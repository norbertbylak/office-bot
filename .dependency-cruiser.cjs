const { readdirSync } = require("node:fs");
const featureNames = readdirSync("src/renderer/features", {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
module.exports = {
  forbidden: [
    { name: "no-cycles", severity: "error", from: {}, to: { circular: true } },
    {
      name: "portable-workspace-client",
      severity: "error",
      from: { path: "^(packages/(shared|client)|apps/mobile)/" },
      to: {
        path: "(^|/)(electron|apps/server|packages/host|src/(main|renderer|preload))(/|$)",
        pathNot: "^src/renderer/public/models/pets/portraits/[a-z]+[.]png$",
      },
    },
    {
      name: "portable-workspace-code",
      severity: "error",
      from: {
        path: "^(packages/(shared|client)|apps/mobile)/",
        // Metro configuration runs in Node before bundling the phone client.
        pathNot: "^apps/mobile/metro[.]config[.]js$",
      },
      to: { dependencyTypes: ["core"] },
    },
    {
      name: "headless-host",
      severity: "error",
      from: { path: "^(packages/host|apps/server)/" },
      to: { path: "(^|/)(electron|apps/mobile|src/(renderer|preload))(/|$)" },
    },
    {
      name: "shared-protocol",
      severity: "error",
      from: { path: "^packages/shared/" },
      to: { path: "^(packages/client|apps)/" },
    },
    ...["main", "preload", "renderer", "shared"].map((layer) => ({
      name: layer + "-boundaries",
      severity: "error",
      from: { path: "^src/" + layer + "/" },
      to: { path: "^src/", pathNot: "^src/(" + layer + "|shared)/" },
    })),
    {
      name: "browser-safe-modules",
      severity: "error",
      from: { path: "^src/(renderer|shared)/" },
      to: { dependencyTypes: ["core"] },
    },
    {
      name: "no-electron-in-ui",
      severity: "error",
      from: { path: "^src/(renderer|shared)/" },
      to: { path: "(^|/)electron(/|$)" },
    },
    {
      name: "ui-kit-is-feature-independent",
      severity: "error",
      from: { path: "^src/renderer/ui/" },
      to: { path: "^src/", pathNot: "^src/renderer/ui/" },
    },
    ...featureNames.map((name) => ({
      name: "feature-" + name + "-is-independent",
      severity: "error",
      from: { path: "^src/renderer/features/" + name + "/" },
      to: {
        path: "^src/renderer/(features|app|demo)/",
        pathNot: "^src/renderer/features/" + name + "/",
      },
    })),
    {
      name: "shared-renderer-is-feature-independent",
      severity: "error",
      from: { path: "^src/renderer/shared/" },
      to: { path: "^src/renderer/(features|app|demo)/" },
    },
    {
      name: "providers-are-storage-independent",
      severity: "error",
      from: { path: "^src/main/providers/" },
      to: { path: "^src/main/(db|chat|memory|work)/" },
    },
    {
      name: "prompt-templates-are-pure",
      severity: "error",
      from: { path: "^src/main/chat/prompts/", pathNot: "\\.test\\.ts$" },
      to: {
        pathNot: "^src/(shared/|main/(chat/prompts/|work/job\\.ts$))",
      },
    },
    {
      name: "work-does-not-depend-on-chat-implementation",
      severity: "error",
      from: {
        path: "^src/main/work/",
        pathNot: "(dispatcher|work-fixture|\\.test)\\.ts$",
      },
      to: { path: "^src/main/(chat/|db/workspace-store)" },
    },
    {
      name: "office-layout-is-platform-independent",
      severity: "error",
      from: {
        path: "^src/renderer/features/office/layout/",
        pathNot: "\\.test\\.ts$",
      },
      to: {
        pathNot: "^src/(shared/|renderer/features/office/layout/)",
      },
    },
    {
      name: "office-motion-is-platform-independent",
      severity: "error",
      from: {
        path: "^src/renderer/features/office/motion/",
        pathNot: "\\.test\\.ts$",
      },
      to: {
        pathNot:
          "^src/renderer/features/office/(motion/|layout/|petInteraction\\.ts$)",
      },
    },
    {
      name: "no-unresolved",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "^apps/mobile/(android|ios|.expo)/" },
    tsConfig: { fileName: "tsconfig.renderer.json" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "default"],
    },
  },
};
