const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("perch", {
  localModel: !process.argv.includes("--perch-lite"),
  key: (action, value) => ipcRenderer.invoke("speech-key", action, value),
  send: (data) => ipcRenderer.send("command", data),
  on: (fn) => ipcRenderer.on("event", (_, data) => fn(data)),
});
