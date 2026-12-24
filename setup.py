"""Restore the project-local runtime on Windows x64 with Python 3.12."""

import hashlib
import subprocess
import sys
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parent / ".runtime"
LANGUAGE_PACKS = {
    "hi-0.22":"7C50A10866889F0AC21D912C20537A055A597ED09FC1D3E5BCD798F9F0017E48",
    "es-0.42":"09B239888F633EF2F0B4E09736E3D9936ACFD810BC65D53FAD45261762C6511F",
    "fr-0.22":"CABF6180E177EB9B3A9A9D43A437BD5E549F3A7D09525E5D69A3FED787BE12AD",
    "de-0.15":"B7E53C90B1F0A38456F4CD62B366ECD58803CD97CD42B06438E2C131713D5E43",
}


def download(name, url, digest):
    target = root / name
    if not target.exists():
        temp = target.with_suffix(".download")
        subprocess.run(
            ["curl.exe", "-fL", "--retry", "2", url, "-o", str(temp)], check=True
        )
    else:
        temp = target
    with temp.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest().upper() != digest:
            raise ValueError(
                f"Unexpected file hash for {temp}. Check the download before retrying."
            )
    if target != temp:
        temp.replace(target)
    return target


def restore_speech():
    if not (root / "vosk-model-small-en-us-0.15/am/final.mdl").exists():
        archive = download(
            "speech.zip",
            "https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip",
            "30F26242C4EB449F948E42CB302DD7A686CB29A3423A8367F99FF41780942498",
        )
        with zipfile.ZipFile(archive) as z:
            z.extractall(root)
    for tag, digest in LANGUAGE_PACKS.items():
        name = "vosk-model-small-" + tag
        if not (root / name / "am/final.mdl").exists():
            archive = download(name + ".zip", f"https://alphacephei.com/vosk/models/{name}.zip", digest)
            with zipfile.ZipFile(archive) as z:
                z.extractall(root)


def restore_speaker():
    if not (root / "vosk-model-spk-0.4/final.ext.raw").exists():
        archive = download("speaker.zip", "https://alphacephei.com/vosk/models/vosk-model-spk-0.4.zip",
                           "A74D8F51144484813E16AF689BB0F916B7A111E2347F467C4933C1166097B5A7")
        with zipfile.ZipFile(archive) as z:
            z.extractall(root)


def restore_answers():
    download(
        "assistant.gguf",
        "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf",
        "6A1A2EB6D15622BF3C96857206351BA97E1AF16C30D7A74EE38970E434E9407E",
    )


def setup():
    if (
        sys.platform != "win32"
        or sys.version_info[:2] != (3, 12)
        or sys.maxsize < 2**32
    ):
        raise SystemExit("Use Windows x64 and 64-bit Python 3.12.")
    root.mkdir(exist_ok=True)
    pip = [sys.executable, "-m", "pip", "install", "--target"]
    if not (root / "vosk").exists() or not (root / "pypdf").exists():
        subprocess.run(
            [
                *pip,
                str(root),
                "vosk==0.3.45",
                "pyaudiowpatch==0.2.12.9",
                "pypdf==7.4.1",
                "soxr==1.2.0",
                "numpy==2.5.5",
                "diskcache",
                "jinja2",
                "typing-extensions",
            ],
            check=True,
        )
    if not (root / "cpu/llama_cpp").exists():
        subprocess.run(
            [
                *pip,
                str(root / "cpu"),
                "--no-deps",
                "--only-binary=:all:",
                "--extra-index-url",
                "https://abetlen.github.io/llama-cpp-python/whl/cpu",
                "llama-cpp-python==0.3.2",
            ],
            check=True,
        )
    if not (root / "electron/electron.exe").exists():
        archive = download(
            "electron.zip",
            "https://github.com/electron/electron/releases/download/v45.8.0/electron-v45.8.0-win32-x64.zip",
            "5FB3A836730C6252F53240E0BA40D0D4BFAD652760E8C2975331F4D3329AA025",
        )
        with zipfile.ZipFile(archive) as z:
            z.extractall(root / "electron")
    if "--models" in sys.argv:
        restore_speech()
        restore_speaker()
        restore_answers()
    print("Ready. Open Start Perch.cmd")


if __name__ == "__main__":
    setup()
