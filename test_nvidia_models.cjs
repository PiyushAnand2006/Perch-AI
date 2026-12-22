const {test}=require("node:test");
const assert=require("node:assert/strict");
const {benchmark, testModel, validModelId}=require("./nvidia-models.cjs");
test("catalog benchmark tests unique models and ranks successful chat replies",async()=>{
  let active=0, peak=0;
  const calls=[];
  const mock=async(url,options)=>{
    if(url.endsWith("/models")) return Response.json({data:[{id:"slow"},{id:"fast"},{id:"embed"},{id:"fast"},{id:"bad id"}]});
    const body=JSON.parse(options.body);
    calls.push(body.model);
    assert.equal(body.messages[0].content,"Reply with the single word OK.");
    active++; peak=Math.max(peak,active);
    await new Promise(resolve=>setTimeout(resolve,body.model==="slow"?35:2));
    active--;
    return body.model==="embed" ? new Response("",{status:404}) :
      Response.json({choices:[{message:{content:"OK"}}]});
  };
  const progress=[];
  const result=await benchmark("test-key",mock,(done,total)=>progress.push([done,total]));
  assert.deepEqual(progress,[[0,3],[1,3],[2,3],[3,3]]);
  assert.deepEqual(calls.sort(),["embed","fast","slow"]);
  assert.equal(peak,2);
  assert.deepEqual(result.successful.map(x=>x.model),["fast","slow"]);
  assert.deepEqual(result.failed,[{model:"embed",error:"HTTP 404"}]);
  assert.ok(result.successful.every(x=>x.ms>0));
});
test("empty and failed responses are excluded",async()=>{
  assert.equal(validModelId("../invalid?"),false);
  assert.equal((await testModel("key","model",async()=>Response.json({choices:[{message:{content:""}}]}))).error,"No chat answer");
  assert.equal((await testModel("key","model",async()=>{throw Error("offline")})).error,"Connection failed or timed out");
  await assert.rejects(benchmark("key",async()=>new Response("",{status:401})),/HTTP 401/);
});
