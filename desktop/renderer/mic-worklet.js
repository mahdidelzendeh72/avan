/*
 * Microphone capture worklet.
 * Receives raw mono frames from the audio graph and batches them into ~128 ms
 * chunks (2048 samples @ 16 kHz) before posting to the main thread, so the UI
 * is not flooded with tiny 128-sample messages.
 */
"use strict";

class MicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 2048;
    this.buf = new Float32Array(this.size);
    this.n = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (input && input[0]) {
      const ch = input[0];
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.size) {
          // transfer a copy so the worklet keeps its own buffer
          const out = this.buf.slice(0);
          this.port.postMessage(out, [out.buffer]);
          this.n = 0;
        }
      }
    }
    return true; // keep the processor alive
  }
}

registerProcessor("mic-processor", MicProcessor);
