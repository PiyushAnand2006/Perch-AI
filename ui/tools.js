// Local helpers. No network or model calls from this module.
function likelyQuestion(text) {
  const phrase = text.trim().replace(/^(?:(?:okay|ok|great|right|thanks|thank you|alright|all right|now|well|so|and|then|um|uh|please|actually|next)[\s,.!:-]+)+/iu,"");
  if (!/[\p{L}\p{N}]/u.test(phrase)) return false;
  if (/[?¿？]/u.test(phrase)) return true;
  if (/^(?:i(?:'d| would) like (?:you )?to|i(?:'m| am) curious|let['’]s (?:say|talk|discuss)|suppose|imagine|your task is to)\s/iu.test(phrase)) return true;
  return /(?:^|[,.!:;]\s*|\s(?:so|and|then)\s+)(?:what(?:['’]s)?|where|when|why|who|which|how|can|could|would|will|should|do|does|did|is|are|have|has|tell|describe|explain|design|write|implement|compare|show|list|name|contrast|recommend|demonstrate|rewrite|draw|propose|evaluate|differentiate|walk|give|solve|outline|discuss|summarize|find|build|debug|define|calculate|qué|cómo|cuándo|por qué|puedes|comment|pourquoi|quel|quelle|quand|pouvez|est-ce|was|wie|warum|wann|wer|können|क्या|क्यों|कैसे|कहाँ|कब|कौन|बताइए)(?:[\s,.?!:-]|$)/iu.test(phrase);
}

function turnDelay(text, preference) {
  const delay=[120,600,1200,2000].includes(preference) ? preference : 120;
  // Recognition already waits for silence. Give incomplete clauses more time.
  const dangling=/(?:[,;:]|\b(?:and|or|the|an?|to|for|of|if|when|because|with|about|explain|describe|how would you|can you|could you))\s*[.?]?\s*$/iu;
  return dangling.test(text) ? Math.max(delay,900) : delay;
}

function acknowledgement(text) {
  return /^(?:(?:ok(?:ay)?|yeah|yes|yep|uh|um|right|sure|great|fine|all right|good|mhm|mm hmm|thanks|thank you|got it|i see|makes sense|sounds good)(?:[\s,.!]+|$))+$/iu.test(text.trim());
}

// Search only documents attached to this session. Keep a small introduction
// and rank the remaining excerpts by overlap with the latest request.
function referenceContext(refs, query, limit=3000) {
  const full = refs.join("\n");
  if (full.length <= limit) return full;
  const words = s => s.toLowerCase().match(/[\p{L}\p{M}\p{N}+#]+/gu) || [];
  const terms = new Set(words(query).filter(w=>w.length>1 &&
    !/^(the|an|to|for|how|why|what|with|in|and|is|was|it|of|you|your|me|about|please|can|do|did|would|could|tell|this|that|on|from|are|have)$/.test(w)));
  const parts=[];
  for (const ref of refs) {
    let start=0;
    while (start<ref.length) {
      let end=Math.min(ref.length,start+540);
      if (end<ref.length) {
        const boundary=Math.max(ref.lastIndexOf("\n",end),ref.lastIndexOf(". ",end));
        if (boundary>start+240) end=boundary+1;
        else if(ref.lastIndexOf(" ",end)>start+240) end=ref.lastIndexOf(" ",end)+1;
      }
      const text=ref.slice(start,end).trim();
      const score=[...new Set(words(text))].filter(word=>terms.has(word)).length;
      if(text) parts.push({text,score,index:parts.length,first:start===0});
      start=end;
    }
  }
  const chosen=[];
  let remaining=limit;
  for(const part of parts.sort((a,b)=>b.score-a.score || Number(b.first)-Number(a.first) || a.index-b.index)) {
    if(remaining<60) break;
    chosen.push({...part,text:part.text.slice(0,remaining)});
    remaining-=part.text.length+2;
  }
  return chosen.sort((a,b)=>a.index-b.index).map(p=>p.text).join("\n\n");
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
      ["mixed","Local speech + NVIDIA answers"],
      ["nvidia","NVIDIA speech + answers · no downloads required"],
      ["local","Local models · download speech and Qwen"]
    ],prefs.cloud ? "nvidia" : prefs.cloudAnswers || !window.perch.localModel ? "mixed" : "local")}
    <div id="setupKeyArea"><label>NVIDIA API key
      <input id="setupKey" type="password" autocomplete="off" placeholder="nvapi-…">
    </label><small id="setupKeyStatus">Checking saved key…</small>
    <p class="hint" id="setupPrivacy"></p></div>
    <p class="hint" id="setupLocalInfo">Downloads five speech languages, the speaker model and Qwen 2.5 (about 1.4 GB). Local mode runs on this PC.</p>
    <p id="setupResult" role="status"></p>
  `, "Save choice", () => {
    const form=modal.querySelector("form"), result=$("setupResult");
    const engine=$("setupEngine").value, key=$("setupKey").value.trim();
    const submit=form.querySelector(".primary");
    submit.disabled=true;
    (async()=>{
      try {
        if(engine!=="local") {
          const saved=await window.perch.key(key ? "save" : "status",key);
          if(saved.error || !saved.saved) throw Error(saved.error || "Enter an NVIDIA API key first.");
        }
        if(engine!=="nvidia") {
          result.textContent="Checking and preparing local speech models. Keep Perch open…";
          const speech=await window.perch.manage("speech-download");
          if(speech.error || !speech.installed) throw Error(speech.error || "Speech models unavailable.");
          if(engine==="local" && !window.perch.localModel) {
            result.textContent="Downloading Qwen. Keep Perch open…";
            const answer=await window.perch.manage("model");
            if(answer.error || !answer.message?.includes("verified")) throw Error(answer.error || answer.message || "Download failed.");
          }
        }
        if(!form.isConnected || !modal.open) return;
        const api=engine!=="local";
        const next={...prefs,cloud:engine==="nvidia",cloudAnswers:api,fallback:false,
          speechLanguage:engine==="nvidia" ? "en" : (prefs.speechLanguage || "en"),
          nvidiaModel:prefs.nvidiaModel || (prefs.smallModel ? "google/gemma-3-4b-it" : "nvidia/nemotron-3.5-lightning-30b-a3b")};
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
    const mode=$("setupEngine").value;
    $("setupKeyArea").hidden=mode==="local";
    $("setupPrivacy").textContent=mode==="mixed"
      ? "Audio stays on this PC. NVIDIA receives answer prompts, transcript excerpts and selected context. Only speech models are required locally (about 230 MB)."
      : "NVIDIA receives English audio clips, answer prompts, transcript excerpts and selected context.";
    $("setupLocalInfo").hidden=mode!=="local";
    modal.querySelector(".primary").textContent=mode==="local" ? "Use local models" :
      mode==="mixed" && !window.perch.speechReady ? "Download speech and save" : "Save choice";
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
