"""Integration checks using synthetic Windows voices and two short playback processes."""
import subprocess
import sys
import tempfile
import threading
from unittest.mock import patch
import time
import wave
from pathlib import Path

import engine
from app_audio import AppStream, process_stamp

np = engine.np


def check_apps(folder):
    chunks = []
    players = []
    try:
        for hz in [440, 880]:
            file = folder / f"{hz}.wav"
            with wave.open(str(file), "wb") as f:
                f.setparams((1, 2, 44100, 0, "NONE", ""))
                f.writeframes((np.sin(np.arange(88200)*2*np.pi*hz/44100)*1200).astype("<i2").tobytes())
            players.append(subprocess.Popen([sys.executable, "-c",
                "import winsound,sys;input();winsound.PlaySound(sys.argv[1],winsound.SND_FILENAME);sys.stdin.read()",
                str(file)], stdin=subprocess.PIPE))
        pid = players[0].pid
        def receive(data, *_):
            chunks.append(data)
            return None, 0
        with AppStream(f"app:{pid}:{process_stamp(pid)}", receive) as stream:
            for p in players:
                p.stdin.write(b"\n")
                p.stdin.flush()
            time.sleep(2.8)
            assert stream.is_active()
            players[0].stdin.close()
            players[0].wait(5)
            time.sleep(.8)
            assert stream.failure and "closed" in str(stream.failure)
        signal = np.frombuffer(b"".join(chunks), dtype="<i2")[::2]
        spectrum = abs(np.fft.rfft(signal))
        freqs = np.fft.rfftfreq(len(signal),1/44100)
        power = [max(spectrum[abs(freqs-f)<4]) for f in (440,880)]
        print("Selected and unrelated tone peaks:",power)
        assert power[0]>1e5 and power[1]<power[0]*0.02
    finally:
        for p in players:
            p.stdin.close()
            p.wait(6)


def check_voices(folder):
    engine.vosk.SetLogLevel(-1)
    spk = engine.vosk.SpkModel(str(engine.ROOT / "vosk-model-spk-0.4"))
    rec = engine.vosk.KaldiRecognizer(engine.vosk.Model(str(engine.ROOT / "vosk-model-small-en-us-0.15")),16000)
    rec.SetSpkModel(spk)
    groups = engine.SpeakerGroups()
    labels = []
    script = folder / "voices.ps1"
    script.write_text(r"""
$ErrorActionPreference="Stop"
$voice=New-Object -ComObject SAPI.SpVoice
$token=New-Object -ComObject SAPI.SpObjectToken
$token.SetId("HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech_OneCore\Voices\Tokens\MSTTS_V110_enUS_"+$args[0])
$voice.Voice=$token
$file=New-Object -ComObject SAPI.SpFileStream
$file.Format.Type=18
$file.Open($args[1],3,$false)
$voice.AudioOutputStream=$file
$voice.Speak($args[2]) | Out-Null
$file.Close()
""")
    for i,name in enumerate(["DavidM","ZiraM","DavidM","ZiraM"]):
        path = folder / f"{i}.wav"
        text = ["How do you handle a difficult technical decision when the team cannot agree?",
                "We can review the project plan and discuss the possible alternatives tomorrow."][i//2]
        subprocess.run(["powershell.exe","-NoProfile","-File",str(script),name,str(path),text],check=True)
        with wave.open(str(path)) as f:
            assert f.getframerate()==16000
            rec.AcceptWaveform(f.readframes(f.getnframes()))
        result=engine.json.loads(rec.FinalResult())
        labels.append(groups.identify(result))
        print(name, labels[-1], result.get("spk_frames"),result["text"])
        rec.Reset()
    assert labels==[1,2,1,2],labels

    # Retry the first synthetic question through the real preview recognizer
    # with a simulated provider outage. No test audio leaves the computer.
    with wave.open(str(folder/"0.wav")) as f:
        sample = np.frombuffer(f.readframes(f.getnframes()) + bytes(32000),dtype="<i2")
    events=[]
    with patch.object(engine,"parakeet",side_effect=ValueError("NVIDIA HTTP 503")):
        engine.cloud_speech(np.array_split(sample,43),lambda k,**d:events.append((k,d)),
                            "test",engine.SpeakerGroups(),threading.Event())
    recovered=" ".join(d["text"] for k,d in events if k=="final")
    print("Offline recovery:",recovered)
    assert "technical decision" in recovered and any(k=="partial" for k,d in events)
    assert any(k=="final" and d["speaker"]==1 for k,d in events)

    # Feed real app audio through the same pipeline used by the desktop app.
    engine.model = engine.vosk.Model(str(engine.ROOT/"vosk-model-small-en-us-0.15"))
    player = subprocess.Popen([sys.executable, "-c",
        "import winsound,sys;input();winsound.PlaySound(sys.argv[1],winsound.SND_FILENAME);sys.stdin.read()",
        str(folder/"0.wav")], stdin=subprocess.PIPE)
    device=f"app:{player.pid}:{process_stamp(player.pid)}"
    stop=threading.Event()
    events=[]
    def on_event(kind, **data):
        if kind=="listening":
            player.stdin.write(b"\n")
            player.stdin.flush()
        if kind=="error" or kind=="final" and data["text"]:
            events.append((kind,data))
            stop.set()
    timer=threading.Timer(35,stop.set)
    timer.start()
    try:
        with patch.object(engine,"emit",on_event):
            engine.capture("system",device,"check",stop,speakers=True,fast=True)
    finally:
        timer.cancel()
        player.stdin.close()
        player.wait(10)
    print("App speech result",events)
    assert events and events[0][1].get("speaker")==1 and "technical" in events[0][1]["text"]
    with patch.object(engine,"emit") as emit:
        engine.capture("system",device,"stale",threading.Event())
        assert emit.call_args.kwargs["deviceFailed"] is False
        assert all(call.args[0]!="listening" for call in emit.call_args_list)


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as tmp:
        check_apps(Path(tmp))
        check_voices(Path(tmp))
