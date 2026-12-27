/* Build build/icon.ico from build/icon.png (multi-size) for the Windows installer. */
"use strict";

const fs = require("fs");
const path = require("path");
const pngToIco = require("png-to-ico");

const pngPath = path.join(__dirname, "..", "build", "icon.png");
const icoPath = path.join(__dirname, "..", "build", "icon.ico");

pngToIco(pngPath)
  .then((buf) => {
    fs.writeFileSync(icoPath, buf);
    console.log("wrote", icoPath, buf.length, "bytes");
  })
  .catch((err) => {
    console.error("make-icon failed:", err);
    process.exit(1);
  });
