"""Read every frame in a recording with a separate, unprompted speech model."""
from pathlib import Path
import hashlib
import wave


def recognizer(model_dir, threads=3):
    import sherpa_onnx
    path = Path(model_dir)
    return sherpa_onnx.OfflineRecognizer.from_transducer(
        encoder=str(path / 'encoder.int8.onnx'), decoder=str(path / 'decoder.int8.onnx'),
        joiner=str(path / 'joiner.int8.onnx'), tokens=str(path / 'tokens.txt'),
        num_threads=threads, model_type='nemo_transducer', feature_dim=80)


def recognize(engine, filename, source):
    import numpy as np
    rate = 16000
    words = []
    windows = 0
    used = 0
    with wave.open(str(filename), 'rb') as wav:
        frames = wav.getnframes()
        if (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) != (rate, 1, 2):
            raise ValueError('Expected 16 kHz mono 16-bit PCM')
        if not 0 < frames <= rate * 14430:
            raise ValueError('Recording outside duration limits')
        # Use two seconds of context on both sides. Assign each word to a
        # single window by its first token's position, including the final tail.
        for start in range(0, frames, rate * 45):
            end = min(frames, start + rate * 45)
            left, right = max(0, start - rate * 2), min(frames, end + rate * 2)
            wav.setpos(left)
            audio = np.frombuffer(wav.readframes(right - left), dtype='<i2')
            if len(audio) != right - left:
                raise ValueError('Incomplete audio window')
            stream = engine.create_stream()
            stream.accept_waveform(rate, audio.astype('float32') / 32768)
            engine.decode_stream(stream)
            result = stream.result
            part = []
            for token, offset in zip(result.tokens, result.timestamps, strict=True):
                if token.startswith(' ') or not part:
                    part.append([round(left/rate + offset, 2), token.lstrip()])
                else:
                    part[-1][1] += token
            words.extend(x for x in part if start/rate <= x[0] < end/rate and x[1])
            windows += 1
            used += end - start
    with open(filename, 'rb') as handle:
        digest = hashlib.file_digest(handle, 'sha256').hexdigest()
    return dict(model='parakeet-tdt-0.6b-v2-onnx', source=source, sha256=digest,
                audio_frames=frames, processed_frames=used, windows=windows,
                seconds=frames/rate, words=words)
