import { app, BrowserWindow, nativeTheme } from "electron";
import { join } from "node:path";
import { registerWorkspace } from "./workspace/workspace-ipc";

const icon = app.isPackaged
  ? join(__dirname, "../renderer/icon.png")
  : join(app.getAppPath(), "src/renderer/public/icon.png");
let service: ReturnType<typeof registerWorkspace> | undefined;
let officeWindow: BrowserWindow | null = null;

async function openOffice() {
  const window = new BrowserWindow({
    title: "Office Bot",
    icon,
    width: 1280,
    height: 840,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: "#151519",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  officeWindow = window;
  window.on("closed", () => {
    officeWindow = null;
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && devUrl) await window.loadURL(devUrl);
  else await window.loadFile(join(__dirname, "../renderer/index.html"));
}

if (!app.requestSingleInstanceLock()) app.quit();
else
  app
    .whenReady()
    .then(async () => {
      nativeTheme.themeSource = "dark";
      if (!app.isPackaged && app.dock)
        app.dock.setIcon(join(app.getAppPath(), "build/mac-icon.png"));
      service = registerWorkspace(() => officeWindow);
      await openOffice();
      app.on("activate", () => {
        if (BrowserWindow.getAllWindows().length === 0) void openOffice();
      });
    })
    .catch((error: unknown) => {
      console.error(error);
      app.exit(1);
    });
app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && !service?.hasActiveRuns) app.quit();
});

app.on("second-instance", () => {
  if (officeWindow) {
    officeWindow.show();
    officeWindow.focus();
  } else if (app.isReady()) void openOffice();
});
