"use strict";

const button = document.getElementById("record");
const modeLabel = document.getElementById("modeLabel");
let drag = null;

window.avanDesktop.onOverlayState((state) => {
  button.dataset.state = state;
  modeLabel.textContent = { idle: "AVAN", preparing: "WAIT", recording: "REC", finishing: "···" }[state] || "AVAN";
  button.setAttribute("aria-label", {
    idle: "Start recording", preparing: "Preparing microphone", recording: "Stop recording", finishing: "Finishing transcription",
  }[state] || "Start recording");
  button.setAttribute("aria-pressed", String(state === "preparing" || state === "recording"));
});

button.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  drag = { startX: event.screenX, startY: event.screenY, x: window.screenX, y: window.screenY, moved: false };
  button.setPointerCapture(event.pointerId);
});
button.addEventListener("pointermove", (event) => {
  if (!drag) return;
  const dx = event.screenX - drag.startX;
  const dy = event.screenY - drag.startY;
  if (Math.hypot(dx, dy) > 5) drag.moved = true;
  if (drag.moved) window.avanDesktop.move(drag.x + dx, drag.y + dy);
});
button.addEventListener("pointerup", (event) => {
  if (event.button !== 0 || !drag) return;
  if (!drag.moved) window.avanDesktop.toggle();
  drag = null;
});
button.addEventListener("pointercancel", () => { drag = null; });
button.addEventListener("contextmenu", (event) => {
  event.preventDefault();
  window.avanDesktop.open();
});
