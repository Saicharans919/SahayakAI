"""Generate lightweight offline-cacheable static WAV prompt cues for the 6 cards x 6 languages."""

import json
import math
import struct
import wave
from pathlib import Path

LANGUAGES = {
    "te-IN": 523.25,
    "hi-IN": 587.33,
    "kn-IN": 659.25,
    "ta-IN": 698.46,
    "ml-IN": 783.99,
    "en-IN": 440.00,
}

CARDS = ("f01", "f02", "f03", "f04", "f05", "storefront")


def write_wav_chime(path: Path, base_freq: float, card_idx: int) -> int:
    sample_rate = 8000
    duration_sec = 0.14
    n_frames = int(sample_rate * duration_sec)
    freq = base_freq + (card_idx * 25.0)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(n_frames):
            t = i / sample_rate
            env = math.sin(math.pi * (i / max(1, n_frames - 1)))
            sample = int(9000 * env * math.sin(2.0 * math.pi * freq * t))
            frames.extend(struct.pack("<h", max(-32768, min(32767, sample))))
        wf.writeframes(bytes(frames))
    return path.stat().st_size


def main() -> int:
    audio_root = Path(__file__).resolve().parents[1] / "public" / "audio"
    clips: dict[str, dict[str, str]] = {}
    total_files = 0
    for lang, base_freq in LANGUAGES.items():
        clips[lang] = {}
        for idx, card in enumerate(CARDS):
            rel = f"/audio/{lang}/{card}.wav"
            target = audio_root / lang / f"{card}.wav"
            write_wav_chime(target, base_freq, idx)
            clips[lang][card] = rel
            total_files += 1

    manifest = {
        "schema_version": "2.0.0",
        "note": "Pre-cached 6-card static WAV audio cues per language for offline PWA playback",
        "languages": list(LANGUAGES.keys()),
        "cards": list(CARDS),
        "total_files": total_files,
        "clips": clips,
    }
    (audio_root / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Generated {total_files} static WAV clips under {audio_root}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
