import { socketDefines } from "./packages/host/bundle";
import { defineConfig } from "electron-vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";

const license = { fileName: "licenses.json" };

export default defineConfig({
  main: {
    define: socketDefines,
    build: { externalizeDeps: false, license },
  },
  preload: { build: { externalizeDeps: false, license } },
  renderer: {
    build: { license },
    publicDir: "public",
    plugins: [
      react(),
      tailwindcss(),
      {
        name: "local-dev-csp",
        apply: "serve",
        transformIndexHtml(html) {
          return html
            .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
            .replace(
              "connect-src 'self'",
              "connect-src 'self' ws://localhost:* ws://127.0.0.1:*",
            );
        },
      },
    ],
  },
});
