"""Run from the Web installer's temporary embedded Python directory."""
from pathlib import Path
import shutil
import sys

root = Path(__file__).resolve().parent
sys.path.insert(0, str(root))
import setup

setup.root = root
cache = Path(sys.argv[1])
for archive in ["speech.zip", *("vosk-model-small-" + tag + ".zip" for tag in setup.LANGUAGE_PACKS)]:
    if (cache / archive).is_file():
        shutil.copyfile(cache / archive, root / archive)
setup.restore_speech()
