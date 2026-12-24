import io
import subprocess
import tempfile
import threading
import unittest
import wave
from pathlib import Path
from unittest.mock import MagicMock, patch

import engine


class AppTests(unittest.TestCase):
    def test_speaker_threshold_and_resume(self):
        groups = engine.SpeakerGroups(3)
        def speaker(vec, frames=150):
            return groups.identify({"spk":vec,"spk_frames":frames})
        self.assertIsNone(speaker([1,0],10))
        self.assertIsNone(speaker([0,0]))
        self.assertEqual(speaker([1,0]),4)
        self.assertEqual(speaker([0,1]),5)
        self.assertEqual(speaker([1,.04]),4)

    def test_cancelled_followup_never_generates(self):
        flag=threading.Event()
        flag.set()
        with patch.object(engine,"generate") as generate, patch.object(engine,"emit") as emit:
            engine.after_generation(None,{"id":"old"},flag)
            generate.assert_not_called()
            emit.assert_called_once_with("done",id="old",cancelled=True)

    def test_bilingual(self):
        self.assertEqual(engine.best_text([{"text":"yes","result":[{"conf":0.4}]},{"text":"हाँ","result":[{"conf":0.99}]}]),"हाँ")

    def test_cleanup(self):
        np=engine.np
        f=engine.AudioFilter()
        tone=np.random.default_rng(42).integers(-5000,5000,1600,dtype=np.int16)
        f.process("system",tone)
        self.assertLess(np.max(np.abs(f.process("mic",tone//2))),3)
        self.assertLess(np.max(f.process("mic",np.full(1600,30))),10)

    def test_speaker_session_continuity(self):
        first=engine.session_speakers("session-a",0)
        self.assertEqual(first.identify({"spk":[1,0],"spk_frames":150}),1)
        reconnected=engine.session_speakers("session-a",1)
        self.assertIs(first,reconnected)
        self.assertEqual(reconnected.identify({"spk":[1,.02],"spk_frames":150}),1)
        other=engine.session_speakers("session-b",0)
        self.assertIsNot(first,other)
        self.assertNotIn("session-a",engine.speaker_sessions)
        engine.speaker_sessions.clear()

    def test_microphone_channels_and_gain(self):
        np=engine.np
        signal=np.array([100,-100,200,-200]*400,dtype=np.int16)
        stereo=np.column_stack((signal,-signal)).astype(np.int16).tobytes()
        self.assertTrue(np.all(engine.mono_samples(stereo,2,True)==signal))
        self.assertTrue(np.all(engine.mono_samples(stereo,2,False)==0))
        level=engine.MicrophoneLeveler()
        for _ in range(30):
            boosted=level.process(signal)
        self.assertGreater(np.max(boosted),np.max(signal))
        self.assertLessEqual(level.gain,4)
        self.assertTrue(np.all(level.process(np.zeros(1600,dtype=np.int16))==0))

    def test_meeting_activity_changes(self):
        activity=engine.MeetingActivity()
        self.assertIsNone(activity.update({"zoom"}))
        self.assertEqual(activity.update({"zoom"}),({"zoom"},set()))
        self.assertIsNone(activity.update({"zoom","chrome"}))
        self.assertEqual(activity.update({"zoom","chrome"}),({"chrome"},set()))
        self.assertIsNone(activity.update({"chrome"}))
        self.assertEqual(activity.update({"chrome"}),(set(),{"zoom"}))
        self.assertIsNone(activity.update(set()))
        self.assertEqual(activity.update(set()),(set(),{"chrome"}))

    def test_fallback(self):
        data=dict(id="f",cloud=True,key="mock",fallback=True,action="answer",
                  title="Example",transcript="Hello",context="",question="Hi?")
        with patch.object(type(engine.ANSWER_MODEL),"is_file",return_value=True), patch.object(engine,"nvidia_answer",side_effect=TimeoutError), patch.object(engine,"emit") as emit, patch.object(engine,"llm") as model:
            model.create_chat_completion.return_value=[{"choices":[{"delta":{"content":"Hello"}}]}]
            engine.generate(data,threading.Event())
            emit.assert_any_call("fallback",id="f")
            emit.assert_any_call("token",id="f",text="Hello")
            self.assertEqual(sum(c.args==("done",) for c in emit.call_args_list),1)

    def test_language_packs(self):
        for language in ("hi","es","fr","de"):
            recognizer = engine.vosk.KaldiRecognizer(engine.speech_model(language),16000)
            recognizer.AcceptWaveform(bytes(32000))
            self.assertEqual(engine.json.loads(recognizer.FinalResult())["text"],"")

    def test_missing_selected_device(self):
        with patch.object(engine, "model", object()), patch.object(engine.pa, "PyAudio") as audio, patch.object(engine, "emit") as emit:
            audio.return_value.get_device_info_by_index.side_effect = OSError("unplugged")
            engine.capture("mic", "9", "test", threading.Event())
            self.assertTrue(emit.call_args.kwargs["deviceFailed"])
            audio.return_value.get_default_input_device_info.assert_not_called()

    def test_keep_meeting_answers_focused(self):
        data=dict(action="meeting",title="Call",context="",transcript="Hello",question="Capital of France?")
        system,user=engine.messages(data)
        self.assertIn("only when requested",system["content"])
        self.assertTrue(user["content"].endswith(data["question"]))
        data.update(action="notes",question="")
        system,user=engine.messages(data)
        self.assertIn("Write concise meeting notes",user["content"])

    def test_live_prompt_and_local_preparation(self):
        data=dict(fast=True,action="answer",title="Role",style="Formal",language="French",
                  instructions="Use an example",context="Reference",transcript="Other: How do you prioritize?",
                  question="How do you prioritize?")
        system,user=engine.messages(data)
        self.assertEqual(user["content"].count(data["question"]),1)
        for part in ("French","Formal","Use an example"):
            self.assertIn(part,system["content"])
        with patch.object(engine,"llm") as model, patch.object(engine,"emit") as emit, \
             patch.object(Path,"is_file",return_value=True):
            engine.prepare_local(dict(data,cloud=True))
            engine.prepare_local(dict(data,action="notes"))
            model.create_chat_completion.assert_not_called()
            engine.prepare_local(data)
            self.assertEqual(model.create_chat_completion.call_args.kwargs["max_tokens"],1)
            emit.assert_not_called()

    def test_followup_prompt_reuse_only_within_one_chain(self):
        data=dict(sessionId="room",parentId="a",fast=True,action="answer",memory="Previous reply",
                  title="Sales",context="",transcript="",question="What about that?")
        prompt=engine.messages(data)
        previous=("room","a",prompt,"Prior suggestion","")
        chain=engine.continued_prompt(data,prompt,previous)
        self.assertEqual(chain[-2],dict(role="assistant",content="Prior suggestion"))
        self.assertEqual(chain[-1]["content"],data["question"])
        for changes in (dict(sessionId="other"),dict(parentId="b"),dict(spoken=True),
                        dict(context="New material"),dict(focus="option"),dict(memory="")):
            self.assertIs(engine.continued_prompt(dict(data,**changes),prompt,previous),prompt)

    def test_explicit_point_and_layout(self):
        data=dict(fast=True,action="answer",format="Script + bullets",title="Developer",
                  context="",transcript="Other: Why the second option?",question="Why the second option?",
                  memory="First: backup, second: archive",focus="archive",resolved="Why archive?")
        system,user=engine.messages(data)
        self.assertIn("bullets",system["content"])
        self.assertIn("Why archive?",user["content"])
        self.assertNotIn("backup",user["content"])

    def test_unrelated_previous_question_does_not_distract_local_model(self):
        data=dict(fast=True,action="answer",title="Role",context="",
                  transcript="Other: Explain the payroll system.",
                  question="How would you teach a beginner to swim?")
        self.assertNotIn("payroll",engine.messages(data)[1]["content"])
        for question in ["What about security?", "How would you check that it works?", "Why?"]:
            self.assertIn("payroll",engine.messages(dict(data,question=question))[1]["content"])
        self.assertIn("payroll",engine.messages(dict(data,action="meeting"))[1]["content"])

    def test_quick_nvidia_settings_only_for_live_lightning(self):
        data=dict(fast=True,cloud=True,action="meeting",id="abc",key="sample",title="Review",
                  context="",question="What is the schedule?",transcript="",
                  nvidiaModel="nvidia/nemotron-3.5-lightning-30b-a3b")
        with patch.object(engine.chat_client,"post") as post, patch.object(engine,"emit"):
            response=post.return_value.__enter__.return_value
            response.status_code=200
            response.iter_lines.return_value=[b'data: [DONE]']
            engine.nvidia_answer(data,threading.Event())
            self.assertFalse(post.call_args.kwargs["json"]["chat_template_kwargs"]["enable_thinking"])
            for override in [dict(fast=False),dict(action="notes"),dict(nvidiaModel="other")]:
                engine.nvidia_answer(dict(data,**override),threading.Event())
                self.assertNotIn("chat_template_kwargs",post.call_args.kwargs["json"])

    def test_answer_preferences(self):
        system, user = engine.messages(dict(action="answer", title="Test", context="Resume",
            style="Formal. Bullet points", instructions="Use examples", language="Spanish",
            transcript="Hello", question="How?"))
        for part in ("Formal", "Bullet points", "Spanish", "Use examples"):
            self.assertIn(part, system["content"])
        self.assertIn("Resume", user["content"])

    @patch.object(engine, "emit")
    @patch.object(engine.chat_client, "post")
    def test_cloud_answers(self, post, emit):
        data = dict(id="t", cloud=True, key="test-key", title="Interview",
                    context="", action="answer", question="Capital?", transcript="France")
        response = post.return_value.__enter__.return_value
        response.status_code = 200
        response.iter_lines.return_value = [b'data: {"choices":[{"delta":{"content":"Paris"}}]}', b'data: [DONE]']
        engine.generate(data, threading.Event())
        req = post.call_args.kwargs
        self.assertFalse(req["allow_redirects"])
        self.assertNotIn("files", req)
        self.assertNotIn(data["key"], str(req["json"]))
        self.assertEqual(req["json"]["model"],"google/gemma-3-12b-it")
        data["smallModel"] = True
        engine.generate(data, threading.Event())
        self.assertEqual(post.call_args.kwargs["json"]["model"],"google/gemma-3-4b-it")
        emit.assert_any_call("token", id="t", text="Paris")
        response.status_code = 401
        engine.generate(data, threading.Event())
        emit.assert_any_call("error", id="t", message="NVIDIA HTTP 401. Check your API key.")
        emit.assert_called_with("done", id="t", cancelled=False)

    @patch.object(engine.requests, "post")
    def test_parakeet(self, post):
        post.return_value.status_code = 200
        post.return_value.json.return_value = {"text": "Test sentence"}
        self.assertEqual(engine.parakeet(bytes(32000), "test"), "Test sentence")
        req = post.call_args.kwargs
        self.assertFalse(req["allow_redirects"])
        self.assertEqual(req["headers"]["Authorization"], "Bearer test")
        with wave.open(io.BytesIO(req["files"]["file"][1])) as audio:
            self.assertEqual(audio.getparams()[:4], (1, 2, 16000, 16000))
        post.return_value.status_code = 401
        self.assertRaises(ValueError, engine.parakeet, bytes(64), "invalid")

    def test_document(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sample.txt"
            path.write_text("Data analyst", encoding="utf8")
            self.assertEqual(engine.document(path), "Data analyst")

    def test_speech(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "voice.wav"
            script = """Add-Type -AssemblyName System.Speech
$s=New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SetOutputToWaveFile($args[0],(New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,16,1)))
$s.Speak('What is your name and where do you live')
$s.Dispose()"""
            ps = Path(folder) / "speech.ps1"
            ps.write_text("$ErrorActionPreference='Stop'\n" + script)
            subprocess.run(
                ["powershell.exe", "-NoProfile", "-File", str(ps), str(path)],
                check=True,
            )
            with wave.open(str(path)) as wav:
                self.assertEqual(wav.getframerate(), 16000)
                engine.model = engine.vosk.Model(
                    str(engine.ROOT / "vosk-model-small-en-us-0.15")
                )
                raw = wav.readframes(wav.getnframes())
                self.assertIn("name", self.simulate("mic", raw))
                self.assertEqual("", self.simulate("system", b""))

    def simulate(self, source, raw):
        stop = threading.Event()
        fake = MagicMock()
        device = {
            "defaultSampleRate": 16000,
            "maxInputChannels": 1,
            "index": 1,
            "isLoopbackDevice": source == "system",
        }
        fake.get_device_info_by_index.return_value = device

        def open_stream(**kwargs):
            stream = MagicMock()
            stream.__enter__.return_value = stream
            if source == "mic":
                chunks = iter(raw[i:i+3200] for i in range(0,len(raw),3200))
                remaining = []
                def available():
                    try:
                        remaining.append(next(chunks))
                        return 1600
                    except StopIteration:
                        stop.set()
                        return 0
                stream.get_read_available.side_effect = available
                stream.read.side_effect = lambda *a,**kw: remaining.pop(0)
                stream.is_active.return_value = True
            else:
                for i in range(0, len(raw), 3200):
                    kwargs["stream_callback"](raw[i : i + 3200], 1600, None, 0)
                stream.is_active.side_effect = lambda: (stop.set() or True)
            return stream

        fake.open.side_effect = open_stream
        with (
            patch.object(engine.pa, "PyAudio") as audio,
            patch.object(engine, "emit") as emit,
        ):
            audio.return_value = fake
            engine.capture(source, "1", "test", stop)
            events = emit.call_args_list
            self.assertFalse(any(c.args[0] == "error" for c in events), events)
            self.assertEqual(events[-1].args[0], "stopped")
            return " ".join(c.kwargs["text"] for c in events if c.args[0] == "final")


if __name__ == "__main__":
    engine.vosk.SetLogLevel(-1)
    unittest.main()
