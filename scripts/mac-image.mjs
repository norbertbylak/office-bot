import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pkg from "../package.json" with { type: "json" };

export function imageName(arch) {
  return pkg.build.dmg.artifactName
    .replace("${version}", pkg.version)
    .replace("${arch}", arch)
    .replace("${ext}", "dmg");
}

export function verifySignature(path, app) {
  const args = ["--verify", "--strict"];
  if (app) args.push("--deep");
  execFileSync("codesign", [...args, path]);
  const result = spawnSync("codesign", ["-d", "--verbose=4", path], {
    encoding: "utf8",
  });
  if (
    result.status !== 0 ||
    !result.stderr.includes("Authority=Developer ID Application:") ||
    !result.stderr.includes("Timestamp=") ||
    (app && !/flags=.*\bruntime\b/.test(result.stderr))
  ) {
    throw new Error("Invalid distribution signature on " + path);
  }
}

export async function verifyImage(image, inspectApp) {
  verifySignature(image, false);
  const mount = mkdtempSync(join(tmpdir(), "office-image-"));
  try {
    execFileSync("hdiutil", [
      "attach",
      "-readonly",
      "-nobrowse",
      "-noautoopen",
      "-mountpoint",
      mount,
      image,
    ]);
    try {
      const app = join(mount, pkg.build.productName + ".app");
      verifySignature(app, true);
      await inspectApp(app);
    } finally {
      execFileSync("hdiutil", ["detach", mount]);
    }
  } finally {
    rmdirSync(mount);
  }
}
