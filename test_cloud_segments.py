import unittest
from unittest.mock import patch
import numpy as np
import engine

class CloudSegmentsTests(unittest.TestCase):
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
        with patch.object(Path,"is_dir",return_value=True):
            self.assertEqual(engine.model_location("example"),engine.MODEL_DIR/"example")

if __name__=="__main__": unittest.main()
