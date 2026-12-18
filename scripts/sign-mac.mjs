import { execFileSync } from "node:child_process";
import { join } from "node:path";
import process from "node:process";
import builder from "electron-builder";
import pkg from "../package.json" with { type: "json" };

import { checkApp } from "./check-mac.mjs";
import { imageName, verifyImage } from "./mac-image.mjs";

const { build } = pkg;
const output = join(build.directories.output, "signed");
const identity = process.env.CSC_NAME?.toUpperCase();
const identities = execFileSync(
  "security",
  ["find-identity", "-v", "-p", "codesigning"],
  { encoding: "utf8" },
);
if (
  !identity ||
  !/^[A-F0-9]{40}$/.test(identity) ||
  !identities.includes(identity + ' "Developer ID Application:')
) {
  throw new Error(
    "Set CSC_NAME to a valid Developer ID Application certificate fingerprint.",
  );
}

const { Arch, Platform } = builder;
await builder.build({
  targets: Platform.MAC.createTarget("dmg", Arch.arm64, Arch.x64),
  publish: "never",
  config: {
    directories: { output },
    forceCodeSigning: true,
    mac: { identity, hardenedRuntime: true, notarize: false },
  },
});

for (const arch of ["arm64", "x64"]) {
  const image = join(output, imageName(arch));
  execFileSync("codesign", ["--sign", identity, "--timestamp", image]);
  await verifyImage(image, (app) => checkApp(app, arch));
}
