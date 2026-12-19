"""Build the offline x64 installer after setup.py. Requires Pillow and 7-Zip."""
import hashlib, json, os, shutil, subprocess, tempfile, zipfile, sys
from pathlib import Path
from PIL import Image, ImageDraw
from setup import download
import setup

base = Path(__file__).resolve().parent
rt = base / ".runtime"
tools = rt / "packaging"
tools.mkdir(exist_ok=True)
setup.root = tools
version = json.loads((base/"package.json").read_text())["version"]
release = base / "release" / version
release.mkdir(parents=True, exist_ok=True)
web = "--web" in sys.argv
lite = web or "--lite" in sys.argv
name = f"Perch-{'Web' if web else 'Lite' if lite else 'Offline'}-Setup-{version}-x64.exe"
archive = download("nsis.7z","https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z","9877DF902530F96357D13A7A31AE2B9DF67F48B11FFC9A1700A7C961574EC5FA")
compiler = tools/"nsis/Bin/makensis.exe"
if not compiler.exists():
    subprocess.run([r"C:\Program Files\7-Zip\7z.exe","x",archive,"-o"+str(tools/"nsis"),"-y"],check=True)
py = download("python.zip","https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip","4ACBED6DD1C744B0376E3B1CF57CE906F9DC9E95E68824584C8099A63025A3C3")
edit = download("rcedit.exe","https://github.com/electron/rcedit/releases/download/v2.0.0/rcedit-x64.exe","3E7801DB1A5EDBEC91B49A24A094AAD776CB4515488EA5A4CA2289C400EADE2A")
license_file = download("Qwen-LICENSE.txt","https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct/resolve/main/LICENSE","832DD9E00A68DD83B3C3FB9F5588DAD7DCF337A0DB50F7D9483F310CD292E92E")
icon = tools/"Perch.ico"
im=Image.new("RGBA",(256,256))
d=ImageDraw.Draw(im)
d.rounded_rectangle((3,3,252,252),60,fill="#6549d5")
d.ellipse((65,36,195,166),fill="white")
d.polygon([(65,97),(46,222),(125,190),(182,135),(218,135),(190,91)],fill="white")
d.ellipse((143,70,165,92),fill="#382473")
d.ellipse((82,117,149,161),fill="#75dbb7")
im.save(icon,sizes=[(i,i) for i in (16,24,32,48,64,128,256)])
ignore = shutil.ignore_patterns("__pycache__","*.pyc","*.lib","default_app.asar","tests")
def copy(src,dest):
    if src.is_dir():
        shutil.copytree(src,dest,ignore=ignore,dirs_exist_ok=True)
    else:
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(src,dest)
with tempfile.TemporaryDirectory(dir=tools) as tmp:
    stage=Path(tmp)/"app"
    copy(rt/"electron",stage)
    exe=stage/"Perch.exe"
    (stage/"electron.exe").rename(exe)
    subprocess.run([edit,exe,"--set-icon",icon,"--set-version-string","ProductName","Perch","--set-version-string","FileDescription","Perch Desktop","--set-version-string","CompanyName","Perch","--set-version-string","OriginalFilename","Perch.exe","--set-file-version",version,"--set-product-version",version],check=True)
    app=stage/"resources/app"
    for item in ["main.cjs","services.cjs","preload.cjs","bird.cjs","package.json","ocr.ps1","engine.py","app_audio.py","ui"]:
        copy(base/item,app/item)
    dest=app/".runtime"
    for item in rt.iterdir():
        if item.name in {"electron","packaging","cpu","lib","include","bin","obs","paraheet-reference","__pycache__","llama_cpp"} or item.name.startswith("llama_cpp_python-"):
            continue
        if item.is_dir() and (item.name.endswith(".dist-info") or item.name in "certifi cffi charset_normalizer colorama diskcache idna jinja2 markupsafe numpy numpy.libs pyaudiowpatch pycparser pypdf requests soxr soxr.libs tqdm urllib3 vosk vosk-model-small-en-us-0.15 websockets".split()) or item.suffix==".pyd" or item.name in {"srt.py","typing_extensions.py"}:
            copy(item,dest/item.name)
    copy(rt/"vosk-model-spk-0.4",dest/"vosk-model-spk-0.4")
    for tag in setup.LANGUAGE_PACKS:
        item = rt / ("vosk-model-small-" + tag)
        if not (item / "am/final.mdl").is_file():
            raise RuntimeError("Run setup.py to restore " + item.name)
        copy(item,dest/item.name)
    for item in (rt/"cpu").glob("llama_cpp*"):
        copy(item,dest/"cpu"/item.name)
    with zipfile.ZipFile(py) as z:
        z.extractall(dest/"python")
    for dll in ["msvcp140.dll","vcomp140.dll","vcruntime140.dll","vcruntime140_1.dll"]:
        copy(Path(os.environ["SystemRoot"])/"System32"/dll,dest/"python"/dll)
    copy(license_file,stage/"Apache-2.0.txt")
    copy(base/"Start here.txt",stage/"Start here.txt")
    if not lite:
        with (rt/"assistant.gguf").open("rb") as f:
            if hashlib.file_digest(f,"sha256").hexdigest().upper() != "6A1A2EB6D15622BF3C96857206351BA97E1AF16C30D7A74EE38970E434E9407E":
                raise ValueError("Unexpected local model")
    files=[p.relative_to(stage) for p in stage.rglob("*") if p.is_file()]
    if not lite:
        files.append(Path("resources/app/.runtime/assistant.gguf"))
    dirs=sorted((p.relative_to(stage) for p in stage.rglob("*") if p.is_dir()), key=lambda p:len(p.parts),reverse=True)
    manifest=Path(tmp)/"remove.nsh"
    manifest.write_text("".join(f'Delete "$INSTDIR\\{p}"\n' for p in files)+"".join(f'RMDir "$INSTDIR\\{p}"\n' for p in dirs),encoding="utf-8-sig")
    if web:
        # Use Lite's uninstall manifest for files restored from pinned ZIPs.
        with (Path(tmp)/"speech.nsh").open("w",encoding="utf-8-sig") as out:
            for file in files:
                if not file.is_relative_to("resources/app/.runtime"):
                    continue
                rel = file.relative_to("resources/app/.runtime")
                if rel.parts[0].startswith("vosk-model-small-"):
                    print(f'  SetOutPath "$INSTDIR\\{file.parent}"',file=out)
                    print(f'  CopyFiles /SILENT "$PLUGINSDIR\\{rel}" "$OUTDIR"',file=out)
                    print('  IfErrors webFailed',file=out)
    print("Compiling",len(files),"files",flush=True)
    subprocess.run([compiler,"/V2",*([f"/DWEB={tmp}"] if web else []),*(["/DLITE"] if lite else []),f"/DVERSION={version}",f"/DSTAGE={stage}",f"/DREMOVE={manifest}",f"/DOUTPUT={release/name}",base/"installer.nsi"],cwd=base,check=True)
with (release/name).open("rb") as f:
    digest=hashlib.file_digest(f,"sha256").hexdigest()
(release/(name+".sha256")).write_text(digest+"  "+name+"\n")
print(name,digest)
