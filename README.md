# Perch AI

A Windows x64 desktop assistant for live transcription in five languages, answer suggestions, meeting notes and mock interviews. Perch can use a microphone, system audio, or both.

## Download v1.1.0

Choose one installer. Both include Electron, Python and local Vosk speech recognition.

| Edition | Download | Answer engine |
| --- | --- | --- |
| Lite | [Lite setup](https://github.com/PiyushAnand2006/Perch-AI/releases/download/v1.1.0/Perch-Lite-Setup-1.1.0-x64.exe) | NVIDIA API key and internet required for answers |
| Offline | [Offline setup](https://github.com/PiyushAnand2006/Perch-AI/releases/download/v1.1.0/Perch-Offline-Setup-1.1.0-x64.exe) | Bundled Qwen2.5 1.5B or NVIDIA |

The installers are unsigned. Compare the SHA-256 hash with the matching file on the [release page](https://github.com/PiyushAnand2006/Perch-AI/releases/tag/v1.1.0) using Get-FileHash in PowerShell. Quit Perch before updating. Uninstall the existing edition before switching.

## New in 1.1.0

- English, Hindi, Spanish, French and German speech models run locally.
- Hands-free practice advances after a pause and supports interrupting spoken questions.
- Resume and document selection, answer preferences, optional call shortcuts, answer navigation and session feedback.
- Local screenshot previews and editable OCR text. Images never enter the cloud answer request.
- Optional encrypted folder sync and version checks for the matching Windows edition.

## First session

1. For NVIDIA answers, open Settings. Leave Speech engine on Local, select NVIDIA under AI answers, enter your [NVIDIA key](https://build.nvidia.com/) and save. Offline users can leave both engines local.
2. Start a session, select your reference documents if needed and enable audio only with participant permission.
3. Use Answer or turn on automatic suggestions. Screenshot extracts text locally for review. Chat accepts typed questions.
4. Click Perch in the floating toolbar to minimize to the bird. Click the bird to return or right-click it to stop audio or quit.

NVIDIA answers send prompts, transcript excerpts and selected reference text to NVIDIA. The optional NVIDIA speech setting also sends audio clips. Saved sessions are stored locally without encryption. The saved NVIDIA key uses Electron safeStorage. Hiding the window keeps audio running. Capture exclusion varies by platform. Verify the received video before screen sharing.

See the [user guide and test instructions](PERCH.md) for shortcuts, privacy details and troubleshooting.

## Run from source

Use Windows x64 with Python 3.12 on PATH. Run these commands from the repository root in PowerShell.

~~~powershell
python setup.py
& '.\Start Perch.cmd'
~~~

The setup script downloads the speech and answer models and installs dependencies under .runtime. To build the Windows installers, install Pillow and 7-Zip, then run the following on a machine with the Microsoft Visual C++ x64 runtime installed.

~~~powershell
python -m pip install Pillow
python build_windows.py --lite
python build_windows.py
~~~

Installers and checksums appear in release/1.1.0. To test the packages without registering shortcuts, run python verify_setup.py Lite or python verify_setup.py Offline in a clean build folder. The test installs a temporary copy under release. Run its Uninstall.exe to remove the copy.
