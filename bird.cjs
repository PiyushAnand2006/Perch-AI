const { ipcRenderer } = require("electron");
window.addEventListener("DOMContentLoaded", () => {
  const button = document.querySelector("button");
  let start, moved;
  button.onpointerdown = (e) => {
    if (e.button !== 0) return;
    button.setPointerCapture(e.pointerId);
    start = e;
    moved = false;
  };
  button.onpointermove = (e) => {
    if (!start || !(e.buttons & 1)) return;
    if (Math.hypot(e.screenX-start.screenX, e.screenY-start.screenY) > 4)
      moved = true;
    if (moved) ipcRenderer.send("bird", "drag");
  };
  button.onlostpointercapture = () => { start = null; };
  button.onclick = (e) => {
    if (!moved || !e.detail) ipcRenderer.send("bird", "open");
  };
  button.oncontextmenu = (e) => {
    e.preventDefault();
    ipcRenderer.send("bird", "menu");
  };
  ipcRenderer.on("sources", (_, sources) => {
    button.classList.toggle("listening", sources.length > 0);
    button.title = sources.length
      ? "Listening to " + sources.join(" and ") + " · Right-click to stop"
      : "Open Perch · Drag to move · Right-click for options";
  });
});
