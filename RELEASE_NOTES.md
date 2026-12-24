# Perch AI 1.5.0

[Download Web Setup for Windows x64](https://github.com/PiyushAnand2006/Perch-AI/releases/download/v1.5.0/Perch-Web-Setup-1.5.0-x64.exe) | [SHA-256 checksum](https://github.com/PiyushAnand2006/Perch-AI/releases/download/v1.5.0/Perch-Web-Setup-1.5.0-x64.exe.sha256)

Perch 1.5.0 connects follow-up questions to earlier replies and gives you more control over how live answers appear.

## Follow the conversation

- Ask about a numbered point by voice or text. For example, after comparing two approaches, ask about the downside of the latter.
- Perch uses recent microphone replies and earlier suggestions to interpret follow-ups. Select an older answer to direct a typed question to it.
- Independent questions start a new topic. Clearing a transcript or ending a session invalidates the local model's cached turn.

## Choose how answers appear

- Select **Script + bullets**, **Full script** or **Bullet points** when starting a session.
- Enable STAR for behavioral questions. Add a real example to give the model facts to draw from.
- Coding prompts request an approach, code, complexity and a test. System design answers display recognized data paths as diagrams.
- Formatting appears while the answer streams, without a second AI request.

## Faster live replies

Perch processes system and app audio in 40 ms frames in fast mode. The Quick setting waits 120 ms after recognition. Existing pause preferences are preserved. If NVIDIA speech is delayed and a local transcript is available, Perch can use it after 700 ms. The NVIDIA model picker ranks time to first answer text.

## Install or upgrade

The Web installer is the only Windows download for this release. Select NVIDIA API mode to skip model downloads or choose local models during setup. You can switch later in Settings. Existing Web installations with automatic updates enabled can install on exit. Finish active sessions before restarting. See the [installation and checksum guide](https://github.com/PiyushAnand2006/Perch-AI/blob/v1.5.0/README.md#download-and-install).

## Verification and limitations

The Windows build was tested with 50 automated checks, desktop conversation tests and synthetic local and NVIDIA prompts. Model quality, formatting and latency vary. Verify names, numbers, code and diagram connections. Follow-up detection works best in English. Cloud-only speech requires an online response. The installer is unsigned. Use the checksum to verify the downloaded file.
