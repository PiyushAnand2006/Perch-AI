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
const read = (k, fallback) =>
  JSON.parse(localStorage.getItem(k) ?? JSON.stringify(fallback));
let historyRows = read("sessions", []),
  docs = read("documents", []),
  prefs = read("preferences", {
    mic: "",
    system: "",
    save: true,
    auto: false,
    voice: true,
  });
let current,
  page,
  devices = [],
  filter = "All",
  busy,
  timer,
  noticeTimer,
  autoTimer,
  manual = 0,
  ending = false;
const audio = {},
  partial = {};
function overlayControls(pinned) {
  document.body.classList.toggle("pinned", pinned);
  for (const id of ["pass", "compact", "collapse"]) $(id).hidden = !pinned;
  if (!pinned) {
    document.body.classList.remove("compact", "collapsed", "passthrough");
    $("sourceState").textContent = "";
  }
}
function sourceState() {
  for (const src of ["mic", "system"])
    $("float-" + src)?.setAttribute("aria-pressed", String(!!audio[src]));
  $("sourceState").textContent = Object.keys(audio)
    .map((s) => (s === "mic" ? "Mic" : "System"))
    .join(" + ");
}
for (const id of ["hide", "close", "pass", "dock"])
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
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    notify("Storage full. Export your session before closing.");
    return false;
  }
}
function persist() {
  if (!current?.save) return true;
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
  if (name === "Library") return library();
  if (name === "Settings") return settings();
  $("tools").innerHTML =
    '<button class="flat" id="import">' +
    icon("file") +
    " Add document</button>";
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
          .filter((d) => s.docs.includes(d.id))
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
        { id: d.id, name: $("name").value, text: $("text").value },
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
    <h2>Transcription</h2>
    ${select(
      "provider",
      "English speech engine",
      [
        ["local", "Local · Vosk"],
        ["nvidia", "NVIDIA Parakeet · cloud"],
      ],
      prefs.cloud ? "nvidia" : "local",
    )}
    <p class="hint">Local keeps audio on this PC. NVIDIA Parakeet sends speech clips to NVIDIA for final text.</p>
    <h2>AI answers</h2>
    ${select("answerProvider", "Answer engine", [
      ["local", window.perch.localModel ? "Local · Qwen" : "Off · local model not installed"],
      ["nvidia", "NVIDIA · Gemma 3 12B"],
    ], prefs.cloudAnswers ? "nvidia" : "local")}
    <p class="hint">NVIDIA answers send the question, session title, transcript excerpts and selected reference text to NVIDIA. This includes automatic answers, mock interviews and notes. Keep speech set to Local to avoid sending audio.</p>
    <label>NVIDIA API key<input id="speechKey" type="password" autocomplete="off" placeholder="nvapi-…" maxlength="518"></label>
    <div class="between"><small id="keyInfo" role="status">Checking key…</small><button class="small" type="button" id="forgetKey">Remove key</button></div>
    <h2>Session defaults</h2>${check("auto", "Suggest answers after the other speaker pauses", prefs.auto)}
    <p class="hint">Minimize to the floating bird. Right-click it to stop audio or quit. Ctrl+Shift+H shows or hides Perch. In an overlay, Ctrl+Shift+M toggles click-through and Ctrl+Shift+Arrow moves the window. Close stops audio.</p>
    ${check("save", "Save sessions on this computer", prefs.save)}${check("voice", "Read mock questions aloud", prefs.voice)}
    ${check("detect", "Notify me when a meeting app uses the microphone", prefs.detect)}
    <p class="hint">Detection checks Windows activity for common meeting apps and browsers. It can miss meetings or flag other microphone use. No audio is recorded by detection.</p>
    <div class="actions"><button class="primary">Save settings</button></div></form>`;
  deviceFields();
  send({ type: "devices" });
  const field = $("speechKey");
  function status(result) {
    if (!field.isConnected) return;
    $("keyInfo").textContent =
      result.error ||
      (result.saved ? "Encrypted key saved on this PC" : "No saved key");
    $("forgetKey").disabled = !result.saved && !result.error;
  }
  window.perch.key("status").then(status);
  $("forgetKey").onclick = async () => {
    const result = await window.perch.key("remove");
    status(result);
    if (!result.error) {
      field.value = "";
      $("provider").value = "local";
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
      cloudAnswers: $("answerProvider").value === "nvidia",
    };
    for (const id of ["auto", "save", "voice", "detect"])
      next[id] = $(id).checked;
    const key = field.value.trim();
    const result = await window.perch.key(key ? "save" : "status", key);
    if (!field.isConnected) return;
    status(result);
    if (result.error || ((next.cloud || next.cloudAnswers) && !result.saved))
      return notify(result.error || "Add your NVIDIA API key first.");
    field.value = "";
    if (store("preferences", next)) {
      prefs = next;
      send({ type: "detect", value: !!prefs.detect });
      notify("Settings saved");
    }
  };
}
function deviceFields() {
  $("devices").innerHTML = ["mic", "system"]
    .map((src) =>
      select(
        src,
        src === "mic" ? "Microphone" : "System audio",
        [
          ["", "Windows default"],
          ...devices
            .filter((d) => d.source === src)
            .map((d) => [d.index, d.name]),
        ],
        prefs[src],
      ),
    )
    .join("");
}
function setup(mode, existing) {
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
  ${docs.length ? "<div><h3>Reference documents</h3>" + docs.map((d, i) => check("doc" + i, esc(d.name), false)).join("") + "</div>" : ""}
  ${select(
    "style",
    "Response style",
    ["Concise", "Detailed", "STAR method"].map((t) => [t, t]),
    "Concise",
  )}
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
        context: $("context").value,
        style: $("style").value,
        docs: docs.filter((_, i) => $("doc" + i).checked).map((d) => d.id),
        save: $("save").checked,
        auto: $("auto").checked,
      };
      if (existing) {
        const next = historyRows.map((s) =>
          s.id === existing.id ? { ...s, ...changes } : s,
        );
        if (!store("sessions", next)) return false;
        historyRows = next;
        list();
        return;
      }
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
    for (const id of ["title", "company", "focus", "count", "context", "style"])
      $(id).value = existing[id] ?? $(id).value;
    $("mode").disabled = true;
    $("auto").checked = existing.auto;
    $("save").checked = true;
    $("save").disabled = true;
    docs.forEach(
      (d, i) => ($("doc" + i).checked = existing.docs.includes(d.id)),
    );
  }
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
function entry(who, text, cls = "") {
  return `<div class="entry ${cls}"><b>${esc(who)}</b>${esc(text)}</div>`;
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
      <button data-action="exit">End session</button>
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
function draw() {
  const s = current;
  if ($("liveText")) {
    const text = $("liveText");
    text.textContent = Object.values(partial).filter(Boolean).join(" ") ||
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
    s.lines.map((l) => entry(labels[l.source], l.text, l.source)).join("") +
      Object.values(partial)
        .filter(Boolean)
        .map((t) => entry("Listening", t, "partial"))
        .join("") ||
    empty(
      "Waiting for speech",
      "Turn on an audio source or type below.",
      "wave",
    );
  if (!busy) {
    $("answers").innerHTML =
      s.answers
        .map(
          (a) =>
            (a.question ? entry("You", a.question) : "") +
            entry(labels[a.action], a.text, "answer"),
        )
        .join("") ||
      empty(
        "Ready to help",
        s.ended
          ? "Ask a follow-up or generate notes."
          : "Ask a question or get a suggestion from the transcript.",
      );
  }
  for (const id of ["lines", "answers"]) $(id).scrollTop = $(id).scrollHeight;
}
function room(s) {
  current = s;
  manual = 0;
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
    <button id="export" class="small">Export</button><button id="exit" class="${live ? "danger" : "primary"}">${live ? "End session" : "Back to sessions"}</button></div></header>
    ${
      live
        ? `<div class="toolbar"><button id="mic" class="small">${icon("mic")} Microphone off</button>
      ${mock ? '<button id="next" class="small">Next question</button><button id="coach" class="small">Get feedback</button>' : `<button id="system" class="small">${icon("wave")} System audio off</button>${check("auto", "Auto-answer", s.auto)}`}
      <button id="screen" class="small" title="Read text from the current screen for review before sending">${icon("screen")} Read screen</button>
      <small>${prefs.cloud ? "NVIDIA · " : ""}${s.save ? "Saved locally" : "Temporary session"}</small></div>`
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
    <section class="pane"><div class="between"><h3>Assistant</h3><button id="notes" class="small">Generate notes</button></div>
    <div class="log" id="answers"></div><div id="progress" role="status" class="hint"></div>
    <form id="draft"><textarea aria-label="Question" id="question" placeholder="${live ? "Type a question or use the transcript…" : "Ask about this session…"}"></textarea><button id="ask" class="primary">${live ? "Answer" : "Ask"}</button></form></section></div></div>`;
  if ($("floatBars")) bindBars();
  draw();
  persist();
  for (const [id, delta] of [
    ["larger", 1],
    ["smaller", -1],
  ])
    $(id).onclick = () => {
      const size = parseFloat(getComputedStyle($("lines")).fontSize);
      for (const log of [$("lines"), $("answers")])
        log.style.fontSize = Math.max(12, Math.min(26, size + delta)) + "px";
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
  $("clear").onclick = () =>
    dialog(
      "Clear transcript?",
      "<p>Removes all transcript lines. Saved assistant answers and notes will remain.</p>",
      "Clear",
      () => {
        clearTimeout(autoTimer);
        s.lines = [];
        persist();
        draw();
      },
    );
  $("export").onclick = () => {
    const text = [
      [s.title, s.company].filter(Boolean).join(" · "),
      date(s.start),
      transcript(),
      ...s.answers.map(
        (a) =>
          (a.question ? "You: " + a.question + "\n" : "") +
          labels[a.action] +
          ": " +
          a.text,
      ),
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
    if (!question && !s.lines.length)
      return notify("Enter a question or add transcript text first.");
    manual = Date.now();
    clearTimeout(autoTimer);
    request(
      live ? (s.mode === "Meeting" ? "meeting" : "answer") : "ask",
      question,
    );
    $("question").value = "";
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
  timer = setInterval(tick, 1000);
  send({ type: "pin", value: true });
  if (!mock) send({ type: "compact", value: s.answers.length ? true : "bar" });
  $("pin").onclick = () => {
    const value = $("pin").classList.toggle("active");
    $("pin").setAttribute("aria-pressed", String(value));
    overlayControls(value);
    send({ type: "pin", value });
  };
  $("opacity").oninput = () =>
    send({ type: "opacity", value: Number($("opacity").value) / 100 });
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
    $("next").onclick = () =>
      request(
        s.lines.filter((l) => l.source === "mock").length >= (s.count || 5)
          ? "debrief"
          : "mock",
      );
    $("coach").onclick = () =>
      s.lines.some((l) => l.source === "mic")
        ? request("coach")
        : notify("Add your answer to the transcript first.");
    if (!s.lines.length) request("mock");
  } else
    $("auto").onchange = () => {
      s.auto = $("auto").checked;
      if (!s.auto) clearTimeout(autoTimer);
      persist();
    };
}
function toggle(source) {
  if (audio[source]) {
    send({ type: "stop", source });
    return;
  }
  audio[source] = uuid();
  $(source).textContent = "Connecting…";
  send({
    type: "listen",
    cloud: !!prefs.cloud,
    source,
    ticket: audio[source],
    device: prefs[source] || "",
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
function addLine(source, text, forced = false) {
  if (!text.trim()) return;
  current.lines.push({ source, text: text.trim() });
  persist();
  draw();
  if (
    source === "system" &&
    !forced &&
    current.auto &&
    current.mode !== "Mock interview" &&
    !ending
  ) {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(function afterPause() {
      if (!current?.auto || ending || current.ended) return;
      const cooldown = manual + 5000 - Date.now();
      if (busy || cooldown > 0) {
        autoTimer = setTimeout(afterPause, Math.max(300, cooldown));
        return;
      }
      request(current.mode === "Meeting" ? "meeting" : "answer");
    }, 1200);
  }
}
const transcript = () =>
  current.lines.map((l) => labels[l.source] + ": " + l.text).join("\n");
function request(action, question = "") {
  if (busy || ending) return;
  if (!window.perch.localModel && !prefs.cloudAnswers)
    return notify("Enable NVIDIA answers and save your key in Settings first.");
  expandCoach();
  const s = current;
  speechSynthesis.cancel();
  busy = { id: uuid(), action, question, text: "" };
  const ref = [
    s.context,
    ...docs.filter((d) => s.docs.includes(d.id)).map((d) => d.text),
  ].filter(Boolean);
  const size = Math.floor(3000 / Math.max(1, ref.length));
  const context = ref.map((t) => t.slice(0, size)).join("\n");
  $("ask").textContent = "Stop";
  $("progress").textContent = prefs.cloudAnswers ? "Waiting for NVIDIA…" : "Thinking locally…";
  const follow =
    action === "ask"
      ? s.answers
          .slice(-2)
          .map((a) => a.question + "\n" + a.text)
          .join("\n")
      : "";
  send({
    type: "generate",
    cloud: !!prefs.cloudAnswers,
    id: busy.id,
    action,
    question,
    title: [s.title, s.company].filter(Boolean).join(" at "),
    style:
      action === "answer"
        ? s.style
        : action === "mock"
          ? (s.focus || "Mixed") + " interview."
          : "",
    context,
    transcript: transcript() + "\n" + follow,
  });
}
function cancel() {
  if (!busy) return;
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
    if (a.action === "mock") {
      addLine("mock", a.text);
      if (prefs.voice)
        speechSynthesis.speak(new SpeechSynthesisUtterance(a.text));
    } else {
      current.answers.push(a);
      persist();
    }
  }
  draw();
}
window.perch.on((m) => {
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
    clearTimeout(autoTimer);
    speechSynthesis.cancel();
    cancel();
    if ($("speechKey")) $("speechKey").value = "";
    return;
  }
  if (m.type === "ready" || m.type === "offline") {
    const ok = m.type === "ready";
    $("status").textContent = ok ? "Local engine ready" : "Engine offline";
    document.body.classList.toggle("ready", ok);
    if (!ok) {
      for (const src in audio) delete audio[src];
      sourceState();
      cancel();
      notify("Local engine stopped. Restart Perch to reconnect.");
    }
    return;
  }
  if (m.type === "devices") {
    devices = m.rows;
    if ($("devices")) deviceFields();
    return;
  }
  if (m.type === "document") {
    if (!current) editDocument({ id: uuid(), name: m.name, text: m.text });
    return;
  }
  if (m.type === "meeting") {
    if (!current) notify(m.message);
    return;
  }
  if (m.type === "error") {
    notify(m.message);
    return;
  }
  if (!current) return;
  if (m.type === "ocr" && current.id === m.id && !current.ended) {
    if (!m.text) return notify(m.message);
    $("question").value += ($("question").value ? "\n" : "") + m.text;
    if ($("floatChat")) $("floatChat").click();
    else $("question").focus();
    notify("Check the extracted text before asking.");
  }
  if (m.source && m.ticket === audio[m.source]) {
    const src = m.source,
      btn = $(src),
      name = src === "mic" ? "Microphone" : "System audio";
    if (m.type === "listening") {
      sourceState();
      btn.textContent = name + " on";
      btn.classList.add("active");
      draw();
    }
    if (m.type === "partial") {
      if (src === "system" && m.text) clearTimeout(autoTimer);
      partial[src] = m.text;
      draw();
    }
    if (m.type === "final") {
      delete partial[src];
      addLine(src, m.text, m.forced);
      draw();
    }
    if (m.type === "stopped") {
      delete audio[src];
      sourceState();
      delete partial[src];
      btn.textContent = name + " off";
      btn.classList.remove("active");
      draw();
    }
  }
  if (!busy || m.id !== busy.id) return;
  if (m.type === "token") {
    busy.text += m.text;
    $("progress").textContent = "Generating…";
    let output = $("stream");
    if (!output) {
      $("answers").querySelector(".empty")?.remove();
      output = document.createElement("div");
      output.id = "stream";
      output.className = "entry answer";
      $("answers").append(output);
    }
    output.textContent = busy.text;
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
go();
send({ type: "init" });
send({ type: "detect", value: !!prefs.detect });
