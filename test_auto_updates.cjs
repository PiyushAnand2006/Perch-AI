const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const os=require("node:os");
const path=require("node:path");
const {AutoUpdates}=require("./auto-updates.cjs");
test("checks, stages once and reports readiness",async t=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),"perch-auto-test-"));
  t.after(()=>fs.rm(folder,{recursive:true,force:true}));
  const states=[]; let downloads=0;
  const updates=new AutoUpdates({current:"1.0.0",edition:"Web",folder,getToken:async()=>"token",
    latest:async(v,e,k)=>{assert.deepEqual([v,e,k],["1.0.0","Web","token"]);return {version:"1.1.0"}},
    downloadUpdate:async(a,k,dir)=>{downloads++;return path.join(dir,"installer.exe")},
    notify:s=>states.push(s.state)});
  await updates.check();
  assert.equal(downloads,0);
  updates.enabled=true;
  await Promise.all([updates.check(),updates.check()]);
  assert.deepEqual(states,["downloading","ready"]);
  assert.equal(updates.pending.version,"1.1.0");
  await updates.check();
  assert.equal(downloads,1);
  updates.stop();
});
test("failed checks and disabled downloads do not stage an installer",async()=>{
  const states=[];
  const updates=new AutoUpdates({getToken:async()=>"",latest:async()=>{throw Error("offline")},
    notify:s=>states.push(s.state)});
  updates.enabled=true;
  await updates.check();
  assert.deepEqual(states,["error"]);
  assert.equal(updates.pending,null);
  updates.latest=async()=>{updates.enabled=false;return {version:"2.0.0"}};
  await updates.check();
  assert.equal(updates.pending,null);
});
