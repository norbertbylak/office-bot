import { execFileSync, spawnSync } from "node:child_process";
import console from "node:console";
import { hash } from "node:crypto";
import {
  appendFileSync,
  copyFileSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import process from "node:process";
import pkg from "../package.json" with { type: "json" };
import { imageName, verifyImage, verifySignature } from "./mac-image.mjs";

const { env } = process;
const signed = join(pkg.build.directories.output, "signed");
const final = join(pkg.build.directories.output, "final");

function sha256(file) {
  if (!lstatSync(file).isFile()) throw new Error("Expected a regular file");
  return hash("sha256", readFileSync(file));
}

function manifest(directory, commit, stage) {
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error("Invalid commit");
  const images = ["arm64", "x64"].map((arch) => {
    const file = imageName(arch);
    return { arch, file, sha256: sha256(join(directory, file)) };
  });
  return (
    JSON.stringify({ commit, version: pkg.version, stage, images }, null, 2) +
    "\n"
  );
}

function record(directory, commit, stage) {
  const data = manifest(directory, commit, stage);
  writeFileSync(join(directory, "manifest.json"), data);
  const summary = data + "Manifest SHA-256 " + hash("sha256", data) + "\n";
  console.log(summary);
  if (env.GITHUB_STEP_SUMMARY) {
    appendFileSync(env.GITHUB_STEP_SUMMARY, "~~~\n" + summary + "~~~\n");
  }
}

function checkedImages(directory, commit, stage, digest) {
  const data = manifest(directory, commit, stage);
  if (
    readFileSync(join(directory, "manifest.json"), "utf8") !== data ||
    hash("sha256", data) !== digest
  ) {
    throw new Error("Manifest or disk image mismatch");
  }
  return JSON.parse(data).images;
}

function authorize(reviews, owner, digest, attempt) {
  const decisions = reviews.filter((review) =>
    review.environments.some(
      (environment) => environment.name === "apple-notary",
    ),
  );
  const [decision] = decisions;
  if (
    attempt !== "1" ||
    !owner ||
    !/^[a-f0-9]{64}$/.test(digest) ||
    decisions.length !== 1 ||
    decision.state !== "approved" ||
    decision.user.login !== owner ||
    decision.comment !== "notarize " + digest
  ) {
    throw new Error(
      "Missing unique owner approval for this manifest or repeated attempt",
    );
  }
}

// Never echo command arguments, provider errors or raw service responses.
function notary(action, value) {
  const result = spawnSync(
    "xcrun",
    [
      "notarytool",
      action,
      value,
      "--key",
      env.ASC_KEY_FILE,
      "--key-id",
      env.ASC_KEY_ID,
      "--issuer",
      env.ASC_ISSUER_ID,
      "--output-format",
      "json",
    ],
    { encoding: "utf8" },
  );
  if (result.status === 0) {
    try {
      return JSON.parse(result.stdout);
    } catch {
      // Submission may have succeeded. Never retry automatically.
    }
  }
  throw new Error(
    "Notary request interrupted. Check submission history before continuing.",
  );
}

function requireId(id) {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("Check submission history for the missing ID");
  }
}

function waitForAcceptance(id) {
  let response;
  try {
    response = notary("wait", id);
  } catch {
    // A lost wait response is never permission to submit again.
    response = notary("info", id);
  }
  if (response.status !== "Accepted" || response.id !== id) {
    throw new Error(
      "No matching Accepted response. Check the submission by ID.",
    );
  }
}

async function assess(image) {
  await verifyImage(image, (app) => {
    execFileSync("spctl", ["--assess", "--type", "execute", app]);
  });
  execFileSync("spctl", [
    "--assess",
    "--type",
    "open",
    "--context",
    "context:primary-signature",
    image,
  ]);
}

async function notarize(commit) {
  const digest = env.MANIFEST_SHA256;
  const reviews = JSON.parse(readFileSync(env.REVIEWS_FILE, "utf8"));
  authorize(
    reviews,
    env.GITHUB_REPOSITORY_OWNER,
    digest,
    env.GITHUB_RUN_ATTEMPT,
  );
  const images = checkedImages(signed, commit, "signed", digest);
  for (const { file } of images) verifySignature(join(signed, file), false);
  writeFileSync(join(signed, "submission-started"), digest, { flag: "wx" });
  for (const { file, arch, sha256: expected } of images) {
    const path = join(signed, file);
    if (sha256(path) !== expected)
      throw new Error("Image changed before submission");
    const { id } = notary("submit", path);
    requireId(id);
    console.log(arch, "submission", id);
    waitForAcceptance(id);
  }
  checkedImages(signed, commit, "signed", digest);
  mkdirSync(final);
  for (const { file } of images) {
    const path = join(final, file);
    copyFileSync(join(signed, file), path);
    execFileSync("xcrun", ["stapler", "staple", path]);
  }
  await recordFinal(commit);
}

async function recordFinal(commit) {
  for (const arch of ["arm64", "x64"]) {
    const path = join(final, imageName(arch));
    execFileSync("xcrun", ["stapler", "validate", path]);
    await assess(path);
  }
  record(final, commit, "stapled");
}

async function draft(commit, digest) {
  const images = checkedImages(final, commit, "stapled", digest);
  const paths = images.map(({ file }) => join(final, file));
  for (const path of paths) {
    execFileSync("xcrun", ["stapler", "validate", path]);
    await assess(path);
  }
  execFileSync(
    "gh",
    [
      "release",
      "create",
      "v" + pkg.version,
      "--draft",
      "--target",
      commit,
      "--title",
      pkg.build.productName + " " + pkg.version,
      "--notes",
      "Pending release review.",
      ...paths,
      join(final, "manifest.json"),
    ],
    { stdio: "inherit" },
  );
}

if (import.meta.main) {
  const commit = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  switch (process.argv[2]) {
    case "manifest":
      record(signed, commit, "signed");
      break;
    case "notarize":
      await notarize(commit);
      break;
    case "final-manifest":
      await recordFinal(commit);
      break;
    case "draft":
      await draft(commit, process.argv[3]);
      break;
    default:
      throw new Error("Expected manifest, notarize, final-manifest or draft");
  }
}
