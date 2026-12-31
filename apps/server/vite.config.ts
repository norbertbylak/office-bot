import { socketDefines } from "../../packages/host/bundle";
import { defineConfig } from "vite";

export default defineConfig({
  define: socketDefines,
  ssr: { noExternal: true },
  build: {
    ssr: "apps/server/index.ts",
    outDir: "out/server",
    emptyOutDir: true,
    license: { fileName: "licenses.json" },
    rollupOptions: { output: { format: "cjs", entryFileNames: "index.cjs" } },
  },
});
