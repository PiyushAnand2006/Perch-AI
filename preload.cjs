const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("perch", {
  profile: (action,value) => ipcRenderer.sendSync("profile",action,value),
  manage: (action, data) => ipcRenderer.invoke("manage",action,data),
  testing: process.argv.includes("--perch-testing"),
  localModel: !process.argv.includes("--perch-lite"),
  speechReady: process.argv.includes("--perch-speech-ready"),
  initialMode: process.argv.includes("--perch-initial-local") ? "local" : process.argv.includes("--perch-initial-api") ? "api" : "",
  key: (action, value) => ipcRenderer.invoke("speech-key", action, value),
  send: (data) => ipcRenderer.send("command", data),
  on: (fn) => ipcRenderer.on("event", (_, data) => fn(data)),
});
