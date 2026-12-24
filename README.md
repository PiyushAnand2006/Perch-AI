# Perch AI

**Live transcription, meeting notes and interview practice for Windows x64.** Follow both sides of a conversation, ask questions about the transcript and review your session afterward. The Web installer supports cloud and optional local transcription.

**[Download Web Setup for Windows x64](https://github.com/PiyushAnand2006/Perch-AI/releases/download/v1.5.0/Perch-Web-Setup-1.5.0-x64.exe)** · [Release and checksum](https://github.com/PiyushAnand2006/Perch-AI/releases/tag/v1.5.0)

Setup offers NVIDIA API mode with no local model downloads, or local mode with speech and Qwen downloaded during setup. Change the choice later in **Settings → Operating mode**.

[Download](#download-and-install) · [Quick start](#first-session) · [Practice](#mock-interviews) · [Controls](#overlay-and-shortcuts) · [Privacy](#privacy-and-storage) · [Troubleshooting](#troubleshooting) · [Development](#development)

![Perch Sessions dashboard with New session, Mock interview and a sample saved interview](docs/screenshots/home.png)

## New in 1.5.0

- **Follow-ups** can refer to earlier suggestions and what you said. Ask about the second option, expand on it, then change topics.
- **Answer formats** include Script + bullets, Full script and Bullet points. STAR answers, code blocks and system design diagrams appear as the model responds.
- **Fast replies** use smaller audio frames and reuse local model context. NVIDIA model tests now rank time to first answer text.

Read the [release notes](RELEASE_NOTES.md) for installation, testing and known limitations.

### Updating Perch

Perch checks GitHub for updates at startup and hourly while automatic updates are enabled. It downloads the matching installer in the background and installs it when Perch closes. Use **Settings → Restart to install update** to apply a ready update immediately. The restart closes active sessions and stops audio. Turn off automatic updates in Settings to prevent installation on exit. Development runs do not install updates.

## Working with sessions

### Capture a single app

Open the meeting app before going to **Settings → System audio**. Choose its **App** entry and verify the window title and process ID. Use **Refresh apps and devices** if it opened after Settings. Save and enable the system source in a session. **Test audio** lets you check the choice before saving.

Windows process loopback needs build 20348 or newer. It follows the selected process and its children. Other tabs in that browser may be audible, and audio hosted in an unrelated process can be missing. Use a dedicated browser instance when isolation matters. If the process exits, capture stops. Refresh and select the restarted app. Perch checks process creation time and never silently switches from app capture to full desktop capture.

### Identify speakers

With participant permission, enable **Separate other speakers locally**. Windows playback audio is grouped by voice using the Vosk speaker model. Longer utterances receive labels such as **Speaker 1**. Click a line to change its name, then select **Apply to all lines** to label future matches as well. The microphone stays labeled **You**.

Voice vectors stay in memory during the session and are cleared when the session ends. Reconnecting within the session reuses existing groups. Saved transcripts may contain speaker labels and names. Short phrases can be unlabeled. Similar voices, overlap, noise and mid-sentence changes can produce mistakes. Verify attribution before sharing notes. This feature does not authenticate a person's identity.

### Sync through a GitHub account

Create a separate private repository initialized with a README. In **Settings → Encrypted folder sync**, choose a strong shared passphrase of at least 12 characters. Expand **Sync with a private GitHub account**, enter the owner/repository and a fine-grained token limited to that repository with Contents read/write access. Use **Merge and upload** on each PC with the same passphrase. The access token is used for that sync only. The update token is separate.

Perch stores one encrypted file, `perch-v1.sync`, on the default branch. GitHub retains commit history and metadata. A sync merges saved sessions and documents and propagates deletions. Retry after a concurrent edit. Keep a backup and use folder sync for collections over 1 MB. No hosted Perch account is required.

## Download and install

The Web installer contains the application runtime. Choose **NVIDIA API** for cloud transcription and answers, or **Local models** to download the five speech packs, speaker model and Qwen during setup. Local mode needs roughly 1.4 GB for models. Internet access is required for downloading models or using NVIDIA. API mode requires an NVIDIA key with access to the speech and answer endpoints.

1. Download the [v1.5.0 Web installer and checksum](https://github.com/PiyushAnand2006/Perch-AI/releases/tag/v1.5.0).
2. Open PowerShell in the download folder.
3. **Stop if the hashes differ.** The installers are unsigned. A matching hash checks file integrity but cannot establish publisher identity. Run the installer only if you trust its source.
4. Open Perch from Start and choose the engines in **Settings**.

```powershell
$file = 'Perch-Web-Setup-1.5.0-x64.exe'
$expected = ((Get-Content "$file.sha256" -Raw).Trim() -split '\s+')[0]
if ((Get-FileHash $file -Algorithm SHA256).Hash -ne $expected) {
    throw 'Checksum mismatch. Do not run this installer.'
}
'Checksum matches'
```

### Settings and review tools

**NVIDIA model discovery** — Save your NVIDIA key in Settings, then choose **Fetch and test available models**. Perch picks a fresh synthetic question for each run and asks all models that question, with up to two requests in flight. Models are ranked by milliseconds to first visible answer text. The timer excludes reasoning-only output and stops at the first nonblank text. For a non-streaming response the timer includes the whole reply. Expand the unsuccessful list for HTTP errors, timeouts and models that do not return chat text. Tests may consume quota and can take several minutes. Select **Use** beside a result, then **Save settings** to use that model for answers. Latency varies with service load and response length.


- **Audio** — Test both devices in Settings. Try experimental English/Hindi recognition, noise reduction and echo control. Add vocabulary corrections one per line, such as `post grass=Postgres`. Enable simple punctuation or limit auto-answer to likely questions.
- **Workspace** — Choose light, dark or system appearance, set panel width and select Ctrl+Enter, Ctrl+J or Ctrl+K for global answers. Set reusable instructions and a coding language for practice.
- **Review** — Click a finalized transcript line to name its speaker. Clear the name to restore the source label. Enable local speaker separation to group voices automatically. Use **Report** in a finished session to print or save to PDF.
- **Storage** — Completed sessions can expire after 30 or 90 days at startup. Sync propagates deletions. Export important sessions first.

### Choose speech and answer engines

In the current source build, open **Settings → Operating mode → Choose API or local models**.

- **Local speech + NVIDIA answers** downloads the speech packs if needed. Audio stays on this PC. NVIDIA receives the answer prompt, relevant transcript excerpts and selected reference material. This mode does not require Qwen or NVIDIA speech access.
- **NVIDIA speech + answers** works without downloaded models. **Test NVIDIA speech** rotates synthetic English questions and shows the expected sentence beside the recognized text. When local English speech is installed, Perch previews speech immediately and uses local text if cloud recognition fails. Reconnect the source to retry NVIDIA.
- **Local models** uses Vosk and Qwen on this PC.

**Auto-answer** considers the other speaker's consecutive fragments together and ignores short acknowledgments. The default delay after recognition is 0.12 seconds. Saved delays of 0.6, 1.2 or 2 seconds are respected. Some unfinished phrases get at least 0.9 seconds. Choose a longer delay if the speaker often pauses mid-question. **Limit auto-answer to likely questions and requests** uses text patterns and can miss indirect requests. The Answer button remains available. Perch searches attached references for matching passages within 3,000 characters, or 1,100 for fast local answers.

### Follow-ups and structured answers

Choose **Script + bullets** for a spoken opening with supporting points, **Full script** for connected sentences or **Bullet points** for quick scanning. Older Balanced and Paragraph sessions still open. Enable **Use the STAR method** for behavioral questions and attach a real example. Perch asks for the situation, task, action and result. Check facts before relying on suggestions.

Spoken and typed questions share session history. Try asking for two alternatives and then asking about the second one. Perch looks for numbered points, list items and short references such as the former or latter. Browse to an older answer and type a follow-up to target it. The microphone transcript can supply what you actually said. A new independent question starts a new topic. Perch uses bounded excerpts, so ambiguous references and recognition errors can still require clarification.

Technical questions request an explanation. Coding answers request an approach, code, complexity and a test. System design prompts request an arrow-separated data path, displayed as a flow diagram when recognized. Answer formatting streams locally without another model call. Model compliance varies. Review generated code and diagram connections before use.

### Faster live replies

In **Settings**, enable **Prioritize fast replies** and choose **Quick**. New sessions use these defaults unless you saved a different delay. Fast mode processes system and selected-app audio in 40 ms frames. Local recognition can finalize after about 400 ms of quiet when it has already recognized words. NVIDIA speech uses clips over HTTPS with a 440 ms silence threshold. With a local preview available, Perch can use that text if the cloud result takes over 700 ms. Late replies cannot start duplicate answers. Cloud-only speech still requires a network response.

Fast mode starts local model preparation during setup for a session, shortens the live prompt and skips extra reasoning for Nemotron 3.5 Lightning. For local interview answers, Perch omits older transcript text when an English question appears self-contained. Short follow-ups and meetings retain recent context. Turn fast replies off for more context or for cloud transcription without the short timeout. Use **Vocabulary corrections** for misheard terms. **Answer** or **Ctrl+Enter** can submit a partial transcript before recognition finishes. The final words may differ. For low latency with NVIDIA answers, choose **Local speech + NVIDIA answers** to avoid the separate speech upload.

For local answers, keep Perch open during the 1.12 GB Qwen download from Hugging Face. After verification, quit and reopen Perch and select Local. With Qwen available, enable local fallback to retry failed NVIDIA answers. Content already sent to NVIDIA cannot be recalled.

| Goal | Speech engine | Answer engine |
| --- | --- | --- |
| Work entirely offline | Local | Local Qwen |
| Keep audio local and use NVIDIA for answers | Local | NVIDIA model tested in Settings |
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

### Import a job or research a company

In session setup, expand **Import a public job or company page**. Paste a direct public HTTPS link and select **Preview page**, or enter the company name and select **Look up company on Wikipedia**. This contacts the selected website or English Wikipedia. Avoid links containing private tokens. Review the result for accuracy, remove navigation and any instructions embedded in the page, and select **Append to context**. Keep the combined text under 3,000 characters. Redirects, sign-in pages and JavaScript-only sites may require pasting text manually.

### Capture a conversation

Get permission to transcribe and use AI. Follow the meeting or assessment rules. Both audio sources start off.

| Control | Captures | Quick check |
| --- | --- | --- |
| Microphone | Your selected input | Speak a phrase and wait for the line to settle. |
| System audio | Everything playing on the selected output | Play a sample through the device used by the meeting app. |
| Both | Input and playback together | Use headphones to reduce duplicate lines. |

**Auto-answer** waits for finalized system speech and a pause. Resumed speech cancels a pending trigger. Perch waits for any current request to finish and allows 450 ms after manual submission in fast mode, or five seconds with fast mode off. Stopping a source can finalize text without triggering an answer. Press **Esc** to cancel generation.

**Screenshot / Read screen** uses Windows OCR on the display under the pointer. Review the preview, remove unrelated text and correct errors before submitting. The image stays local. Submitted text goes to the selected answer engine. Drag over the preview to read a region. For diagrams, install Ollama separately and run `ollama pull gemma3:4b`. With Ollama running locally, choose **Describe preview**. This passes the displayed preview to the local service on port 11434 and replaces the draft OCR text with a description. Review it before use. The optional vision model is separate from Qwen and requires additional storage.

**Answer history** lets you browse with the arrows, switch between one and all using the count, and copy the selected or latest answer. Clearing answers removes notes after confirmation. The transcript has a separate clear control.

## Mock interviews

1. Choose **Mock interview** and select mixed, technical, behavioral or coding questions. Set a length of 3–12 questions and add relevant context.
2. Answer by text or microphone. Choose **Get feedback** for a score and suggestions, then **Next question** to continue.
3. Put on headphones and choose **Live voice · interrupt anytime** to open the microphone. Windows reads the question while listening. Recognized speech stops playback and interrupts an unfinished question. After speech recognition finalizes your reply, Perch waits about half a second before requesting the next question. Model latency adds to this delay. Disable live voice to stop the microphone and use manual controls.
4. Use **Debrief** for an overall review. Live voice requests it after the final answer. Treat scores as practice feedback.

Voice practice uses the installed Windows voices. Use headphones to prevent the interviewer's voice from feeding back into the microphone.

### Review and export

Search **Sessions** by role or company and filter by session type. Edit an active call without losing the transcript or resume with audio off. Open a past call to review answers, generate notes and ask follow-ups. Add a rating, reason and comments or star useful answers. Text exports include feedback. Verify names, decisions and dates against the transcript because long sessions can exceed the model's context.

## Overlay and shortcuts

![Compact floating toolbar showing audio controls, Answer, Screenshot, Chat and the latest transcript line](docs/screenshots/bars.png)

Drag the top bar to move the overlay. The chevron toggles the answer panel. **⤢** opens the full transcript and **Coach** returns to the compact view. Use **Next display** to move between monitors. Perch remembers text size and opacity.

| Action | Result |
| --- | --- |
| Click **Perch** or minimize | A draggable bird replaces the window. A red dot indicates active audio. |
| Click the bird | Restores the session. Right-click for **Stop audio**, **Hide icon** or **Quit Perch**. |
| Close the window | Quits Perch completely, including the floating bird and audio. |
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
| NVIDIA speech | English clips up to about 12 seconds from each enabled source. A request can finish after capture stops. |
| NVIDIA answers | Prompts, session title, transcript excerpts, selected reference text and submitted OCR text. This includes notes, feedback and mock interviews. |
| Saved sessions and Library | Windows profile encryption protects saved sessions and Library entries under `%APPDATA%\Perch`. Exports are plain text. |
| Remembered credentials | Electron safeStorage protects credentials under the Windows profile. Keep keys out of documents, screenshots and Git. |

Deleting a Library document cannot remove text already included in responses or exports. Optional meeting alerts watch microphone activity for supported apps while Perch runs. Detection can miss calls and never starts capture automatically.

**Screen sharing** — Perch asks Windows to exclude its windows from supported captures. Opacity only changes appearance. Capture paths differ and dialogs, menus or notifications may remain visible. Test the receiving participant's view with non-sensitive content. A local screenshot alone cannot confirm the remote view. Share only the required app window when possible.

## Encrypted folder sync

In Settings choose a passphrase of at least 12 characters, click Choose folder and sync, then select a private, dedicated OneDrive or other synchronized folder. Repeat on each device after the cloud client finishes transferring files. Use the same passphrase every time. Perch merges saved sessions and documents on demand. Each device maintains a separate encrypted file. The most recently edited version wins, and deletions propagate when you sync. Keep device clocks accurate and back up before syncing. Other devices and your cloud provider may retain older copies. Version 1.2 attempts to encrypt older records on read. Preferences and plain text exports are outside this protection. Temporary sessions, preferences, audio and keys are excluded.

## Updates

Automatic updates are enabled by default in packaged builds. Perch checks GitHub at startup and hourly, downloads the installer for the installed edition and stages it for the next quit. Choose **Restart to install update** in Settings to apply it now. Turn off automatic updates to prevent installation on exit. If the repository is private, save a fine-grained GitHub token restricted to this repository with read-only Contents access. **Remove access** deletes the saved token. Manual check and download remain available. Local builds are unsigned.

Quit Perch before updating. To switch editions, uninstall the current edition through Windows Installed apps first. Uninstalling retains your profile.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| GitHub shows 404 | Sign in with repository access. An NVIDIA key cannot grant GitHub access. |
| Microphone is silent | Allow desktop microphone access in Windows, confirm the input and enable Microphone in the session. |
| Other speaker is missing | Match the output device to the meeting app. If it disconnects, accept the retry with the Windows default. |
| Duplicate or inaccurate lines | Use headphones, confirm the speech language and reduce background noise. Small models can miss names and technical terms. |
| Auto-answer stays idle | Try a finalized system-audio question and pause. Microphone-only practice uses separate controls. Try Ctrl+Enter. |
| Transcription works but answers fail | Check connectivity, NVIDIA key and model access. Choose local models in Settings or select a working NVIDIA model. |
| Cloud speech stops | Check connectivity and reconnect the source. Check speech access with **Test NVIDIA speech**, or switch to local speech. |
| Screen text is empty | Move the pointer to the right display, enlarge the text and retry. Paste the question manually for complex layouts. |
| Perch ignores clicks | Press Ctrl+Shift+M to exit click-through. Relaunch if another app owns the shortcut. |
| A session will not save | Export before leaving. Back up older entries before deleting them to free local storage. |

## Career workspace

Open **Career** from the sidebar.

- **Resume** saves a structured résumé locally. Use **Print / PDF** to print or choose Microsoft Print to PDF. **Add to Library** opens an editable reference document for future sessions.
- **Jobs** browses remote listings from Remotive on request. Filter by role, company or location, open the original listing, and save jobs to track status and notes. You can also add an HTTPS listing manually. Applying happens on the listing website.
- **Headshot** crops an existing photo locally. Choose a photo, adjust zoom, drag the preview, then save the crop or download a JPEG. This tool does not generate a new AI portrait.

The job feed requires internet and credits Remotive. Résumés, saved jobs and saved crops remain in the local profile.

## Current limits

The live voice pipeline combines streaming text generation, Windows speech synthesis and continuous recognition. Interruptions depend on recognized speech and may lag. It does not reproduce a third-party hosted speech-to-speech model. Automatic updates install on exit or after an approved restart.

## Development

### Run from source

Use Windows x64, 64-bit Python 3.12 on PATH and at least 3 GB for the development runtime and models. Setup needs internet access. Run in PowerShell.

```powershell
git clone https://github.com/PiyushAnand2006/Perch-AI.git
Set-Location Perch-AI
python setup.py
# Optional, for local model development and legacy bundled builds
python setup.py --models
& '.\Start Perch.cmd'
```

Setup downloads runtime dependencies under `.runtime`. Use `--models` for optional local development models. With Node.js installed, `npm start` also launches the prepared runtime.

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
python test_voice.py
python test_cloud_segments.py
node --test test_services.cjs test_nvidia_models.cjs test_auto_updates.cjs test_answers.cjs
.\.runtime\electron\electron.exe conversation_smoke.cjs
.\.runtime\electron\electron.exe voice_smoke.cjs
.\.runtime\electron\electron.exe smoke.cjs --layout
.\.runtime\electron\electron.exe smoke.cjs
```

The Windows voice integration test plays two tones and synthesized speech. It requires the David and Zira OneCore voices. The voice smoke test opens the microphone and injects transcript events during playback. Run audio tests sequentially in a quiet room.

Python tests cover speech, document handling and engine behavior. Service tests cover sync and download integrity. The layout test uses a sample response. The full smoke test exercises local generation. Simulated provider responses cannot verify a live API key.

See [hardware checks](PERCH.md#hardware-checks) for real microphone, loopback and capture tests. Use a quiet environment with permission to capture both sources. Check the receiving device separately for each meeting app and sharing mode.

### Build Windows installers

Install 7-Zip and the Microsoft Visual C++ x64 runtime. After source setup, run these commands from the repository root in a clean checkout.

```powershell
python -m pip install Pillow
python build_windows.py  # default Web installer, no bundled models
python build_windows.py --lite
python build_windows.py --offline  # legacy local-only packaging option
python verify_setup.py Web
# Uninstall the temporary Test Lite copy before verifying Lite.
python verify_setup.py Lite
python verify_setup.py Offline
```

Installers and checksums appear under `release/<version>`. Verification installs temporary copies under `release` without registering shortcuts. Run each test copy's `Uninstall.exe` after checking it. Keep runtime files, credentials, profiles and personal exports out of commits.
