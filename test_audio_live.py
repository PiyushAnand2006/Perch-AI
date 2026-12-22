"""Local audio smoke test. Opens both devices briefly; saves no audio or transcript."""
import collections
import json
import subprocess
import sys
import threading
import time
from pathlib import Path

root = Path(__file__).resolve().parent


def check():
    worker = subprocess.Popen(
        [sys.executable, "-B", "-u", str(root / "engine.py")],
        cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, text=True, encoding="utf-8",
    )
    events = collections.Counter()
    errors = []
    ready = threading.Event()
    lock = threading.Lock()

    def read():
        for line in worker.stdout:
            try:
                event = json.loads(line)
            except ValueError:
                continue
            with lock:
                events[(event.get("source"), event.get("type"))] += 1
                if event.get("type") == "error":
                    errors.append(event.get("message"))
            if event.get("type") == "ready":
                ready.set()

    reader = threading.Thread(target=read, daemon=True)
    reader.start()

    def send(data):
        worker.stdin.write(json.dumps(data) + "\n")
        worker.stdin.flush()

    try:
        if not ready.wait(30):
            raise RuntimeError("Engine did not become ready.")
        for source in ("mic", "system"):
            send(dict(type="listen", source=source, device="", ticket=source, language="en"))
        deadline = time.monotonic() + 12
        while time.monotonic() < deadline and worker.poll() is None:
            with lock:
                if all(events[(source, "listening")] for source in ("mic", "system")):
                    break
            time.sleep(.1)
        time.sleep(2)
        for source in ("mic", "system"):
            send(dict(type="stop", source=source))
        time.sleep(1)
    finally:
        try:
            worker.stdin.close()
        except OSError:
            pass
        try:
            worker.wait(timeout=10)
        except subprocess.TimeoutExpired:
            worker.kill()
        reader.join(timeout=2)
    with lock:
        counts = {source: dict((kind, n) for (src, kind), n in events.items() if src == source)
                  for source in ("mic", "system")}
    print("Audio events:", counts, "exit:", worker.returncode, "errors:", errors)
    return worker.returncode == 0 and not errors and all(
        counts[source].get("listening") and counts[source].get("stopped")
        for source in ("mic", "system")
    )


if __name__ == "__main__":
    try:
        sys.exit(0 if check() else 1)
    except (OSError, RuntimeError) as exc:
        print("Audio check failed:", exc)
        sys.exit(1)
