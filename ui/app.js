const $ = (id) => document.getElementById(id);
const view = $("view"),
  modal = $("dialog"),
  send = window.perch.send;
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const paths = {
  Career: "M3 7h18v13H3zM8 7V4h8v3M3 12h18",
  Sessions: "M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z",
  Library: "M3 4v16M8 4v16M13 5v15M17 5l4 15",
  Settings: "M3 6h5m4 0h9M3 17h11m4 0h3M8 3h4v6H8zM14 14h4v6h-4z",
  plus: "M12 5v14M5 12h14",
  play: "M7 4l12 8-12 8z",
  chat: "M5 4h14q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 2-2zM8 9h8M8 13h5",
  mic: "M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10a7 7 0 0 0 14 0M12 17v5",
  wave: "M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4",
  file: "M5 3h10l4 4v14H5zM9 11h6M9 15h6",
  screen: "M3 4h18v13H3zM9 21h6m-3-4v4",
  arrow: "M4 12h16m-7-7 7 7-7 7",
};
const icon = (k) =>
  `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
const privateKeys = ["sessions","documents","deleted","career"];
function saveValue(k, value) {
  let raw = JSON.stringify(value);
  if (privateKeys.includes(k)) {
    const sealed = window.perch.profile("seal",raw);
    if (!sealed) throw Error("Windows encryption unavailable");
    raw = "vault1:" + sealed;
  }
  localStorage.setItem(k,raw);
}
function read(k, fallback) {
  const raw = localStorage.getItem(k);
  if (raw === null) return fallback;
  if (raw.startsWith("vault1:")) {
    const plain = window.perch.profile("open",raw.slice(7));
    if (!plain) {
      view.textContent = "Could not unlock saved content. Reopen Perch using the original Windows profile.";
      throw Error("Locked profile");
    }
    return JSON.parse(plain);
  }
  const value = JSON.parse(raw);
  if (privateKeys.includes(k)) {
    try { saveValue(k,value); }
    catch { alert("Could not encrypt existing "+k+". Export and free storage before continuing."); }
  }
  return value;
}
let historyRows = read("sessions", []),
  docs = read("documents", []),
  prefs = read("preferences", {
    mic: "",
    system: "",
    save: true,
    auto: false,
    questions: true,
    voice: true,
    cloud:window.perch.initialMode==="api",
    cloudAnswers:window.perch.initialMode==="api",
    nvidiaModel:window.perch.initialMode==="api" ? "nvidia/nemotron-3.5-lightning-30b-a3b" : "",
  });
const languages = [["en","English"],["hi","Hindi"],["es","Spanish"],["fr","French"],["de","German"],["auto","English / Hindi · detect per phrase (beta)"]];
let current,
  page,
  devices = [],
  filter = "All",
  busy,
  timer,
  noticeTimer,
  autoTimer,
  pendingTurn = "",
  manual = 0,
  ending = false;
const audio = {},
  partial = {},
  signals = {};
function overlayControls(pinned) {
  document.body.classList.toggle("pinned", pinned);
  for (const id of ["pass", "compact", "collapse"]) $(id).hidden = !pinned;
  if (!pinned) {
    document.body.classList.remove("compact", "collapsed", "passthrough");
    $("sourceState").textContent = "";
  }
}
function sourceState() {
  for (const src of ["mic", "system"]) {
    const button = $("float-" + src);
    if (!button) continue;
    const name = src === "mic" ? "microphone" : "system audio";
    button.setAttribute("aria-pressed", String(!!audio[src]));
    button.title = (audio[src] ? "Stop " : "Start ") + name;
    button.setAttribute("aria-label", button.title);
  }
  $("sourceState").textContent = Object.keys(audio)
    .map((s) => (s === "mic" ? "Mic" : String(prefs.system).startsWith("app:") ? "App" : "System"))
    .join(" + ");
}
for (const id of ["hide", "close", "pass", "dock", "maximize"])
  $(id).onclick = () => send({ type: id });
$("compact").onclick = () =>
  send({
    type: "compact",
    value: !document.body.classList.contains("compact"),
  });
$("collapse").onclick = () =>
  send({
    type: "compact",
    value: document.body.classList.contains("collapsed") ? false : "bar",
  });
const uuid = () => crypto.randomUUID();
function notify(text) {
  const n = $("notice");
  (modal.open ? modal : document.body).append(n);
  n.textContent = text;
  n.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (n.hidden = true), 5500);
}
function store(key, value) {
  try {
    saveValue(key,value);
    return true;
  } catch {
    notify("Storage full. Export your session before closing.");
    return false;
  }
}
function persist() {
  if (!current?.save) return true;
  current.updated = Date.now();
  const next = [current, ...historyRows.filter((s) => s.id !== current.id)];
  if (!store("sessions", next)) return false;
  historyRows = next;
  return true;
}
const check = (key, title, value) =>
  `<label class="check"><input type="checkbox" id="${key}" ${value ? "checked" : ""}>${title}</label>`;
const options = (rows, chosen) =>
  rows
    .map(
      ([id, name]) =>
        `<option value="${esc(id)}" ${String(id) === String(chosen) ? "selected" : ""}>${esc(name)}</option>`,
    )
    .join("");
const select = (key, title, rows, chosen) =>
  `<label>${title}<select id="${key}">${options(rows, chosen)}</select></label>`;
const empty = (title, text, shape = "chat") =>
  `<div class="empty">${icon(shape)}<h3>${title}</h3><p>${text}</p></div>`;
const date = (t) =>
  new Date(t).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
function dialog(title, body, submit, callback) {
  expandCoach();
  document.body.append($("notice"));
  modal.innerHTML = `<form><h2>${title}</h2>${body}<div class="actions"><button type="button" id="dismiss">Cancel</button><button class="primary">${submit}</button></div></form>`;
  $("dismiss").onclick = () => modal.close();
  modal.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    if (callback() !== false) modal.close();
  };
  modal.showModal();
}
modal.onclose = () => {
  document.body.append($("notice"));
};
document.querySelectorAll("nav button").forEach((b) => {
  b.innerHTML = icon(b.dataset.page) + b.dataset.page;
  b.title = b.dataset.page;
  b.onclick = () => go(b.dataset.page);
});
function go(name = "Sessions") {
  page = name;
  current = null;
  filter = "All";
  document.body.classList.remove("call");
  document
    .querySelectorAll("nav button")
    .forEach((b) => b.classList.toggle("active", b.dataset.page === name));
  view.innerHTML = `<div class="wrap"><header><h1>${name}</h1><div class="row" id="tools"></div></header><div id="body"></div></div>`;
  view.scrollTop = 0;
  if (name === "Career") return careerPage();
  if (name === "Library") return library();
  if (name === "Settings") return settings();
  $("tools").innerHTML =
    '<button class="flat" id="import">' +
    icon("file") +
    " Add document</button>";
  $("tools").insertAdjacentHTML("afterbegin", '<button class="small" id="guide">Setup guide</button>');
  $("guide").onclick=setupGuide;
  $("import").onclick = () => send({ type: "import" });
  $("body").innerHTML =
    `<section class="hero"><h2>Ready for your next call?</h2><p>Get live transcripts and answer suggestions, or practice with a mock interviewer.</p>
    <div class="row"><button id="start" class="primary">${icon("plus")} New session</button><button id="practice">${icon("play")} Mock interview</button></div></section>
    <div class="between"><h2>Session history</h2><div class="row"><input type="search" id="search" placeholder="Search role or company" aria-label="Search role or company"><select class="fit" id="sort" aria-label="Sort calls"><option value="status">By status</option><option value="new">Newest first</option><option value="old">Oldest first</option></select></div></div>
    <div class="filters">${["All", "Interviews", "Meetings", "Mock interviews"].map((t, i) => `<button class="${i ? "" : "active"}">${t}</button>`).join("")}</div><div id="rows"></div>`;
  $("start").onclick = () => setup("Interview");
  $("practice").onclick = () => setup("Mock interview");
  $("search").oninput = list;
  $("sort").onchange = list;
  document.querySelectorAll(".filters button").forEach(
    (b) =>
      (b.onclick = () => {
        filter = b.textContent;
        document
          .querySelectorAll(".filters button")
          .forEach((el) => el.classList.toggle("active", b === el));
        list();
      }),
  );
  list();
}
function list() {
  const query = $("search").value.trim().toLowerCase();
  const rows = historyRows.filter(
    (s) =>
      (filter === "All" || filter === s.mode + "s") &&
      [s.title, s.company].join(" ").toLowerCase().includes(query),
  );
  const sort = $("sort").value;
  rows.sort((a, b) => (sort === "old" ? a.start - b.start : b.start - a.start));
  const card = (s) =>
    `<div class="row item"><button class="open flat" data-session="${s.id}">${icon("chat")}<span>${esc(s.title)}${s.company ? " · " + esc(s.company) : ""}<small><span>${s.mode} · ${date(s.start)} · ${s.ended ? "Review" : "Resume"}</span></small></span></button><button class="small flat" data-details="${s.id}">${s.ended ? "Details" : "Edit"}</button><button class="small flat" data-delete="${s.id}">Delete</button></div>`;
  const group = (label, items) =>
    items.length
      ? `<h3 class="group-title">${label} (${items.length})</h3>` +
        items.map(card).join("")
      : "";
  $("rows").innerHTML =
    (sort === "status"
      ? group(
          "Active calls",
          rows.filter((s) => !s.ended),
        ) +
        group(
          "Past calls",
          rows.filter((s) => s.ended),
        )
      : rows.map(card).join("")) ||
    (historyRows.length
      ? empty("No matching sessions", "Try another title or filter.")
      : empty(
          "No sessions yet",
          "Your saved conversations and notes will appear here.",
        ));
  document.querySelectorAll("[data-details]").forEach(
    (b) =>
      (b.onclick = () => {
        const s = rows.find((row) => row.id === b.dataset.details);
        if (!s.ended) return setup(s.mode, s);
        const names = docs
          .filter((d) => s.docs.includes(d.id) || d.id === s.resume)
          .map((d) => d.name);
        dialog(
          "Call details",
          `<h3>${esc(s.title)}</h3><p>${esc(s.company)} · ${esc(s.mode)} · ${date(s.start)}</p><div class="entry">${esc(s.context || "No additional context")}</div><p>Response style · ${esc(s.style)}</p><p>References · ${esc(names.join(", ") || "None")}</p>`,
          "Review session",
          () => room(s),
        );
      }),
  );
  document
    .querySelectorAll("[data-session]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          room(historyRows.find((s) => s.id === b.dataset.session))),
    );
  document.querySelectorAll("[data-delete]").forEach(
    (b) =>
      (b.onclick = () =>
        dialog(
          "Delete session?",
          "<p>Its transcript, answers and notes will be permanently removed.</p>",
          "Delete",
          () => {
            const next = historyRows.filter((s) => s.id !== b.dataset.delete);
            if (store("sessions", next)) {
              store("deleted", [...read("deleted",[]),b.dataset.delete]);
              historyRows = next;
              list();
            }
          },
        )),
  );
}
function library() {
  $("tools").innerHTML =
    '<button id="paste">Paste text</button><button id="import" class="primary">Import file</button>';
  $("paste").onclick = () => editDocument({ id: uuid(), name: "", text: "" });
  $("tools").insertAdjacentHTML("afterbegin", '<button class="small" id="guide">Setup guide</button>');
  $("guide").onclick=setupGuide;
  $("import").onclick = () => send({ type: "import" });
  $("body").innerHTML =
    "<p>Add a résumé, job description or reference. Select documents when creating a session.</p>" +
    (docs
      .map(
        (d, i) =>
          `<div class="item row"><button class="flat open" data-doc="${i}">${icon("file")}${esc(d.name)}</button><button class="small flat" data-remove="${i}">Delete</button></div>`,
      )
      .join("") ||
      empty(
        "Your library is empty",
        "Import PDF, DOCX, Markdown or text files.",
        "file",
      ));
  document
    .querySelectorAll("[data-doc]")
    .forEach((b) => (b.onclick = () => editDocument(docs[b.dataset.doc])));
  document.querySelectorAll("[data-remove]").forEach(
    (b) =>
      (b.onclick = () =>
        dialog(
          "Delete document?",
          "<p>Future requests will no longer use this document.</p>",
          "Delete",
          () => {
            const next = docs.filter((_, i) => i !== Number(b.dataset.remove));
            if (store("documents", next)) {
              store("deleted", [...read("deleted",[]),d.id]);
              docs = next;
              library();
            }
          },
        )),
  );
}
function editDocument(d) {
  dialog(
    "Reference document",
    `<label>Name<input required maxlength="140" id="name" value="${esc(d.name)}"></label><label>Text<textarea id="text" required maxlength="30000" rows="10">${esc(d.text)}</textarea></label>`,
    "Save document",
    () => {
      const next = [
        { id: d.id, name: $("name").value, text: $("text").value, updated:Date.now() },
        ...docs.filter((x) => x.id !== d.id),
      ];
      if (!store("documents", next)) return false;
      docs = next;
      go("Library");
    },
  );
}
function settings() {
  $("body").innerHTML =
    `<form class="box"><h2>Audio sources</h2><p>Audio starts only when you turn on a source inside a call.</p>
    <div class="stack" id="devices"></div>
    <button type="button" class="small" id="refreshDevices">Refresh apps and devices</button>
    <small>App entries capture a process and its children, including other browser tabs. Re-select after restarting the app.</small>
    ${check("speakers","Separate other speakers locally (experimental)",prefs.speakers)}
    <small>With consent, group similar voices during system capture. Short phrases may stay unlabeled. Voice vectors are discarded on stop.</small>
    <h2>Operating mode</h2>
    <button type="button" id="changeMode">Choose API or local models</button>
    <h2>Transcription</h2>
    <button type="button" id="getSpeech" hidden>Download local speech models</button>
    <small id="speechModelStatus" role="status"></small>
    ${select(
      "provider",
      "Speech engine",
      [
        ["local", "Local · Vosk"],
        ["nvidia", "NVIDIA Parakeet · cloud"],
      ],
      prefs.cloud ? "nvidia" : "local",
    )}
    <p class="hint">Local keeps audio on this PC. NVIDIA receives English speech clips. Install local speech for live previews and a backup transcript if NVIDIA fails.</p>
    ${select("speechLanguage","Speech language",languages,prefs.speechLanguage || "en")}
    <h2>AI answers</h2>
    ${window.perch.localModel ? "<small>Qwen 2.5 · 1.5B installed</small>" : '<button type="button" id="getModel">Download local Qwen from Hugging Face · 1.12 GB</button>'}
    ${select("answerProvider", "Answer engine", [
      ["local", window.perch.localModel ? "Local · Qwen" : "Off · download Qwen to enable local answers"],
      ["nvidia", "NVIDIA · Gemma 3 12B"],
      ["small", "NVIDIA · Gemma 3 4B"],
      ...(prefs.nvidiaModel && !["google/gemma-3-12b-it","google/gemma-3-4b-it"].includes(prefs.nvidiaModel)
        ? [["model:"+prefs.nvidiaModel,"NVIDIA · "+prefs.nvidiaModel]] : []),
    ], prefs.cloudAnswers ? (prefs.nvidiaModel && !["google/gemma-3-12b-it","google/gemma-3-4b-it"].includes(prefs.nvidiaModel)
      ? "model:"+prefs.nvidiaModel : (prefs.smallModel ? "small" : "nvidia")) : "local")}
    <p class="hint">NVIDIA answers send the question, session title, transcript excerpts and selected reference text to NVIDIA. This includes automatic answers, mock interviews and notes. Keep speech set to Local to avoid sending audio.</p>
    <label>NVIDIA API key<input id="speechKey" type="password" autocomplete="off" placeholder="nvapi-…" maxlength="518"></label>
    <div class="between"><small id="keyInfo" role="status">Checking key…</small><button class="small" type="button" id="forgetKey">Remove key</button></div>
    <button type="button" id="testSpeech">Test NVIDIA speech</button>
    <small id="speechCheckResult" role="status">Sends a new synthetic English question to NVIDIA on each test. Your microphone stays off.</small>
    <button type="button" id="testNvidia">Test saved NVIDIA answer key</button>
    <small id="nvidiaTestResult" role="status">Sends a short sample prompt to NVIDIA when clicked.</small>
    <button type="button" id="benchmarkNvidia">Fetch and test available models</button>
    <small class="hint">Ranks models by time to first answer text. Each run uses a fresh question shared by all models. This may use API quota and take several minutes. Save the key first.</small>
    <div id="modelResults" role="status" aria-live="polite"></div>
    ${window.perch.localModel ? check("fallback","On NVIDIA answer failure, restart locally with Qwen",prefs.fallback) : ""}
    <h2>Local diagram descriptions</h2>
    <p class="hint">Requires Ollama running on this PC. The optional Gemma 3 4B model uses additional disk space.</p>
    <div class="row"><button type="button" id="checkVision">Check Ollama</button>
      <button type="button" id="pullVision" hidden>Download Gemma 3 4B</button></div>
    <small id="visionStatus" role="status"></small>
    <h2>Audio and transcript</h2>
    <button type="button" id="audioTest">Test audio</button>
    ${check("clean","Reduce quiet noise and speaker echo (experimental, use both devices for echo)",prefs.clean)}
    ${check("punctuate","Add simple sentence punctuation",prefs.punctuate)}
    <label>Vocabulary corrections · one per line<textarea id="vocabulary" maxlength="1200" placeholder="post grass=Postgres">${esc(prefs.vocabulary)}</textarea></label>
    <h2>Session defaults</h2>
    ${select("theme","Appearance",[["light","Light"],["dark","Dark"],["system","System"]],prefs.theme)}
    ${select("panel","Floating panel",[["748","Standard"],["900","Wide"],["1050","Extra wide"]],prefs.panel)}
    ${select("shortcut","Global answer key",[["Enter","Ctrl+Enter"],["J","Ctrl+J"],["K","Ctrl+K"]],prefs.shortcut)}
    ${select("retention","Delete completed sessions on startup (sync propagates deletions)",[["0","Keep until deleted"],["30","After 30 days"],["90","After 90 days"]],prefs.retention)}
    ${check("fastAnswers","Prioritize fast replies during interviews and meetings",prefs.fastAnswers!==false)}
    <small>Processes system audio in 40 ms frames. Uses local text if NVIDIA speech takes over 700 ms and a preview is available. Shortens live prompts and skips extra reasoning for Nemotron Lightning.</small>
    ${select("pauseMs","Delay after speech recognition finishes",[["120","Quick · 0.12 s"],["600","Short · 0.6 s"],["1200","Standard · 1.2 s"],["2000","Long · 2 s"]],prefs.pauseMs || 120)}
    ${check("questions","Limit auto-answer to likely questions and requests",prefs.questions)}
    ${select("program","Coding practice",[["","General answers"],...["Python","JavaScript","Java","C++","Go","SQL"].map(t=>[t,t])],prefs.program)}
    <label>Reusable answer instructions<textarea maxlength="500" id="template">${esc(prefs.template)}</textarea></label>
    ${check("auto", "Suggest answers after the other speaker pauses", prefs.auto)}
    ${check("callKeys", "Use global shortcuts during pinned calls", prefs.callKeys)}
    <p class="hint">Overrides other apps while pinned. Ctrl+Enter answers, Ctrl+Shift+Enter reads screen text, Ctrl+Shift+Space opens chat, Ctrl+H hides. Ctrl+Left/Right browses answers, Ctrl+Up/Down scrolls. Ctrl+Backspace asks to clear answers, Ctrl+Shift+Backspace asks to clear transcript.</p>
    <p class="hint">Minimize to the floating bird. Right-click it to stop audio or quit. Ctrl+Shift+H shows or hides Perch. In an overlay, Ctrl+Shift+M toggles click-through and Ctrl+Shift+Arrow moves the window. Close stops audio.</p>
    ${check("save", "Save sessions on this computer", prefs.save)}${check("voice", "Read mock questions aloud", prefs.voice)}
    ${check("detect", "Notify me when a meeting app uses the microphone", prefs.detect)}
    <p class="hint">Detection checks Windows activity for common meeting apps and browsers. It can miss meetings or flag other microphone use. No audio is recorded by detection.</p>
    <div class="actions"><button class="primary">Save settings</button></div></form>`;
  deviceFields();
  $("refreshDevices").onclick=()=>send({type:"devices"});
  $("audioTest").onclick=audioTest;
  $("changeMode").onclick=setupGuide;
  let speechInstalled=window.perch.speechReady;
  const speechButton=$("getSpeech"), speechStatus=$("speechModelStatus");
  window.perch.manage("speech-status").then(r=>{
    if(!speechStatus.isConnected) return;
    speechInstalled=!!r.installed;
    speechButton.hidden=speechInstalled;
    speechStatus.textContent=speechInstalled ? "Local speech models installed." : "Local speech models are not installed.";
  });
  speechButton.onclick=async ()=>{
    speechButton.disabled=true; speechStatus.textContent="Downloading speech models. Keep Perch open…";
    try {
      const r=await window.perch.manage("speech-download");
      speechInstalled=!!r.installed;
      speechStatus.textContent=r.error || (speechInstalled ? "Local speech models installed." : "Models are not ready.");
      speechButton.hidden=speechInstalled;
    } catch {speechStatus.textContent="Download failed. Check your connection.";}
    finally {speechButton.disabled=false;}
  };
  if ($("getModel")) $("getModel").onclick=async e=>{
    const b=e.currentTarget;
    b.disabled=true;
    b.textContent="Downloading and verifying Qwen… Keep Perch open.";
    const r=await window.perch.manage("model");
    b.textContent=r.error||r.message;
    b.disabled=!r.error;
  };
  serviceSettings();
  $("body").insertAdjacentHTML("beforeend",'<button class="danger" id="erase">Delete sessions and Library</button>');
  $("erase").onclick=()=>dialog("Delete saved content?","<p>All sessions and documents will be deleted. This propagates on your next sync. Export anything needed first.</p>","Delete permanently",()=>{
    if(!store("deleted",[...new Set([...read("deleted",[]),...historyRows.map(s=>s.id),...docs.map(d=>d.id)])])) return false;
    localStorage.removeItem("sessions");
    localStorage.removeItem("documents");
    historyRows=[]; docs=[]; go();
  });
  send({ type: "devices" });
  const field = $("speechKey");
  $("provider").onchange = () => {
    $("speechLanguage").disabled = $("provider").value === "nvidia";
    if ($("speechLanguage").disabled) $("speechLanguage").value = "en";
  };
  $("provider").onchange();
  function status(result) {
    if (!field.isConnected) return;
    $("keyInfo").textContent =
      result.error ||
      (result.saved ? "Encrypted key saved on this PC" : "No saved key");
    $("forgetKey").disabled = !result.saved && !result.error;
  }
  window.perch.key("status").then(status);
  $("checkVision").onclick = async () => {
    const label=$("visionStatus"), pull=$("pullVision");
    label.textContent="Checking Ollama…";
    try {
      const r=await window.perch.manage("vision-status");
      label.textContent=r.error || (r.installed ? "Gemma 3 4B is ready." : "Ollama is running. Download the optional model to enable diagrams.");
      pull.hidden=!!r.error || !!r.installed;
    } catch { label.textContent="Could not check Ollama."; pull.hidden=true; }
  };
  $("pullVision").onclick = async () => {
    const button=$("pullVision"), label=$("visionStatus");
    button.disabled=true; label.textContent="Downloading Gemma 3 4B through Ollama. Keep Perch open…";
    try {
      const r=await window.perch.manage("vision-pull");
      label.textContent=r.error || (r.installed ? "Gemma 3 4B is ready." : "Model not ready.");
      if(r.installed)button.hidden=true;
    } catch { label.textContent="Download failed. Check Ollama and try again."; }
    finally { button.disabled=false; }
  };
  function selectedNvidiaModel() {
    const value=$("answerProvider").value;
    return value.startsWith("model:") ? value.slice(6) : value==="small" ? "google/gemma-3-4b-it" : "google/gemma-3-12b-it";
  }
  $("benchmarkNvidia").onclick = async () => {
    const button=$("benchmarkNvidia"), result=$("modelResults");
    button.disabled=true;
    result.textContent="Fetching the catalog and testing models. Keep Perch open…";
    try {
      const r=await window.perch.manage("benchmark-nvidia");
      if (r.error) { result.textContent=r.error; return; }
      const successful=r.successful || [], failed=r.failed || [];
      result.innerHTML="<p>"+esc(r.question)+"</p><p>Time to first answer text · "+successful.length+" successful · "+failed.length+" unsuccessful</p>"+
        successful.map((m,i)=>'<div class="between"><small>'+(i+1)+". "+esc(m.model)+" · "+m.ms+' ms</small><button type="button" class="small" data-model-index="'+i+'">Use</button></div>').join("")+
        (failed.length ? "<details><summary>Unsuccessful models</summary>"+failed.map(m=>"<small>"+esc(m.model)+" · "+esc(m.error)+"</small>").join("")+"</details>" : "");
      result.querySelectorAll("[data-model-index]").forEach(b=>b.onclick=()=>{
        const model=successful[Number(b.dataset.modelIndex)].model, select=$("answerProvider");
        const value=model==="google/gemma-3-12b-it" ? "nvidia" : model==="google/gemma-3-4b-it" ? "small" : "model:"+model;
        if (![...select.options].some(o=>o.value===value)) select.add(new Option("NVIDIA · "+model,value));
        select.value=value;
        notify("Model selected. Save settings to apply.");
      });
    } catch { result.textContent="Could not test NVIDIA models. Check your connection and saved key."; }
    finally { button.disabled=false; }
  };
  $("testSpeech").onclick = async e => {
    const button=e.currentTarget, label=$("speechCheckResult");
    if (field.value.trim()) {
      label.textContent="Save the new key before testing speech.";
      return;
    }
    button.disabled=true;
    label.textContent="Testing NVIDIA with a synthetic voice…";
    try {
      const result=await window.perch.manage("test-speech");
      label.textContent=result.error || result.message;
    } catch { label.textContent="Could not run the speech test."; }
    finally { button.disabled=false; }
  };
  $("testNvidia").onclick = async () => {
    const button=$("testNvidia"), result=$("nvidiaTestResult");
    button.disabled=true;
    result.textContent="Testing saved key…";
    try {
      const response=await window.perch.manage("test-nvidia",{model:selectedNvidiaModel()});
      result.textContent=response.error || response.message || "Test failed.";
    } catch { result.textContent="Could not reach NVIDIA."; }
    finally { button.disabled=false; }
  };
  $("forgetKey").onclick = async () => {
    const result = await window.perch.key("remove");
    status(result);
    if (!result.error) {
      field.value = "";
      $("provider").value = "local";
      $("provider").onchange();
      $("answerProvider").value = "local";
      prefs.cloudAnswers = false;
      prefs.cloud = false;
      store("preferences", prefs);
    }
  };
  $("body").querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    const next = {
      mic: $("mic").value,
      system: $("system").value,
      cloud: $("provider").value === "nvidia",
      speechLanguage: $("speechLanguage").value,
      cloudAnswers: $("answerProvider").value !== "local",
      theme:$("theme").value, panel:Number($("panel").value),shortcut:$("shortcut").value,
      retention:Number($("retention").value), template:$("template").value,
      program:$("program").value,
      vocabulary:$("vocabulary").value, fallback:!!$("fallback")?.checked,
      pauseMs: Number($("pauseMs").value), fastAnswers:$("fastAnswers").checked,
      smallModel: $("answerProvider").value==="local" ? !!prefs.smallModel : $("answerProvider").value==="small",
      nvidiaModel: $("answerProvider").value === "local" ? prefs.nvidiaModel || "" : selectedNvidiaModel(),
    };
    for (const id of ["auto", "save", "voice", "detect", "callKeys", "questions", "clean", "punctuate", "speakers"])
      next[id] = $(id).checked;
    if(!next.cloud && !speechInstalled) return notify("Download local speech models first.");

    const key = field.value.trim();
    const result = await window.perch.key(key ? "save" : "status", key);
    if (!field.isConnected) return;
    status(result);
    if (result.error || ((next.cloud || next.cloudAnswers) && !result.saved))
      return notify(result.error || "Add your NVIDIA API key first.");
    field.value = "";
    if (store("preferences", next)) {
      prefs = next;
      applyTheme();
      send({ type: "detect", value: !!prefs.detect });
      notify("Settings saved");
    }
  };
}
function serviceSettings() {
  $("body").insertAdjacentHTML("beforeend",`<section class="stack box services">
    <h2>Encrypted folder sync</h2>
    <p>Select a private OneDrive or other synced folder on each PC. Sync merges saved sessions and documents. Newer edits win and deletions propagate. Keys and audio stay local.</p>
    <label>Shared passphrase<input id="syncPass" type="password" autocomplete="off" maxlength="256" placeholder="At least 12 characters"></label>
    <small>Keep this passphrase safe. It cannot be recovered.</small>
    <button id="syncNow">Choose folder and sync</button>
    <details><summary>Sync with a private GitHub account</summary>
    <p>Use a dedicated private repository and the shared passphrase above. GitHub keeps encrypted versions in commit history. Deletions sync. Limit 1 MB.</p>
    <label>Private repository<input id="syncRepo" placeholder="owner/perch-vault" autocomplete="off"></label>
    <label>Fine-grained token for this repository only · Contents read/write<input id="syncToken" type="password" autocomplete="off"></label>
    <button id="accountSync" type="button">Merge and upload encrypted sessions and documents</button></details><p role="status" id="syncStatus"></p>
    <h2>Updates and startup</h2><p id="version"></p>
    ${check("login","Open Perch at Windows sign-in",read("login",false))}
    ${check("updates","Automatically download GitHub updates and install when Perch closes",read("updates",true))}
    <p>Automatic updates install on exit when enabled. Private releases require a GitHub token with read-only Contents access to Perch-AI.</p>
    <label>Optional GitHub update access<input type="password" id="updateToken" autocomplete="off" placeholder="github_pat_…"></label>
    ${check("rememberUpdate","Save verified access using Windows encryption",false)}
    <div class="toolbar"><button id="checkUpdate">Check now</button><button id="getUpdate" hidden>Download update</button><button id="releases">Open Releases</button><button id="removeAccess">Remove access</button></div>
    <button id="restartUpdate" type="button" hidden>Restart to install update</button>
    <p id="updateStatus" role="status"></p>
  </section>`);
  const manage=window.perch.manage, status=$("updateStatus"), version=$("version");
  const token=$("updateToken"), download=$("getUpdate");
  manage("version").then(r => version.textContent=r.message);
  $("login").onchange=async e=>{
    const enabled=e.target.checked, r=await manage("login",{enabled});
    status.textContent=r.error || r.message;
    if (!r.error) store("login",enabled);
    else e.target.checked=!enabled;
  };
  const restartUpdate=$("restartUpdate");
  function showPending(version) {
    restartUpdate.hidden=!version;
    if(version) status.textContent="Version "+version+" is ready. It will install when Perch closes.";
  }
  manage("update-state").then(r=>showPending(r.pending && $("updates")?.checked ? r.pending : ""));
  $("updates").onchange=async e=>{
    store("updates",e.target.checked);
    const r=await manage("auto-updates",{enabled:e.target.checked});
    showPending(r.pending && r.enabled ? r.pending : "");
  };
  restartUpdate.onclick=async ()=>{
    const r=await manage("restart-update");
    if(r.error || r.message) status.textContent=r.error || r.message;
  };
  $("releases").onclick=()=>manage("releases");
  for (const [id,action] of [["checkUpdate","check"],["getUpdate","download"],["removeAccess","remove-access"]]) {
    $(id).onclick=async e=>{
      const button=e.target, remember=$("rememberUpdate").checked;
      button.disabled=true;
      status.textContent=action==="download" ? "Downloading and verifying…" : "Checking…";
      try {
        const r=await manage(action,{token:token.value.trim(),remember});
        status.textContent=r.error || r.message;
        download.hidden=!r.version;
        if (!r.version || remember) token.value="";
        version.textContent=(await manage("version")).message;
      } finally {button.disabled=false;}
    };
  }
  $("syncNow").onclick=()=>syncNow(false);
  $("accountSync").onclick=()=>syncNow(true);
  async function syncNow(account){
    const message=$("syncStatus"), pass=$("syncPass");
    if (pass.value.length<12) {message.textContent="Use at least 12 characters.";return;}
    const device=read("deviceId",null) || uuid();
    if (!store("deviceId",device)) return;
    const data={sessions:historyRows,docs,deleted:read("deleted",[])};
    const payload={device,password:pass.value,data};
    if(account){
      payload.repository=$("syncRepo").value.trim();
      payload.token=$("syncToken").value.trim();
      $("syncToken").value="";
    }
    pass.value="";
    message.textContent="Syncing…";
    document.body.inert=true;
    try {
      const r=await manage(account?"account-sync":"sync",payload);
      if (!r.data) {message.textContent=r.error || "Sync canceled.";return;}
      const prior=["sessions","documents","deleted"].map(k=>[k,localStorage.getItem(k)]);
      try {
        saveValue("sessions",r.data.sessions);
        saveValue("documents",r.data.docs);
        saveValue("deleted",r.data.deleted);
      } catch {
        for (const [k] of prior) localStorage.removeItem(k);
        for (const [k,v] of prior) if (v!==null) localStorage.setItem(k,v);
        message.textContent="Local storage full. Previous records restored.";
        return;
      }
      historyRows=r.data.sessions; docs=r.data.docs;
      message.textContent="Synced "+historyRows.length+" sessions and "+docs.length+" documents.";
    } finally {document.body.inert=false;}
  };
}
function deviceFields() {
  const selected = Object.fromEntries(["mic","system"].map(k=>[k,$(k)?.value ?? prefs[k] ?? ""]));
  $("devices").innerHTML = ["mic", "system"]
    .map((src) =>
      select(
        src,
        src === "mic" ? "Microphone" : "System audio",
        [
          ["", "Windows default"],
          ...(selected[src] && !devices.some(d=>d.source===src && String(d.index)===String(selected[src]))
            ? [[selected[src],"Unavailable · choose another source"]] : []),
          ...devices
            .filter((d) => d.source === src)
            .map((d) => [d.index, d.name]),
        ],
        selected[src],
      ),
    )
    .join("");
}
function setup(mode, existing) {
  if (!existing && mode!=="Mock interview" && window.perch.localModel && !prefs.cloudAnswers && prefs.fastAnswers!==false)
    send({type:"prepare-local", fast:true, action:"answer", loadOnly:true});
  const defaults = existing || read("answerDefaults", {});
  const choice = (id, label, items) => select(id, label, items.map(t => [t,t]), defaults[id]);
  dialog(
    existing ? "Edit session" : "New session",
    `${select(
      "mode",
      "Session type",
      ["Interview", "Meeting", "Mock interview"].map((t) => [t, t]),
      mode,
    )}
  <div class="two"><label>Role or meeting title<input id="title" required maxlength="120" placeholder="Product designer"></label><label>Company (optional)<input id="company" maxlength="100" placeholder="Acme"></label></div>
  <div id="mockPrefs" class="two">${select(
    "focus",
    "Interview focus",
    ["Mixed", "Technical", "Behavioral", "Coding"].map((t) => [t, t]),
    "Mixed",
  )}${select(
    "count",
    "Questions",
    Array.from({ length: 10 }, (_, i) => [i + 3, i + 3]),
    5,
  )}</div>
  <label>Context<textarea id="context" maxlength="3000" placeholder="Job description, agenda or details to keep in mind"></textarea></label>
  ${historyRows.some(h=>h.ended) ? select("prior","Include previous transcript excerpt in prompts",[["","None"],...historyRows.filter(h=>h.ended).map(h=>[h.id,h.title+" · "+date(h.start)])],existing?.prior) : ""}
  <details><summary>Import a public job or company page</summary>
  <label>Direct HTTPS link<input id="publicUrl" placeholder="https://example.com/careers/role"></label>
  <button type="button" id="fetchContext" class="small">Preview page</button>
  <button type="button" id="companyInfo" class="small">Look up company on Wikipedia</button>
  <small>Only the URL or company name is requested. Review the text before using it.</small>
  <textarea id="webDraft" hidden maxlength="3000"></textarea>
  <button type="button" class="small" hidden id="useContext">Append to context</button></details>
  <button id="jobFile" type="button" class="small">Add job description or agenda from file</button>
  ${docs.length ? select("resume", "Résumé", [["", "None"], ...docs.map(d => [d.id, d.name])], existing?.resume) : ""}
  ${docs.length ? '<div><div class="between"><h3>Reference documents</h3><button type="button" id="allDocs" class="small">Select all</button><button type="button" id="noDocs" class="small">None</button></div>' + docs.map((d, i) => check("doc" + i, esc(d.name), false)).join("") + "</div>" : ""}
  <div class="two">${choice("style","Answer length",["Concise","Balanced","Detailed"])}
  ${choice("tone","Tone",["Simple","Formal"])}</div>
  <div class="two">${choice("format","Format",["Script + bullets","Full script","Bullet points","Balanced","Paragraph"])}
  <label>Answer language<input id="language" maxlength="40" value="${esc(defaults.language || "English")}"></label></div>
  ${check("star", "Use the STAR method for behavioral questions", defaults.star || defaults.style === "STAR method")}
  ${check("fillers", "Allow conversational fillers in paragraphs", defaults.fillers)}
  <label>Answer instructions<textarea id="instructions" maxlength="500" placeholder="For example, lead with a concrete example.">${esc(existing?.instructions ?? prefs.template)}</textarea></label>
  <small>Speech recognition · ${languages.find(([id])=>id===prefs.speechLanguage)?.[1] || "English"}. Change it in Settings. Answer language support varies by model. ${prefs.cloudAnswers ? "NVIDIA receives prompts and selected reference text." : ""}</small>
  ${check("auto", "Auto-answer system audio", prefs.auto)}${check("save", "Save transcript, context and answers locally", prefs.save)}
  <p class="hint">Get permission from participants before transcribing. Microphone and system audio start off. ${prefs.cloud ? "NVIDIA cloud transcription sends speech clips to NVIDIA." : "Local transcription is selected."}</p>`,
    existing ? "Save changes" : "Start session",
    () => {
      const title = $("title").value.trim();
      if (!title) {
        $("title").focus();
        return false;
      }
      const changes = {
        title,
        company: $("company").value.trim(),
        mode: $("mode").value,
        focus: $("focus").value,
        count: Number($("count").value),
        prior:$("prior")?.value || "",
        context: $("context").value,
        style: $("style").value,
        resume: $("resume")?.value || "",
        tone: $("tone").value,
        format: $("format").value,
        star: $("star").checked,
        fillers: ["Paragraph","Full script"].includes($("format").value) && $("fillers").checked,
        language: $("language").value.trim() || "English",
        instructions: $("instructions").value.trim(),
        docs: docs.filter((_, i) => $("doc" + i).checked).map((d) => d.id),
        save: $("save").checked,
        auto: $("auto").checked,
      };
      if (existing) {
        const next = historyRows.map((s) =>
          s.id === existing.id ? { ...s, ...changes, updated:Date.now() } : s,
        );
        if (!store("sessions", next)) return false;
        historyRows = next;
        list();
        return;
      }
      const { style, tone, format, language, star, fillers } = changes;
      store("answerDefaults", {style, tone, format, language, star, fillers});
      room({
        id: uuid(),
        ...changes,
        start: Date.now(),
        lines: [],
        answers: [],
      });
    },
  );
  if (existing) {
    for (const id of ["title", "company", "focus", "count", "context"])
      $(id).value = existing[id] ?? $(id).value;
    $("mode").disabled = true;
    $("auto").checked = existing.auto;
    $("save").checked = true;
    $("save").disabled = true;
    docs.forEach(
      (d, i) => ($("doc" + i).checked = existing.docs.includes(d.id)),
    );
  }
  if (docs.length) {
    $("allDocs").onclick = () => docs.forEach((_,i) => { $("doc"+i).checked = true; });
    $("noDocs").onclick = () => docs.forEach((_,i) => { $("doc"+i).checked = false; });
  }
  const webDraft=$("webDraft"), append=$("useContext");
  for(const btn of [$("fetchContext"),$("companyInfo")]) btn.onclick=async()=>{
    const company=$("company").value.trim();
    const url=btn.id==="companyInfo" ? company && "https://en.wikipedia.org/wiki/"+encodeURIComponent(company.replaceAll(" ","_")) : $("publicUrl").value.trim();
    if(!url) return notify("Enter the company name or a direct link first.");
    append.hidden=webDraft.hidden=true;
    const original=btn.textContent;
    btn.textContent="Reading…";
    $("companyInfo").disabled=$("fetchContext").disabled=true;
    const result=await window.perch.manage("context",{url});
    if(!webDraft.isConnected) return;
    btn.textContent=original;
    $("companyInfo").disabled=$("fetchContext").disabled=false;
    if(!result.text) return notify(result.error || "Page has no readable text.");
    webDraft.value=result.text;
    append.hidden=webDraft.hidden=false;
  };
  append.onclick=()=>{
    const context=$("context"), value=[context.value,webDraft.value].filter(Boolean).join("\n");
    if(value.length>3000) return notify("Shorten the preview to fit 3,000 characters total.");
    context.value=value;
    append.hidden=webDraft.hidden=true;
  };
  const jobFile = $("jobFile");
  jobFile.dataset.request = uuid();
  jobFile.onclick = () => send({type:"import", job:jobFile.dataset.request});
  $("format").onchange = () => { $("fillers").disabled = !["Paragraph","Full script"].includes($("format").value); };
  $("format").onchange();
  $("mode").onchange = () => {
    $("auto").parentElement.hidden = $("mode").value === "Mock interview";
    $("mockPrefs").hidden = $("mode").value !== "Mock interview";
  };
  $("mode").onchange();
  $("title").focus();
}
const labels = {
  mic: "You",
  system: "Other speaker",
  mock: "Interviewer",
  notes: "Notes",
  answer: "Suggested answer",
  meeting: "Suggestion",
  ask: "Follow-up",
  coach: "Feedback",
  debrief: "Interview debrief",
};
function entry(who, text, cls = "", meta = {}) {
  const body=cls==="answer" ? AnswerGuide.render(text,meta,esc) : esc(text);
  return `<div class="entry ${cls}"><b>${esc(who)}</b>${body}</div>`;
}
let answerIndex = -1;
function answerControls(s) {
  const count = s.answers.length;
  const index = answerIndex < 0 ? count - 1 : answerIndex;
  $("previousAnswer").disabled = !!busy || index < 1;
  $("nextAnswer").disabled = !!busy || index >= count - 1;
  $("showAll").textContent = answerIndex < 0 ? "All · " + count : (index + 1) + "/" + count;
  $("showAll").disabled = !!busy || !count;
  $("again").disabled = $("copyAnswer").disabled = $("clearAnswers").disabled = !!busy || !count;
}
function reviewFeedback(s) {
  const old = s.feedback || {};
  dialog("Session feedback",
    select("rating","Were the answers helpful?", [["yes","Yes"],["partly","Partly"],["no","No"]],old.rating || "partly") +
    select("reason","Main reason",["Accuracy","Relevance","Timing","Clarity","Other"].map(v=>[v,v]),old.reason) +
    '<label>Comment<textarea id="comment" maxlength="2000">' + esc(old.comment) + '</textarea></label>' +
    (s.answers.length ? '<h3>Mark answers to revisit</h3>' : '') +
    s.answers.map((a,i)=>check("flag"+i,esc(a.text.slice(0,85)),a.flagged)).join("") +
    "<small>Private to this session. Included in text exports.</small>", "Save feedback", () => {
      s.feedback = {rating: $("rating").value, reason: $("reason").value, comment: $("comment").value};
      s.answers.forEach((a,i)=>{a.flagged=$("flag"+i).checked;});
      draw();
      return persist();
    });
}
function expandCoach() {
  if (document.body.classList.contains("collapsed"))
    send({ type: "compact", value: true });
}
function floatingBars() {
  return `<div id="floatBars">
    <div class="floatRow">
      <button id="floatDock" title="Minimize to floating bird">Perch</button>
      <button id="float-system" aria-label="System audio" aria-pressed="false" title="System audio">${icon("screen")}</button>
      <button id="float-mic" aria-label="Microphone" aria-pressed="false" title="Microphone">${icon("mic")}</button>
      <button id="floatAnswer">Answer <kbd>Ctrl ↵</kbd></button>
      <button id="floatScreen" title="Read screen text locally for review">Screenshot <kbd>Ctrl ⇧ ↵</kbd></button>
      <button id="floatChat">Chat <kbd>Ctrl ⇧ C</kbd></button>
      <span class="grip" title="Drag to move">✥</span>
      <button id="floatFull" title="Full view" aria-label="Full view">⤢</button>
      <button id="floatMore" title="Session controls" aria-label="Session controls">•••</button>
      <time id="floatTime" title="Elapsed time"></time>
    </div>
    <div class="floatRow">
      ${icon("wave")}<span id="liveText" aria-live="polite"></span>
      <button id="floatClear">Clear</button>
      <button id="floatExpand" aria-label="Show or hide answers">⌄</button>
    </div>
    <div id="floatOptions" hidden>
      <button data-action="pass">Click-through</button><button data-action="hide">Hide</button>
      <button data-action="moveDisplay">Next display</button><button data-action="exit">End session</button>
    </div></div>`;
}
function bindBars() {
  $("floatDock").onclick = () => $("dock").click();
  $("floatFull").onclick = () => $("compact").click();
  $("floatAnswer").onclick = () => $("draft").requestSubmit();
  $("floatScreen").onclick = () => $("screen").click();
  $("floatChat").onclick = () => {
    $("question").dataset.focus = "true";
    expandCoach();
    $("question").focus();
    if (document.activeElement === $("question")) delete $("question").dataset.focus;
  };
  $("floatExpand").onclick = () =>
    send({ type: "compact", value: document.body.classList.contains("collapsed") ? true : "bar" });
  $("floatClear").onclick = () => $("clear").click();
  for (const src of ["mic", "system"])
    $("float-" + src).onclick = () => $(src).click();
  $("floatMore").onclick = () => {
    expandCoach();
    $("floatOptions").hidden = !$("floatOptions").hidden;
  };
  for (const button of $("floatOptions").children)
    button.onclick = () => {
      $("floatOptions").hidden = true;
      $(button.dataset.action).click();
    };
  sourceState();
}
function speakerName(line) {
  return line.name || (line.speaker && (current.speakerNames?.[line.speaker] || "Speaker "+line.speaker)) || labels[line.source];
}
function draw() {
  const s = current;
  answerControls(s);
  const liveDraft = Object.keys(audio).map(src=>({
    source:src,
    text:partial[src] || signals[src]?.phase || ""
  })).filter(row=>row.text);
  if ($("liveText")) {
    const text = $("liveText");
    text.textContent = liveDraft.map(row=>row.text).join(" ") ||
      s.lines.at(-1)?.text || (Object.keys(audio).length ? "Listening…" : "Turn on system audio or microphone");
    text.scrollLeft = text.scrollWidth;
  }
  if ($("next")) {
    const n = s.lines.filter((l) => l.source === "mock").length;
    $("next").textContent =
      n >= (s.count || 5)
        ? "Debrief"
        : "Next question · " + n + "/" + (s.count || 5);
  }
  $("lines").innerHTML =
    s.lines.map((l) => entry(speakerName(l), l.text, l.source)).join("") +
      liveDraft.map(row => entry(labels[row.source], row.text, "partial"))
        .join("") ||
    empty(
      "Waiting for speech",
      "Turn on an audio source or type below.",
      "wave",
    );
  if (!busy) {
    $("answers").innerHTML =
      (answerIndex < 0 ? s.answers : [s.answers[answerIndex]])
        .map(
          (a) =>
            (a.question ? entry("You", a.question) : "") +
            entry((a.flagged ? "★ " : "") + labels[a.action], a.text, "answer", a),
        )
        .join("") ||
      empty(
        "Ready to help",
        s.ended
          ? "Ask a follow-up or generate notes."
          : "Ask a question or get a suggestion from the transcript.",
      );
  }
  $("lines").scrollTop = $("lines").scrollHeight;
  if (answerIndex < 0) $("answers").scrollTop = $("answers").scrollHeight;
}
function room(s) {
  current = s;
  answerIndex = -1;
  manual = 0;
  pendingTurn = "";
  ending = false;
  clearInterval(timer);
  clearTimeout(autoTimer);
  const live = !s.ended,
    mock = s.mode === "Mock interview";
  overlayControls(live);
  document.body.classList.add("call");
  view.innerHTML = `<div class="room">
    ${live && !mock ? floatingBars() : ""}
    <header><div class="row"><h1 title="${esc(s.title)}">${esc(s.title)}</h1><span id="timer"></span></div>
    <div class="toolbar">${live ? '<button id="pin" class="small active" aria-pressed="true" title="Keep Perch above other windows. Check your sharing preview before sharing.">Overlay</button><label>Opacity<input aria-label="Window opacity" id="opacity" type="range" min="50" max="100" value="100"></label>' : ""}
    ${live?"":'<button class="small" id="reportBtn">Report</button>'}
    <button id="export" class="small">Export</button><button id="exit" class="${live ? "danger" : "primary"}">${live ? "End session" : "Back to sessions"}</button></div></header>
    ${
      live
        ? `<div class="toolbar"><button id="mic" class="small">${icon("mic")} Microphone off</button>
      ${mock ? '<button id="next" class="small">Next question</button><button id="coach" class="small">Get feedback</button>' : `<button id="system" class="small">${icon("wave")} System audio off</button>${check("auto", "Auto-answer", s.auto)}`}
      ${mock ? check("handsFree","Live voice · interrupt anytime",false) : ""}
      <button id="screen" class="small" title="Read text from the current screen for review before sending">${icon("screen")} Read screen</button>
      <button class="small" id="moveDisplay">Next display</button>
      <small>${prefs.cloud || prefs.cloudAnswers ? "NVIDIA · " : ""}${s.save ? "Saved locally" : "Temporary session"}</small></div>`
        : ""
    }
    <div class="columns"><section class="pane"><div class="between"><h3>Transcript</h3><div><button class="flat small" id="smaller" aria-label="Smaller text">A−</button><button class="flat small" id="larger" aria-label="Larger text">A+</button><button class="flat small" id="clear">Clear</button></div></div>
    <div class="log" id="lines" aria-live="polite"></div>
    ${
      live
        ? `<form id="lineForm" class="row"><select class="fit" id="speaker" aria-label="Speaker">${options(
            [
              ["mic", "You"],
              ["system", "Other"],
            ],
            mock ? "mic" : "system",
          )}</select><input id="line" aria-label="Transcript text" placeholder="Add a line…" required><button class="small" aria-label="Add line">${icon("plus")}</button></form>`
        : ""
    }</section>
    <section class="pane"><div class="between"><h3>Assistant</h3>${live ? "" : '<button id="reviewFeedback" class="small">Feedback</button>'}<button id="notes" class="small">Generate notes</button></div>
    <div class="answerTools">
      <button class="small" id="previousAnswer" aria-label="Previous answer">←</button>
      <button class="small" id="showAll" title="Toggle all answers or latest">All</button>
      <button class="small" id="nextAnswer" aria-label="Next answer">→</button>
      <button class="small" id="again">Retry</button>
      <button class="small" id="copyAnswer" title="Copy selected or most recent answer">Copy</button>
      <button class="small" id="clearAnswers" title="Clear answers and notes">Clear</button>
    </div>
    <div class="log" id="answers"></div><div id="progress" role="status" class="hint"></div>
    <form id="draft"><textarea aria-label="Question" id="question" placeholder="${live ? "Type a question or use the transcript…" : "Ask about this session…"}"></textarea><button id="ask" class="primary">${live ? "Answer" : "Ask"}</button></form></section></div></div>`;
  if ($("floatBars")) bindBars();
  $("again").onclick=()=>{
    const last=s.answers.at(answerIndex);
    if(last) request(last.action,last.question||"",last.heard||"",last);
  };
  if (!live) $("reviewFeedback").onclick = () => reviewFeedback(s);
  function browse(index) {
    if (busy) return;
    expandCoach();
    answerIndex = index;
    draw();
    $("answers").scrollTop = 0;
  }
  $("previousAnswer").onclick = () => browse((answerIndex < 0 ? s.answers.length - 1 : answerIndex) - 1);
  $("nextAnswer").onclick = () => browse(answerIndex + 1);
  $("showAll").onclick = () => browse(answerIndex < 0 ? s.answers.length - 1 : -1);
  $("copyAnswer").onclick = async () => {
    try {
      await navigator.clipboard.writeText(s.answers.at(answerIndex).text);
      notify("Answer copied");
    } catch { notify("Select the answer and press Ctrl+C to copy."); }
  };
  $("clearAnswers").onclick = () => dialog("Clear answers and notes?",
    "<p>This removes all AI responses and notes from this session. The transcript stays intact.</p>",
    "Clear answers", () => {
      if (busy) cancel();
      s.answers = [];
      send({type:"forget-turn"});
      answerIndex = -1;
      draw();
      return persist();
    });
  draw();
  if (live) persist();
  const applySize = (size) => {
    for (const log of [$("lines"), $("answers")])
      log.style.fontSize = Math.max(12, Math.min(26, size)) + "px";
  };
  applySize(read("fontSize",15));
  for (const [id, delta] of [
    ["larger", 1],
    ["smaller", -1],
  ])
    $(id).onclick = () => {
      const size = parseFloat(getComputedStyle($("lines")).fontSize);
      applySize(size + delta);
      store("fontSize", parseFloat($("lines").style.fontSize));
    };
  function tick() {
    const secs = Math.floor(((s.ended || Date.now()) - s.start) / 1000);
    $("timer").textContent =
      Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0");
    if ($("floatTime")) $("floatTime").textContent = $("timer").textContent;
  }
  tick();
  $("exit").onclick = () => {
    if (live) endSession();
    else if (!s.save)
      dialog(
        "Leave this session?",
        "<p>Temporary sessions disappear when closed. Export a copy first if you need it.</p>",
        "Leave",
        leave,
      );
    else leave();
  };
  $("lines").onclick = event=>{
    const row=event.target.closest(".entry");
    if(!row) return;
    const line=s.lines[Array.from($("lines").children).indexOf(row)];
    if(!line || line.source==="mock") return;
    dialog("Identify speaker",'<label>Name for this line<input maxlength="48" id="lineName"></label><small>Leave empty to restore the source label.</small>' +
      (line.speaker ? check("renameGroup","Apply to all lines for Speaker "+line.speaker,false) : ''),"Save",()=>{
      const name=$("lineName").value.trim();
      if(line.speaker && $("renameGroup").checked){
        (s.speakerNames ??= {})[line.speaker]=name;
        for(const other of s.lines) if(other.speaker===line.speaker) delete other.name;
      } else line.name=name;
      draw();
      persist();
    });
    $("lineName").value=line.name || s.speakerNames?.[line.speaker] || "";
  };
  $("lines").title="Click a transcript line to name its speaker";
  $("clear").onclick = () =>
    dialog(
      "Clear transcript?",
      "<p>Removes all transcript lines. Saved assistant answers and notes will remain.</p>",
      "Clear",
      () => {
        clearTimeout(autoTimer);
        pendingTurn = "";
        s.lines = [];
        send({type:"forget-turn"});
        for (const a of s.answers) a.lineCount=0;
        delete s.speakerNames;
        persist();
        draw();
      },
    );
  if (!live) $("reportBtn").onclick=()=>dialog("Session report","<p>"+esc(stats(s))+"</p><p>Counts include typed lines labeled You. Choose Microsoft Print to PDF to save a copy.</p>","Print report",()=>printReport(s));
  $("export").onclick = () => {
    const text = [
      [s.title, s.company].filter(Boolean).join(" · "),
      date(s.start),
      stats(s),
      transcript(),
      ...s.answers.map(
        (a) =>
          (a.question ? "You: " + a.question + "\n" : "") +
          (a.flagged ? "[Review] " : "") + labels[a.action] +
          ": " +
          a.text,
      ),
      ...(s.feedback ? ["Feedback · " + s.feedback.rating + " · " + s.feedback.reason, s.feedback.comment] : []),
    ].join("\n\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    link.download = "Perch-" + s.start + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  };
  $("draft").onsubmit = (e) => {
    e.preventDefault();
    if (busy) {
      cancel();
      return;
    }
    const question = $("question").value.trim();
    const preview = partial.system ? polish(partial.system,prefs) : "";
    const latestTurn = question ? "" : [pendingTurn,preview].filter(Boolean).join(" ");
    if (!question && !latestTurn && !s.lines.length)
      return notify("Enter a question or add transcript text first.");
    if (!question && partial.system && signals.system) signals.system.handled={sequence:signals.system.sequence};
    manual = Date.now();
    resetTurn();
    const ask = () => {
      request(live ? (s.mode === "Meeting" ? "meeting" : "answer") : "ask", question, latestTurn);
      if (busy) $("question").value = "";
    };
    if (!question && !latestTurn && live && !mock && s.lines.every(line => line.source === "mic"))
      return dialog("Only your microphone was heard", "<p>Enable system audio to include the other speaker, or answer using your voice alone.</p>", "Use microphone text", ask);
    ask();
  };
  $("question").onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (!busy) $("draft").requestSubmit();
    }
  };
  if (mock) $("notes").textContent = "Debrief";
  $("notes").onclick = () =>
    s.lines.length
      ? request(mock ? "debrief" : "notes")
      : notify("Add transcript text first.");
  if (!live) return;
  if (!mock && window.perch.localModel && !prefs.cloudAnswers && prefs.fastAnswers!==false) {
    const prompt=answerPayload(s,s.mode==="Meeting" ? "meeting" : "answer");
    send({...prompt,type:"prepare-local", context:prompt.context.slice(0,360)});
  }
  timer = setInterval(tick, 1000);
  $("moveDisplay").onclick = () => send({type:"next-display"});
  send({ type: "pin", value: true, shortcuts: prefs.callKeys, panel:prefs.panel, shortcut:prefs.shortcut });
  if (!mock) send({ type: "compact", value: s.answers.length ? true : "bar" });
  $("pin").onclick = () => {
    const value = $("pin").classList.toggle("active");
    $("pin").setAttribute("aria-pressed", String(value));
    overlayControls(value);
    send({ type: "pin", value, shortcuts: prefs.callKeys, panel:prefs.panel, shortcut:prefs.shortcut });
  };
  $("opacity").value = read("opacity",100);
  $("opacity").oninput = () => send({ type: "opacity", value: Number($("opacity").value) / 100 });
  $("opacity").onchange = () => store("opacity",Number($("opacity").value));
  $("opacity").oninput();
  $("screen").onclick = () => {
    notify("Reading screen text locally…");
    send({ type: "screen", id: s.id });
  };
  $("lineForm").onsubmit = (e) => {
    e.preventDefault();
    addLine($("speaker").value, $("line").value);
    $("line").value = "";
  };
  for (const source of ["mic", "system"])
    if ($(source)) $(source).onclick = () => toggle(source);
  if (mock) {
    $("handsFree").onchange = () => {
      clearTimeout(autoTimer);
      if ($("handsFree").checked) {
        if(!audio.mic) toggle("mic");
        notify("Live voice uses your microphone. Use headphones to prevent echo.");
        if(!busy && !speechSynthesis.speaking && s.lines.at(-1)?.source==="mock")
          speakChunk(s.lines.at(-1).text);
      } else {
        speechSynthesis.cancel();
        if(busy?.action==="mock") busy.muted=true;
        if(audio.mic) toggle("mic");
      }
    };
    $("next").onclick = () => {
      clearTimeout(autoTimer);
      request(
        s.lines.filter((l) => l.source === "mock").length >= (s.count || 5)
          ? "debrief"
          : "mock",
      );
    };
    $("coach").onclick = () =>
      s.lines.some((l) => l.source === "mic")
        ? request("coach")
        : notify("Add your answer to the transcript first.");
    if (!s.lines.length) request("mock");
  } else
    $("auto").onchange = () => {
      s.auto = $("auto").checked;
      resetTurn();
      persist();
    };
}
function toggle(source, device = prefs[source] || "") {
  if (audio[source]) {
    if (source==="system") resetTurn();
    if (signals[source]) signals[source].stopping=true;
    send({ type: "stop", source });
    return;
  }
  audio[source] = uuid();
  $(source).textContent = "Connecting…";
  send({
    type: "listen",
    language: prefs.cloud ? "en" : prefs.speechLanguage || "en",
    clean: !!prefs.clean,
    fast: prefs.fastAnswers!==false && current.mode!=="Mock interview",
    speakers: source==="system" && !!prefs.speakers,
    speakerSession: current.id,
    speakerStart: current.lines.reduce((n,l)=>Math.max(n,l.speaker || 0),0),
    cloud: !!prefs.cloud,
    source,
    ticket: audio[source],
    device,
  });
}
function leave() {
  cancel();
  speechSynthesis.cancel();
  clearInterval(timer);
  clearTimeout(autoTimer);
  go();
}
function endSession() {
  if (ending) return;
  ending = true;
  clearTimeout(autoTimer);
  cancel();
  speechSynthesis.cancel();
  view.inert = true;
  for (const source in audio) send({ type: "stop", source });
  send({ type: "speaker-reset", session: current.id });
  send({ type: "pin", value: false });
  send({ type: "opacity", value: 1 });
  const s = current;
  function finish() {
    if (s !== current || s.ended) return;
    if (Object.keys(audio).length) {
      notify("Still waiting for an audio source to stop.");
      setTimeout(finish, 1000);
      return;
    }
    view.inert = false;
    s.ended = Date.now();
    room(s);
  }
  if (Object.keys(audio).length) setTimeout(finish, 500);
  else finish();
}
function resetTurn() {
  clearTimeout(autoTimer);
  pendingTurn = "";
}

function scheduleTurn() {
  clearTimeout(autoTimer);
  const session = current;
  if (!pendingTurn || !session?.auto || ending || session.ended || session.mode==="Mock interview") return;
  if (signals.system?.phase || partial.system || signals.system?.stopping) return;
  const delay = turnDelay(pendingTurn,prefs.pauseMs);
  autoTimer = setTimeout(function afterPause() {
    if (current!==session || !session.auto || ending || session.ended || !pendingTurn) return;
    if (signals.system?.phase || partial.system || signals.system?.stopping) return;
    const cooldown = manual + (prefs.fastAnswers===false ? 5000 : 450) - Date.now();
    if (busy || modal.open || cooldown>0) {
      autoTimer = setTimeout(afterPause, Math.max(80,cooldown));
      return;
    }
    const text=pendingTurn;
    pendingTurn="";
    if (acknowledgement(text) || (prefs.questions && !likelyQuestion(text) &&
        !(session.answers.length && AnswerGuide.continuation(text)))) return;
    request(session.mode==="Meeting" ? "meeting" : "answer", "", text);
  }, delay);
}

function addLine(source, text, forced = false, speaker = null) {
  text=text.trim();
  if (text) {
    current.lines.push({ source, text, ...(speaker ? {speaker} : {}) });
    persist();
  }
  draw();
  if (source==="system" && current.mode!=="Mock interview") {
    if (forced || !current.auto || ending || signals.system?.stopping) return resetTurn();
    if (text && !acknowledgement(text)) pendingTurn=[pendingTurn,text].filter(Boolean).join(" ").slice(-1800);
    scheduleTurn();
  }
  if (source==="mic" && text && $("handsFree")?.checked && !ending && !forced && audio.mic) {
    const session = current;
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => {
      if (current === session && !ending && audio.mic && $("handsFree")?.checked &&
          !busy && !modal.open && !partial.mic && !signals.mic?.phase) $("next").click();
    }, 500);
  }
}
const transcript = () =>
  current.lines.map((l) => (speakerName(l)) + ": " + l.text).join("\n");
function request(action, question = "", heard = "", retry = null) {
  if (busy || ending) return;
  if (!window.perch.localModel && !prefs.cloudAnswers)
    return notify("Choose NVIDIA or download Qwen in Settings first.");
  expandCoach();
  const s = current;
  const anchor=retry ? s.answers.find(a=>a.id===retry.parentId) : answerIndex>=0 && !heard ? s.answers[answerIndex] : null;
  if (answerIndex >= 0) {
    answerIndex = -1;
    draw();
  }
  speechSynthesis.cancel();
  if (!heard && !question && ["answer","meeting"].includes(action)) {
    heard = [...s.lines].reverse().find(l=>l.source==="system" && !acknowledgement(l.text))?.text || s.lines.at(-1)?.text || "";
  }
  const payload=answerPayload(s,action,question,heard,anchor,retry);
  busy = { id: uuid(), action, question, heard, text: "", lineCount:s.lines.length,
    kind:payload.kind, format:payload.format, parentId:payload.parentId };
  answerControls(s);
  $("ask").textContent = "Stop";
  $("progress").textContent = prefs.cloudAnswers ? "Waiting for NVIDIA…" : "Thinking locally…";
  send({type:"generate", id:busy.id, ...payload});
}
function answerPayload(s,action,question="",heard="",anchor=null,retry=null) {
  const query=question || heard;
  const conversational=["answer","meeting","ask"].includes(action);
  const history=retry ? {...s,answers:s.answers.slice(0,s.answers.indexOf(retry)),lines:s.lines.slice(0,retry.lineCount)} : s;
  const plan=conversational ? AnswerGuide.plan(history,query,!!prefs.cloudAnswers,anchor) : {};
  const fast=prefs.fastAnswers!==false && ["answer","meeting"].includes(action) && !s.ended;
  const resume = docs.find(d => d.id === s.resume);
  const ref = [
    s.context,
    s.prior && historyRows.find(h=>h.id===s.prior)?.lines.slice(-6).map(l=>l.text).join("\n"),
    resume && "Résumé\n" + resume.text,
    ...docs.filter((d) => d !== resume && s.docs.includes(d.id)).map((d) => d.text),
  ].filter(Boolean);
  const context = referenceContext(ref, [query,plan.topic].filter(Boolean).join(" ") || s.lines.at(-1)?.text || s.title,
    fast && !prefs.cloudAnswers ? 1100 : 3000);
  return {
    fast, ...plan, sessionId:s.id,
    fallback: !!prefs.fallback && window.perch.localModel,
    cloud: !!prefs.cloudAnswers,
    smallModel: !!prefs.smallModel,
    nvidiaModel: prefs.nvidiaModel || "",
    action,
    question: question || heard,
    language: s.language,
    instructions: [s.instructions,prefs.program && ("For coding tasks use "+prefs.program+" with fenced code, explain time and space complexity and include test cases. In mock questions ask for a solution without revealing it.")].filter(Boolean).join(" "),
    title: [s.title, s.company].filter(Boolean).join(" at "),
    style:
      action === "answer" || action === "meeting"
        ? [s.style, s.tone, s.star && plan.kind!=="star" && !fast && "Use STAR for behavioral questions",
           s.fillers && "Use occasional conversational fillers"].filter(Boolean).join(". ")
        : action === "mock"
          ? (s.focus || "Mixed") + " interview."
          : "",
    context,
    transcript: (fast && action==="answer" && history.answers.length && !plan.memory && query
      ? history.lines.slice(history.answers.at(-1).lineCount ?? 0) : history.lines)
      .map(l=>speakerName(l)+": "+l.text).join("\n"),
  };
}
function speakChunk(text, progress) {
  if(!text.trim()) return;
  const utterance = new SpeechSynthesisUtterance(text.trim());
  const lang = languages.find(([,name])=>name.toLowerCase()===current.language?.toLowerCase());
  if(lang && lang[0]!=="auto") utterance.lang=lang[0];
  if(progress) {
    utterance.onboundary=e=>progress(e.charIndex);
    utterance.onend=()=>progress(text.length);
  }
  utterance.onerror=e=>{
    if(!["canceled","interrupted"].includes(e.error)) notify("Voice playback unavailable. Check Windows speech voices.");
  };
  speechSynthesis.speak(utterance);
}
function streamVoice(turn, flush=false) {
  if(turn.action!=="mock" || turn.muted || !$("handsFree")?.checked) return;
  const rest=turn.text.slice(turn.spoken || 0);
  const boundary=rest.match(/^.*?[.!?,;:।](?:\s|$)/s);
  const size=flush ? rest.length : boundary ? boundary[0].length :
    rest.length>=38 ? rest.lastIndexOf(" ")+1 : 0;
  if(!size) return;
  const offset=turn.spoken||0;
  speakChunk(rest.slice(0,size), count=>{turn.played=Math.max(turn.played||0,offset+count);});
  turn.spoken=offset+size;
}
function interruptVoice() {
  clearTimeout(autoTimer);
  speechSynthesis.cancel();
  if(busy?.action==="mock") {
    // Only retain speech confirmed by the playback engine.
    const spoken=busy.text.slice(0,busy.played||0).trim();
    cancel();
    if(spoken) addLine("mock",spoken+" …");
  }
}
function cancel() {
  if (!busy) return;
  if(busy.action==="mock") speechSynthesis.cancel();
  send({ type: "cancel" });
  busy = null;
  $("ask").textContent = current.ended ? "Ask" : "Answer";
  $("progress").textContent = "";
  draw();
}
function complete() {
  const a = busy;
  busy = null;
  $("ask").textContent = current.ended ? "Ask" : "Answer";
  $("progress").textContent = "";
  if (a.text.trim()) {
    if(a.action==="debrief" && $("handsFree")?.checked) $("handsFree").click();
    if (a.action === "mock") {
      addLine("mock", a.text);
      if($("handsFree")?.checked) streamVoice(a,true);
      else if(prefs.voice && !a.muted) speakChunk(a.text);
    } else {
      current.answers.push(a);
      persist();
    }
  }
  draw();
}
window.perch.on((m) => {
  if (m.type==="auto-update") {
    const status=$("updateStatus"), restart=$("restartUpdate");
    if(m.state==="ready") {
      if(status) status.textContent="Version "+m.version+" is ready. It will install when Perch closes.";
      if(restart) restart.hidden=false;
      notify("Perch "+m.version+" is ready to install when you close the app.");
    } else if(m.state==="downloading" && status) status.textContent="Downloading version "+m.version+"…";
    return;
  }
  if (m.type==="nvidia-benchmark-progress") {
    const result=$("modelResults"), button=$("benchmarkNvidia");
    if(result && button?.disabled) result.textContent="Testing NVIDIA models · "+m.completed+" / "+m.total+" completed…";
    return;
  }
  if (m.type === "window-state") {
    const button = $("maximize");
    button.classList.toggle("maximized", m.maximized);
    const label = m.maximized ? "Restore window" : "Maximize window";
    button.title = label;
    button.setAttribute("aria-label", label);
  }
  if (testListener && m.ticket) { testListener(m); return; }
  if (m.type === "call-key") {
    if (!current || current.ended || ending || modal.open) return;
    if (m.action === "chat") {
      if ($("floatChat")) $("floatChat").click();
      else $("question").focus();
    } else if (m.action === "scrollUp" || m.action === "scrollDown") {
      $("answers").scrollBy(0, m.action === "scrollUp" ? -120 : 120);
    } else if (m.action === "ask") {
      if (!busy) $("draft").requestSubmit();
    } else $(m.action)?.click();
    return;
  }
  if (m.type === "pass") {
    document.body.classList.toggle("passthrough", m.value);
    $("pass").textContent = m.value
      ? "Ctrl+Shift+M to interact"
      : "Click-through";
    return;
  }
  if (m.type === "compact") {
    if ($("floatExpand")) {
      $("floatExpand").textContent = m.value === "bar" ? "⌄" : "⌃";
      if (m.value !== true) $("floatOptions").hidden = true;
      if (m.value === true) requestAnimationFrame(() => {
        if ($("answers")) $("answers").scrollTop = $("answers").scrollHeight;
        if ($("question")?.dataset.focus) {
          $("question").focus();
          delete $("question").dataset.focus;
        }
      });
    }
    document.body.classList.toggle("compact", !!m.value);
    document.body.classList.toggle("collapsed", m.value === "bar");
    $("compact").textContent = m.value ? "Full view" : "Coach";
    $("collapse").textContent = m.value === "bar" ? "⌄" : "⌃";
    $("collapse").title =
      m.value === "bar" ? "Expand overlay" : "Collapse overlay";
    $("collapse").setAttribute("aria-label", $("collapse").title);
    return;
  }
  if (m.type === "closed-to-icon") {
    resetTurn();
    speechSynthesis.cancel();
    cancel();
    if ($("speechKey")) $("speechKey").value = "";
    if ($("syncToken")) $("syncToken").value="";
    if ($("syncPass")) $("syncPass").value = "";
    if ($("updateToken")) $("updateToken").value = "";
    return;
  }
  if (m.type === "ready" && prefs.detect) send({type:"detect",value:true});
  if (m.type === "ready" && !read("guided",false) && !current && !modal.open && !window.perch.testing) {store("guided",true);setupGuide();}
  if (m.type === "ready" || m.type === "offline") {
    const ok = m.type === "ready";
    $("status").textContent = ok ? "Engine ready" : "Engine offline";
    document.body.classList.toggle("ready", ok);
    if (!ok) {
      resetTurn();
      for (const src in audio) { delete audio[src]; delete partial[src]; delete signals[src]; }
      sourceState();
      cancel();
      notify("Engine interrupted. Reconnect devices when ready or restart Perch.");
    }
    return;
  }
  if (m.type === "devices") {
    devices = m.rows;
    if ($("devices")) deviceFields();
    return;
  }
  if (m.type === "document") {
    if (m.job) {
      if (!modal.open || $("jobFile")?.dataset.request !== m.job) return;
      const field = $("context");
      const text = [field.value.trim(), m.text].filter(Boolean).join("\n\n");
      field.value = text.slice(0,field.maxLength);
      field.focus();
      notify(text.length > field.maxLength ? "Context limited to 3,000 characters. Review the excerpt." : "Added to this session’s context.");
      return;
    }
    if (!current) editDocument({ id: uuid(), name: m.name, text: m.text });
    return;
  }
  if (m.type === "meeting") {
    if (!current) notify(m.message);
    return;
  }
  if (m.type === "error") {
    if (m.ticket && m.ticket!==audio[m.source]) return;
    notify(m.message);
    if (m.id && m.id === busy?.id && busy.question && !$("question").value)
      $("question").value = busy.question;
    return;
  }
  if (!current) return;
  if (m.type === "ocr" && current.id === m.id && !current.ended) {
    if (modal.open || ending) return notify("Finish the current dialog and retry screen reading.");
    dialog("Review screen text",
      '<p>Drag across the preview to read a region. The image stays on this PC. Edit the text before adding it to your draft.</p>' +
      '<img id="localPreview" alt="Captured display preview">' +
      '<button type="button" id="diagram" class="small">Describe preview with local Ollama (gemma3:4b)</button>' +
      '<label>Text to add<textarea rows="5" id="screenText"></textarea></label>',
      "Add text", () => {
        const text = $("screenText").value.trim();
        if (!text) return false;
        const draft = $("question");
        const combined = [draft.value,text].filter(Boolean).join("\n");
        if (combined.length>1800) {
          notify("Keep the combined question under 1,800 characters.");
          return false;
        }
        draft.value = combined;
        requestAnimationFrame(()=>draft.focus());
      });
    const preview = $("localPreview"), excerpt = $("screenText");
    const diagram=$("diagram");
    diagram.disabled=!m.preview;
    diagram.onclick=async()=>{
      diagram.disabled=true;
      diagram.textContent="Describing locally…";
      const result=await window.perch.manage("diagram",{image:m.preview});
      if(!modal.open || !diagram.isConnected || !preview.hasAttribute("src")) return;
      diagram.disabled=false;
      diagram.textContent="Describe again";
      if(result.error) return notify(result.error);
      excerpt.value=result.text;
    };
    preview.title="Drag to read a region";
    preview.draggable=false;
    preview.onpointerdown=e=>{
      if(!preview.naturalWidth || e.button!==0) return;
      const b=preview.getBoundingClientRect();
      const w=Math.min(b.width,b.height*preview.naturalWidth/preview.naturalHeight);
      const h=w*preview.naturalHeight/preview.naturalWidth;
      const point=p=>[Math.min(1,Math.max(0,(p.clientX-b.left-(b.width-w)/2)/w)),Math.min(1,Math.max(0,(p.clientY-b.top-(b.height-h)/2)/h))];
      const [x,y]=point(e);
      preview.setPointerCapture(e.pointerId);
      preview.onpointerup=end=>{
        const [u,v]=point(end);
        if(Math.abs(x-u)<.02 || Math.abs(y-v)<.02) return;
        modal.close();
        send({type:"crop",id:m.id,region:[Math.min(x,u),Math.min(y,v),Math.abs(x-u),Math.abs(y-v)]});
      };
    };
    preview.src = "data:image/jpeg;base64," + m.preview;
    excerpt.value=m.text;
    excerpt.placeholder=m.message || "Enter the text manually";
    modal.addEventListener("close",()=>{send({type:"release-screen",capture:m.capture});preview.removeAttribute("src");excerpt.value="";},{once:true});
    return;
  }
  if (m.source && m.ticket === audio[m.source]) {
    const src = m.source,
      btn = $(src),
      name = src === "mic" ? "Microphone" : String(prefs.system).startsWith("app:") ? "App audio" : "System audio";
    if (m.type === "level") {
      const signal = signals[src];
      if (signal) {
        if (m.value > 0) signal.heard = true;
        if (src === "mic" && !signal.heard && !signal.warned && Date.now() - signal.started > 8000) {
          signal.warned = true;
          notify("Microphone is open but no signal was detected. Check the input device and Windows microphone level.");
        }
      }
      btn.style.backgroundImage = "linear-gradient(90deg, #28b68a44 "+m.value+"%, transparent "+m.value+"%)";
    }
    if (m.type === "listening") {
      signals[src] = { started: Date.now(), heard: false, warned: false };
      sourceState();
      btn.textContent = name + " on";
      btn.classList.add("active");
      draw();
    }
    if (m.type==="speech" || m.type==="transcribing") {
      const signal=signals[src];
      if(!signal || signal.stopping) return;
      signal.sequence=m.sequence;
      signal.phase=m.type==="speech" ? "Hearing speech…" : "Transcribing…";
      if (m.type==="speech") {
        delete partial[src];
        if (src==="system") clearTimeout(autoTimer);
        if (src==="mic" && $("handsFree")?.checked) interruptVoice();
      }
      draw();
    }
    if (m.type === "partial") {
      if (src==="mic" && m.text && $("handsFree")?.checked) interruptVoice();
      partial[src]=m.text;
      if (src==="system") {
        if (m.text) clearTimeout(autoTimer);
        else scheduleTurn();
      }
      draw();
    }
    if (m.type === "final") {
      const signal=signals[src];
      // An older API reply must not clear the preview of a newer utterance.
      if (!m.sequence || signal?.sequence===m.sequence) {
        delete partial[src];
        if (signal) signal.phase="";
      }
      if(src==="mic" && m.text.trim() && !m.forced && $("handsFree")?.checked) interruptVoice();
      const handled = signal?.handled && signal.handled.sequence===m.sequence;
      if (handled) delete signal.handled;
      addLine(src, polish(m.text,prefs), m.forced || signal?.stopping || !!handled, m.speaker);
    }
    if (m.type === "stopped") {
      if (src==="system") resetTurn();
      if (src === "mic" && $("handsFree")) {
        clearTimeout(autoTimer);
        if($("handsFree").checked){
          $("handsFree").checked=false;
          speechSynthesis.cancel();
        }
      }
      delete audio[src];
      delete signals[src];
      sourceState();
      delete partial[src];
      btn.style.backgroundImage = "";
      btn.textContent = name + " off";
      btn.classList.remove("active");
      draw();
      if (m.deviceFailed && prefs[src] && !ending && !modal.open && !current.ended) {
        const session = current;
        dialog(name + " unavailable", "<p>The selected device could not be used. Retry once with the Windows default?</p>",
          "Retry with default", () => {
            if (current === session && !ending && !audio[src]) toggle(src, "");
          });
      }
    }
  }
  if (!busy || m.id !== busy.id) return;
  if (m.type === "fallback") {
    if(busy.spoken) speechSynthesis.cancel();
    busy.spoken=0;
    busy.played=0;
    busy.text = "";
    $("stream")?.remove();
    notify("NVIDIA unavailable. Restarting with local Qwen.");
    $("progress").textContent = "Thinking locally…";
  }
  if (m.type === "token") {
    busy.text += m.text;
    streamVoice(busy);
    $("progress").textContent = "Generating…";
    let output = $("stream");
    if (!output) {
      $("answers").querySelector(".empty")?.remove();
      output = document.createElement("div");
      output.id = "stream";
      output.className = "entry answer";
      $("answers").append(output);
    }
    output.innerHTML = AnswerGuide.render(busy.text,busy,esc,false);
    $("answers").scrollTop = $("answers").scrollHeight;
  }
  if (m.type === "done") complete();
});
document.addEventListener("keydown", (e) => {
  if (!current || modal.open) return;
  if (e.ctrlKey && e.shiftKey && $("floatBars") && document.body.classList.contains("compact")) {
    if (e.key === "Enter" || e.code === "KeyC") {
      e.preventDefault();
      $(e.key === "Enter" ? "floatScreen" : "floatChat").click();
      return;
    }
  }
  if (e.ctrlKey && e.key === "Enter" && !e.defaultPrevented) {
    e.preventDefault();
    if (!busy) $("draft").requestSubmit();
  }
  if (e.key === "Escape" && busy) cancel();
});
applyTheme();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change",applyTheme);
prune(prefs.retention);
go();
window.perch.manage("auto-updates",{enabled:read("updates",true)});
send({ type: "init" });
send({ type: "detect", value: !!prefs.detect });
