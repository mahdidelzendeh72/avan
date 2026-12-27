/*
 * Builds the single-file Windows installer (AvanSetup.exe) from the portable
 * build, using the built-in Windows IExpress tool. No admin rights, no NSIS and
 * no code-signing toolchain required.
 *
 * Run `npm run portable` first so portable/Avan-win-x64-portable.zip exists.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const INSTALLER = path.join(ROOT, "installer");
const PAYLOAD = path.join(INSTALLER, "payload");
const ZIP = path.join(ROOT, "portable", "Avan-win-x64-portable.zip");

if (!fs.existsSync(ZIP)) {
  console.error("Missing", ZIP, "\nRun `npm run portable` first.");
  process.exit(1);
}

console.log("1/3 staging payload");
fs.rmSync(PAYLOAD, { recursive: true, force: true });
fs.mkdirSync(PAYLOAD, { recursive: true });
fs.copyFileSync(ZIP, path.join(PAYLOAD, path.basename(ZIP)));
for (const f of ["install.ps1", "uninstall.ps1"]) {
  fs.copyFileSync(path.join(INSTALLER, f), path.join(PAYLOAD, f));
}

console.log("2/3 building AvanSetup.exe with IExpress (packing ~140 MB, be patient)");
const out = path.join(INSTALLER, "AvanSetup.exe");
if (fs.existsSync(out)) fs.rmSync(out, { force: true });
const iexpress = path.join(process.env.WINDIR || "C:\\Windows", "System32", "iexpress.exe");
execFileSync(iexpress, ["/N", "/Q", "avan.sed"], { cwd: INSTALLER, stdio: "inherit" });

console.log("3/3 done");
if (fs.existsSync(out)) {
  const mb = (fs.statSync(out).size / (1024 * 1024)).toFixed(1);
  console.log(`Installer ready: ${out} (${mb} MB)`);
} else {
  console.error("IExpress did not produce AvanSetup.exe");
  process.exit(1);
}
