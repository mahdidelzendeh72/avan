/*
 * Service worker — makes the app installable and fully offline after the first visit.
 * Strategy: cache-first for same-origin GET requests, falling back to the network and
 * caching whatever it fetches. The large model packs are also cached by the app itself
 * (in its own Cache Storage), so they survive offline regardless of this worker.
 */
"use strict";

const SHELL = "avan-shell-v1";
const CORE = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "worker.js",
  "mic-worklet.js",
  "manifest.webmanifest",
  "assets/icon-512.png",
  "assets/fonts/Sahel-VF.woff2",
  "assets/fonts/IBMPlexSans-Variable.woff2",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== SHELL && !k.startsWith("voice-app")).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // let the app handle remote model packs
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(req, copy));
        }
        return res;
      });
    }),
  );
});
