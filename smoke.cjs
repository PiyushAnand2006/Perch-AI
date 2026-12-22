const { app } = require("electron");
const path = require("node:path"),
  fs = require("node:fs");
app.setPath("userData", path.resolve(".test-profile"));
app.once("browser-window-created", (_, win) => {
  const wc = win.webContents;
  wc.once("did-finish-load", async () => {
    try {
      const run = (js) => wc.executeJavaScript(js);
      const wait = async (expr) => {
        for (let i = 0; i < 240; i++) {
          if (await run(expr)) return;
          await new Promise((r) => setTimeout(r, 250));
        }
        throw Error(
          "Timed out: " +
            expr +
            " " +
            (await run("document.body.innerText.slice(-500)")),
        );
      };
      await wait("document.body.classList.contains('ready')");
      const screenshot = async (name) => {
        await run(
          "new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))",
        );
        for (let i = 0; i < 5; i++) {
          try {
            const image = await wc.capturePage();
            if (!image.isEmpty()) {
              fs.writeFileSync(".test-profile/" + name + ".png", image.toPNG());
              return;
            }
          } catch (e) {
            if (!e.message.includes("UnknownVizError")) throw e;
          }
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        console.warn("Screenshot unavailable", name);
      };
      await screenshot("home");
      await run("prefs.cloud=false; prefs.cloudAnswers=false; prefs.callKeys=false; prefs.speechLanguage='en'");
      await run(
        "localStorage.clear(); historyRows=[];docs=[];prefs.voice=false;go('Library');$('paste').click();$('name').value='Sample';$('text').value='I build tools for analysts.';modal.querySelector('form').requestSubmit();go();$('start').click();$('webDraft').value='Sample job';$('useContext').click();if($('context').value!=='Sample job')throw Error('Web context');$('context').value='';$('title').value='Data scientist';$('doc0').checked=true;$('auto').checked=true;modal.querySelector('form').requestSubmit();$('line').value='What is a primary key?';$('lineForm').requestSubmit()",
      );
      if (process.argv.includes("--layout")) {
        await run(
          "clearTimeout(autoTimer);current.answers.push({action:'answer',text:'A primary key uniquely identifies each row in a table.'});draw()",
        );
      }
      await wait("current.answers.length===1");
      console.log(await run("current.answers[0].text.slice(0,130)"));
      await screenshot("call");
      if (process.argv.includes("--layout")) {
        await wait("document.body.classList.contains('collapsed')");
        await run("$('floatChat').click()");
      }
      await wait("document.body.classList.contains('compact')");
      await wait(
        "!$('lines').offsetWidth && $('answers').offsetWidth>300 && view.scrollWidth<=view.clientWidth",
      );
      console.log("Coach bounds", win.getBounds());
      if (Math.abs(win.getBounds().width - 748) > 2)
        throw Error("Coach size incorrect");
      await screenshot("coach");
      await run("$('lines').firstElementChild.click();$('lineName').value='Alex';modal.querySelector('form').requestSubmit();if(!transcript().startsWith('Alex:'))throw Error('Speaker name');true");
      if (process.argv.includes("--layout")) {
        wc.send("event",{type:"ocr",id:await run("current.id"),text:"Review sample",preview:""});
        await wait("modal.open && $('diagram').disabled && $('screenText').value==='Review sample'");
        await run("$('screenText').value='Edited text'; modal.querySelector('form').requestSubmit();true");
        await wait("!modal.open && $('question').value==='Edited text'");
        await run("$('question').value=''; $('question').focus()");
      }
      if (await run("getComputedStyle(document.documentElement).backgroundColor !== 'rgba(0, 0, 0, 0)'"))
        throw Error("Opaque background behind the coach");
      if (process.argv.includes("--layout"))
        await wait("document.activeElement === $('question')");
      const findBird = () => require("electron").BrowserWindow.getAllWindows().find(
        w => w.webContents.getURL().endsWith("/bird.html")
      );
      // The hidden launcher's renderer can finish after the main window.
      for(let i=0; i<100 && !findBird(); i++) await new Promise(r=>setTimeout(r,100));
      const bird=findBird();
      if(!bird) throw Error("Launcher did not load");
      if(bird.isVisible()) throw Error("Launcher visible before docking");
      await run("$('floatDock').click()");
      await new Promise(resolve => setTimeout(resolve, 350));
      if (!bird.isVisible() || !bird.isContentProtected() || !bird.isAlwaysOnTop())
        throw Error("Floating launcher missing or unprotected");
      if (process.platform === "win32") {
        for (const target of [win, bird]) {
          const hwnd = target.getNativeWindowHandle().readUInt32LE(0);
          const flags = Number(require("node:child_process").execFileSync("python",
            ["-c", "import ctypes,sys; print(ctypes.windll.user32.GetWindowLongW(int(sys.argv[1]), -20))", String(hwnd)],
            { windowsHide: true, encoding: "utf8" }));
          // WS_EX_TOOLWINDOW excludes the window from Alt+Tab. WS_EX_APPWINDOW forces taskbar display.
          if (!(flags & 0x80) || (flags & 0x40000)) throw Error("Unexpected Windows style " + flags.toString(16));
        }
        console.log("Both windows have the Windows tool window style");
      }
      await bird.webContents.executeJavaScript("document.querySelector('button').click()");
      await new Promise(resolve => setTimeout(resolve, 350));
      if (bird.isVisible() || !win.isVisible() || !await run("current.answers.length===1"))
        throw Error("Launcher failed to restore the call");
      console.log("Floating launcher and session restore passed");
      if (process.argv.includes("--meet") && process.argv.includes("--layout")) {
        const { BrowserWindow, screen } = require("electron");
        const desktop = process.argv.includes("--desktop");
        const control = new BrowserWindow({
          ...(desktop ? screen.getPrimaryDisplay().bounds : win.getBounds()),
          frame: false, focusable: desktop, title: "Perch screenshot check",
          alwaysOnTop: !desktop, skipTaskbar: !desktop, backgroundColor: "#00f744",
        });
        await control.loadURL("data:text/html," + encodeURIComponent(desktop ?
          '<title>Perch screenshot check</title><body style="margin:0;background:#183248;color:white;font:24px Segoe UI;text-align:center"><div style="margin:10px auto 0;width:748px;height:530px;display:grid;place-items:center;background:#00f744;color:#062e21;font:bold 46px Segoe UI">SCREENSHOT CONTROL</div><p>Perch · Windows capture test</p>' :
          '<body style="display:grid;place-items:center;background:#00f744;font:bold 64px Arial"><div id="clock"></div><script>setInterval(()=>document.getElementById("clock").textContent="LIVE "+Math.floor(Date.now()/1000)%1000,250)</script>'
        ));
        win.moveTop();
        const end = Date.now() + 12 * 60000;
        while (Date.now() < end && !fs.existsSync(".test-profile/stop-" + process.pid)) {
          const state = { visible: win.isVisible(), top: win.isAlwaysOnTop(), protected: win.isContentProtected() };
          if (!state.visible || !state.top || !state.protected) {
            control.hide();
            throw Error("Overlay state changed " + JSON.stringify(state));
          }
          console.log("Protected coach over LIVE control", process.pid, Date.now());
          await new Promise(resolve => setTimeout(resolve, 3000));
        }
        app.quit();
        return;
      }
      await run("$('floatExpand').click()");
      await wait("document.body.classList.contains('collapsed')");
      console.log("Bar bounds", win.getBounds());
      if (win.getBounds().height > 94) throw Error("Bar height incorrect");
      await screenshot("bars");
      if (!await run("$('liveText').textContent.includes('primary key') && $('floatTime').getBoundingClientRect().right<=innerWidth && $('floatExpand').getBoundingClientRect().bottom<=innerHeight"))
        throw Error("Floating controls clipped or missing transcript");
      await run("$('floatFull').click()");
      await wait("!document.body.classList.contains('compact')");
      await run("$('pass').click()");
      await wait("document.body.classList.contains('passthrough')");
      if (win.isFocusable()) throw Error("Click-through still focusable");
      app.emit("second-instance");
      await wait("!document.body.classList.contains('passthrough')");
      if (!win.isFocusable()) throw Error("Focus recovery failed");
      console.log(
        "Compact overlay, collapse and click-through recovery passed",
      );
      if (process.argv.includes("--layout")) {
        await run(`
          persist(); const originalId=current.id;clearInterval(timer);go()
          if(!currentlyActive())throw Error("Missing active session")
          function currentlyActive(){return $('rows').textContent.includes('Active calls')}
          document.querySelector('[data-details]').click()
          $('company').value='Acme'
          $('noDocs').click()
          if($('doc0').checked)throw Error('Clear references failed')
          $('allDocs').click()
          if(!$('doc0').checked)throw Error('Select all failed')
          $('resume').selectedIndex=1
          $('language').value='Spanish'
          $('tone').value='Formal'
          $('format').value='Paragraph'
          $('format').onchange()
          $('fillers').checked=true
          $('star').checked=true
          $('instructions').value='Keep it brief'
          modal.querySelector('form').requestSubmit()
          $('search').value='acme';list()
          document.querySelector('[data-session]').click()
          if(current.id!==originalId||current.lines.length!==1||current.answers.length!==1||current.company!=='Acme')throw Error('Edit failed')
          $('exit').click();$('exit').click()
          if(!$('rows').textContent.includes('Past calls'))throw Error('Missing past call')
          $('sort').value='new';list()
          document.querySelector('[data-details]').click()
          if(!modal.innerText.includes('Acme'))throw Error('Missing company')
          modal.querySelector('form').requestSubmit()
          if(!current.ended)throw Error('Review failed')
          if(current.resume!==docs[0].id || current.language!=='Spanish' || !current.star || !current.fillers || current.instructions!=='Keep it brief')throw Error('Setup fields lost')
          current.answers.push({action:'notes',text:'**Notes** <img src=x>'});draw()
          if(!$('answers').querySelector('strong')||$('answers').querySelector('img'))throw Error('Unsafe notes')
          $('previousAnswer').click()
          if($('answers').textContent.includes('Notes')||!$('answers').textContent.includes('primary key'))throw Error('Back failed')
          $('nextAnswer').click()
          if(!$('answers').textContent.includes('Notes'))throw Error('Forward failed')
          $('reviewFeedback').click()
          $('comment').value='Helpful';$('flag0').checked=true;modal.querySelector('form').requestSubmit()
          if(!localStorage.sessions.startsWith("vault1:") || localStorage.sessions.includes("Helpful") || !localStorage.documents.startsWith("vault1:"))throw Error("Encryption missing")
          if(!likelyQuestion("how does this work") || likelyQuestion("this is working")) throw Error("Question detection")
          if(polish("what is post grass",{vocabulary:"post grass=Postgres",punctuate:true})!=="What is Postgres?") throw Error("Vocabulary")
          if(!stats(current).includes("words")) throw Error("Report")
          const saved=read('sessions',[])[0]
          if(saved.feedback.comment!=='Helpful'||!saved.answers[0].flagged)throw Error('Feedback missing')
          $('clearAnswers').click();modal.querySelector('form').requestSubmit()
          if(current.answers.length||current.lines.length!==1)throw Error('Answer clear affected transcript')
          true
        `);
        console.log(
          "Call editing, search, review, answer preferences, history, notes, clear and feedback passed",
        );
        return app.quit();
      }
      await run("$('exit').click();$('notes').click()");
      await wait("current.answers.length===2");
      await run(
        "$('question').value='What topic was discussed?';$('draft').requestSubmit()",
      );
      await wait(
        "current.answers.length===3 && current.answers[2].action==='ask'",
      );
      await run(
        "$('exit').click(); document.querySelector('[data-session]').click();if(!current.ended||current.answers[1].action!=='notes')throw Error('history');$('exit').click();$('practice').click();$('title').value='Web developer';modal.querySelector('form').requestSubmit()",
      );
      await wait("current.lines.some(l=>l.source==='mock')");
      console.log(await run("current.lines[0].text"));
      await run("speechSynthesis.cancel(); $('handsFree').checked=true; audio.mic='sample'; addLine('mic','I built an internal dashboard and reduced reporting time by a day.');true");
      await wait("current.lines.filter(l=>l.source==='mock').length===2");
      await run("delete audio.mic; $('handsFree').checked=false; speechSynthesis.cancel()");
      console.log("Hands-free next question passed with simulated microphone text");
      await run(
        "$('exit').click();$('exit').click();$('start').click();$('save').checked=false;$('title').value='Temporary';modal.querySelector('form').requestSubmit();$('exit').click();if(read('sessions',[]).length!==2)throw Error('temporary session stored');$('exit').click();modal.querySelector('form').requestSubmit();go('Settings');if(!$('mic'))throw Error('device fields')",
      );
      await run(`
        $("theme").value="dark"; $("questions").checked=true; $("punctuate").checked=true;
        $("clean").checked=true; $("program").value="Python"; $("panel").value="900";
        $("fallback").checked=true; $("speechLanguage").value="auto";
        $("body").querySelector("form").requestSubmit()
      `)
      await wait("prefs.clean && prefs.questions && prefs.punctuate && prefs.fallback && prefs.speechLanguage==='auto' && document.body.classList.contains('night')")
      await run(`
        $("audioTest").click()
        if(!modal.open || !$("test-mic") || !$("test-system"))throw Error("Missing audio test")
        $("dismiss").click()
        $("theme").value="light";$("panel").value="748";$("clean").checked=false;
        $("questions").checked=false;$("program").value="";$("fallback").checked=false;
        $("punctuate").checked=false
      `)
      const fake =
        "nvapi-" + require("node:crypto").randomBytes(16).toString("hex");
      await run(
        `$('speechKey').value='${fake}';$('provider').value='local';$('speechLanguage').value='hi';$('answerProvider').value='small';$('body').querySelector('form').requestSubmit()`,
      );
      await wait("!prefs.cloud && prefs.cloudAnswers && prefs.smallModel && prefs.speechLanguage==='hi' && !$('speechKey').value");
      await wait("$('version').textContent.includes('Perch') && !!$('syncNow')");
      const file = path.join(app.getPath("userData"), "parakeet.key");
      if (
        fs.readFileSync(file).includes(fake) ||
        (await run(`JSON.stringify(localStorage).includes('${fake}')`))
      )
        throw Error("Plaintext key persisted");
      if (!(await run("window.perch.key('status')")).saved)
        throw Error("Key decryption failed");
      await run("$('forgetKey').click()");
      await wait("!prefs.cloud && !prefs.cloudAnswers");
      if (fs.existsSync(file)) throw Error("Key removal failed");
      await run("$('dock').click();true");
      await new Promise((r) => setTimeout(r, 350));
      if (win.isDestroyed() || win.isVisible())
        throw Error("Minimize to launcher failed");
      app.emit("second-instance");
      if (!win.isVisible()) throw Error("Window restore failed");
      console.log("Desktop, launcher and encrypted key tests passed");
      app.once("will-quit",()=>console.log("Close quit Perch."));
      win.close();
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  });
});
require("./main.cjs");
