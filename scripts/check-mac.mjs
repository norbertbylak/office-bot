import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { hash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { getRawHeader, listPackage, statFile } from "@electron/asar";
import { FuseV1Options, getCurrentFuseWire } from "@electron/fuses";
import pkg from "../package.json" with { type: "json" };

const { build } = pkg;

function checkResources(resources) {
  const notices = [
    "LICENSE",
    "THIRD_PARTY_NOTICES.md",
    "LICENSE.electron.txt",
    "LICENSES.chromium.html",
    "licenses/LGPL-2.1.txt",
    "licenses/Tailwind.txt",
    "licenses/react-three-fiber.txt",
    "licenses/react-resizable-panels.txt",
    "licenses/models/SOURCES.md",
    "licenses/models/pets/cube-pets-license.txt",
    "licenses/models/room/furniture-license.txt",
  ];
  for (const file of notices) {
    assert.ok(readFileSync(join(resources, file), "utf8").trim(), file);
  }
  for (const name of readdirSync("build/licenses")) {
    if (!name.endsWith(".txt")) continue;
    const source = readFileSync(join("build/licenses", name));
    const packaged = readFileSync(join(resources, "licenses", name));
    assert.ok(
      source.length > 0 && source.equals(packaged),
      "Mismatched license " + name,
    );
  }
  for (const bundle of ["main", "preload", "renderer"]) {
    const inventory = JSON.parse(
      readFileSync(join(resources, "licenses", bundle + ".json"), "utf8"),
    );
    assert.ok(
      Array.isArray(inventory) &&
        (bundle === "preload" || inventory.length > 0),
    );
    for (const item of inventory) {
      assert.ok(item.name && item.version);
      assert.ok(
        item.text?.trim() ||
          ["@react-three/fiber", "react-resizable-panels"].includes(item.name),
        "Missing dependency license",
      );
    }
  }
  for (const name of readdirSync(resources)) {
    assert.ok(
      name.endsWith(".lproj") ||
        ["app.asar", "icon.icns", "licenses", ...notices].includes(name),
      "Unexpected packaged resource",
    );
  }
}

function checkArchive(archive, integrity) {
  assert.equal(integrity.algorithm, "SHA256");
  assert.equal(
    hash("sha256", getRawHeader(archive).headerString),
    integrity.hash,
  );
  const paths = listPackage(archive);
  for (const file of [
    pkg.main,
    "out/preload/index.js",
    "out/renderer/index.html",
  ]) {
    assert.ok(paths.includes("/" + file), file);
  }
  for (const path of paths) {
    const entry = statFile(archive, path.slice(1));
    assert.ok(!entry.link && !entry.unpacked);
    if (path === "/package.json" || entry.files) continue;
    assert.match(
      path,
      /^\/out\/(main|preload|renderer)\/[\w/-]+\.(js|css|html|glb|png)$/,
    );
  }
}

export async function checkApp(app, arch) {
  assert.ok(["arm64", "x64"].includes(arch));
  const contents = join(app, "Contents");
  const executable = join(contents, "MacOS", build.productName);
  const cpu = execFileSync("lipo", ["-archs", executable], {
    encoding: "utf8",
  }).trim();
  assert.equal(cpu, arch === "x64" ? "x86_64" : "arm64");
  execFileSync("codesign", ["--verify", "--deep", "--strict", app]);
  const plist = JSON.parse(
    execFileSync(
      "plutil",
      ["-convert", "json", "-o", "-", join(contents, "Info.plist")],
      { encoding: "utf8" },
    ),
  );
  assert.equal(plist.CFBundleIdentifier, build.appId);
  assert.equal(plist.CFBundleShortVersionString, pkg.version);
  assert.equal(plist.LSMinimumSystemVersion, build.mac.minimumSystemVersion);
  const resources = join(contents, "Resources");
  checkResources(resources);
  checkArchive(
    join(resources, "app.asar"),
    plist.ElectronAsarIntegrity["Resources/app.asar"],
  );
  const wire = await getCurrentFuseWire(app);
  const expected = {
    RunAsNode: "0",
    EnableNodeOptionsEnvironmentVariable: "0",
    EnableNodeCliInspectArguments: "0",
    EnableEmbeddedAsarIntegrityValidation: "1",
    OnlyLoadAppFromAsar: "1",
  };
  for (const [name, value] of Object.entries(expected)) {
    assert.equal(wire[FuseV1Options[name]], value.charCodeAt(0), name);
  }
}

if (import.meta.main) {
  const arch = process.argv[2] ?? process.arch;
  await checkApp(
    join(
      build.directories.output,
      arch === "x64" ? "mac" : "mac-arm64",
      build.productName + ".app",
    ),
    arch,
  );
}
