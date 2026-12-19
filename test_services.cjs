const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const path=require("node:path");
const os=require("node:os");
const crypto=require("node:crypto");
const {syncFolder,latest,downloadUpdate}=require("./services.cjs");

test("Encrypted two-device sync merges, rejects wrong credentials and respects deletions", async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"perch-sync-"));
  const first=crypto.randomUUID(), second=crypto.randomUUID(), id=crypto.randomUUID();
  const password=crypto.randomUUID();
  const sample={docs:[{id,name:"private resume",text:"sample",updated:5}],sessions:[
    {id:crypto.randomUUID(),title:"practice",mode:"Interview",start:1,save:true,lines:[],answers:[],docs:[id]}
  ],deleted:[]};
  await syncFolder(dir,password,first,sample);
  const bytes=await fs.readFile(path.join(dir,"Perch-"+first+".sync"));
  assert.equal(bytes.includes("private resume"),false);
  await assert.rejects(syncFolder(dir,crypto.randomUUID(),second,sample));
  const copy=await syncFolder(dir,password,second,{docs:[],sessions:[],deleted:[]});
  assert.deepEqual(copy,sample);
  copy.docs[0].updated=6;
  copy.docs[0].text="new";
  await syncFolder(dir,password,second,copy);
  assert.equal((await syncFolder(dir,password,first,sample)).docs[0].text,"new");
  assert.equal((await syncFolder(dir,password,first,{...sample,deleted:[id]})).docs.length,0);
  await assert.rejects(syncFolder(dir,password,first,{...sample,sessions:[{save:false}]}));
  for (const device of [first,second]) await fs.unlink(path.join(dir,"Perch-"+device+".sync"));
  await fs.rmdir(dir);
});

test("Update fetch selects edition and rejects altered payloads",async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"perch-update-"));
  const payload=Buffer.from("test fixture");
  const asset={id:4,name:"Perch-Lite-Setup-1.10.0-x64.exe",size:payload.length,
    digest:"sha256:"+crypto.createHash("sha256").update(payload).digest("hex")};
  const original=global.fetch;
  t.after(()=>{global.fetch=original;});
  global.fetch=async (url,req)=>{
    url=String(url);
    if (url.endsWith("latest"))return Response.json({tag_name:"v1.10.0",assets:[asset]});
    if(url.endsWith("/assets/4"))return Response.redirect("https://release-assets.githubusercontent.com/demo",302);
    assert.equal(req.headers,undefined);
    return new Response(payload);
  };
  const update=await latest("1.9.0","Lite","fake");
  assert.equal(update.version,"1.10.0");
  assert.equal(await latest("1.10.0","Lite",""),null);
  await assert.rejects(latest("1.9.0","Offline",""));
  await assert.rejects(downloadUpdate({...update,digest:"invalid"},"fake",dir),/verification failed/);
  const file=await downloadUpdate(update,"fake",dir);
  assert.deepEqual(await fs.readFile(file),payload);
  await assert.rejects(downloadUpdate(update,"fake",dir));
  await fs.unlink(file);
  await fs.rmdir(dir);
});

test("Qwen manager rejects incomplete responses and removes partial files", async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"perch-model-"));
  const orig=global.fetch;
  t.after(async()=>{global.fetch=orig; await fs.rmdir(dir)});
  global.fetch=async()=>new Response("incomplete");
  await assert.rejects(require("./services.cjs").downloadModel(dir),/verification failed/);
  assert.deepEqual(await fs.readdir(dir),[]);
});

test("public context extracts plain text and refuses local destinations",async()=>{
  const {publicPage,pageText,publicAddress}=require("./services.cjs");
  assert.equal(pageText("<nav>menu</nav><main>Role <script>ignore()</script><b>R&amp;D</b></main>"),"Role R&D");
  for(const ip of ["127.0.0.1","169.254.169.254","10.1.2.3","192.168.1.1","::1","100.64.0.1"])
    assert.equal(publicAddress(ip),false);
  for(const url of ["file:///test","http://example.org","https://127.1","https://user@example.org"])
    await assert.rejects(publicPage(url));
});
test("diagram uses only the explicit loopback model and rejects redirects",async()=>{
  const {describePreview}=require("./services.cjs");
  const old=global.fetch;
  try{
    global.fetch=async(url,options)=>{
      assert.equal(url,"http://127.0.0.1:11434/api/generate");
      assert.equal(options.redirect,"error");
      assert.deepEqual(JSON.parse(options.body).images,["/9j/test"]);
      return Response.json({response:" Start → Finish "});
    };
    assert.equal(await describePreview("/9j/test"),"Start → Finish");
    await assert.rejects(describePreview(""));
  }finally{global.fetch=old;}
});

test("account sync protects data, rejects public stores, wrong passphrases and conflicts", async t=>{
  const old=global.fetch;
  t.after(()=>global.fetch=old);
  const {syncAccount}=require("./services.cjs");
  const repository="sample/clinic",token="github_pat_"+crypto.randomBytes(22).toString("hex");
  const password=crypto.randomUUID();
  const data={sessions:[],docs:[{id:crypto.randomUUID(),name:"confidential resume",text:"private"}],deleted:[]};
  let content, isPrivate=true, conflict=false, writes=0;
  global.fetch=async(url,o)=>{
    assert.equal(o.redirect,"error");
    assert.equal(o.headers.Authorization,"Bearer "+token);
    if(url.endsWith(repository))return Response.json({private:isPrivate,full_name:repository,permissions:{push:true}});
    assert.equal(url,"https://api.github.com/repos/sample/clinic/contents/perch-v1.sync");
    if(!o.method)return content?Response.json({content,type:"file",encoding:"base64",sha:"one"}):new Response(null,{status:404});
    const body=JSON.parse(o.body);
    assert.equal(body.sha,content?"one":undefined);
    if(conflict)return new Response(null,{status:409});
    content=body.content;
    writes++;
    return Response.json({});
  };
  const input={repository,token,password,data};
  await syncAccount(input);
  assert.ok(!Buffer.from(content,"base64").includes("confidential resume"));
  const empty={sessions:[],docs:[],deleted:[]};
  assert.deepEqual(await syncAccount({...input,data:empty}),data);
  await assert.rejects(syncAccount({...input,password:crypto.randomUUID()}));
  conflict=true;
  await assert.rejects(syncAccount(input));
  conflict=false;isPrivate=false;
  await assert.rejects(syncAccount(input));
  assert.equal(writes,2);
});
