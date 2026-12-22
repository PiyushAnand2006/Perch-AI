const fs = require("node:fs");
const path = require("node:path");
const {spawn} = require("node:child_process");

// Checks and downloads run independently of the settings page.
class AutoUpdates {
  constructor({current,edition,folder,getToken,latest,downloadUpdate,notify,interval=3600000}) {
    Object.assign(this,{current,edition,folder,getToken,latest,downloadUpdate,notify,interval});
    this.enabled=false;
    this.pending=null;
    this.running=false;
  }
  configure(enabled) {
    this.enabled=!!enabled;
    clearInterval(this.timer);
    if (this.enabled) {
      this.check();
      this.timer=setInterval(()=>this.check(),this.interval);
      this.timer.unref?.();
    }
  }
  async check() {
    if (!this.enabled || this.running || this.pending) return;
    this.running=true;
    try {
      const token=await this.getToken();
      const asset=await this.latest(this.current,this.edition,token);
      if (!asset || !this.enabled) return;
      this.notify({state:"downloading",version:asset.version});
      fs.mkdirSync(this.folder,{recursive:true});
      const dir=fs.mkdtempSync(path.join(this.folder,"update-"));
      const file=await this.downloadUpdate(asset,token,dir);
      this.pending={file,version:asset.version};
      this.notify({state:"ready",version:asset.version});
    } catch {
      this.notify({state:"error"});
    } finally { this.running=false; }
  }
  stop() { this.enabled=false; clearInterval(this.timer); }
}

// The installer starts after Perch exits so Windows can replace the running app.
function launchAfterExit(file, executable, restart) {
  const script=[
    "while (Get-Process -Id ([int]$env:PERCH_PARENT) -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 200 }",
    "$p = Start-Process -FilePath $env:PERCH_UPDATE_FILE -ArgumentList '/S' -Wait -PassThru",
    "if ($p.ExitCode -eq 0) {",
    "  if ($env:PERCH_RESTART -eq '1') { Start-Process -FilePath $env:PERCH_EXECUTABLE }",
    "  Remove-Item -LiteralPath $env:PERCH_UPDATE_FILE -ErrorAction SilentlyContinue",
    "  [System.IO.Directory]::Delete([System.IO.Path]::GetDirectoryName($env:PERCH_UPDATE_FILE), $false)",
    "}"
  ].join("\n");
  const child=spawn("powershell.exe",["-NoProfile","-NonInteractive","-EncodedCommand",
    Buffer.from(script,"utf16le").toString("base64")],{
    detached:true,windowsHide:true,stdio:"ignore",
    env:{...process.env,PERCH_PARENT:String(process.pid),PERCH_UPDATE_FILE:file,
      PERCH_EXECUTABLE:executable,PERCH_RESTART:restart?"1":"0"}
  });
  child.on("error",()=>{});
  child.unref();
}
module.exports={AutoUpdates,launchAfterExit};
