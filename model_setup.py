"""Download the optional local Perch models to a persistent folder."""
import argparse
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import setup

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("folder",type=Path)
    parser.add_argument("--speech",action="store_true")
    parser.add_argument("--answers",action="store_true")
    parser.add_argument("--cache",type=Path)
    args=parser.parse_args()
    args.folder.mkdir(parents=True,exist_ok=True)
    setup.root=args.folder
    if args.cache:
        import shutil
        for name in ["speech.zip","speaker.zip",*("vosk-model-small-"+tag+".zip" for tag in setup.LANGUAGE_PACKS)]:
            if (args.cache/name).is_file() and (args.cache/name).resolve() != (args.folder/name).resolve():
                shutil.copyfile(args.cache/name,args.folder/name)
    if args.speech:
        setup.restore_speech()
        if not (args.folder/"vosk-model-spk-0.4/final.ext.raw").is_file():
            import zipfile
            archive=setup.download("speaker.zip","https://alphacephei.com/vosk/models/vosk-model-spk-0.4.zip",
                "A74D8A51144484813E16AF689BB0F916B7A111E2347F467C4933C1166097B5A7")
            with zipfile.ZipFile(archive) as z: z.extractall(args.folder)
    if args.answers:
        setup.download("assistant.gguf",
            "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf",
            "6A1A2EB6D15622BF3C96857206351BA97E1AF16C30D7A74EE38970E434E9407E")
if __name__=="__main__": main()
