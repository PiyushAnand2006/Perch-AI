const { app, desktopCapturer, screen } = require("electron");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const path = require("node:path");
const sample = require("./nvidia-models.cjs").sampleQuestion();
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = path.resolve(
  process.argv.includes("--preview")
    ? ".test-profile/preview"
    : ".test-profile/hardware",
);
fs.mkdirSync(profile, { recursive: true });
app.setPath("userData", profile);

async function checkCapture(win) {
  const wc = win.webContents;
  const display = screen.getDisplayMatching(win.getBounds());
  const method = process.argv.find((x) => x.startsWith("--obs="));
  let obs, lines;
  async function readObs(prefix) {
    for (;;) {
      const { value, done } = await lines.next();
      if (done) throw Error("OBS stopped before " + prefix);
      if (value.startsWith(prefix)) return value;
      if (
        /error|warn|adapter|failed|method:|display:|source size|duplicat|DXGI|D3D11|output [0-9]/.test(
          value,
        )
      )
        console.log(value.slice(0, 180));
    }
  }
  if (method) {
    obs = require("node:child_process").spawn(
      "python",
      ["-u", "obs_check.py", method.split("=")[1]],
      { windowsHide: true, stdio: ["pipe", "pipe", "inherit"] },
    );
    lines = require("node:readline")
      .createInterface({ input: obs.stdout })
      [Symbol.asyncIterator]();
    win.once("closed", () => obs.stdin.end());
    await readObs("OBS_READY");
  }
  const marker = async () => {
    await delay(900);
    if (obs) {
      obs.stdin.write("count\n");
      return Number((await readObs("OBS_COUNT")).split(" ")[1]);
    }
    const list = await desktopCapturer.getSources({
      types: ["screen"],
      thumbnailSize: { width: 640, height: 480 },
    });
    const shot =
      list.find((x) => x.display_id === String(display.id)) || list[0];
    assert.ok(shot && !shot.thumbnail.isEmpty());
    const bytes = shot.thumbnail.toBitmap();
    let hits = 0;
    for (let i = 0; i < bytes.length; i += 4)
      if (bytes[i] > 225 && bytes[i + 1] < 30 && bytes[i + 2] > 225) hits++;
    return hits;
  };
  await wc.executeJavaScript(
    'document.body.insertAdjacentHTML(\'beforeend\',\'<svg id="marker" width="360" height="360"><rect width="360" height="360" fill="magenta"/></svg>\')',
  );
  win.moveTop();
  const protectedCount = await marker();
  win.setContentProtection(false);
  let positive;
  try {
    positive = await marker();
  } finally {
    win.setContentProtection(true);
  }
  const repeat = await marker();
  await wc.executeJavaScript("document.getElementById('marker').remove()");
  console.log("Capture marker pixels", { positive, protectedCount, repeat });
  assert.ok(
    positive > 500 &&
      Math.min(protectedCount, repeat) >= 0 &&
      Math.max(protectedCount, repeat) < positive * 0.05,
    "Capture exclusion not verified",
  );
}

app.once("browser-window-created", (_, win) => {
  const wc = win.webContents;
  const run = (script) => wc.executeJavaScript(script);
  const wait = async (script, timeout = 10000) => {
    const until = Date.now() + timeout;
    while (Date.now() < until) {
      if (await run(script)) return;
      await delay(150);
    }
    throw Error("Timeout: " + script);
  };
  wc.once("did-finish-load", async () => {
    let cutoff;
    try {
      await wait("document.body.classList.contains('ready')");
      await run(
        "window.sample="+JSON.stringify(sample)+";go();$('start').click();$('title').value='Audio test';$('save').checked=false;$('auto').checked=true;modal.querySelector('form').requestSubmit();window.metrics={};window.perch.on(m=>{if(m.type==='error'||m.type==='offline')metrics.error=m.message||m.type;if(m.source){const k=m.source+'_'+m.type;metrics[k]=(metrics[k]||0)+1;if(m.type==='final'&&new RegExp(sample.heard,'i').test(m.text))metrics[m.source+'Match']=true}if(m.type==='token')metrics.tokens=(metrics.tokens||0)+1});true",
      );
      await delay(500);
      if (process.argv.includes("--preview")) {
        const { BrowserWindow } = require("electron");
        const area = screen.getPrimaryDisplay().workArea;
        const bounds = {
          x: area.x + 10,
          y: area.y + 10,
          width: 220,
          height: 160,
        };
        const background = new BrowserWindow({
          ...bounds,
          frame: false,
          alwaysOnTop: true,
          skipTaskbar: true,
          backgroundColor: "#00f744",
          focusable: false,
        });
        await background.loadURL(
          "data:text/html,<body style='background:%2300f744'>",
        );
        win.setMinimumSize(120, 100);
        win.setBounds(bounds);
        await run(
          'document.body.innerHTML=\'<svg width="100%" height="100%"><rect width="100%" height="100%" fill="magenta"/></svg>\';true',
        );
        win.setAlwaysOnTop(true, "floating");
        win.moveTop();
        console.log("Protected magenta over green, ready");
        await Promise.race([
          delay(12 * 60 * 1000),
          new Promise((resolve) => win.once("hide", resolve)),
        ]);
        background.destroy();
        return;
      }
      if (process.argv.includes("--privacy")) {
        await run("if(document.body.classList.contains('collapsed')) $('floatExpand').click(); true");
        await wait("!document.body.classList.contains('collapsed')");
        await wc.insertCSS("#marker{position:fixed;z-index:9999;left:32px;top:36px}");
        for (let i = 0; i < 30 && !win.isAlwaysOnTop(); i++) await delay(100);
        console.log(
          "Test window",
          win.getBounds(),
          win.isVisible(),
          await run("document.body.className"),
        );
        assert.ok(win.isAlwaysOnTop());
        await checkCapture(win);
        console.log("Capture check passed");
        return;
      }
      cutoff = setTimeout(() => win.destroy(), 23000);
      await run("$('mic').click()");
      await wait("metrics.mic_listening||metrics.error");
      console.log(await run("metrics"));
      if (process.argv.includes("--voice")) {
        await run(
          "document.querySelector('h1').textContent='Speak now • 12 seconds';notify('Speak now: '+sample.text);true",
        );
        console.log("Listening for 12 seconds");
        await delay(12000);
        await run("$('mic').click()");
        await wait("!audio.mic");
        console.log("Voice test", await run("metrics"));
        assert.ok(await run("metrics.micMatch"));
        return;
      }
      await run("$('system').click()");
      await wait("metrics.system_listening||metrics.error");
      console.log(await run("metrics"));
      await delay(500);
      await promisify(execFile)(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate=-1; $s.Speak($env:PERCH_SAMPLE_QUESTION); $s.Dispose()",
        ],
        { windowsHide: true, timeout: 9000, env:{...process.env,PERCH_SAMPLE_QUESTION:sample.text} },
      );
      console.log("Sample",sample.text);
      const end = Date.now();
      await wait("metrics.tokens || metrics.error", 10000);
      const live = await run(
        "!!metrics.tokens && !!audio.system && !!metrics.systemMatch",
      );
      console.log("Before stopping", await run("metrics"));
      await run("for(const source of Object.keys(audio))toggle(source)");
      await wait("Object.keys(audio).length===0");
      clearTimeout(cutoff);
      console.log("After stop", await run("metrics"));
      if (!(await run("metrics.systemMatch")))
        throw Error("System speech missing");
      await wait("current.answers.length>0", 45000);
      const result = await run(
        "({correct:new RegExp(sample.expected,'i').test(current.answers[0].text),recognizedQuestion:current.lines.some(l=>l.source==='system' && new RegExp(sample.heard,'i').test(l.text)),answers:current.answers.length, saved:localStorage.sessions!=null, ...metrics})",
      );
      console.log(
        "Result",
        result,
        "elapsed from end of question",
        Date.now() - end,
      );
      assert.ok(
        live &&
          result.correct &&
          result.answers === 1 &&
          !result.saved &&
          result.systemMatch &&
          result.mic_listening,
      );
      console.log("Hardware test passed");
    } catch (err) {
      console.error(err.message);
      app.exit(1);
    } finally {
      clearTimeout(cutoff);
      if (!win.isDestroyed()) win.destroy();
      app.quit();
    }
  });
});
require("./main.cjs");
