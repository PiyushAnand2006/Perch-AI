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
        setup.restore_speaker()
    if args.answers:
        setup.restore_answers()


if __name__=="__main__":
    main()
