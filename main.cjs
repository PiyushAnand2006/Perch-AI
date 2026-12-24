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
  shell,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { spawn, execFile } = require("node:child_process");
const readline = require("node:readline");
const {syncFolder, latest, downloadUpdate} = require("./services.cjs");
const nvidiaModels = require("./nvidia-models.cjs");
const {AutoUpdates,launchAfterExit}=require("./auto-updates.cjs");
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
    const updatePath = path.join(app.getPath("userData"), "updates.key");
    const edition = fs.existsSync(path.join(__dirname,".runtime","assistant.gguf")) ? "Offline" :
      app.isPackaged && fs.existsSync(path.join(path.dirname(process.execPath),"Web.installed")) ? "Web" : "Lite";
    const modelDir=path.join(process.env.LOCALAPPDATA || app.getPath("userData"),"Perch","Models");
    const legacyModel=path.join(app.getPath("userData"),"assistant.gguf");
    const extraModel=fs.existsSync(legacyModel) ? legacyModel : path.join(modelDir,"assistant.gguf");
    const hasLocal=edition==="Offline" || fs.existsSync(extraModel);
    const bundled=path.join(__dirname,".runtime");
    const speechNames=["vosk-model-small-en-us-0.15","vosk-model-small-hi-0.22","vosk-model-small-es-0.42",
      "vosk-model-small-fr-0.22","vosk-model-small-de-0.15","vosk-model-spk-0.4"];
    const speechReady=()=>speechNames.every(name=>[modelDir,bundled].some(dir=>fs.existsSync(path.join(dir,name,"am","final.mdl")) ||
      (name==="vosk-model-spk-0.4" && fs.existsSync(path.join(dir,name,"final.ext.raw")))));
    const initialMode=app.isPackaged && edition==="Web" ?
      (fs.existsSync(path.join(path.dirname(process.execPath),"LocalSetup.installed")) ? "local" : "api") : "";
    let downloading = false, benchmarking = false, restartForUpdate=false;
    const updates=new AutoUpdates({
      current:app.getVersion(),edition,folder:path.join(app.getPath("userData"),"update-cache"),
      getToken:async()=>fs.existsSync(updatePath) ? (await safeStorage.decryptStringAsync(fs.readFileSync(updatePath))).result : "",
      latest,downloadUpdate,notify:state=>{
        emit({type:"auto-update",...state});
        if(state.state==="ready" && Notification.isSupported()) {
          const note=new Notification({title:"Perch update ready",body:"Version "+state.version+" will install when Perch closes."});
          note.on("click",()=>{if(!win.isDestroyed()){win.show();win.focus();}});
          note.show();
        }
      }
    });
    app.on("before-quit",()=>{
      if(app.isPackaged && updates.enabled && updates.pending)
        launchAfterExit(updates.pending.file,process.execPath,restartForUpdate);
      updates.stop();
    });
    // Keep the storage interface synchronous so a failed save cannot advance the UI.
    ipcMain.on("profile", async (event, action, value) => {
      try {
        if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame)
          throw Error();
        if (action === "seal")
          event.returnValue = (await safeStorage.encryptStringAsync(value)).toString("base64");
        else if (action === "open")
          event.returnValue = (await safeStorage.decryptStringAsync(Buffer.from(value,"base64"))).result;
        else throw Error();
      } catch { event.returnValue = null; }
    });
    ipcMain.handle("manage", async (e, action, input = {}) => {
      if (e.sender !== win.webContents || e.senderFrame !== win.webContents.mainFrame)
        throw Error("Invalid window");
      try {
        if(action==="auto-updates") {
          updates.configure(app.isPackaged && input.enabled===true);
          return {enabled:updates.enabled,pending:updates.pending?.version};
        }
        if(action==="update-state") return {pending:updates.pending?.version};
        if(action==="restart-update") {
          if(!app.isPackaged || !updates.enabled || !updates.pending) return {error:"No automatic update is ready."};
          const answer=await dialog.showMessageBox(win,{type:"question",buttons:["Restart and update","Cancel"],defaultId:1,cancelId:1,
            message:"Restart Perch to install version "+updates.pending.version+"?",
            detail:"Audio capture and the current session will close."});
          if(answer.response!==0) return {message:"Restart cancelled."};
          restartForUpdate=true;
          app.quit();
          return {message:"Restarting to install update."};
        }
        if(action==="vision-status" || action==="vision-pull") {
          try {
            const svc=require("./services.cjs");
            if(action==="vision-pull") await svc.pullVision();
            return {installed:await svc.visionStatus()};
          } catch { return {error:"Start Ollama and check its connection or available disk space."}; }
        }
        if(action==="benchmark-nvidia") {
          const key=await savedKey();
          if(!key) return {error:"Save your NVIDIA key first."};
          if(benchmarking) return {error:"A model test is already running."};
          benchmarking=true;
          try { return await nvidiaModels.benchmark(key,fetch,(completed,total)=>emit({type:"nvidia-benchmark-progress",completed,total})); }
          catch (err) { return {error:err.message?.startsWith("NVIDIA ") ? err.message : "NVIDIA catalog connection failed or timed out."}; }
          finally { benchmarking=false; }
        }
        if(action==="test-speech") {
          const key=await savedKey();
          if(!key) return {error:"Save your NVIDIA key first."};
          return new Promise(resolve=>{
            const child=execFile(python,["-B",path.join(__dirname,"engine.py"),"--speech-check"],
              {windowsHide:true,timeout:35000,encoding:"utf8"},(error,stdout)=>{
                try { if (!error) return resolve(JSON.parse(stdout)); } catch {}
                resolve({error:"Speech test failed. Check Windows speech and your connection."});
              });
            child.stdin.on("error",()=>{});
            child.stdin.end(key+"\n"+nvidiaModels.sampleQuestion().text+"\n");
          });
        }
        if(action==="test-nvidia") {
          const key=await savedKey();
          if(!key) return {error:"Save your NVIDIA key first."};
          try {
            const model=nvidiaModels.validModelId(input.model) ? input.model : input.small ? nvidiaModels.SMALL : nvidiaModels.DEFAULT;
            const result=await nvidiaModels.testModel(key,model);
            return result.error ? {error:result.error} : {message:"First NVIDIA answer text in "+result.ms+" ms."};
          } catch { return {error:"NVIDIA connection failed or timed out."}; }
        }
        if(action==="jobs") return {jobs:await require("./career.cjs").jobs()};
        if(action==="open-job") { await require("./career.cjs").openJob(input.url); return {}; }
        if(action==="context" || action==="diagram"){
          try {
            const svc=require("./services.cjs");
            return {text:await (action==="context" ? svc.publicPage(input.url) : svc.describePreview(input.image))};
          } catch {
            return {error:action==="context" ? "Use a direct public HTTPS page without redirects or paste the text." :
              "Start local Ollama with gemma3:4b installed and try again."};
          }
        }
        if(action==="speech-status") return {installed:speechReady()};
        if(action==="speech-download") {
          if(speechReady()) return {installed:true};
          if(downloading) return {error:"Another download is in progress."};
          downloading=true;
          try {
            const python=app.isPackaged ? path.join(bundled,"python","python.exe") : "python";
            await new Promise((resolve,reject)=>execFile(python,["-B",path.join(__dirname,"model_setup.py"),modelDir,"--speech"],
              {windowsHide:true,timeout:7200000,maxBuffer:1024*1024},err=>err ? reject(err) : resolve()));
            return {installed:speechReady()};
          } catch { return {error:"Speech model download failed. Check internet and disk space."}; }
          finally { downloading=false; }
        }
        if(action==="model" && edition!=="Offline" && !hasLocal){
          if(downloading) return {message:"Another download is in progress."};
          downloading=true;
          try {
            fs.mkdirSync(modelDir,{recursive:true});
            await require("./services.cjs").downloadModel(modelDir);
            return {message:"Qwen verified. Quit and reopen Perch to enable local answers."};
          } catch { return {error:"Could not download or verify Qwen. Check network and disk space."}; }
          finally {downloading=false;}
        }
        if (action === "account-sync") {
          try { return {data:await require("./services.cjs").syncAccount(input)}; }
          catch { return {error:"Sync failed. Check private repository access and passphrase. Retry conflicts or use folder sync for snapshots above 1 MB."}; }
        }
        if (action === "sync") {
          const choice = await dialog.showOpenDialog(win, {title:"Choose your private Perch sync folder", properties:["openDirectory","createDirectory"]});
          if (choice.canceled) return {};
          return {data: await syncFolder(choice.filePaths[0],input.password,input.device,input.data)};
        }
        if (action === "remove-access") {
          fs.rmSync(updatePath, {force:true});
          return {message:"GitHub update access removed."};
        }
        if (action === "version") return {message:"Perch " + app.getVersion() + " · " + edition +
          (fs.existsSync(updatePath) ? " · Update access saved" : "")};
        if (action === "releases") {
          await shell.openExternal("https://github.com/PiyushAnand2006/Perch-AI/releases/latest");
          return {};
        }
        if (action === "login") {
          if (!app.isPackaged) return {error:"Install Perch first to enable startup."};
          app.setLoginItemSettings({openAtLogin: !!input.enabled});
          return {message:app.getLoginItemSettings().openAtLogin ? "Startup enabled" : "Startup disabled"};
        }
        if (!["check","download"].includes(action)) return {};
        const token = input.token || (fs.existsSync(updatePath) ?
          (await safeStorage.decryptStringAsync(fs.readFileSync(updatePath))).result : "");
        if (token && !/^github_pat_[a-zA-Z0-9_]{30,255}$/.test(token))
          return {error:"Use a fine-grained GitHub token with read-only Contents access."};
        const asset = await latest(app.getVersion(),edition,token);
        if (input.token && input.remember) {
          if (!await safeStorage.isAsyncEncryptionAvailable()) throw Error("No encryption");
          fs.writeFileSync(updatePath,await safeStorage.encryptStringAsync(input.token));
        }
        if (!asset) return {message:"You have the latest version."};
        if (action === "check") return {version:asset.version, message:"Version " + asset.version + " is available."};
        if (downloading) return {message:"An update is already downloading."};
        downloading = true;
        try {
          const file = await downloadUpdate(asset, token, app.getPath("downloads"));
          shell.showItemInFolder(file);
          return {message:"Installer verified in Downloads. Quit Perch before installing."};
        } finally { downloading = false; }
      } catch (err) {
        return {error:action==="sync" ? "Sync failed. Check the folder, passphrase, file size and format." :
          err.code==="EEXIST" ? "A file with that name already exists in Downloads." :
          "Update unavailable. Check your network and repository access or open Releases."};
      }
    });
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
        additionalArguments: [...(initialMode ? ["--perch-initial-"+initialMode] : []),...(speechReady() ? ["--perch-speech-ready"] : []),...(!app.isPackaged && process.argv.some(a=>/(smoke|hardware)\.cjs$/.test(a))?["--perch-testing"]:[]),...(hasLocal ? [] : ["--perch-lite"])],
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
    let generationEpoch = 0;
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
    let callKeys = false, panelWidth=748;
    const bindings = {
      "Control+Enter": "ask", "Control+Shift+Enter": "screen",
      "Control+Alt+Enter": "screen", "Control+Shift+Space": "chat",
      "Control+H": "hide", "Control+Left": "previousAnswer",
      "Control+Right": "nextAnswer", "Control+Up": "scrollUp",
      "Control+Down": "scrollDown", "Control+Backspace": "clearAnswers",
      "Control+Shift+Backspace": "clear",
    };
    function sessionKeys(active) {
      const failed = [];
      for (const [key, action] of Object.entries(bindings)) {
        globalShortcut.unregister(key);
        if (active && callKeys) {
          const registered = globalShortcut.register(key, () => {
            if (action === "hide") return win.hide();
            if (["chat","clear","clearAnswers"].includes(action)) show();
            emit({type: "call-key", action});
          });
          if (!registered) failed.push(key);
        }
      }
      if (!active || !callKeys) globalShortcut.register("Control+Shift+Space", toggle);
      if (failed.length) emit({type:"error", message:"Shortcuts unavailable: " + failed.join(", ")});
    }
    sessionKeys(false);
    globalShortcut.register("Control+Shift+H", toggle);
    app.on("before-quit", () => {
      quitting = true;
    });
    win.on("close", (event) => {
      if (!quitting) {
        event.preventDefault();
        app.quit();
      }
    });
    win.on("maximize", () => emit({type:"window-state", maximized:true}));
    win.on("unmaximize", () => emit({type:"window-state", maximized:false}));
    win.once("ready-to-show", () => win.show());
    const directions = {
      Left: [-1, 0],
      Right: [1, 0],
      Up: [0, -1],
      Down: [0, 1],
    };
    function moveShortcuts(active) {
      sessionKeys(active);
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
    // Windows can drop WS_EX_TOPMOST as the transparent window changes size.
    let pinTimer;
    function ensurePinned() {
      clearTimeout(pinTimer);
      pinTimer=setTimeout(()=>{
        if (previousBounds && !win.isDestroyed() && win.isVisible() && !win.isAlwaysOnTop()) {
          win.setAlwaysOnTop(false);
          win.setAlwaysOnTop(true,"screen-saver");
        }
      },350);
    }
    win.on("resize",ensurePinned);
    win.on("show",ensurePinned);
    function compact(value) {
      if (!previousBounds) return;
      if (value && !fullBounds) fullBounds = win.getBounds();
      const b = fullBounds;
      if (!b) return;
      const a = screen.getDisplayMatching(win.getBounds()).workArea;
      const width = value ? Math.min(panelWidth, a.width) : b.width,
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
      ensurePinned();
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
    let snapshot, restarts=0;
    function startWorker(){
    worker = spawn(python, ["-B", "-u", "engine.py"], {
      cwd: __dirname,
      env:{...process.env,PERCH_MODELS_DIR:modelDir,PERCH_EXTRA_MODEL:edition!=="Offline" && hasLocal ? extraModel : ""},
      windowsHide: true,
      stdio: ["pipe", "pipe", "inherit"],
    });
    worker.stdin.on("error", () => {});
    worker.on("error", (err) => emit({ type: "error", message: err.message }));
    worker.on("exit", () => {
      ready = false;
      if (!bird.isDestroyed()) bird.webContents.send("sources", []);
      emit({ type: "offline" });
      if(!quitting && !win.isDestroyed() && restarts++ < 2)
        setTimeout(()=>{if(!quitting && !win.isDestroyed()) startWorker();},1500);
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
    }
    startWorker();
    const send = (data) => {
      if (worker.stdin.writable)
        worker.stdin.write(JSON.stringify(data) + "\n");
      else emit({ type: "offline" });
    };
    win.webContents.on("render-process-gone", () => {
      worker.kill();
      if(!quitting && restarts<2) { overlay(false); win.reload(); }
    });
    win.webContents.on("did-start-loading", () => {
      stopAudio();
      generationEpoch++;
      send({ type: "cancel" });
    });
    ipcMain.on("command", async (e, data) => {
      if (e.sender !== win.webContents || !data) return;
      switch (data.type) {
        case "maximize":
          if (win.isMaximized()) win.unmaximize();
          else win.maximize();
          break;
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
        case "next-display": {
          const screens = screen.getAllDisplays();
          if (screens.length < 2) {
            emit({type:"error", message:"Only one display is connected."});
            break;
          }
          const bounds = win.getBounds();
          const from = screen.getDisplayMatching(bounds);
          const next = screens[(screens.findIndex(d => d.id === from.id) + 1) % screens.length].workArea;
          win.setPosition(next.x + Math.max(0, Math.round((next.width-bounds.width)/2)), next.y + 10);
          break;
        }
        case "pin":
          panelWidth=[748,900,1050].includes(data.panel)?data.panel:748;
          for(const k of Object.keys(bindings)) if(bindings[k]==="ask"){
            globalShortcut.unregister(k);
            delete bindings[k];
          }
          bindings["Control+"+(["J","K"].includes(data.shortcut)?data.shortcut:"Enter")]="ask";
          callKeys = !!data.shortcuts;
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
            send({ type: "import", path: result.filePaths[0], job:data.job });
          break;
        }
        case "release-screen":
          if(snapshot?.capture===data.capture) snapshot=null;
          break;
        case "crop":
        case "screen": {
          try {
            const display = screen.getDisplayNearestPoint(
              screen.getCursorScreenPoint(),
            );
            let source;
            if(data.type==="crop"){
              if(!snapshot || snapshot.id!==data.id) throw Error("Capture again to select a region.");
              const {width,height}=snapshot.image.getSize();
              const [x,y,w,h]=data.region;
              source={thumbnail:snapshot.image.crop({x:Math.floor(x*width),y:Math.floor(y*height),width:Math.floor(w*width),height:Math.floor(h*height)})};
            } else for (let attempt=0; attempt<2; attempt++) {
              const sources = await desktopCapturer.getSources({
                types: ["screen"],
                thumbnailSize: { width: 1920, height: 1080 },
              });
              source = sources.find(s => s.display_id === String(display.id)) ||
                (screen.getAllDisplays().length === 1 ? sources[0] : null);
              if (source && !source.thumbnail.isEmpty()) break;
            }
            if (!source || source.thumbnail.isEmpty())
              throw Error("No screen image available");
            const capture=require("node:crypto").randomUUID();
            snapshot={id:data.id,image:source.thumbnail,capture};
            setTimeout(()=>{if(snapshot?.capture===capture) snapshot=null;},60000).unref();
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
                  type: "ocr", capture,
                  id: data.id,
                  preview: source.thumbnail.resize({width:720}).toJPEG(72).toString("base64"),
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
        case "forget-turn":
        case "speaker-reset":
          send(data);
          break;
        case "stop":
          pending.delete(data.source);
          send(data);
          break;
        case "prepare-local":
          if (hasLocal && !data.cloud) send(data);
          break;
        case "generate": {
          const epoch = ++generationEpoch;
          let key = "";
          if (data.cloud === true) {
            try { key = await savedKey(); } catch {}
            if (epoch !== generationEpoch) break;
            if (!key && !data.fallback) {
              emit({type:"error", message:"Save your NVIDIA key in Settings before requesting answers."});
              emit({type:"done", id:data.id, cancelled:true});
              break;
            }
          }
          send({...data, key, nvidiaModel:nvidiaModels.validModelId(data.nvidiaModel) ? data.nvidiaModel : undefined});
          break;
        }
        case "cancel":
          generationEpoch++;
          send(data);
          break;
        case "devices":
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
