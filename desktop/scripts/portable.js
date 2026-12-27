/*
 * Manual portable packager for Avan.
 *
 * electron-builder is unusable in this environment (no admin rights -> cannot
 * extract winCodeSign symlinks, and Windows Defender locks the freshly written
 * app.asar during packaging). This script assembles a self-contained, portable
 * Electron app by hand instead: copy the prebuilt Electron runtime, drop our
 * app into resources/app, rename electron.exe -> Avan.exe, stamp the Avan icon
 * and version info onto the exe with rcedit, and zip it.
 *
 * The result is a folder the user can unzip anywhere and run Avan.exe — no
 * installation and no administrator rights required.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const ELECTRON_DIST = path.join(ROOT, "node_modules", "electron", "dist");
const OUT = path.join(ROOT, "portable");
const APPDIR = path.join(OUT, "Avan");

function rmrf(p) {
  if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
function copyDir(src, dst) {
  fs.cpSync(src, dst, { recursive: true });
}

console.log("1/7 cleaning", OUT);
rmrf(OUT);
fs.mkdirSync(APPDIR, { recursive: true });

console.log("2/7 copying Electron runtime");
copyDir(ELECTRON_DIST, APPDIR);

console.log("3/7 removing default_app.asar");
const defApp = path.join(APPDIR, "resources", "default_app.asar");
if (fs.existsSync(defApp)) fs.rmSync(defApp, { force: true, maxRetries: 5, retryDelay: 300 });

console.log("4/7 installing our app into resources/app");
const appOut = path.join(APPDIR, "resources", "app");
fs.mkdirSync(appOut, { recursive: true });
fs.copyFileSync(path.join(ROOT, "main.js"), path.join(appOut, "main.js"));
for (const file of ["preload.js", "overlay.html", "overlay.js", "right-alt.ps1"]) {
  fs.copyFileSync(path.join(ROOT, file), path.join(appOut, file));
}
copyDir(path.join(ROOT, "renderer"), path.join(appOut, "renderer"));
copyDir(path.join(ROOT, "build"), path.join(appOut, "build"));
fs.writeFileSync(
  path.join(appOut, "package.json"),
  JSON.stringify(
    {
      name: "avan",
      productName: "Avan",
      version: "1.0.0",
      description: "آوان — تبدیل گفتار به متن، آفلاین و روی دستگاه خودت",
      main: "main.js",
    },
    null,
    2
  )
);

console.log("5/7 renaming electron.exe -> Avan.exe");
const exeSrc = path.join(APPDIR, "electron.exe");
const exeDst = path.join(APPDIR, "Avan.exe");
if (fs.existsSync(exeDst)) fs.rmSync(exeDst, { force: true });
fs.renameSync(exeSrc, exeDst);

console.log("6/7 stamping Avan icon + version info onto the exe (rcedit)");
try {
  const rcedit = require("rcedit");
  // rcedit exposes a promise API; run it synchronously via a tiny await wrapper.
  const icoPath = path.join(ROOT, "build", "icon.ico");
  (async () => {
    await rcedit(exeDst, {
      icon: icoPath,
      "version-string": {
        ProductName: "Avan",
        FileDescription: "Avan — Voice to Text",
        CompanyName: "Avan",
        LegalCopyright: "GPL-3.0 — built on tinyasr by Telegram",
        OriginalFilename: "Avan.exe",
        InternalName: "Avan",
      },
      "file-version": "1.0.0.0",
      "product-version": "1.0.0.0",
    });
    console.log("   icon + version info applied");
    zipUp();
  })().catch((e) => {
    console.log("   rcedit failed (exe will keep the default icon):", e.message);
    zipUp();
  });
} catch (e) {
  console.log("   rcedit not installed; skipping exe icon:", e.message);
  zipUp();
}

function zipUp() {
  console.log("7/7 zipping");
  const zip = path.join(OUT, "Avan-win-x64-portable.zip");
  try {
    execFileSync(
      "powershell",
      ["-NoProfile", "-Command", `Compress-Archive -Path '${APPDIR}' -DestinationPath '${zip}' -Force`],
      { stdio: "inherit" }
    );
    console.log("zip created:", zip);
  } catch (e) {
    console.log("zip step failed (folder is still usable):", e.message);
  }
  console.log("\nDONE. Portable app at:", APPDIR);
  console.log("Run:", exeDst);
}
