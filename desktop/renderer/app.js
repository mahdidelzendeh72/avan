/*
 * Voice-to-text web app — main thread.
 * A microphone button streams live audio to the tinyasr wasm engine (in worker.js)
 * and writes the recognised text as you speak. A language panel lets you install
 * extra model packs ahead of time; the default pack (en-fa) covers Persian + English.
 *
 * Runs entirely on-device. Built on tinyasr, Telegram's open-source speech
 * recognition engine (https://github.com/dkaraush/tinyasr), licensed GPL-3.0.
 * Because Avan links the tinyasr engine, Avan is distributed under GPL-3.0 too.
 */
"use strict";

const $ = (id) => document.getElementById(id);
const RATE = 16000;
const ASSETS = "assets";
const CACHE = "voice-app-v1";
/* models for packs other than the bundled en-fa come from the pinned tinyasr release */
const REMOTE = "https://raw.githubusercontent.com/dkaraush/tinyasr/fcb04d3/models/";
const VAD_URL = `${ASSETS}/silero_vad.onnx.gz`;
const PARA_URL = `${ASSETS}/tinypar.tpar.gz`;

/* ---------- language packs ---------- */
/* id = tinyasr model file name; each pack recognises the languages in its id and
 * auto-detects between them. en-fa is bundled and always available offline. */
const PACKS = [
  { id: "en-fa", fa: "فارسی + انگلیسی", en: "Persian + English", bundled: true },
  { id: "fa", fa: "فارسی", en: "Persian" },
  { id: "ar", fa: "عربی", en: "Arabic" },
  { id: "en-es-it-pt", fa: "انگلیسی، اسپانیایی، ایتالیایی، پرتغالی", en: "English, Spanish, Italian, Portuguese" },
  { id: "en-ru-uk", fa: "انگلیسی، روسی، اوکراینی", en: "English, Russian, Ukrainian" },
  { id: "fr-de", fa: "فرانسوی، آلمانی", en: "French, German" },
  { id: "tr-az", fa: "ترکی، آذربایجانی", en: "Turkish, Azerbaijani" },
  { id: "ku", fa: "کردی", en: "Kurdish" },
  { id: "hi-mr-ur", fa: "هندی، مراتی، اردو", en: "Hindi, Marathi, Urdu" },
  { id: "ja", fa: "ژاپنی", en: "Japanese" },
  { id: "ko", fa: "کره‌ای", en: "Korean" },
  { id: "zh", fa: "چینی", en: "Chinese" },
  { id: "yue", fa: "کانتونی", en: "Cantonese" },
  { id: "he", fa: "عبری", en: "Hebrew" },
  { id: "el", fa: "یونانی", en: "Greek" },
  { id: "vi", fa: "ویتنامی", en: "Vietnamese" },
  { id: "th-lo", fa: "تایلندی، لائوسی", en: "Thai, Lao" },
  { id: "id-ms", fa: "اندونزیایی، مالایی", en: "Indonesian, Malay" },
  { id: "pl-cs-sk", fa: "لهستانی، چکی، اسلواکی", en: "Polish, Czech, Slovak" },
  { id: "nl-sv-no-da-is-af", fa: "هلندی و زبان‌های اسکاندیناوی", en: "Dutch & Nordic" },
  { id: "hu-fi-et", fa: "مجاری، فنلاندی، استونیایی", en: "Hungarian, Finnish, Estonian" },
  { id: "ro-sq", fa: "رومانیایی، آلبانیایی", en: "Romanian, Albanian" },
  { id: "lt-lv", fa: "لیتوانیایی، لتونیایی", en: "Lithuanian, Latvian" },
  { id: "bg-sr-hr-bs-sl-mk", fa: "بلغاری و زبان‌های بالکان", en: "Bulgarian & Balkan" },
  { id: "ka-hy", fa: "گرجی، ارمنی", en: "Georgian, Armenian" },
  { id: "kk-ky", fa: "قزاقی، قرقیزی", en: "Kazakh, Kyrgyz" },
  { id: "uz", fa: "ازبکی", en: "Uzbek" },
  { id: "tg", fa: "تاجیکی", en: "Tajik" },
  { id: "tk", fa: "ترکمنی", en: "Turkmen" },
  { id: "tt-ba", fa: "تاتاری، باشقیری", en: "Tatar, Bashkir" },
  { id: "mn", fa: "مغولی", en: "Mongolian" },
  { id: "be", fa: "بلاروسی", en: "Belarusian" },
  { id: "am", fa: "امهری", en: "Amharic" },
  { id: "bn", fa: "بنگالی", en: "Bengali" },
  { id: "gu-bn-pa-si-or-as", fa: "زبان‌های هند (گجراتی، پنجابی…)", en: "Indic (Gujarati, Punjabi…)" },
  { id: "ta-te-kn-ml", fa: "زبان‌های جنوب هند (تامیل، تلوگو…)", en: "South-Indian (Tamil, Telugu…)" },
  { id: "my", fa: "برمه‌ای", en: "Burmese" },
  { id: "en-km", fa: "انگلیسی + خمری", en: "English + Khmer" },
];
const packById = Object.fromEntries(PACKS.map((p) => [p.id, p]));

/* ---------- i18n ---------- */
const STRINGS = {
  fa: {
    title: "آوان",
    tagline: "تبدیل گفتار به متن، آفلاین",
    tapToSpeak: "برای شروع، دکمه را بزن",
    listening: "در حال گوش دادن… دوباره بزن تا متوقف شود",
    preparing: "در حال آماده‌سازی موتور…",
    downloading: "در حال دانلود مدل",
    placeholder: "متن گفتار شما اینجا نوشته می‌شود…",
    copy: "کپی متن",
    copied: "کپی شد ✓",
    clear: "پاک کردن",
    langPanel: "زبان‌ها",
    installed: "نصب‌شده",
    active: "فعال",
    install: "نصب",
    installing: "در حال نصب…",
    use: "استفاده",
    remove: "حذف",
    micDenied: "دسترسی به میکروفون داده نشد. از تنظیمات مرورگر اجازه بده.",
    engineError: "موتور تشخیص گفتار اجرا نشد. صفحه را تازه کن.",
    dlError: "دانلود مدل ناموفق بود.",
    panelHint: "زبان مورد نظرت را از قبل نصب کن؛ بعد از صحبت، چیزی دانلود نمی‌شود. مدل پیش‌فرض (فارسی+انگلیسی) آماده است.",
    offline: "آفلاین، هیچ صدایی جایی ارسال نمی‌شود",
    credit: "برپایهٔ موتور متن‌باز، مجوز GPL-3.0 —",
  },
  en: {
    title: "Avan",
    tagline: "Speech to text, offline",
    tapToSpeak: "Tap to start speaking",
    listening: "Listening… tap again to stop",
    preparing: "Preparing the engine…",
    downloading: "Downloading model",
    placeholder: "Your speech appears here…",
    copy: "Copy text",
    copied: "Copied ✓",
    clear: "Clear",
    langPanel: "Languages",
    installed: "Installed",
    active: "Active",
    install: "Install",
    installing: "Installing…",
    use: "Use",
    remove: "Remove",
    micDenied: "Microphone access was denied. Allow it in your browser settings.",
    engineError: "The speech engine failed to start. Reload the page.",
    dlError: "Model download failed.",
    panelHint: "Install the language you need ahead of time; nothing downloads after you speak. The default pack (Persian+English) is ready.",
    offline: "Offline — no audio ever leaves this device",
    credit: "Powered by the open-source engine, licensed GPL-3.0 —",
  },
};
let lang = localStorage.getItem("va-lang") || "fa";
const t = (k) => STRINGS[lang][k];
const packLabel = (p) => (lang === "fa" ? p.fa : p.en);

/* ---------- Cache Storage helpers ---------- */
async function gunzipIfMagic(buffer) {
  const head = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buffer;
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

/** Fetch a gzipped asset, gunzip it, and cache the result under `key`. */
async function fetchAsset(url, key, onProgress) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(key);
  if (hit) return hit.arrayBuffer();

  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const parts = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    onProgress?.(loaded, total);
  }
  const merged = new Uint8Array(loaded);
  let o = 0;
  for (const p of parts) { merged.set(p, o); o += p.length; }
  const out = await gunzipIfMagic(merged.buffer);
  await cache.put(key, new Response(out));
  return out;
}

const asrSource = (id) =>
  id === "en-fa"
    ? { url: `${ASSETS}/en-fa.tzf.gz`, key: `${ASSETS}/en-fa.tzf.gz` }
    : { url: `${REMOTE}${id}.tzf.gz`, key: `asr/${id}` };

async function isInstalled(id) {
  if (id === "en-fa") return true; // bundled asset, always available
  const cache = await caches.open(CACHE);
  return !!(await cache.match(`asr/${id}`));
}

async function removePack(id) {
  if (id === "en-fa") return;
  const cache = await caches.open(CACHE);
  await cache.delete(`asr/${id}`);
}

/* ---------- worker control ---------- */
const worker = new Worker("worker.js");
const waiters = {}; // one-slot resolvers per control response type
const loadedIds = new Set();
let sharedVad = null; // ArrayBuffer, fetched once
let sharedPara = null;

function control(responseType) {
  return new Promise((resolve, reject) => {
    waiters[responseType] = { resolve, reject };
  });
}

/** Ensure the worker has `id` loaded and active. Downloads the pack if needed. */
async function ensureActive(id, onProgress) {
  if (loadedIds.has(id)) {
    const done = control("loaded");
    worker.postMessage({ type: "activate", id });
    return done;
  }
  if (!sharedVad) sharedVad = await fetchAsset(VAD_URL, VAD_URL);
  if (!sharedPara) sharedPara = await fetchAsset(PARA_URL, PARA_URL);
  const src = asrSource(id);
  const asr = await fetchAsset(src.url, src.key, onProgress);
  const done = control("loaded");
  // send copies we can transfer without detaching the cached shared buffers
  const vadCopy = sharedVad.slice(0);
  const paraCopy = sharedPara.slice(0);
  worker.postMessage(
    { type: "load", id, asr, vad: vadCopy, para: paraCopy },
    [asr, vadCopy, paraCopy],
  );
  return done;
}

/* ---------- transcript state ---------- */
let committed = []; // final words {text,start,end}
let partial = []; // tentative words shown muted
let detectedLang = "";

const isBreak = (w) => w.text === "\n" || w.text === "\n\n";

function wordsToText(words) {
  let out = "";
  for (const w of words) {
    if (isBreak(w)) out += w.text;
    else if (out === "" || out.endsWith("\n")) out += w.text;
    else out += ` ${w.text}`;
  }
  return out;
}

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

function wordsToHtml(words, cls) {
  let html = "";
  let atLineStart = true;
  for (const w of words) {
    if (isBreak(w)) { html += "<br>"; atLineStart = true; continue; }
    html += (atLineStart ? "" : " ") + `<span class="w ${cls}">${esc(w.text)}</span>`;
    atLineStart = false;
  }
  return html;
}

function render() {
  const tr = $("transcript");
  const hasText = committed.length || partial.length;
  tr.classList.toggle("empty", !hasText);
  if (!hasText) {
    tr.innerHTML = `<span class="ph">${esc(t("placeholder"))}</span>`;
  } else {
    let html = wordsToHtml(committed, "final");
    if (partial.length) {
      if (committed.length && !isBreak(committed[committed.length - 1])) html += " ";
      html += wordsToHtml(partial, "partial");
    }
    tr.innerHTML = html;
  }
  tr.scrollTop = tr.scrollHeight;
  $("copyBtn").disabled = !committed.length && !partial.length;
  $("clearBtn").disabled = !committed.length && !partial.length;
}

worker.onmessage = (ev) => {
  const m = ev.data;
  switch (m.type) {
    case "inited": waiters.inited?.resolve(); break;
    case "loaded":
      loadedIds.add(m.id);
      waiters.loaded?.resolve(m);
      break;
    case "started": waiters.started?.resolve(); break;
    case "stopped":
      if (m.language) detectedLang = m.language;
      partial = [];
      render();
      waiters.stopped?.resolve(m);
      break;
    case "commit":
      committed.push(...m.words);
      partial = [];
      render();
      break;
    case "replace":
      committed = m.words.slice();
      partial = [];
      render();
      break;
    case "partial":
      partial = [...m.open, ...m.tail];
      render();
      break;
    case "language":
      detectedLang = m.lang;
      break;
    case "error":
      console.error("engine error:", m.op, m.message);
      waiters[m.op === "init" ? "inited" : m.op === "load" || m.op === "activate" ? "loaded" : m.op === "start" ? "started" : "stopped"]?.reject(new Error(m.message));
      toast(m.op === "load" ? t("dlError") : t("engineError"));
      stopRecording(true);
      break;
  }
};

/* ---------- engine init ---------- */
let engineReady = null;
async function pickWasm() {
  try {
    const bytes = await fetchAsset(`${ASSETS}/tinyasr-relaxed.wasm`, `${ASSETS}/tinyasr-relaxed.wasm`);
    if (WebAssembly.validate(bytes)) return bytes;
    (await caches.open(CACHE)).delete(`${ASSETS}/tinyasr-relaxed.wasm`);
  } catch { /* fall through to the portable build */ }
  return fetchAsset(`${ASSETS}/tinyasr.wasm`, `${ASSETS}/tinyasr.wasm`);
}
function ensureEngine() {
  engineReady ??= (async () => {
    const wasm = await pickWasm();
    const done = control("inited");
    worker.postMessage({ type: "init", wasm }, [wasm]);
    await done;
  })();
  return engineReady;
}

/* ---------- microphone pipeline ---------- */
let active = localStorage.getItem("va-active") || "en-fa";
let recording = false;
let audioCtx = null;
let micStream = null;
let micNode = null;
let micSource = null;
let resampler = null;
let timerId = 0;
let startedAt = 0;

/** Linear resampler from `inRate` to 16 kHz, stateful across frames. */
function makeResampler(inRate) {
  if (inRate === RATE) return null;
  const ratio = inRate / RATE;
  let pos = 0;
  let prevTail = 0;
  return (input) => {
    const out = [];
    let i = pos;
    while (i < input.length) {
      const idx = Math.floor(i);
      const frac = i - idx;
      const a = idx === 0 ? prevTail : input[idx - 1];
      const b = input[idx];
      out.push(a + (b - a) * frac);
      i += ratio;
    }
    pos = i - input.length;
    prevTail = input[input.length - 1];
    return Float32Array.from(out);
  };
}

function feed(frame) {
  if (!recording) return;
  const samples = resampler ? resampler(frame) : frame;
  if (!samples.length) return;
  const buf = samples.buffer === frame.buffer ? samples.slice(0) : samples;
  worker.postMessage({ type: "push", samples: buf.buffer }, [buf.buffer]);
}

async function startRecording() {
  recording = true;
  setStatus("preparing");
  setMicUi();
  try {
    await ensureEngine();
    if (!recording) return;
    await ensureActive(active, (l, tot) => setStatus("downloading", tot ? Math.round((l / tot) * 100) : 0));
  } catch (e) {
    recording = false;
    setMicUi();
    setStatus("idle");
    return; // error already surfaced via toast
  }
  if (!recording) return; // stopped while loading

  try {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch {
    recording = false;
    setMicUi();
    setStatus("idle");
    toast(t("micDenied"));
    return;
  }
  if (!recording) {
    micStream.getTracks().forEach((track) => track.stop());
    micStream = null;
    return;
  }

  audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: RATE });
  if (audioCtx.state === "suspended") await audioCtx.resume();
  resampler = makeResampler(audioCtx.sampleRate);
  await audioCtx.audioWorklet.addModule("mic-worklet.js");

  const started = control("started");
  worker.postMessage({ type: "start" });
  await started.catch(() => {});

  micSource = audioCtx.createMediaStreamSource(micStream);
  micNode = new AudioWorkletNode(audioCtx, "mic-processor");
  micNode.port.onmessage = (e) => feed(e.data);
  const mute = audioCtx.createGain();
  mute.gain.value = 0; // keep the graph pulling without playing audio back
  micSource.connect(micNode);
  micNode.connect(mute);
  mute.connect(audioCtx.destination);

  startedAt = Date.now();
  timerId = setInterval(updateTimer, 500);
  setStatus("listening");
  setMicUi();
}

async function stopRecording(fromError) {
  if (!recording && !audioCtx && !micStream) return;
  recording = false;
  clearInterval(timerId);
  try { micNode && (micNode.port.onmessage = null); } catch {}
  try { micSource && micSource.disconnect(); } catch {}
  try { micNode && micNode.disconnect(); } catch {}
  try { micStream && micStream.getTracks().forEach((tk) => tk.stop()); } catch {}
  micStream = null; micNode = null; micSource = null; resampler = null;
  if (!fromError) {
    const done = control("stopped");
    worker.postMessage({ type: "stop" });
    await done.catch(() => {});
  }
  try { audioCtx && (await audioCtx.close()); } catch {}
  audioCtx = null;
  setStatus("idle");
  setMicUi();
}

function toggleRecording() {
  if (recording || audioCtx) stopRecording();
  else startRecording();
}

/* ---------- desktop push-to-talk ---------- */
let desktopSession = null;

function beginDesktopRecording() {
  if (desktopSession || recording || audioCtx) return;
  committed = [];
  partial = [];
  detectedLang = "";
  render();
  const session = { stopping: false };
  desktopSession = session;
  window.avanDesktop.setState("preparing");
  session.started = startRecording().then(() => {
    if (recording && !session.stopping) window.avanDesktop.setState("recording");
    else if (!session.stopping) {
      setStatus("idle");
      desktopSession = null;
      window.avanDesktop.setState("idle");
    }
  }).catch(async (error) => {
    console.error("Desktop recording failed:", error);
    toast(t("engineError"));
    await stopRecording(true);
    if (!session.stopping) {
      setStatus("idle");
      desktopSession = null;
      window.avanDesktop.setState("idle");
    }
  });
}

async function finishDesktopRecording() {
  const session = desktopSession;
  if (!session || session.stopping) return;
  session.stopping = true;
  // Cancel an in-progress model load; after getUserMedia, startRecording also
  // releases the stream if the key was released before capture began.
  recording = false;
  setMicUi();
  window.avanDesktop.setState("finishing");
  try {
    await session.started;
    await stopRecording();
    const text = wordsToText(committed).trim();
    if (text) window.avanDesktop.result(text);
  } finally {
    setStatus("idle");
    setMicUi();
    desktopSession = null;
    window.avanDesktop.setState("idle");
  }
}

if (window.avanDesktop) {
  window.avanDesktop.onRecord((action) => {
    if (action === "start" || (action === "toggle" && !desktopSession)) beginDesktopRecording();
    else if (action === "stop" || action === "toggle") finishDesktopRecording().catch(console.error);
  });
}

/* ---------- UI chrome ---------- */
function setMicUi() {
  const btn = $("micBtn");
  btn.classList.toggle("on", recording);
  btn.setAttribute("aria-pressed", String(recording));
}
function updateTimer() {
  const s = Math.floor((Date.now() - startedAt) / 1000);
  $("timer").textContent = `${String((s / 60) | 0).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
function setStatus(kind, pct) {
  const el = $("status");
  el.dataset.kind = kind;
  if (kind === "idle") el.textContent = t("tapToSpeak");
  else if (kind === "preparing") el.textContent = t("preparing");
  else if (kind === "downloading") el.textContent = `${t("downloading")} ${packLabel(packById[active])} ${pct || 0}%`;
  else if (kind === "listening") el.textContent = t("listening");
  $("timer").hidden = kind !== "listening";
  if (kind !== "listening") $("timer").textContent = "00:00";
}

let toastTimer;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), 2600);
}

/* ---------- language panel ---------- */
async function renderPanel() {
  const list = $("packList");
  list.innerHTML = "";
  for (const p of PACKS) {
    const installed = await isInstalled(p.id);
    const isActive = p.id === active;
    const li = document.createElement("li");
    li.className = "pack" + (isActive ? " active" : "");
    li.innerHTML = `
      <div class="pack-info">
        <span class="pack-name">${esc(packLabel(p))}</span>
        <span class="pack-id">${esc(p.id)}</span>
      </div>
      <div class="pack-actions"></div>`;
    const actions = li.querySelector(".pack-actions");
    if (isActive) {
      actions.innerHTML = `<span class="badge">${t("active")}</span>`;
    } else if (installed) {
      const use = document.createElement("button");
      use.className = "btn small primary";
      use.textContent = t("use");
      use.onclick = () => selectPack(p.id);
      actions.append(use);
      if (!p.bundled) {
        const rm = document.createElement("button");
        rm.className = "btn small ghost";
        rm.textContent = t("remove");
        rm.onclick = async () => { await removePack(p.id); loadedIds.delete(p.id); renderPanel(); };
        actions.append(rm);
      }
    } else {
      const inst = document.createElement("button");
      inst.className = "btn small";
      inst.textContent = t("install");
      inst.onclick = () => installPack(p.id, inst);
      actions.append(inst);
    }
    list.append(li);
  }
}

async function installPack(id, btn) {
  btn.disabled = true;
  btn.textContent = t("installing");
  try {
    await ensureEngine();
    const src = asrSource(id);
    if (!sharedVad) sharedVad = await fetchAsset(VAD_URL, VAD_URL);
    if (!sharedPara) sharedPara = await fetchAsset(PARA_URL, PARA_URL);
    await fetchAsset(src.url, src.key, (l, tot) => {
      btn.textContent = `${tot ? Math.round((l / tot) * 100) : 0}%`;
    });
    await renderPanel();
  } catch (e) {
    toast(t("dlError"));
    btn.disabled = false;
    btn.textContent = t("install");
  }
}

async function selectPack(id) {
  active = id;
  localStorage.setItem("va-active", id);
  $("langBtnLabel").textContent = packLabel(packById[id]);
  await renderPanel();
  togglePanel(false);
  // warm up the engine with the newly selected model
  try {
    await ensureEngine();
    await ensureActive(id);
  } catch { /* surfaced on next record attempt */ }
}

function togglePanel(open) {
  const want = open ?? !$("panel").classList.contains("open");
  $("panel").classList.toggle("open", want);
  $("scrim").classList.toggle("on", want);
  if (want) renderPanel();
}

/* ---------- wire up ---------- */
function applyLang() {
  const fa = lang === "fa";
  document.documentElement.lang = lang;
  document.documentElement.dir = fa ? "rtl" : "ltr";
  $("appTitle").textContent = t("title");
  $("tagline").textContent = t("tagline");
  $("copyLabel").textContent = t("copy");
  $("clearBtn").textContent = t("clear");
  $("panelTitle").textContent = t("langPanel");
  $("panelHint").textContent = t("panelHint");
  $("privacyNote").textContent = t("offline");
  $("creditText").textContent = t("credit");
  $("langToggle").textContent = fa ? "English" : "فارسی";
  $("langBtnLabel").textContent = packLabel(packById[active]);
  setStatus(recording ? "listening" : "idle");
  render();
  if ($("panel").classList.contains("open")) renderPanel();
}

window.addEventListener("DOMContentLoaded", () => {
  applyLang();
  render();
  setStatus("idle");

  $("micBtn").addEventListener("click", toggleRecording);
  $("copyBtn").addEventListener("click", async () => {
    const text = wordsToText(committed.concat(partial)).trim();
    if (!text) return;
    try { await navigator.clipboard.writeText(text); toast(t("copied")); } catch {}
  });
  $("clearBtn").addEventListener("click", () => {
    committed = []; partial = []; detectedLang = ""; render();
  });
  $("langBtn").addEventListener("click", () => togglePanel());
  $("panelClose").addEventListener("click", () => togglePanel(false));
  $("scrim").addEventListener("click", () => togglePanel(false));
  $("langToggle").addEventListener("click", () => {
    lang = lang === "fa" ? "en" : "fa";
    localStorage.setItem("va-lang", lang);
    applyLang();
  });

  // register the service worker for offline use (best-effort)
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
});
