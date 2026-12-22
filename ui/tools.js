// Local helpers. No network or model calls from this module.
function likelyQuestion(text) {
  return /[?¿]|(?:^|[,.]\s*|^please\s+|^so\s+)(?:what|where|when|why|who|which|how|can|could|would|do|does|did|is|are|have|tell|describe|explain|design|write|implement|compare|show|walk|give|please|qué|cómo|cuándo|por qué|puedes|comment|pourquoi|quel|quelle|quand|pouvez|est-ce|was|wie|warum|wann|wer|können|क्या|क्यों|कैसे|कहाँ|कब|कौन|बताइए)(?:[ ,.?!]|$)/iu.test(text);
}
function polish(text, prefs) {
  let t = text.trim();
  for (const rule of (prefs.vocabulary || "").split("\n")) {
    const [from,to] = rule.split("=").map(s=>s.trim());
    if (!from || !to) continue;
    const pattern = from.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    t = t.replace(new RegExp("(?<![\\p{L}\\p{N}])"+pattern+"(?![\\p{L}\\p{N}])","giu"),()=>to);
    if (t.length > 8000) return text;
  }
  if (prefs.punctuate && t && !/[.!?।]$/.test(t))
    t = t[0].toUpperCase()+t.slice(1)+(likelyQuestion(t)?"?":".");
  return t;
}
function stats(s) {
  const own = s.lines.filter(l=>l.source==="mic");
  const words = own.map(l=>l.text).join(" ").match(/[\p{L}\p{M}\p{N}']+/gu)||[];
  const fillers = words.filter(w=>/^(um+|uh+|erm+|hmm+)$/i.test(w)).length;
  const minutes = ((s.ended||Date.now())-s.start)/60000;
  return words.length+" words from You · "+fillers+" English fillers"+(minutes>0.1?" · "+Math.round(words.length/minutes)+" words/min across the session":"");
}
function setupGuide() {
  dialog("Set up Perch", `
    <p>Choose how Perch handles speech and answers. You can change this later in Settings.</p>
    ${select("setupEngine","Operating mode",[
      ["nvidia","NVIDIA API · no local models"],
      ["local","Local models · download speech and Qwen"]
    ],prefs.cloud || prefs.cloudAnswers ? "nvidia" : "local")}
    <div id="setupKeyArea"><label>NVIDIA API key
      <input id="setupKey" type="password" autocomplete="off" placeholder="nvapi-…">
    </label><small id="setupKeyStatus">Checking saved key…</small>
    <p class="hint">NVIDIA receives audio clips for transcription, plus answer prompts and selected context. An internet connection is required.</p></div>
    <p class="hint" id="setupLocalInfo">Downloads five speech languages, the speaker model and Qwen 2.5 (about 1.4 GB). Local mode runs on this PC.</p>
    <p id="setupResult" role="status"></p>
  `, "Save choice", () => {
    const form=modal.querySelector("form"), result=$("setupResult");
    const engine=$("setupEngine").value, key=$("setupKey").value.trim();
    const submit=form.querySelector(".primary");
    submit.disabled=true;
    (async()=>{
      try {
        if(engine==="nvidia") {
          const saved=await window.perch.key(key ? "save" : "status",key);
          if(saved.error || !saved.saved) throw Error(saved.error || "Enter an NVIDIA API key first.");
        } else {
          result.textContent="Downloading local speech models. Keep Perch open…";
          const speech=await window.perch.manage("speech-download");
          if(speech.error || !speech.installed) throw Error(speech.error || "Speech models unavailable.");
          if(!window.perch.localModel) {
            result.textContent="Downloading Qwen. Keep Perch open…";
            const answer=await window.perch.manage("model");
            if(answer.error || !answer.message?.includes("verified")) throw Error(answer.error || answer.message || "Download failed.");
          }
        }
        const api=engine==="nvidia";
        const next={...prefs,cloud:api,cloudAnswers:api,fallback:false,
          nvidiaModel:api ? "nvidia/nemotron-3.5-lightning-30b-a3b" : "",smallModel:false};
        if(!store("preferences",next)) throw Error("Could not save settings.");
        prefs=next;
        if(!form.isConnected) return;
        modal.close(); go("Settings");
        notify(!api && !window.perch.localModel ? "Models downloaded. Quit and reopen Perch to enable local answers." : "Operating mode saved.");
      } catch(err) {
        if(form.isConnected) result.textContent=err.message || "Setup failed. Try again.";
      } finally {submit.disabled=false;}
    })();
    return false;
  });
  const update=()=>{
    const local=$("setupEngine").value==="local";
    $("setupKeyArea").hidden=local;
    $("setupLocalInfo").hidden=!local;
    modal.querySelector(".primary").textContent=local ? "Install and select local models" : "Save API choice";
  };
  $("setupEngine").onchange=update; update();
  const status=$("setupKeyStatus");
  window.perch.key("status").then(r=>{
    if(status.isConnected) status.textContent=r.saved ? "A key is already saved." : "No saved key.";
  }).catch(()=>{if(status.isConnected) status.textContent="Could not check saved key.";});
}
function audioTest() {
  const tickets = {};
  dialog("Test audio", '<p>Local only. Play a sample or speak after starting each device. The check ends after 15 seconds.</p>'+
    ["mic","system"].map(k=>'<div class="row"><button type="button" id="test-'+k+'">'+(k==="mic"?"Microphone":"System audio")+'</button><meter max="100" id="level-'+k+'"></meter></div>').join(""),"Stop",()=>{});
  const listener = m=>{
    if (!m.ticket || tickets[m.source]!==m.ticket) return;
    if (m.type==="level") $("level-"+m.source).value=m.value;
    if (m.type==="error") $("test-"+m.source).textContent="Unavailable";
  };
  testListener = listener;
  for (const source of ["mic","system"]) $("test-"+source).onclick=e=>{
    e.currentTarget.disabled=true;
    tickets[source]=uuid();
    send({type:"listen",ticket:tickets[source],source,device:$(source).value,language:"en",cloud:false,levelOnly:true});
  };
  const timeout=setTimeout(()=>modal.close(),15000);
  modal.addEventListener("close",()=>{
    clearTimeout(timeout);
    testListener=null;
    for(const source in tickets) send({type:"stop",source});
  },{once:true});
}
let testListener;
function applyTheme() {
  document.body.classList.toggle("night",prefs.theme==="dark" || (prefs.theme==="system" && matchMedia("(prefers-color-scheme: dark)").matches));
}
function printReport(s) {
  const report=document.createElement("article");
  report.id="report";
  report.textContent=[s.title, s.company, date(s.start),stats(s),transcript(),...s.answers.map(a=>[a.question,labels[a.action],a.text].filter(Boolean).join("\n"))].join("\n\n");
  document.body.append(report);
  try { window.print(); } finally { report.remove(); }
}
function prune(days) {
  if (!days) return;
  const expired = historyRows.filter(s=>s.ended && s.ended<Date.now()-days*86400000);
  if (!expired.length) return;
  const keep=historyRows.filter(s=>!expired.includes(s));
  if(store("deleted",[...new Set([...read("deleted",[]),...expired.map(s=>s.id)])]) && store("sessions",keep)) historyRows=keep;
}
