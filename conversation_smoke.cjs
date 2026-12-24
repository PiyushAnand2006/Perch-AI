// Exercise the actual renderer and preload with a temporary profile and simulated
// worker events. No real transcript, microphone or network requests are used.
const {app}=require("electron");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const dir=path.resolve(".test-profile","conversation");
fs.mkdirSync(dir,{recursive:true});
app.setPath("userData",dir);
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
app.once("browser-window-created",(_,win)=>{
  const wc=win.webContents;
  wc.once("did-finish-load",async()=>{
    const run=js=>wc.executeJavaScript(js);
    const send=(type, data={})=>wc.send("event",{type,source:"system",ticket:"test",...data});
    try {
      await run(`
        if(modal.open)modal.close();
        store("guided",true);
        prefs.auto=true; prefs.questions=true; prefs.voice=false; prefs.pauseMs=600;
        prefs.cloudAnswers=true; prefs.save=false; prefs.callKeys=false; prefs.detect=false;
        go("Settings");
        $("changeMode").click();
        $("setupEngine").value="mixed"; $("setupEngine").onchange();
        if ($("setupKeyArea").hidden || !$("setupLocalInfo").hidden || !$("pauseMs") || !$("testSpeech") || !$("fastAnswers").checked)
          throw Error("Missing operating mode controls");
        modal.close();
        go(); $('start').click(); $('title').value='Test'; modal.querySelector("form").requestSubmit();
        window.asked=[];
        request=(action,question,heard)=>{window.asked.push(heard)};
        audio.system='test'; true
      `);
      send("listening");
      send("final",{text:"Well, could you explain"});
      await sleep(150);
      send("speech",{sequence:1});
      send("transcribing",{sequence:1});
      send("speech",{sequence:2});
      send("partial",{text:"under load",sequence:2});
      send("final",{text:"how retries work",sequence:1});
      await sleep(900);
      assert.equal(await run("asked.length"),0);
      assert.equal(await run("partial.system"),"under load");
      send("final",{text:"under load",sequence:2});
      await sleep(900);
      assert.deepEqual(await run("asked"),["Well, could you explain how retries work under load"]);
      send("final",{text:"thanks"});
      send("final",{text:"that was helpful"});
      await sleep(850);
      assert.equal(await run("asked.length"),1);
      send("final",{text:"What about timeouts?"});
      send("stopped");
      await sleep(850);
      assert.equal(await run("asked.length"),1);
      assert.equal(await run("referenceContext(['irrelevant background '.repeat(500)+'Kubernetes migration reduced cold starts'], 'Explain the Kubernetes migration').includes('reduced cold starts')"),true);
      assert.equal(await run("referenceContext(['long '.repeat(3000)],'long').length<=3000"),true);
      assert.deepEqual(await run("[turnDelay('Why rotate keys?'),turnDelay('Describe how you would handle the'),turnDelay('Who approves?',1200)]"),[120,900,1200]);
      await run("current.lines=[]; prefs.pauseMs=120; prefs.vocabulary='post grass=Postgres'; audio.system='test'; true");
      send("listening");
      send("speech",{sequence:3});
      send("partial",{text:"how do you monitor post grass",sequence:3});
      for (let i=0;i<40 && !await run("!!partial.system");i++) await sleep(25);
      assert.equal(await run("partial.system"),"how do you monitor post grass");
      await run("$('draft').requestSubmit(); true");
      assert.equal(await run("asked.at(-1)"),"how do you monitor Postgres");
      send("final",{text:"how do you monitor post grass",sequence:3});
      await sleep(700);
      assert.equal(await run("asked.length"),2);
      send("final",{text:"When would you add an index?"});
      await sleep(450);
      assert.equal(await run("asked.length"),3);
      await run("current.format='Script + bullets'; current.lines=[]; current.answers=[];window.asked=[];request=(a,q,h)=>asked.push(answerPayload(current,a,q,h));true");
      send("final",{text:"List two ways to share project files"});
      await sleep(500);
      assert.equal(await run("asked.length"),1);
      await run("current.answers.push({id:'share',action:'answer',heard:asked[0].question,text:'Two options.\\n1. Shared folder: Use permissions.\\n2. Private link: Set an expiry.',lineCount:1});draw();true");
      send("final",{text:"and the second option"});
      await sleep(500);
      assert.equal(await run("asked[1].focus"),"Private link");
      assert.equal(await run("answerPayload(current,'answer','Can you expand on your first point?').focus"),"Shared folder");
      await run("addLine('mic','I actually used a private archive');window.testReply=answerPayload(current,'answer','Why did you pick that?');busy={action:'answer',kind:'design',format:'Script + bullets',id:'draw-test',text:''};true");
      assert.match(await run("testReply.memory"),/private archive/);
      wc.send("event",{type:"token",id:"draw-test",text:"Queue each request.\nFlow: Client -> Queue -> Worker"});
      await sleep(300);
      assert.equal(await run("document.querySelectorAll('#stream .flow-path li').length"),3);
      wc.send("event",{type:"done",id:"draw-test"});
      await sleep(300);
      assert.equal(await run("document.querySelectorAll('#answers .flow-path li').length"),3);
      console.log("Passed follow-ups, diagrams, split questions, preview, filtering, stop, reference, early submission, correction and deduplication checks");
      app.quit();
    } catch(e) { console.error(e); app.exit(1); }
  });
});
require("./main.cjs");
