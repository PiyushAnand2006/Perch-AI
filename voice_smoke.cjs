const {app}=require("electron");
const path=require("node:path");
app.setPath("userData",path.resolve(".test-profile/voice"));
app.once("browser-window-created",(_,win)=>{
  const wc=win.webContents;
  const run=js=>wc.executeJavaScript(js,true);
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  async function wait(expr,ms=30000){
    const start=Date.now();
    while(Date.now()-start<ms){
      if(await run(expr))return;
      await sleep(75);
    }
    throw Error("Timeout: "+expr+" "+await run("document.body.innerText.slice(-450)"));
  }
  wc.once("did-finish-load",async()=>{
    try{
      await wait("document.body.classList.contains('ready')",90000);
      await run("if(modal.open)modal.close();go('Settings');true");
      await wait("devices.some(d=>String(d.index).startsWith('app:')) && !!$('speakers') && !!$('accountSync')");
      const selected=await run("const choice=devices.find(d=>String(d.index).startsWith('app:'));$('system').value=choice.index;$('speakers').checked=true;$('refreshDevices').click();choice.index");
      await sleep(800);
      if(await run("$('system').value")!==selected)throw Error("App selection lost on refresh");
      await run("$('body').querySelector('form').requestSubmit();true");
      await wait("prefs.speakers && String(prefs.system).startsWith('app:')");
      await run("go('Settings');true");
      await wait("$('speakers').checked && $('system').value===prefs.system");
      console.log("App picker, refresh, speaker preference and account panel passed");
      await run("if(modal.open)modal.close();prefs.cloud=prefs.cloudAnswers=prefs.voice=prefs.auto=false;prefs.mic='';prefs.speechLanguage='en';go();$('practice').click();$('save').checked=false;$('title').value='Developer';modal.querySelector('form').requestSubmit();true");
      await wait("current?.lines.some(l=>l.source==='mock')",120000);
      await run("$('handsFree').click();true");
      await wait("audio.mic && $('mic').classList.contains('active')");
      if(process.argv.includes("--loopback")){
        // Test the actual voice output and the live recognizer without relying on acoustic echo.
        await run("speechSynthesis.cancel();window.loopReady=false;window.loopWords=false;window.loopPeak=0;window.perch.on(m=>{if(m.ticket!=='synthetic-loop')return;if(m.type==='listening')loopReady=true;if(m.type==='level')loopPeak=Math.max(m.value,loopPeak);if((m.type==='partial'||m.type==='final') && /project|system|engineer|experience/i.test(m.text))loopWords=true;});send({type:'listen',ticket:'synthetic-loop',device:'',source:'system',cloud:false,language:'en'});true");
        await wait("loopReady",15000);
        await run("busy={id:'loopback',action:'mock',text:''};true");
        wc.send("event",{type:"token",id:"loopback",text:"What project experience do you have as a software engineer? Describe your project experience with system design and explain your decisions."});
        await sleep(3500);
        console.log("Output signal and detection", await run("({loopPeak,loopWords,speaking:speechSynthesis.speaking,voices:speechSynthesis.getVoices().length})"));
        await wait("loopWords",12000);
        await run("send({type:'stop',source:'system'});$('handsFree').click();true");
        await wait("!audio.mic");
        console.log("Loopback recognized interviewer audio during live mic capture.");
        app.exit(0);
        return;
      }
      if(process.argv.includes("--acoustic")){
        // Exercise physical playback-to-mic recognition with a synthetic interviewer.
        // A live user should wear headphones to keep this path silent.
        await run("speechSynthesis.cancel();window.heardOverlap=false;window.perch.on(m=>{if(m.source==='mic' && m.type==='partial' && m.text && /project|engineer|system|experience|teacher/i.test(m.text))window.heardOverlap=true});busy={id:'acoustic',action:'mock',text:''};true");
        wc.send("event",{type:"token",id:"acoustic",text:"What project experience do you have as a software engineer? Describe your project experience with system design. Tell me about the systems you have built and the people you worked with."});
        await wait("speechSynthesis.speaking && !!audio.mic",8000);
        await wait("window.heardOverlap && !busy && !speechSynthesis.speaking",18000);
        await run("$('handsFree').click();true");
        await wait("!audio.mic");
        console.log("Physical mic recognized synthesized speech and interrupted concurrent playback");
        app.exit(0);
        return;
      }
      await run("speechSynthesis.cancel();busy={action:'mock',id:'test-turn',text:''};true");
      const send=(type,text,id)=>wc.send("event",{type,text,id});
      send("token","Please describe a difficult decision you made during a design review, and how you handled it. ","test-turn");
      await wait("speechSynthesis.speaking && busy?.spoken>0",10000);
      const ticket=await run("audio.mic");
      wc.send("event",{type:"partial",ticket,source:"mic",text:"I would"});
      send("token","STALE_TOKEN","test-turn");
      send("done","","test-turn");
      await wait("!busy && !speechSynthesis.speaking && !speechSynthesis.pending && audio.mic && partial.mic && !transcript().includes('STALE_TOKEN')",5000);
      console.log("Live microphone + speech playback and interruption passed (injected partial and stale token).");
      wc.send("event",{type:"final",ticket,source:"mic",text:"I would compare the options with a small prototype."});
      await wait("current.lines.filter(l=>l.source==='mock').length===3",120000);
      if(await run("audio.mic")!==ticket)throw Error("Microphone restarted");
      await run("$('handsFree').click();true");
      await wait("!audio.mic && !speechSynthesis.speaking");
      console.log("Continuous microphone, local follow-up and shutdown passed.");
      await run("addLine('system','Sample one',true,1);addLine('system','Sample two',true,1);$('lines').lastElementChild.click();$('renameGroup').checked=true;$('lineName').value='Alex';modal.querySelector('form').requestSubmit();true");
      await wait("transcript().includes('Alex: Sample one') && transcript().includes('Alex: Sample two')");
      console.log("Speaker alias propagation passed");
      app.exit(0);
    }catch(e){console.error(e);app.exit(1);}
  });
});
require("./main.cjs");
