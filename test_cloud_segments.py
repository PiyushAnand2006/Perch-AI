import unittest
from unittest.mock import patch
import engine
import threading
np = engine.np

class CloudSegmentsTests(unittest.TestCase):
    def test_fast_clip_timing_rejects_clicks_and_keeps_mid_phrase_pauses(self):
        vad=engine.CloudSegments(fast=True)
        quiet=np.zeros(640,dtype="<i2")
        loud=np.full(640,700,dtype="<i2")
        for frame in [loud]*4+[quiet]*11:
            self.assertIsNone(vad.push(frame))
        for frame in [loud]*6+[quiet]*9+[loud]*7+[quiet]*10:
            self.assertIsNone(vad.push(frame))
        self.assertEqual(len(vad.push(quiet)),(6+9+7+11)*640*2)
        self.assertIsNone(vad.flush())

    def test_fast_local_emits_preview_before_endpoint(self):
        from unittest.mock import MagicMock
        rec=MagicMock()
        rec.AcceptWaveform.return_value=False
        rec.PartialResult.return_value='{"partial":"how would you improve accessibility"}'
        rec.FinalResult.side_effect=['{"text":"how would you improve accessibility"}','{"text":""}']
        events=[]
        samples=np.repeat([1300]*6+[0]*7+[1300]*4+[0]*10,640).astype("<i2")
        with patch.object(engine,"recognizer",return_value=rec):
            engine.local_speech(np.array_split(samples,16),
                lambda k,**d:events.append((k,d,rec.AcceptWaveform.call_count)),
                "en",None,threading.Event(),fast=True)
        self.assertEqual([n for k,d,n in events if k=="final" and not d["forced"]],[27])
        self.assertTrue(any(k=="partial" and n<6 for k,d,n in events))
        self.assertEqual(sum(k=="speech" for k,d,n in events),1)
        rec.Reset.assert_called_once()

    def test_silence_and_short_noise_do_not_upload(self):
        vad=engine.CloudSegments()
        quiet=np.zeros(1600,dtype=np.int16)
        loud=np.full(1600,2000,dtype=np.int16)
        for _ in range(10): self.assertIsNone(vad.push(quiet))
        self.assertIsNone(vad.push(loud))
        for _ in range(7): self.assertIsNone(vad.push(quiet))
        self.assertIsNone(vad.flush())
    def test_speech_flushes_after_pause(self):
        vad=engine.CloudSegments()
        loud=np.full(1600,2000,dtype=np.int16)
        quiet=np.zeros(1600,dtype=np.int16)
        for _ in range(4): self.assertIsNone(vad.push(loud))
        for _ in range(6): self.assertIsNone(vad.push(quiet))
        clip=vad.push(quiet)
        self.assertIsInstance(clip,bytes)
        self.assertGreater(len(clip),0)
        self.assertIsNone(vad.flush())
    def test_continuous_speech_is_bounded(self):
        vad=engine.CloudSegments()
        loud=np.full(1600,2000,dtype=np.int16)
        clips=[vad.push(loud) for _ in range(120)]
        self.assertIsNotNone(clips[-1])
        self.assertEqual(len(clips[-1]),120*1600*2)
    def test_model_directory_prefers_download(self):
        from pathlib import Path
        with patch.object(Path,"is_file",return_value=True), patch.object(engine,"MODEL_DIR",Path("downloaded")):
            self.assertEqual(engine.model_location("example"),engine.MODEL_DIR/"example")

    def test_frame_timing_and_tail_preserved(self):
        audio = np.arange(19101, dtype="<i2")
        frames = list(engine.fixed_frames(np.split(audio, [13, 721, 8721, 16043])))
        self.assertEqual([len(frame) for frame in frames], [1600]*11 + [1501])
        np.testing.assert_array_equal(audio,np.concatenate(frames))

    def test_api_only_delayed_and_quiet_speech(self):
        from pathlib import Path
        events=[]
        frames = np.repeat([0]*15 + [135]*3 + [0]*9 + [1200]*4 + [0]*8,1600).astype("<i2")
        with patch.object(engine, "model_location",return_value=Path("missing")), \
             patch.object(engine, "parakeet",side_effect=["How would you", "manage a migration?"]) as api:
            engine.cloud_speech(np.array_split(frames, 37),lambda k,**d:events.append((k,d)),
                                "fake",None,threading.Event())
        self.assertEqual(api.call_count, 2)
        self.assertEqual([d["sequence"] for k,d in events if k=="speech"],[1,2])
        self.assertEqual([d["text"] for k,d in events if k=="final"],["How would you","manage a migration?"])

    def test_preview_and_api_failure_recovery(self):
        from pathlib import Path
        from unittest.mock import MagicMock
        rec=MagicMock()
        rec.AcceptWaveform.return_value=False
        rec.PartialResult.return_value='{"partial":"how"}'
        rec.FinalResult.return_value='{"text":"how does this work"}'
        events=[]
        samples=np.repeat(([1500]*5+[0]*8)*2,1600).astype("<i2")
        with patch.object(Path,"is_file",return_value=True), \
             patch.object(engine,"recognizer",return_value=rec), \
             patch.object(engine,"parakeet",side_effect=ValueError("NVIDIA HTTP 403")) as api:
            engine.cloud_speech([samples],lambda k,**d:events.append((k,d)),"fake",None,threading.Event())
        self.assertEqual(api.call_count,1)
        self.assertEqual([d["text"] for k,d in events if k=="final"],["how does this work"]*2)
        self.assertTrue(any(k=="partial" for k,d in events))
        self.assertEqual(sum(k=="error" for k,d in events),1)

    def test_late_cloud_result_cannot_repeat_local_answer(self):
        from pathlib import Path
        from unittest.mock import MagicMock
        release=threading.Event()
        rec=MagicMock()
        rec.AcceptWaveform.return_value=False
        rec.PartialResult.return_value='{"partial":"explain"}'
        rec.FinalResult.return_value='{"text":"explain network delays"}'
        samples=np.repeat(([1500]*10+[0]*11)*2,640).astype("<i2")
        events=[]
        def slow(*a,**kw):
            release.wait(3)
            return "late provider text"
        try:
            with patch.object(Path,"is_file",return_value=True), \
                 patch.object(engine,"recognizer",return_value=rec), \
                 patch.object(engine,"parakeet",side_effect=slow) as api:
                engine.cloud_speech([samples],lambda k,**d:events.append((k,d)),
                                    "fake",None,threading.Event(),fast=True)
                self.assertEqual(api.call_count,1)
        finally:
            release.set()
        self.assertEqual([d["text"] for k,d in events if k=="final"],["explain network delays"]*2)
        self.assertEqual([d["sequence"] for k,d in events if k=="final"],[1,2])

    def test_audio_test_never_transcribes(self):
        from contextlib import nullcontext
        with patch.object(engine,"audio_samples",return_value=nullcontext(iter([np.ones(1600)]))), \
             patch.object(engine,"parakeet") as api, patch.object(engine,"speech_model") as model, \
             patch.object(engine,"emit"):
            engine.capture("mic","","test",threading.Event(),level_only=True)
            api.assert_not_called()
            model.assert_not_called()


if __name__=="__main__": unittest.main()
