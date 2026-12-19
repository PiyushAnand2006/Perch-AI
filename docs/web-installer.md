# Web installer (1.3.0)

Run **Perch-Web-Setup-1.3.0-x64.exe** on Windows x64 to install Lite. This unsigned installer uses the same app, Python engine, five local speech languages and Lite update channel. Verify the SHA-256 against the adjacent checksum before running it.

- The setup EXE is about 156 MB. Setup fetches about 214 MB (204 MiB) of Vosk archives from alphacephei.com. Allow extra space for temporary extraction. Installation needs Windows curl.exe and internet access unless all archives are cached.
- For repeat installations place the original ZIP files beside the EXE. Use speech.zip for English and the original vosk-model-small names for the other four languages as listed in [setup.py](../setup.py). A mismatched archive stops setup. Remove or replace that archive before retrying.
- The installer verifies the archives before extracting them and copying files into the application. Speech recognition then works locally. Choose NVIDIA for online answers or download Qwen in Settings and restart. For a fully disconnected first install including Qwen, use Offline.
- This reduces the size of the initial installer. It does not reduce the installed footprint or change capture, transcription or answer behavior.

## Developer checks

After the standard [source setup](../README.md#development), run **python build_windows.py --web**. This produces a separate Web EXE and checksum under release/1.3.0. The original --lite and Offline build commands remain available.

Run **python verify_setup.py Web** from a clean build directory. Web uses the Lite marker and Test Lite directory. Finish and uninstall a previous Lite verification copy before running it. Test once with the archives alongside the installer and once without them to exercise network retrieval.
