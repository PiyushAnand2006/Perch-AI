const { performance } = require("node:perf_hooks");
const BASE = "https://integrate.api.nvidia.com/v1";
const DEFAULT = "google/gemma-3-12b-it";
const SMALL = "google/gemma-3-4b-it";
function validModelId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,199}$/.test(id);
}
async function testModel(key, model, fetchImpl = fetch) {
  if (!validModelId(model)) return {model, error:"Invalid model ID"};
  const start = performance.now();
  try {
    const response = await fetchImpl(BASE + "/chat/completions", {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(45000),
      headers:{Authorization:"Bearer " + key, "Content-Type":"application/json"},
      body:JSON.stringify({model, messages:[{role:"user",content:"Reply with the single word OK."}],
        max_tokens:1024, stream:false})
    });
    if (!response.ok) return {model, error:"HTTP " + response.status};
    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) return {model, error:"No chat answer"};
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
  let next = 0, completed = 0;
  onProgress(completed,models.length);
  async function worker() {
    while (next < models.length) {
      const i = next++;
      results[i] = await testModel(key, models[i], fetchImpl);
      onProgress(++completed,models.length);
    }
  }
  await Promise.all(Array.from({length:Math.min(2,models.length)},worker));
  const successful = results.filter(r=>!r.error).sort((a,b)=>a.ms-b.ms || a.model.localeCompare(b.model));
  return {successful, failed:results.filter(r=>r.error)};
}
module.exports = {DEFAULT, SMALL, validModelId, testModel, benchmark};
