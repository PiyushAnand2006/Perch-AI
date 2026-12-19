# Perch AI

**Live transcription, meeting notes and interview practice for Windows x64.** Follow both sides of a conversation, ask questions about the transcript and review your session afterward. Both editions transcribe locally. Choose Offline to generate answers without an internet connection.

[Download](#download-and-install) · [Quick start](#first-session) · [Practice](#mock-interviews) · [Controls](#overlay-and-shortcuts) · [Privacy](#privacy-and-storage) · [Troubleshooting](#troubleshooting) · [Development](#development)

![Perch Sessions dashboard with New session, Mock interview and a sample saved interview](docs/screenshots/home.png)

## Download and install

| Windows x64 installer | Size | Speech recognition | Answers, notes and coaching |
| --- | ---: | --- | --- |
| [Lite setup](https://github.com/PiyushAnand2006/Perch-AI/releases/download/v1.1.0/Perch-Lite-Setup-1.1.0-x64.exe) | 410 MB | Local or NVIDIA | NVIDIA key and internet required |
| [Offline setup](https://github.com/PiyushAnand2006/Perch-AI/releases/download/v1.1.0/Perch-Offline-Setup-1.1.0-x64.exe) | 1.53 GB | Local or NVIDIA | Bundled Qwen2.5 1.5B or NVIDIA |

Both editions include Electron, Python and five Vosk speech models. No separate model download is needed for the features included in your edition. Allow additional disk space for installation.

1. Sign in to GitHub with access to the private repository. Open the [v1.1.0 release](https://github.com/PiyushAnand2006/Perch-AI/releases/tag/v1.1.0) and download **one** installer and its matching `.sha256` file.
2. Open PowerShell in the download folder. Change `Lite` to `Offline` below if needed.
3. **Stop if the hashes differ.** The installers are unsigned. A matching hash checks file integrity but cannot establish publisher identity. Run the installer only if you trust its source.
4. Open Perch from Start and choose the engines in **Settings**.

```powershell
$file = 'Perch-Lite-Setup-1.1.0-x64.exe'
$expected = ((Get-Content "$file.sha256" -Raw).Trim() -split '\s+')[0]
if ((Get-FileHash $file -Algorithm SHA256).Hash -ne $expected) {
    throw 'Checksum mismatch. Do not run this installer.'
}
'Checksum matches'
```

### Choose speech and answer engines

| Goal | Speech engine | Answer engine |
| --- | --- | --- |
| Work entirely offline | Local | Local Qwen, Offline edition |
| Keep audio local and use NVIDIA for answers | Local | NVIDIA Gemma 3 12B or 4B |
| Use NVIDIA for final English transcripts | NVIDIA Parakeet | Choose independently according to edition |

Local speech supports **English, Hindi, Spanish, French and German**. Select the spoken language before the session. You can independently choose the response language, for example English speech with Hindi answers.

For NVIDIA, sign in at [NVIDIA Build](https://build.nvidia.com/), obtain an API key with access to the chosen model, paste it into Settings and save. Leave speech on Local for text-only requests. Choose [NVIDIA Parakeet CTC](https://build.nvidia.com/nvidia/parakeet-ctc-1_1b-asr/api) for optional cloud speech. Use **Remove key** to delete the stored credential and return to local speech. Revoke exposed keys through NVIDIA.

## First session

Try a question without opening a microphone or joining a meeting.

1. Choose **New session**, select an interview and enter *Data scientist* as the role. Disable saving for a temporary trial.
2. Leave both audio sources and **Auto-answer** off. Expand the toolbar using **⤢** to see the transcript.
3. Select **Other** in the transcript, type *What is a primary key?* and press **+**. Click **Answer** or press **Ctrl+Enter**.
4. Look for an explanation of how a primary key identifies a row. Open **Chat** and ask *Can you give a SQL example?*
5. Select **End session**. Try **Generate notes** and export a text copy before closing a temporary session.

![Expanded coach showing a primary key question, a generated answer and the follow-up field](docs/screenshots/coach.png)

### Prepare a meeting or interview

- In **Library**, paste text or import a text-based PDF, DOCX, TXT or Markdown file. Check the extracted text, especially tables. The importer reads up to 30 PDF pages and keeps up to 30,000 characters per document.
- Choose **New session** for a meeting or interview. Select a résumé and only the references you need. Paste or import a job description or agenda and review the 3,000-character context.
- Choose answer length, language, tone and format. STAR structures behavioral examples around situation, task, action and result. Style preferences carry over. Instructions and document selections stay with the session.
- Decide whether to save the session. Temporary sessions disappear when closed. Cloud processing is controlled separately.

### Capture a conversation

Get permission to transcribe and use AI. Follow the meeting or assessment rules. Both audio sources start off.

| Control | Captures | Quick check |
| --- | --- | --- |
| Microphone | Your selected input | Speak a phrase and wait for the line to settle. |
| System audio | Everything playing on the selected output | Play a sample through the device used by the meeting app. |
| Both | Input and playback together | Use headphones to reduce duplicate lines. |

**Auto-answer** waits for finalized system speech and a pause. Resumed speech cancels a pending trigger. Perch waits for any current request to finish and for five seconds after a manual answer. Stopping a source can finalize text without triggering an answer. Press **Esc** to cancel generation.

**Screenshot / Read screen** uses Windows OCR on the display under the pointer. Review the preview, remove unrelated text and correct errors before submitting. The image stays local. Submitted text goes to the selected answer engine. Describe diagrams manually.

**Answer history** lets you browse with the arrows, switch between one and all using the count, and copy the selected or latest answer. Clearing answers removes notes after confirmation. The transcript has a separate clear control.

## Mock interviews

1. Choose **Mock interview** and select mixed, technical, behavioral or coding questions. Set a length of 3–12 questions and add relevant context.
2. Answer by text or microphone. Choose **Get feedback** for a score and suggestions, then **Next question** to continue.
3. For spoken practice, use headphones, enable the microphone and turn on **Hands-free**. Finalized speech followed by a two-second pause advances the interview. Speaking can interrupt a question. Switch to manual turns if you need longer pauses.
4. Use **Debrief** for an overall review. Hands-free mode requests it on the final turn. Treat scores as practice feedback.

Practice is turn-based. Windows voice availability varies by language.

### Review and export

Search **Sessions** by role or company and filter by session type. Edit an active call without losing the transcript or resume with audio off. Open a past call to review answers, generate notes and ask follow-ups. Add a rating, reason and comments or star useful answers. Text exports include feedback. Verify names, decisions and dates against the transcript because long sessions can exceed the model's context.

## Overlay and shortcuts

![Compact floating toolbar showing audio controls, Answer, Screenshot, Chat and the latest transcript line](docs/screenshots/bars.png)

Drag the top bar to move the overlay. The chevron toggles the answer panel. **⤢** opens the full transcript and **Coach** returns to the compact view. Use **Next display** to move between monitors. Perch remembers text size and opacity.

| Action | Result |
| --- | --- |
| Click **Perch** or minimize | A draggable bird replaces the window. A red dot indicates active audio. |
| Click the bird | Restores the session. Right-click for **Stop audio**, **Hide icon** or **Quit Perch**. |
| Close the window | Stops audio, cancels generation and keeps the session in memory behind the bird. |
| Hide with Ctrl+Shift+H | Hides or restores Perch. **Audio continues while hidden.** |
| End session | Opens review. Use **Quit Perch** to exit completely. |

Perch uses Windows tool windows without taskbar or tray icons. It remains visible in Task Manager. Relaunch Perch to recover a hidden or click-through window.

| Shortcut | Action |
| --- | --- |
| Ctrl+Shift+H | Toggle visibility |
| Ctrl+Shift+M | Toggle click-through so clicks reach the app underneath |
| Ctrl+Shift+Arrow | Move a pinned overlay by 40 pixels |
| Ctrl+Enter / Esc | Request an answer / cancel generation |
| Ctrl+Shift+Enter or Ctrl+Alt+Enter | Review screen text |
| Ctrl+Shift+Space | Open chat with global call keys active, otherwise toggle visibility |
| Ctrl+H | Hide the call |
| Ctrl+Left / Right | Browse answers |
| Ctrl+Up / Down | Scroll |
| Ctrl+Backspace | Confirm clearing answers and notes |
| Ctrl+Shift+Backspace | Confirm clearing the transcript |

Enable optional global call shortcuts in **Settings** to use call controls while another app has focus and the pinned call is visible. These combinations may override other apps or already be reserved. With Perch focused, follow the toolbar hints.

## Privacy and storage

| Data | Where it goes |
| --- | --- |
| Local audio | In-memory buffers for recognition. System audio can include other apps and alerts. |
| NVIDIA speech | English clips up to about 25 seconds from each enabled source. Vosk supplies partial text. A request can finish after capture stops. |
| NVIDIA answers | Prompts, session title, transcript excerpts, selected reference text and submitted OCR text. This includes notes, feedback and mock interviews. |
| Saved sessions and Library | Unencrypted Electron local storage in the Windows profile, normally under `%APPDATA%\Perch`. Exports are plain text. |
| Remembered credentials | Electron safeStorage protects credentials under the Windows profile. Keep keys out of documents, screenshots and Git. |

Deleting a Library document cannot remove text already included in responses or exports. Optional meeting alerts watch microphone activity for supported apps while Perch runs. Detection can miss calls and never starts capture automatically.

**Screen sharing** — Perch asks Windows to exclude its windows from supported captures. Opacity only changes appearance. Capture paths differ and dialogs, menus or notifications may remain visible. Test the receiving participant's view with non-sensitive content. A local screenshot alone cannot confirm the remote view. Share only the required app window when possible.

## Encrypted folder sync

In Settings choose a passphrase of at least 12 characters, click Choose folder and sync, then select a private, dedicated OneDrive or other synchronized folder. Repeat on each device after the cloud client finishes transferring files. Use the same passphrase every time. Perch merges saved sessions and documents on demand. Each device maintains a separate encrypted file. The most recently edited version wins, and deletions propagate when you sync. Keep device clocks accurate and back up before syncing. Other devices and your cloud provider may retain older copies. Local app storage remains unencrypted. Temporary sessions, preferences, audio and keys are excluded.

## Updates

Open Releases in Settings to use your GitHub account in a browser. For in-app checks of this private repository, supply a fine-grained GitHub token restricted to this repository with read-only Contents access. Check now verifies access. Only select Remember if you want Windows to protect a saved copy for startup checks. Remove access deletes it from this device. No update request runs at startup unless enabled. Downloads use the matching edition and are checked against the size and SHA-256 digest returned by GitHub. Confirm the installer source and quit Perch before manually running it. A digest check does not establish publisher identity.

Quit Perch before updating. To switch editions, uninstall the current edition through Windows Installed apps first. Uninstalling retains your profile.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| GitHub shows 404 | Sign in with repository access. An NVIDIA key cannot grant GitHub access. |
| Microphone is silent | Allow desktop microphone access in Windows, confirm the input and enable Microphone in the session. |
| Other speaker is missing | Match the output device to the meeting app. If it disconnects, accept the retry with the Windows default. |
| Duplicate or inaccurate lines | Use headphones, confirm the speech language and reduce background noise. Small models can miss names and technical terms. |
| Auto-answer stays idle | Try a finalized system-audio question and pause. Microphone-only practice uses separate controls. Try Ctrl+Enter. |
| Lite transcribes but gives no answers | Check connectivity, NVIDIA key and model access. For local generation install Offline. |
| Cloud speech stops | Check connectivity and reconnect the source. Recognition falls back to local for that source after API errors. |
| Screen text is empty | Move the pointer to the right display, enlarge the text and retry. Paste the question manually for complex layouts. |
| Perch ignores clicks | Press Ctrl+Shift+M to exit click-through. Relaunch if another app owns the shortcut. |
| A session will not save | Export before leaving. Back up older entries before deleting them to free local storage. |

## Development

### Run from source

Use Windows x64, 64-bit Python 3.12 on PATH and at least 3 GB for the development runtime and models. Setup needs internet access. Run in PowerShell.

```powershell
git clone https://github.com/PiyushAnand2006/Perch-AI.git
Set-Location Perch-AI
python setup.py
& '.\Start Perch.cmd'
```

Setup downloads dependencies and models under `.runtime`. With Node.js installed, `npm start` also launches the prepared runtime.

### Project map

| Files | Responsibility |
| --- | --- |
| [main.cjs](main.cjs), [preload.cjs](preload.cjs) | Electron lifecycle, windows, shortcuts and the bridge between UI and desktop services |
| [ui/app.js](ui/app.js), [ui/style.css](ui/style.css), [bird.cjs](bird.cjs) | Session views, overlay, settings and floating launcher |
| [engine.py](engine.py), [ocr.ps1](ocr.ps1) | Recognition, model requests, document extraction and Windows OCR |
| [services.cjs](services.cjs) | Encrypted folder sync and release checks |
| [setup.py](setup.py), [build_windows.py](build_windows.py), [installer.nsi](installer.nsi) | Runtime preparation, packaging and installation |

### Run tests

Run after setup. Service tests need Node.js. Smoke tests replace session data in the isolated `.test-profile` folder.

```powershell
python test_app.py
node --test test_services.cjs
.\.runtime\electron\electron.exe smoke.cjs --layout
.\.runtime\electron\electron.exe smoke.cjs
```

Python tests cover speech, document handling and engine behavior. Service tests cover sync and download integrity. The layout test uses a sample response. The full smoke test exercises local generation. Simulated provider responses cannot verify a live API key.

See [hardware checks](PERCH.md#hardware-checks) for real microphone, loopback and capture tests. Use a quiet environment with permission to capture both sources. Check the receiving device separately for each meeting app and sharing mode.

### Build Windows installers

Install 7-Zip and the Microsoft Visual C++ x64 runtime. After source setup, run these commands from the repository root in a clean checkout.

```powershell
python -m pip install Pillow
python build_windows.py --lite
python build_windows.py
python verify_setup.py Lite
python verify_setup.py Offline
```

Installers and checksums appear under `release/1.1.0`. Verification installs temporary copies under `release` without registering shortcuts. Run each test copy's `Uninstall.exe` after checking it. Keep runtime files, credentials, profiles and personal exports out of commits.
