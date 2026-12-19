const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("perch", {
  manage: (action, data) => ipcRenderer.invoke("manage",action,data),
  localModel: !process.argv.includes("--perch-lite"),
  key: (action, value) => ipcRenderer.invoke("speech-key", action, value),
  send: (data) => ipcRenderer.send("command", data),
  on: (fn) => ipcRenderer.on("event", (_, data) => fn(data)),
});
