import { createRequire } from "node:module";
import { resolve, sep } from "node:path";
import { expect, test } from "vitest";

test("Metro watches shared domain changes while the mobile dev server is running", async () => {
  const projectRoot = resolve("apps/mobile");
  const fromMobile = createRequire(resolve(projectRoot, "package.json"));
  const { loadUserConfig } = fromMobile("expo/metro-config");
  const { watchFolders } = await loadUserConfig({
    projectRoot,
    serverRoot: resolve("."),
  });

  const tickets = resolve("src/shared/work/tickets.ts");
  expect(watchFolders.some((root) => tickets.startsWith(root + sep))).toBe(
    true,
  );
});
