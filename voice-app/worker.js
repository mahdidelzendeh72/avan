/*
 * Recognition worker — owns the tinyasr wasm instance and the live session.
 *
 * Uses tinyasr's streaming session API:
 *   tinyasr_session_new / tinyasr_session_push / tinyasr_session_finish / tinyasr_session_free
 * push/finish return a JSON array of events: commit, partial, replace, language, eou.
 *
 * Commands (from main thread):
 *   init     { wasm }                       instantiate the engine once
 *   load     { id, asr, vad, para }         load a model pack and make it active
 *   activate { id }                         switch to an already-loaded model
 *   start    {}                             open a live session on the active model
 *   push     { samples }                    feed mono 16 kHz Float32 audio
 *   stop     {}                             finish the session (flush final words)
 *
 * Reports: inited · loaded(id, languages) · started · commit(words) · partial(open,tail)
 *          · replace(words) · language(lang) · stopped · error
 */
"use strict";

const OUT = (m, transfer) => self.postMessage(m, transfer || []);
const RATE = 16000;

let x = null; // wasm exports
const modelsById = new Map(); // id -> models pointer
let active = 0; // active models pointer
let activeId = "";
let session = 0;

function cstr(ptr) {
  if (!ptr) return "";
  const bytes = new Uint8Array(x.memory.buffer, ptr);
  let end = bytes.indexOf(0);
  if (end < 0) end = bytes.length;
  return new TextDecoder().decode(bytes.subarray(0, end));
}

function put(bytes) {
  const p = x.tinyasr_alloc(bytes.length);
  new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes);
  return [p, bytes.length];
}

async function init(cmd) {
  const { instance } = await WebAssembly.instantiate(cmd.wasm, {
    env: { now: () => performance.now() / 1000 },
  });
  x = instance.exports;
  if (!x.memory || !x.tinyasr_load || !x.tinyasr_session_new) {
    throw new Error("not a streaming-capable single-thread tinyasr wasm build");
  }
  OUT({ type: "inited" });
}

function load(cmd) {
  // free a previous handle for the same id (re-download / repair)
  if (modelsById.has(cmd.id)) {
    const old = modelsById.get(cmd.id);
    if (old && old !== active) x.tinyasr_free(old);
    modelsById.delete(cmd.id);
  }

  const asr = put(new Uint8Array(cmd.asr));
  const vad = put(new Uint8Array(cmd.vad));
  const err = x.tinyasr_alloc(512);
  const m = x.tinyasr_load(asr[0], asr[1], vad[0], vad[1], err, 512);
  const reason = cstr(err);
  x.tinyasr_dealloc(err, 512);
  x.tinyasr_dealloc(asr[0], asr[1]);
  x.tinyasr_dealloc(vad[0], vad[1]);
  if (!m) throw new Error(`tinyasr_load failed: ${reason}`);

  if (cmd.para) {
    const para = put(new Uint8Array(cmd.para));
    const perr = x.tinyasr_alloc(512);
    const ok = x.tinyasr_set_para(m, para[0], para[1], perr, 512);
    const why = cstr(perr);
    x.tinyasr_dealloc(perr, 512);
    x.tinyasr_dealloc(para[0], para[1]);
    if (!ok) throw new Error(`tinyasr_set_para failed: ${why}`);
  }

  modelsById.set(cmd.id, m);
  setActive(cmd.id);
}

function setActive(id) {
  const m = modelsById.get(id);
  if (!m) throw new Error(`model ${id} is not loaded`);
  active = m;
  activeId = id;
  const langs = [];
  for (let i = 0; i < x.tinyasr_lang_count(m); i++) {
    const p = x.tinyasr_lang(m, i);
    if (p) langs.push(cstr(p));
  }
  OUT({ type: "loaded", id, languages: langs });
}

function start() {
  if (!active) throw new Error("no active model");
  if (session) { x.tinyasr_session_free(session); session = 0; }
  // langs=0 (NULL = every language the model knows), start_lang=0, clock=0 (NULL),
  // beam=0 (default 4 for the full-context re-decodes), low_cpu=0
  session = x.tinyasr_session_new(active, 0, 0, 0, 0, 0);
  if (!session) throw new Error("tinyasr_session_new failed");
  OUT({ type: "started" });
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const cleanWords = (a) =>
  Array.isArray(a)
    ? a.flatMap((w) =>
        w && typeof w.text === "string"
          ? [{ text: w.text, start: num(w.start), end: num(w.end) }]
          : [],
      )
    : [];

function emit(json) {
  let events;
  try {
    events = JSON.parse(json);
  } catch {
    return;
  }
  if (!Array.isArray(events)) return;
  for (const e of events) {
    if (!e || typeof e.type !== "string") continue;
    if (e.type === "commit") OUT({ type: "commit", words: cleanWords(e.words) });
    else if (e.type === "replace") OUT({ type: "replace", words: cleanWords(e.words) });
    else if (e.type === "partial") OUT({ type: "partial", open: cleanWords(e.open), tail: cleanWords(e.tail) });
    else if (e.type === "language") OUT({ type: "language", lang: String(e.lang || "") });
    else if (e.type === "eou") OUT({ type: "eou", at: num(e.at), p: num(e.p) });
  }
}

function push(cmd) {
  if (!session) return;
  const samples = new Float32Array(cmd.samples);
  const n = samples.length;
  if (!n) return;
  const p = x.tinyasr_alloc(n * 4);
  new Float32Array(x.memory.buffer, p, n).set(samples);
  try {
    const json = x.tinyasr_session_push(session, p, n);
    emit(cstr(json));
  } finally {
    x.tinyasr_dealloc(p, n * 4);
  }
}

function stop() {
  if (!session) {
    OUT({ type: "stopped" });
    return;
  }
  const json = x.tinyasr_session_finish(session);
  emit(cstr(json));
  const lang = cstr(x.tinyasr_session_lang(session));
  x.tinyasr_session_free(session);
  session = 0;
  OUT({ type: "stopped", language: lang });
}

self.onmessage = async (ev) => {
  const cmd = ev.data;
  try {
    if (cmd.type === "init") await init(cmd);
    else if (cmd.type === "load") load(cmd);
    else if (cmd.type === "activate") setActive(cmd.id);
    else if (cmd.type === "start") start();
    else if (cmd.type === "push") push(cmd);
    else if (cmd.type === "stop") stop();
  } catch (err) {
    OUT({ type: "error", op: cmd.type, message: err instanceof Error ? err.message : String(err) });
  }
};
