import { spawnSync } from "node:child_process";
import { hash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import process from "node:process";
import { afterEach, beforeEach, expect, test } from "vitest";
import { imageName } from "../scripts/mac-image.mjs";

let cwd;
let env;
let decision;
const read = (file) => readFileSync(join(cwd, file), "utf8");
const write = (file, data) => writeFileSync(join(cwd, file), data);
const calls = () => read("calls").trim().split("\n").filter(Boolean);

function run(...args) {
  write("reviews.json", JSON.stringify(decision ? [decision] : []));
  return spawnSync(
    process.execPath,
    [resolve("scripts/release.mjs"), ...args],
    {
      cwd,
      env,
      encoding: "utf8",
    },
  );
}

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "release-test-"));
  // No real commands, credentials or network clients on the child process PATH.
  env = {
    PATH: cwd,
    GITHUB_REPOSITORY_OWNER: "owner",
    GITHUB_RUN_ATTEMPT: "1",
    REVIEWS_FILE: "reviews.json",
    ASC_KEY_FILE: "fixture",
    ASC_KEY_ID: "fixture",
    ASC_ISSUER_ID: "fixture",
    STATUS: "Accepted",
  };
  function fake(command, body) {
    writeFileSync(join(cwd, command), "#!/bin/sh\n" + body + "\n", {
      mode: 0o700,
    });
  }
  fake("git", "echo " + "a".repeat(40));
  fake(
    "codesign",
    "echo 'Authority=Developer ID Application: test Timestamp=now flags=runtime' >&2",
  );
  fake("hdiutil", "exit 0");
  fake("spctl", "echo assess >> calls");
  fake("gh", 'echo "$@" >> calls');
  fake(
    "xcrun",
    `
    echo "$2" >> calls
    case "$2" in
      submit) echo '{"id":"00000000-0000-0000-0000-000000000001"}' ;;
      wait|info)
        if [ "$2" = wait ] && [ -n "$INTERRUPT" ]; then exit 1; fi
        printf '{"id":"%s","status":"%s"}' "$3" "$STATUS" ;;
      staple) echo ticket >> "$3" ;;
      validate) exit 0 ;;
      *) exit 1 ;;
    esac`,
  );
  write("calls", "");
  mkdirSync(join(cwd, "release/signed"), { recursive: true });
  for (const arch of ["arm64", "x64"])
    write("release/signed/" + imageName(arch), arch);
  expect(run("manifest").status).toBe(0);
  env.MANIFEST_SHA256 = hash("sha256", read("release/signed/manifest.json"));
  decision = {
    state: "approved",
    user: { login: "owner" },
    environments: [{ name: "apple-notary" }],
    comment: "notarize " + env.MANIFEST_SHA256,
  };
});

afterEach(() => {
  rmSync(cwd, { force: true, recursive: true });
});

test.each([
  "missing",
  "rejected",
  "wrong reviewer",
  "stale digest",
  "rerun",
  "changed x64",
])("%s prevents even the first submission", (failure) => {
  if (failure === "missing") decision = null;
  if (failure === "rejected") decision.state = "rejected";
  if (failure === "wrong reviewer") decision.user.login = "another";
  if (failure === "stale digest")
    decision.comment = "notarize " + "b".repeat(64);
  if (failure === "rerun") env.GITHUB_RUN_ATTEMPT = "2";
  if (failure === "changed x64")
    write("release/signed/" + imageName("x64"), "changed");
  expect(run("notarize").status).toBe(1);
  expect(calls()).toEqual([]);
});

test("an interrupted wait checks the existing ID and never resubmits pending work", () => {
  env.INTERRUPT = "1";
  env.STATUS = "In Progress";
  expect(run("notarize").status).toBe(1);
  expect(run("notarize").status).toBe(1);
  expect(calls()).toEqual(["submit", "wait", "info"]);
  expect(existsSync(join(cwd, "release/final"))).toBe(false);
});

test("rejection prevents stapling and the next submission", () => {
  env.STATUS = "Invalid";
  expect(run("notarize").status).toBe(1);
  expect(calls()).toEqual(["submit", "wait"]);
});

test("only accepted images produce new hashes and an explicitly requested draft", () => {
  const result = run("notarize");
  expect(result.status, result.stderr).toBe(0);
  expect(calls()).toEqual([
    "submit",
    "wait",
    "submit",
    "wait",
    "staple",
    "staple",
    "validate",
    "assess",
    "assess",
    "validate",
    "assess",
    "assess",
  ]);
  const data = read("release/final/manifest.json");
  for (const { file, arch, sha256 } of JSON.parse(data).images) {
    expect(read("release/signed/" + file)).toBe(arch);
    expect(sha256).toBe(hash("sha256", arch + "ticket\n"));
  }
  expect(run("draft", env.MANIFEST_SHA256).status).toBe(1);
  expect(run("draft", hash("sha256", data)).status).toBe(0);
  expect(calls().filter((call) => call.startsWith("release"))).toEqual([
    expect.stringContaining(" --draft "),
  ]);
});
