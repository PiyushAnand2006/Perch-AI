"""Check the installer in a separate directory without touching the user's installation."""
from pathlib import Path
import hashlib, json, os, subprocess, sys

release = Path(__file__).resolve().parent / "release"
edition = sys.argv[1]
assert edition in ("Offline", "Lite")
installer = next(release.glob(f"Perch-{edition}-Setup-*-x64.exe"))
folder = release / ("Test " + edition)
assert not folder.exists(), "Test directory is already in use"
with installer.open("rb") as f:
    assert hashlib.file_digest(f,"sha256").hexdigest() == installer.with_suffix(".exe.sha256").read_text().split()[0]
subprocess.run([installer, "/S", "/VERIFYONLY", "/D="+str(folder)], check=True, timeout=300)
root = folder / "resources/app"
runtime = root / ".runtime"
assert (folder / "Perch.exe").is_file() and (folder / "Uninstall.exe").is_file()
assert (root / "ui/bird.html").is_file()
assert (runtime / "assistant.gguf").exists() == (edition == "Offline")
assert not any(p.name in {"parakeet.key","paraheet-reference","obs",".test-profile","evidence"} for p in folder.rglob("*"))
print("Installed",edition,flush=True)
env = dict(os.environ, PATH=os.environ["SystemRoot"]+r"\System32")
engine = runtime / "python/python.exe"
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
