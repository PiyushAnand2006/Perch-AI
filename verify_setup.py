"""Check the installer in a separate directory without touching the user's installation."""
from pathlib import Path
import hashlib, json, os, subprocess, sys

base = Path(__file__).resolve().parent
release = base / "release" / json.loads((base/"package.json").read_text())["version"]
edition = sys.argv[1]
assert edition in ("Offline", "Lite", "Web")
installer = next(release.glob(f"Perch-{edition}-Setup-*-x64.exe"))
folder = release / ("Test " + ("Lite" if edition=="Web" else edition))
assert not folder.exists(), "Test directory is already in use"
with installer.open("rb") as f:
    assert hashlib.file_digest(f,"sha256").hexdigest() == installer.with_suffix(".exe.sha256").read_text().split()[0]
subprocess.run([installer, "/S", "/VERIFYONLY", "/D="+str(folder)], check=True, timeout=1200 if edition == "Web" else 300)
root = folder / "resources/app"
runtime = root / ".runtime"
assert (folder / "Perch.exe").is_file() and (folder / "Uninstall.exe").is_file()
assert (root / "ui/bird.html").is_file()
for item in ["main.cjs","nvidia-models.cjs","auto-updates.cjs","model_setup.py","setup.py","services.cjs","preload.cjs","bird.cjs","engine.py","app_audio.py","package.json","ocr.ps1",*[p.relative_to(base) for p in (base/"ui").glob("*") if p.is_file()]]:
    assert (root/item).read_bytes() == (base/item).read_bytes(), item
assert (runtime / "assistant.gguf").exists() == (edition == "Offline")
assert not any(p.name in {"parakeet.key","paraheet-reference","obs",".test-profile","evidence"} for p in folder.rglob("*"))
print("Installed",edition,flush=True)
env = dict(os.environ, PATH=os.environ["SystemRoot"]+r"\System32")
engine = runtime / "python/python.exe"
if edition == "Web":
    assert (folder/"Web.installed").exists()
    assert not list(runtime.glob("vosk-model-*")), "Unexpected bundled model"
    print("Verified model-free Web installation",flush=True)
else:
    subprocess.run([engine,"-B","-c","import sys; sys.path.insert(0,'.'); import engine as e; e.vosk.SetLogLevel(-1); e.vosk.SpkModel(str(e.ROOT / 'vosk-model-spk-0.4')); [e.vosk.KaldiRecognizer(e.speech_model(lang),16000) for lang in ('hi','es','de','fr')]"],cwd=root,env=env,check=True,timeout=120)
    print("Additional speech models loaded",flush=True)
query = {"type":"generate","id":"test","action":"answer","title":"Geography","context":"","transcript":"What is the capital of France?","question":"Reply in one word."}
commands = [{"type":"devices"}]
if edition=="Offline":
    commands.append(query)
proc = subprocess.Popen([engine,"-B","-u","engine.py"],cwd=root,env=env,text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
try:
    for msg in commands:
        proc.stdin.write(json.dumps(msg)+"\n")
    proc.stdin.flush()
    results = []
    for line in proc.stdout:
        event=json.loads(line)
        assert event["type"]!="error",event
        results.append(event)
        if event["type"]==("done" if edition=="Offline" else "devices"):
            break
    assert {"ready","devices"} <= {r["type"] for r in results}
    if edition=="Offline":
        text="".join(r["text"] for r in results if r["type"]=="token")
        print(text[:110])
        assert "paris" in text.lower()
    print("Embedded speech and engine checks passed")
finally:
    proc.stdin.close()
    proc.wait(timeout=20)
