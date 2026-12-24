const {test}=require("node:test");
const assert=require("node:assert/strict");
const {benchmark, testModel, validModelId, sampleQuestion}=require("./nvidia-models.cjs");
test("catalog benchmark tests unique models and ranks successful chat replies",async()=>{
  let active=0, peak=0;
  const calls=[], prompts=new Set();
  const mock=async(url,options)=>{
    if(url.endsWith("/models")) return Response.json({data:[{id:"slow"},{id:"fast"},{id:"embed"},{id:"fast"},{id:"bad id"}]});
    const body=JSON.parse(options.body);
    calls.push(body.model);
    prompts.add(body.messages[0].content);
    assert.equal(body.stream,true);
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
  assert.deepEqual([...prompts],[result.question+" Answer in one short sentence."]);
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

test("sample questions rotate topics between tests",()=>{
  const seen=new Set();
  for (let i=0;i<8;i++) seen.add(sampleQuestion().heard);
  assert.equal(seen.size,8);
});
test("benchmark stops after visible text, ignoring reasoning and empty deltas",async()=>{
  let cancelled=false;
  const model="nvidia/nemotron-3.5-lightning-30b-a3b";
  const result=await testModel("test",model,async(_,options)=>{
    assert.equal(JSON.parse(options.body).chat_template_kwargs.enable_thinking,false);
    const stream=new ReadableStream({
      start(c) {
        for (const part of ['data: {"choices":[{"delta":{"reasoning_content":"hidden"}}]}\r\n',
          'data: {"choices":[{"delta":{"content":" "}}]}\n',
          'da','ta: {"choices":[{"delta":{"con','tent":"Hello"}}]}\n\n']) c.enqueue(new TextEncoder().encode(part));
      },
      cancel(){cancelled=true}
    });
    return new Response(stream,{headers:{"content-type":"text/event-stream"}});
  });
  assert.ok(result.ms>0);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(cancelled,true);
  const empty=await testModel("test","other",async()=>new Response(
    'data: {"choices":[{"delta":{"reasoning_content":"hidden"}}]}\n\ndata: [DONE]\n',
    {headers:{"content-type":"text/event-stream"}}));
  assert.equal(empty.error,"No chat answer");
});
