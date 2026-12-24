# Perch for Windows

See [app capture, voice grouping and encrypted account sync](README.md#new-in-130) and [live voice practice](README.md#mock-interviews) for the current audio and sync controls.

For Windows x64, use [Web setup](README.md#download-and-install). Choose NVIDIA API mode or download local speech and Qwen models during setup. Change modes later under Settings → Operating mode. Local models are stored separately from the app and retained across updates.

The **Start Perch.cmd** development launcher uses Python 3.12 from PATH. Perch is independent of the ParakeetAI installation and account.

## First session

1. Open **Library** and paste your résumé or import a text-based PDF, DOCX, TXT or Markdown document. Check the extracted text. The importer reads up to 30 PDF pages and keeps the first 30,000 characters per document.
2. Choose **New session** for an interview or meeting, or **Mock interview** for spoken practice. Enter a role, add context and select relevant documents. Turn off saving for a temporary session.
3. With participants' permission, turn on **Microphone** for your voice and **System audio** for the other side. The latter hears all audio on the chosen output, including other apps. Headphones help keep voices separate. Both sources start off. You can test without audio by adding a line as Other.
4. **Auto-answer** waits for finalized system speech and a short pause. It waits for an active request to finish and allows 450 ms after manual submission in fast mode, or five seconds with fast mode off. Resumed system speech cancels a pending trigger. Stopping a source saves the last words without treating that forced stop as a question. Use **Answer** or Ctrl+Enter to ask directly. Esc stops generation. In a mock interview, add your response, then choose **Get feedback** or **Next question**.
5. **Read screen** uses Windows OCR on the screen containing the pointer, including visible app windows. Review the extracted text before asking. Optional diagram descriptions require a separate local Ollama with gemma3:4b. Live sessions open in an always-on-top overlay. **Overlay** switches between this layout and the regular window. **Opacity** changes appearance only. Perch asks Windows to exclude the app window from supported screen captures in both layouts. Verify the actual sharing preview before relying on this. Other capture paths, separate system dialogs and notifications may be visible.
6. **End session** opens review. Generate notes, ask follow-ups, or export a text copy. Temporary sessions disappear when closed. Search the dashboard by role or company. Under **Active calls**, edit setup without losing the transcript or resume with audio off. Under **Past calls**, open a saved review.

## Version 1.2.0

See [new features and usage](README.md#settings-and-review-tools).

## Version 1.1.0

Local speech is available as a separate download. Choose one language in Settings before entering the call. NVIDIA speech remains English only.

- Choose a résumé from Library, select additional documents, and import a job description or agenda from a text-based PDF, DOCX, Markdown or text file. Review the 3,000-character context before starting.
- Answer length, tone, format, language, STAR and paragraph filler preferences carry over to new sessions. Instructions, résumé selection and reference documents stay session-specific. Answer language is independent of speech language.
- Choose NVIDIA Gemma 3 12B or 4B for text responses in Settings. These choices require a compatible NVIDIA account. For local answers use Qwen in the Offline edition.
- Use the arrows to review suggestions, the count to switch between all and one, and Copy to copy the selected or most recent answer. Clear in this toolbar removes answers and notes after confirmation. It leaves spoken lines intact. Feedback in a completed session records a rating, reason, comment and starred answers locally, including them in exports.
- A failed selected audio device can be retried once using the Windows default after confirmation. Click Next display to move the overlay. Perch remembers opacity and text size.
- Global shortcuts are optional in Settings. While enabled in a visible pinned call, Ctrl+Shift+Space opens chat, Ctrl+Enter answers, Ctrl+Shift+Enter and Ctrl+Alt+Enter read screen text locally, and Ctrl+H hides. Ctrl+Left/Right browses answers, Ctrl+Up/Down scrolls, Ctrl+Backspace confirms clearing answers, and Ctrl+Shift+Backspace confirms clearing the transcript. These combinations can override other apps. Ctrl+Shift+H still restores Perch.

## Floating button and overlay

Perch uses Windows tool windows with no taskbar button or notification area icon. It remains listed in Task Manager. Click **−** on the dashboard or **Perch** on the floating toolbar to minimize to a draggable bird at the top of the screen. Click the bird to restore the same session. A red dot indicates active audio. Right-click the bird for **Stop audio**, **Hide icon** or **Quit Perch**. The context menu may appear in screenshots.

- **Close** quits Perch completely, including the floating bird and audio. Use the minus button to keep the session open as a bird.
- **Ctrl+Shift+H** hides the window or bird completely without stopping live audio. Use the shortcut again or launch **Start Perch.cmd** to restore the window. Ctrl+Shift+Space also toggles visibility unless the global call keys are active.
- **Ctrl+Shift+Arrow** moves a visible pinned overlay by 40 pixels. A shortcut may be unavailable when another app has claimed it.
- **Click-through** or **Ctrl+Shift+M** sends clicks to the window underneath. Press the shortcut again or run the launcher to regain control.
- Live calls open with two floating bars. Drag the top bar to move them. The monitor and microphone buttons control audio. **Answer** opens suggestions, **Screenshot** reads screen text locally for review, and **Chat** opens the text box. Shortcuts shown on the bar work while Perch has focus. The timer shows elapsed time.
- The chevron toggles the answer panel. **⤢** opens the full transcript and controls. **Coach** returns to the panel. **•••** offers click-through, hide and end session. Mock interviews start in full view.
- Mock interviews support mixed, technical, behavioral and coding questions. Choose 3–12 questions. **Get feedback** requests a score and suggestions on the current response. **Debrief** reviews the session. These are model-generated coaching suggestions.

## NVIDIA answers and optional speech recognition

For text-only use of NVIDIA, keep **Speech engine** set to **Local**, select **NVIDIA** for **Answer engine**, enter an NVIDIA API key and save. This sends the prompt, title, selected reference text and transcript excerpts to NVIDIA's chat endpoint for Gemma 3 12B or 4B. It applies to automatic answers, typed questions, notes, feedback and mock interviews. Screenshot text is included if submitted. Get permission before sharing meeting or document content. For offline answers choose **Local · Qwen** in the Offline edition.

Get an API key from [NVIDIA Parakeet CTC](https://build.nvidia.com/nvidia/parakeet-ctc-1_1b-asr/api). In **Settings → Transcription**, choose **NVIDIA Parakeet**, paste the key and save. Perch encrypts it using Electron safeStorage in the current Windows profile. **Remove key** deletes the stored credential and returns to local transcription. Revoke a key through NVIDIA if it has been exposed.

With NVIDIA speech enabled, local English speech models can supply partial text. With fast replies enabled, Perch uses a local transcript if a system audio clip takes longer than 700 ms to transcribe. Perch sends English speech clips of up to about 12 seconds from each enabled source to NVIDIA over HTTPS for final recognition. That includes other sounds on the selected output. Get permission for cloud processing first. Turning off session saving does not turn off transmission. Network or API errors fall back to local speech when installed. Without it, reconnect after resolving the error. Stopping a source may leave a request already in flight. The answer provider is independent.

## Data and limits

- Small Vosk models and Qwen2.5 1.5B run on the CPU. Local mode requires no API keys. Verify generated statements. Speech accuracy depends on accent, audio quality and vocabulary. The assistant uses excerpts of context and recent transcript text. Long calls can have incomplete summaries.
- Perch keeps audio buffers in memory. Saved sessions and documents use Windows profile encryption. Preferences use local storage in the Windows user profile, normally under %APPDATA%\Perch. Removing a document does not remove references in prior generated answers. Export important sessions before clearing data. If storage fills up, export before leaving.
- Meeting alerts are optional and work while Perch is running. They use Windows microphone activity for selected browsers and meeting apps. They can miss calls. Detection never starts capture.
- This is a standalone implementation of the main workflows. It does not include cloud login, subscription handling, the vendor's models, online job scraping, native echo cancellation or unattended installation of unsigned updates.

## Hands-free practice

Start a mock interview, use headphones and enable Hands-free and the microphone. Finalized speech followed by a two-second pause advances the interview. Detected speech can interrupt spoken questions. The final turn requests a debrief. Disable Hands-free to return to manual turns. Speech recognition, answer generation and Windows speech synthesis run in sequence. Installed voice support varies by language.

## Encrypted folder sync

In Settings choose a passphrase of at least 12 characters, click Choose folder and sync, then select a private, dedicated OneDrive or other synchronized folder. Repeat on each device after the cloud client finishes transferring files. Use the same passphrase every time. Perch merges saved sessions and documents on demand. Each device maintains a separate encrypted file. The most recently edited version wins, and deletions propagate when you sync. Keep device clocks accurate and back up before syncing. Other devices and your cloud provider may retain older copies. Local sessions and documents use separate Windows profile encryption. Temporary sessions, preferences, audio and keys are excluded.

## Updates

Open Releases in Settings to use your GitHub account in a browser. For in-app checks of this private repository, supply a fine-grained GitHub token restricted to this repository with read-only Contents access. Check now verifies access. Only select Remember if you want Windows to protect a saved copy for startup checks. Remove access deletes it from this device. No update request runs at startup unless enabled. Downloads use the matching edition and are checked against the size and SHA-256 digest returned by GitHub. Confirm the installer source and quit Perch before manually running it. A digest check does not establish publisher identity.

## Restore and test

For a new Windows x64 checkout, install 64-bit Python 3.12 and run `python setup.py` from the project folder. Allow at least 3 GB for Electron, Python libraries and model files. Then launch **Start Perch.cmd**. With Node installed, `npm start` also works.

Run `node --test test_services.cjs` for sync and update integrity. Run `python test_app.py` for document import, synthesized speech and silent loopback tests. Run `.runtime\electron\electron.exe smoke.cjs` from PowerShell for an isolated test profile with generated questions and answers. The smoke test replaces that test profile's session data. It does not open recording devices.


## Hardware checks

Run these commands from PowerShell in the project directory. Each uses an isolated temporary session and saves no transcript or audio.

- `.runtime\electron\electron.exe hardware.cjs --voice` opens the real microphone for 12 seconds. Read the rotating sample question at the cue. The check looks for topic words in the final transcript.
- `.runtime\electron\electron.exe hardware.cjs` opens the microphone and speaker loopback, plays a synthetic question, checks that an automatic answer starts before stopping audio, and looks for relevant words in a single answer. Review answer quality separately.
- `.runtime\electron\electron.exe hardware.cjs --privacy` uses a synthetic marker, temporarily disabling protection on the test window for the positive control. It compares desktop capture pixel counts in memory. This tests the local Electron capture path only.

## Sharing checks on this PC

| Path | Evidence | Limit |
|---|---|---|
| Meet, Teams and Zoom in Chrome | Each service's Entire Screen thumbnail showed the green backing window instead of the protected magenta test window. | Canceled before broadcasting. These are three previews using the same Chrome picker. Native clients and remote viewers were not tested. |
| OBS Studio 33.0.3, Display Capture | Loaded the Windows capture source in libobs on the 1920 × 1200 display. Automatic DXGI and Windows Graphics Capture each showed 28,998 marker pixels with protection off and zero in both protected samples. | The test checked rendered frames in memory, without streaming or saving images. |

To reproduce the OBS checks with a separately installed portable OBS 33.0.3 build under .runtime/obs, run `.runtime\electron\electron.exe hardware.cjs --privacy --obs=0` and repeat with `--obs=2`. The [OBS harness](obs_check.py) uses the matching 33.0.3 Windows x64 native libraries under .runtime/obs. For a manual preview, `hardware.cjs --preview` opens a temporary magenta test window with a green control underneath for up to 12 minutes. Close it to end the test.

For a participant check, `smoke.cjs --layout --meet` puts a sample coach over a separate green LIVE clock. Confirm that the presenter sees the coach while the participant sees only the advancing clock in that area. Discard the result if the coach disappears locally or the test reports a state change.

Capture protection depends on Windows and the capture path. Check the received video before relying on it. Sharing only the needed application window reduces accidental exposure of other desktop content.
