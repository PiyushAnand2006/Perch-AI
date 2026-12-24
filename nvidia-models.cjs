const { performance } = require("node:perf_hooks");
const BASE = "https://integrate.api.nvidia.com/v1";
const DEFAULT = "google/gemma-3-12b-it";
const SMALL = "google/gemma-3-4b-it";
function validModelId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,199}$/.test(id);
}
// Rotate topics between runs. Within one comparison every model gets the
// same question, so question difficulty doesn't bias the timing.
const scenarios = [
  ["How would you recover a deleted file", "recover|deleted|file", "recover|restore|backup|recycle|trash"],
  ["Why should a team write tests", "team|tests", "quality|test|bug|error|regression|defect"],
  ["How do you handle a missed deadline", "missed|deadline", "communicat|delay|plan|team|priorit|schedule"],
  ["What makes a password strong", "password|strong", "long|length|random|unique|character|complex"],
  ["How would you resolve a conflict", "resolve|conflict", "listen|discuss|understand|compromise|communicat"],
  ["Why should we back up data", "back up|backup|data", "loss|recover|restore|protect|failure|lost"],
  ["What would you measure to improve customer service", "customer|service", "satisf|response|feedback|resolution|time"],
  ["How do you decide which tasks come first", "tasks|first", "priorit|impact|urgent|deadline|importance"],
  ["How would you find the cause of a slow website", "slow|website", "measure|monitor|profil|network|load|server|performance"],
  ["Why is clear documentation important", "documentation|important", "understand|know|maintain|communicat|clarity|support"],
];
const settings = ["for a small business","at a large company","on a new project","for a remote team","in a growing startup"];
const recent = [];
function sampleQuestion() {
  const remaining = scenarios.filter(item=>!recent.includes(item));
  const entry=remaining[Math.floor(Math.random()*remaining.length)];
  recent.push(entry);
  if (recent.length>scenarios.length-2) recent.shift();
  const [question,heard,expected]=entry;
  return {text:question+" "+settings[Math.floor(Math.random()*settings.length)]+"?", heard, expected};
}

async function firstText(response) {
  if (!response.headers?.get("content-type")?.includes("text/event-stream")) {
    const content=(await response.json()).choices?.[0]?.message?.content;
    return typeof content==="string" && !!content.trim();
  }
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending="";
  try {
    while (true) {
      const {done,value}=await reader.read();
      const lines=(pending+(value || "")).split("\n");
      pending=done ? "" : lines.pop();
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data=line.slice(5).trim();
        if (data==="[DONE]") return false;
        if (!data) continue;
        const content=JSON.parse(data).choices?.[0]?.delta?.content;
        if (typeof content==="string" && content.trim()) return true;
      }
      if (done) return false;
    }
  } finally {
    reader.cancel().catch(()=>{});
  }
}
async function testModel(key, model, fetchImpl = fetch, question=sampleQuestion().text) {
  if (!validModelId(model)) return {model, error:"Invalid model ID"};
  const start = performance.now();
  try {
    const response = await fetchImpl(BASE + "/chat/completions", {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(45000),
      headers:{Authorization:"Bearer " + key, "Content-Type":"application/json"},
      body:JSON.stringify({model, messages:[{role:"user",content:question+" Answer in one short sentence."}],
        ...(model==="nvidia/nemotron-3.5-lightning-30b-a3b" ? {chat_template_kwargs:{enable_thinking:false}} : {}),
        max_tokens:600, stream:true})
    });
    if (!response.ok) return {model, error:"HTTP " + response.status};
    if (!await firstText(response)) return {model, error:"No chat answer"};
    return {model, ms:Math.max(1,Math.round(performance.now()-start))};
  } catch {
    return {model, error:"Connection failed or timed out"};
  }
}
async function benchmark(key, fetchImpl = fetch, onProgress = ()=>{}) {
  const response = await fetchImpl(BASE + "/models", {
    redirect:"error", signal:AbortSignal.timeout(30000), headers:{Authorization:"Bearer " + key}
  });
  if (!response.ok) throw Error("NVIDIA catalog returned HTTP " + response.status + ".");
  const data = await response.json();
  if (!Array.isArray(data.data)) throw Error("NVIDIA returned an invalid model catalog.");
  const models = [...new Set(data.data.map(item=>item?.id).filter(validModelId))];
  const results = new Array(models.length);
  const question=sampleQuestion().text;
  let next = 0, completed = 0;
  onProgress(completed,models.length);
  async function worker() {
    while (next < models.length) {
      const i = next++;
      results[i] = await testModel(key, models[i], fetchImpl, question);
      onProgress(++completed,models.length);
    }
  }
  await Promise.all(Array.from({length:Math.min(2,models.length)},worker));
  const successful = results.filter(r=>!r.error).sort((a,b)=>a.ms-b.ms || a.model.localeCompare(b.model));
  return {question, successful, failed:results.filter(r=>r.error)};
}
module.exports = {DEFAULT, SMALL, validModelId, sampleQuestion, testModel, benchmark};
