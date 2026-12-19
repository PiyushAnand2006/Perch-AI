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
  dialog("Set up Perch", '<p>1. Select your speech language and devices in Settings.</p><p>2. '+
    (window.perch.localModel?"Local Qwen is installed. You can leave both engines local.":"For answers, select NVIDIA and save your key or download Qwen and restart.")+
    '</p><p>3. Save settings, then use Test audio. Speak or play a sample and watch the levels. Nothing is saved during the test.</p>',"Open settings",()=>go("Settings"));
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
    send({type:"listen",ticket:tickets[source],source,device:$(source).value,language:"en",cloud:false});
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
