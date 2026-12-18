const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  desktopCapturer,
  screen,
  Notification,
  Menu,
  globalShortcut,
  safeStorage,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { spawn, execFile } = require("node:child_process");
const readline = require("node:readline");
let win,
  quitting = false,
  worker,
  ready = false;
const emit = (data) => {
  if (win && !win.isDestroyed()) win.webContents.send("event", data);
};
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.whenReady().then(() => {
    const keyPath = path.join(app.getPath("userData"), "parakeet.key");
    async function savedKey() {
      return fs.existsSync(keyPath)
        ? (await safeStorage.decryptStringAsync(fs.readFileSync(keyPath)))
            .result
        : "";
    }
    ipcMain.handle("speech-key", async (event, action, value) => {
      if (
        event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame
      )
        throw Error("Invalid window");
      try {
        if (action === "remove") fs.rmSync(keyPath, { force: true });
        if (action === "save") {
          if (
            typeof value !== "string" ||
            !/^nvapi-[a-zA-Z0-9_-]{16,512}$/.test(value)
          )
            return { error: "Enter a valid nvapi- key from NVIDIA." };
          if (!(await safeStorage.isAsyncEncryptionAvailable()))
            return { error: "Windows encryption is unavailable." };
          fs.writeFileSync(
            keyPath + ".new",
            await safeStorage.encryptStringAsync(value),
          );
          fs.renameSync(keyPath + ".new", keyPath);
        }
        return { saved: !!(await savedKey()) };
      } catch {
        return {
          error: "Could not access the encrypted key. Remove it and try again.",
        };
      }
    });
    win = new BrowserWindow({
      show: false,
      skipTaskbar: true,
      type: "toolbar",
      frame: false,
      transparent: true,
      hasShadow: false,
      roundedCorners: false,
      resizable: false,
      width: 1220,
      height: 810,
      minWidth: 760,
      minHeight: 540,
      backgroundColor: "#00000000",
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        additionalArguments: fs.existsSync(path.join(__dirname, ".runtime", "assistant.gguf")) ? [] : ["--perch-lite"],
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });
    win.setContentProtection(true);
    const area = screen.getPrimaryDisplay().workArea;
    const bird = new BrowserWindow({
      width: 60, height: 60,
      x: area.x + Math.round((area.width - 60) / 2), y: area.y + 10,
      show: false, frame: false, type: "toolbar", skipTaskbar: true,
      transparent: true, hasShadow: false, resizable: false, roundedCorners: false,
      webPreferences: {
        preload: path.join(__dirname, "bird.cjs"),
        sandbox: true, contextIsolation: true, nodeIntegration: false,
      },
    });
    bird.setContentProtection(true);
    bird.setAlwaysOnTop(true, "screen-saver");
    bird.setMenu(null);
    bird.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    bird.webContents.on("will-navigate", (e) => e.preventDefault());
    bird.loadFile("ui/bird.html");
    const dock = () => {
      win.hide();
      const b = bird.getBounds();
      const a = screen.getDisplayMatching(b).workArea;
      bird.setPosition(Math.max(a.x, Math.min(b.x, a.x+a.width-b.width)),
        Math.max(a.y, Math.min(b.y, a.y+a.height-b.height)));
      bird.showInactive();
    };
    const pending = new Map();
    function stopAudio() {
      for (const source of ["mic", "system"]) {
        pending.delete(source);
        send({ type: "stop", source });
      }
    }
    let previousBounds,
      fullBounds,
      pass = false;
    function passThrough(value) {
      pass = !!(previousBounds && value);
      win.setIgnoreMouseEvents(pass, { forward: true });
      win.setFocusable(!pass);
      emit({ type: "pass", value: pass });
    }
    const show = () => {
      bird.hide();
      passThrough(false);
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    };
    const toggle = () => {
      if (bird.isVisible()) bird.hide();
      else if (win.isVisible() && !win.isMinimized()) win.hide();
      else show();
    };
    app.on("second-instance", show);
    const menu = Menu.buildFromTemplate([
        { label: "Open Perch", click: show },
        { label: "Hide icon", click: () => bird.hide() },
        { label: "Stop audio", click: stopAudio },
        { label: "Quit Perch", click: () => app.quit() },
    ]);
    ipcMain.on("bird", (event, action) => {
      if (event.sender !== bird.webContents) return;
      if (action === "open") show();
      if (action === "menu") menu.popup({window: bird});
      if (action === "drag") {
        const {x,y} = screen.getCursorScreenPoint();
        bird.setPosition(x - 30, y - 30);
      }
    });
    globalShortcut.register("Control+Shift+Space", toggle);
    globalShortcut.register("Control+Shift+H", toggle);
    app.on("before-quit", () => {
      quitting = true;
    });
    win.on("close", (event) => {
      if (!quitting && !win.webContents.isCrashed()) {
        event.preventDefault();
        dock();
        stopAudio();
        send({ type: "cancel" });
        emit({ type: "closed-to-icon" });
      }
    });
    win.once("ready-to-show", () => win.show());
    const directions = {
      Left: [-1, 0],
      Right: [1, 0],
      Up: [0, -1],
      Down: [0, 1],
    };
    function moveShortcuts(active) {
      const clickKey = "Control+Shift+M";
      if (active) globalShortcut.register(clickKey, () => passThrough(!pass));
      else globalShortcut.unregister(clickKey);
      for (const [key, [dx, dy]] of Object.entries(directions)) {
        const shortcut = "Control+Shift+" + key;
        if (!active) {
          globalShortcut.unregister(shortcut);
          continue;
        }
        globalShortcut.register(shortcut, () => {
          const b = win.getBounds(),
            a = screen.getDisplayMatching(b).workArea;
          const clamp = (v, min, max) => Math.max(min, Math.min(v, max));
          win.setPosition(
            clamp(b.x + dx * 40, a.x, a.x + a.width - b.width),
            clamp(b.y + dy * 40, a.y, a.y + a.height - b.height),
          );
          win.setAlwaysOnTop(true, "screen-saver");
        });
      }
    }
    win.on("hide", () => {
      passThrough(false);
      moveShortcuts(false);
    });
    win.on("show", () => {
      if (!bird.isDestroyed()) bird.hide();
      win.setContentProtection(true);
      if (previousBounds) moveShortcuts(true);
    });
    function compact(value) {
      if (!previousBounds) return;
      if (value && !fullBounds) fullBounds = win.getBounds();
      const b = fullBounds;
      if (!b) return;
      const a = screen.getDisplayMatching(b).workArea;
      const width = value ? Math.min(748, a.width) : b.width,
        height = value === "bar" ? 92 : value ? Math.min(530, a.height) : b.height;
      const pos = win.getBounds();
      win.setMinimumSize(value ? 610 : 760, value ? 92 : 540);
      win.setBounds({
        width,
        height,
        x: Math.max(a.x, Math.min(a.x + a.width - width, Math.round(pos.x + (pos.width - width) / 2))),
        y: Math.max(a.y, Math.min(pos.y, a.y + a.height - height)),
      });
      if (!value) fullBounds = undefined;
      win.setAlwaysOnTop(true, "screen-saver");
      emit({ type: "compact", value });
    }
    function overlay(enabled) {
      if (enabled && !previousBounds) {
        previousBounds = win.getBounds();
        const area = screen.getDisplayMatching(previousBounds).workArea;
        const width = Math.min(860, area.width);
        win.setBounds({
          width,
          height: Math.min(560, area.height),
          x: area.x + Math.floor((area.width - width) / 2),
          y: area.y + 10,
        });
      } else if (!enabled && previousBounds) {
        passThrough(false);
        compact(false);
        win.setBounds(previousBounds);
        previousBounds = undefined;
      }
      win.setAlwaysOnTop(enabled, "screen-saver");
      moveShortcuts(enabled);
    }
    win.setMenu(null);
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.webContents.session.setPermissionRequestHandler((_, __, cb) =>
      cb(false),
    );
    const python = app.isPackaged
      ? path.join(__dirname, ".runtime", "python", "python.exe")
      : "python";
    worker = spawn(python, ["-B", "-u", "engine.py"], {
      cwd: __dirname,
      windowsHide: true,
      stdio: ["pipe", "pipe", "inherit"],
    });
    worker.stdin.on("error", () => {});
    worker.on("error", (err) => emit({ type: "error", message: err.message }));
    worker.on("exit", () => {
      ready = false;
      if (!bird.isDestroyed()) bird.webContents.send("sources", []);
      emit({ type: "offline" });
    });
    const listening = new Set();
    readline.createInterface({ input: worker.stdout }).on("line", (line) => {
      try {
        const msg = JSON.parse(line);
        if (msg.type === "ready") ready = true;
        if (msg.type === "listening" || msg.type === "stopped") {
          if (msg.type === "listening") listening.add(msg.source);
          else listening.delete(msg.source);
          if (!bird.isDestroyed()) bird.webContents.send("sources", [...listening]);
        }
        if (msg.type === "meeting" && !previousBounds && !win.isFocused()) {
          const note = new Notification({ title: "Perch", body: msg.message });
          note.on("click", () => {
            win.show();
            win.focus();
          });
          note.show();
        }
        emit(msg);
      } catch {
        console.warn("Unexpected worker output");
      }
    });
    const send = (data) => {
      if (worker.stdin.writable)
        worker.stdin.write(JSON.stringify(data) + "\n");
      else emit({ type: "offline" });
    };
    win.webContents.on("render-process-gone", () => worker.kill());
    win.webContents.on("did-start-loading", () => {
      stopAudio();
      send({ type: "cancel" });
    });
    ipcMain.on("command", async (e, data) => {
      if (e.sender !== win.webContents || !data) return;
      switch (data.type) {
        case "dock":
          dock();
          break;
        case "hide":
          win.hide();
          break;
        case "close":
          win.close();
          break;
        case "pass":
          passThrough(!pass);
          break;
        case "compact":
          compact(data.value);
          break;
        case "init":
          if (ready) emit({ type: "ready" });
          send({ type: "devices" });
          break;
        case "pin":
          overlay(!!data.value);
          break;
        case "opacity":
          win.setOpacity(Math.max(0.45, Math.min(1, Number(data.value) || 1)));
          break;
        case "import": {
          const result = await dialog.showOpenDialog(win, {
            properties: ["openFile"],
            filters: [
              { name: "Documents", extensions: ["pdf", "txt", "md", "docx"] },
            ],
          });
          if (!result.canceled)
            send({ type: "import", path: result.filePaths[0] });
          break;
        }
        case "screen": {
          try {
            const display = screen.getDisplayNearestPoint(
              screen.getCursorScreenPoint(),
            );
            const sources = await desktopCapturer.getSources({
              types: ["screen"],
              thumbnailSize: { width: 1920, height: 1080 },
            });
            const source =
              sources.find((s) => s.display_id === String(display.id)) ||
              sources[0];
            if (!source || source.thumbnail.isEmpty())
              throw Error("No screen image available");
            const ocr = execFile(
              "powershell.exe",
              [
                "-NoProfile",
                "-NonInteractive",
                "-File",
                path.join(__dirname, "ocr.ps1"),
              ],
              { windowsHide: true, timeout: 20000 },
              (err, text) => {
                emit({
                  type: "ocr",
                  id: data.id,
                  text: err ? "" : text.trim(),
                  message: err
                    ? "Windows OCR failed. Paste the question instead."
                    : "No text detected.",
                });
              },
            );
            ocr.stdin.on("error", () => {});
            ocr.stdin.end(source.thumbnail.toPNG().toString("base64"));
          } catch (err) {
            emit({ type: "error", message: err.message });
          }
          break;
        }
        case "listen": {
          let key = "";
          if (data.cloud === true) {
            pending.set(data.source, data.ticket);
            try {
              key = await savedKey();
            } catch {}
            if (pending.get(data.source) !== data.ticket) {
              emit({
                type: "stopped",
                source: data.source,
                ticket: data.ticket,
              });
              break;
            }
            pending.delete(data.source);
            if (!key) {
              emit({
                type: "error",
                message:
                  "Save your NVIDIA key in Settings or select local transcription.",
              });
              emit({
                type: "stopped",
                source: data.source,
                ticket: data.ticket,
              });
              break;
            }
          }
          send({ ...data, key });
          break;
        }
        case "stop":
          pending.delete(data.source);
          send(data);
          break;
        case "generate": {
          let key = "";
          if (data.cloud === true) {
            try { key = await savedKey(); } catch {}
            if (!key) {
              emit({type:"error", message:"Save your NVIDIA key in Settings before requesting answers."});
              emit({type:"done", id:data.id, cancelled:true});
              break;
            }
          }
          send({...data, key});
          break;
        }
        case "devices":
        case "cancel":
        case "detect":
          send(data);
      }
    });
    win.loadFile("ui/index.html");
    win.on("closed", () => {
      worker.kill();
      if (!bird.isDestroyed()) bird.destroy();
    });
  });
}
