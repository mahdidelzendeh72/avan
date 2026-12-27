"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("avanDesktop", {
  onRecord: (listener) => ipcRenderer.on("desktop-record", (_event, action) => listener(action)),
  onOverlayState: (listener) => ipcRenderer.on("overlay-state", (_event, state) => listener(state)),
  setState: (state) => ipcRenderer.send("desktop-state", state),
  result: (text) => ipcRenderer.send("desktop-result", text),
  move: (x, y) => ipcRenderer.send("overlay-move", x, y),
  toggle: () => ipcRenderer.send("overlay-toggle"),
  open: () => ipcRenderer.send("overlay-open"),
});
