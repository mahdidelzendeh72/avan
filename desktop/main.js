/*
 * Avanegar desktop (Electron) — main process.
 *
 * The web app is served by a tiny internal HTTP server bound to 127.0.0.1 on a
 * random free port, and the window loads that URL. localhost is a secure context,
 * so the service worker, web worker, AudioWorklet, getUserMedia and fetch() all
 * behave exactly as they do in a browser — no file:// restrictions.
 */
"use strict";

const { app, BrowserWindow, clipboard, ipcMain, Menu, screen, session, shell, Tray } = require("electron");
const { spawn } = require("child_process");
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "renderer");
const OVERLAY_WIDTH = 112;
const OVERLAY_HEIGHT = 40;
let mainWindow;
let overlayWindow;
let tray;
let shortcutHelper;
let overlaySaveTimer;
let overlayState = "idle";
let isQuitting = false;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  // .gz files are served raw (no Content-Encoding); the app gunzips them in JS
  ".gz": "application/octet-stream",
};

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      let urlPath;
      try {
        urlPath = decodeURIComponent(req.url.split("?")[0]);
      } catch {
        res.writeHead(400); res.end(); return;
      }
      if (urlPath === "/" || urlPath === "") urlPath = "/index.html";
      const filePath = path.join(ROOT, path.normalize(urlPath));
      if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
      fs.readFile(filePath, (err, data) => {
        if (err) { res.writeHead(404); res.end("not found"); return; }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME[ext] || "application/octet-stream",
          "Cache-Control": "no-cache",
        });
        res.end(data);
      });
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

async function createWindow() {
  const port = await startServer();

  // allow microphone (and deny everything else)
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(permission === "media" || permission === "audioCapture");
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
    return permission === "media" || permission === "audioCapture";
  });

  const win = new BrowserWindow({
    width: 1000,
    height: 760,
    minWidth: 420,
    minHeight: 560,
    backgroundColor: "#0b0f17",
    title: "آوان",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      // The audio worklet and speech worker must keep running while the user
      // dictates into another app or the Avan window is minimized.
      backgroundThrottling: false,
      preload: path.join(__dirname, "preload.js"),
    },
  });
  mainWindow = win;

  win.loadURL(`http://127.0.0.1:${port}/index.html`);
  win.webContents.once("did-finish-load", () => {
    if (process.platform === "win32") {
      createOverlay();
      if (!shortcutHelper) startShortcutHelper();
    }
  });
  win.on("close", (event) => {
    if (process.platform === "win32" && !isQuitting) {
      event.preventDefault();
      // hide() can suspend the audio worklet on Windows. A minimized window
      // stays active with backgroundThrottling disabled while leaving the taskbar.
      win.minimize();
      win.setSkipTaskbar(true);
    }
  });
  win.on("closed", () => { mainWindow = null; });

  // open external links (GitHub, licence) in the system browser, not inside the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://127.0.0.1")) return { action: "allow" };
    shell.openExternal(url);
    return { action: "deny" };
  });
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.setSkipTaskbar(false);
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray() {
  tray = new Tray(path.join(__dirname, "build", "icon.ico"));
  tray.setToolTip("Avan · آوان");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "نمایش آوان / Open Avan", click: showMainWindow },
    { type: "separator" },
    { label: "خروج / Quit Avan", click: () => app.quit() },
  ]));
  tray.on("click", showMainWindow);
}

function overlayPosition() {
  let saved;
  try { saved = JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "overlay-position.json"), "utf8")); } catch {}
  const display = saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)
    ? screen.getDisplayNearestPoint(saved) : screen.getPrimaryDisplay();
  const area = display.workArea;
  return {
    x: Math.max(area.x, Math.min(saved?.x ?? area.x + Math.round((area.width - OVERLAY_WIDTH) / 2), area.x + area.width - OVERLAY_WIDTH)),
    y: Math.max(area.y, Math.min(saved?.y ?? area.y + area.height - OVERLAY_HEIGHT - 12, area.y + area.height - OVERLAY_HEIGHT)),
  };
}

function createOverlay() {
  if (overlayWindow) return;
  overlayWindow = new BrowserWindow({
    ...overlayPosition(),
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    focusable: false,
    show: false,
    alwaysOnTop: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.js"),
    },
  });
  overlayWindow.setAlwaysOnTop(true, "floating");
  overlayWindow.loadFile(path.join(__dirname, "overlay.html"));
  overlayWindow.webContents.once("did-finish-load", () => overlayWindow?.webContents.send("overlay-state", overlayState));
  overlayWindow.once("ready-to-show", () => overlayWindow?.showInactive());
  overlayWindow.on("closed", () => { overlayWindow = null; });
}

function startShortcutHelper() {
  shortcutHelper = spawn("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
    "-File", path.join(__dirname, "right-alt.ps1"),
  ], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  let pending = "";
  shortcutHelper.stdout.setEncoding("utf8");
  shortcutHelper.stdout.on("data", (chunk) => {
    pending += chunk;
    const lines = pending.split(/\r?\n/);
    pending = lines.pop();
    for (const line of lines) {
      if (line === "DOWN" || line === "UP") mainWindow?.webContents.send("desktop-record", line === "DOWN" ? "start" : "stop");
    }
  });
  shortcutHelper.stderr.on("data", (chunk) => console.error("Right Alt helper:", String(chunk)));
  shortcutHelper.on("error", (error) => console.error("Right Alt helper failed:", error));
  shortcutHelper.on("exit", () => { shortcutHelper = null; });
}

ipcMain.on("overlay-move", (event, x, y) => {
  if (event.sender !== overlayWindow?.webContents || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const area = screen.getDisplayNearestPoint({ x, y }).workArea;
  overlayWindow.setPosition(
    Math.max(area.x, Math.min(Math.round(x), area.x + area.width - OVERLAY_WIDTH)),
    Math.max(area.y, Math.min(Math.round(y), area.y + area.height - OVERLAY_HEIGHT)),
  );
  clearTimeout(overlaySaveTimer);
  overlaySaveTimer = setTimeout(() => {
    if (!overlayWindow) return;
    const [x, y] = overlayWindow.getPosition();
    fs.writeFile(path.join(app.getPath("userData"), "overlay-position.json"), JSON.stringify({ x, y }), () => {});
  }, 250);
});

ipcMain.on("overlay-toggle", (event) => {
  if (event.sender === overlayWindow?.webContents) mainWindow?.webContents.send("desktop-record", "toggle");
});
ipcMain.on("overlay-open", (event) => {
  if (event.sender === overlayWindow?.webContents) showMainWindow();
});
ipcMain.on("desktop-state", (event, state) => {
  if (event.sender === mainWindow?.webContents && ["idle", "preparing", "recording", "finishing"].includes(state)) {
    overlayState = state;
    overlayWindow?.webContents.send("overlay-state", state);
  }
});
ipcMain.on("desktop-result", (event, value) => {
  if (event.sender !== mainWindow?.webContents || typeof value !== "string") return;
  const transcript = value.trim();
  if (!transcript) return;
  clipboard.writeText(transcript);
  // Wait for Right Alt (including AltGr's synthetic Ctrl) to be fully released.
  setTimeout(() => {
    if (shortcutHelper?.stdin.writable) shortcutHelper.stdin.write("PASTE\n");
  }, 120);
});

if (app.requestSingleInstanceLock()) {
  app.on("second-instance", showMainWindow);
  app.whenReady().then(() => {
    if (process.platform === "win32") createTray();
    return createWindow();
  });
} else {
  app.quit();
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  isQuitting = true;
  shortcutHelper?.stdin.end();
  clearTimeout(overlaySaveTimer);
});

app.on("activate", () => {
  if (mainWindow) showMainWindow();
  else createWindow();
});
