<p align="center">
  <img src="docs/banner.jpg" alt="Avan — Your Voice. In Text." width="100%">
</p>

<h1 align="center">Avan · آوان</h1>

<p align="center">
  <b>Private, offline speech-to-text — your voice, in text.</b><br>
  تبدیل گفتار به متن، کاملاً آفلاین و روی دستگاه خودت.
</p>

<p align="center">
  <img alt="license" src="https://img.shields.io/badge/license-GPL--3.0-blue">
  <img alt="platform" src="https://img.shields.io/badge/platform-Web%20PWA%20%7C%20Windows-5b7cfa">
  <img alt="offline" src="https://img.shields.io/badge/privacy-100%25%20on--device-22c55e">
</p>

<p align="center">
  <b><a href="https://mahdidelzendeh72.github.io/avan/">▶️ Try the live web demo</a></b> — امتحان آنلاین، بدون نصب
</p>

---

## ✨ What is Avan?

**Avan** turns your speech into text, live, as you talk — and it does it **entirely on
your device**. No cloud, no account, no audio ever leaves your machine. It ships with a
**Persian + English** model built-in, and you can install more languages ahead of time
from a simple panel.

It runs as a **web app (PWA)** in any modern browser, and as a **native Windows app**
you can install with one click.

## 🎯 Features

- 🎙️ **Live streaming transcription** — text appears while you speak.
- 🌍 **75+ languages** — Persian + English bundled; install others on demand from the language panel.
- 🔌 **Fully offline & private** — 100% on-device inference; nothing is uploaded.
- 📋 **One-tap copy** of the recognised text.
- 🎛️ **Windows desktop dictation** — drag the floating microphone anywhere, or hold Right Alt to record. Releasing it copies the finished transcript and pastes into the focused app.
- 🌓 **Clean, bilingual UI** (فارسی / English) with RTL support.
- 💾 **Installable** — PWA install in the browser, or a one-click Windows installer.

## 📦 Install

### Windows (recommended)
Download **`AvanSetup.exe`** from the [Releases](../../releases) page and double-click it.
It installs per-user (no administrator rights needed), adds Start Menu + Desktop
shortcuts, and the Persian+English model is **bundled inside the installer** so it works
offline immediately.

> Prefer no install? Grab the **portable** zip from Releases, extract it anywhere, and run `Avan.exe`.

On Windows, the slim floating recording bar starts at the bottom of the screen. Drag it to move it, click it to start or stop recording, or hold **Right Alt** and release to finish. The bar animates while recording. The finished text stays in the clipboard and is pasted into the focused app. Right-click the bar to bring Avan to the front.
While Avan is running, Right Alt is reserved for dictation (including AltGr shortcuts in other apps).
Closing the main window keeps Avan running in the Windows notification area. Click its tray icon or right-click the floating bar to reopen the window; use **Quit Avan** in the tray menu to exit completely.

### Web (PWA)
Just open the **[live demo](https://mahdidelzendeh72.github.io/avan/)** — no install needed.
Or run it yourself: serve the `voice-app/` folder over HTTP(S) and open it in a browser
(microphone needs a secure context — `localhost` or HTTPS):

```bash
cd voice-app
python -m http.server 8000
# open http://localhost:8000
```

Then use your browser's **Install app** button to add it to your device.

## 🛠️ Build from source

### Desktop (Windows installer + portable)
```bash
cd desktop
npm install
npm run portable     # -> desktop/portable/Avan/Avan.exe  (+ portable .zip)
npm run installer    # -> desktop/installer/AvanSetup.exe  (single-file setup)
```

The desktop app is a thin [Electron](https://electronjs.org) shell that serves the web
app from a local `127.0.0.1` server (a secure context, so the service worker, Web Worker,
AudioWorklet, microphone and `fetch()` all work exactly as in a browser).

## 🗂️ Project layout

```
voice-app/      the web app (PWA) — HTML/CSS/JS, wasm engine + models in assets/
desktop/        Electron wrapper, build scripts and the Windows installer
docs/           README banner & logo
LICENSE         GNU GPL-3.0
NOTICE          third-party attributions
```

## 🧠 How it works

Audio is captured at 16 kHz mono via an `AudioWorklet`, streamed into a Web Worker that
runs the speech engine compiled to WebAssembly, and recognised text is emitted
incrementally (partial → committed). Models are cached locally after first use, so the
app keeps working with no network.

## 🙏 Credits & license

Avan is built on **[tinyasr](https://github.com/dkaraush/tinyasr)**, the open-source
speech-recognition engine **published by Telegram**
([models on Hugging Face](https://huggingface.co/TelegramMessenger/TinyASR)). Avan bundles
the tinyasr WebAssembly engine, the Silero VAD model, the tinypar punctuation model and
the Persian+English language model from that project. Huge thanks to the tinyasr authors
and to Telegram for releasing it.

Because Avan links the GPL-3.0 tinyasr engine, **Avan is distributed under the
[GNU General Public License v3.0](LICENSE)**. See [NOTICE](NOTICE) for the full list of
third-party components and their licenses.
