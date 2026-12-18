"""Render one note per pitch from the Ample Guitar L plugin, for the chord notebook page.

The plugin plays the notes itself (through Spotify's pedalboard host), so this needs
Ample Guitar L installed and activated on this machine. The files go to
app/public/chords/samples/, which is git-ignored: the recordings come from a commercial
sample library and are for local use only. Without them the page falls back to a
synthesized plucked string.

    python3 -m venv venv && ./venv/bin/pip install pedalboard mido numpy soundfile
    ./venv/bin/python app/scripts/render-guitar-samples.py
"""
import json, os, subprocess, sys, tempfile
import numpy as np
import soundfile as sf
from mido import Message
from pedalboard import load_plugin

PLUGIN = "/Library/Audio/Plug-Ins/VST3/AGL.vst3"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "chords", "samples")
SR = 44100
LOW, HIGH = 40, 81          # E2 (open low string) to A5 (17th fret, high string)
HOLD, TOTAL = 4.5, 6.0      # seconds held, seconds kept

os.makedirs(OUT, exist_ok=True)
plugin = load_plugin(PLUGIN)
plugin([], duration=2.0, sample_rate=SR, reset=False)   # let the library finish loading

takes = {}
for note in range(LOW, HIGH + 1):
    audio = plugin(
        [Message("note_on", note=note, velocity=100, time=0.05), Message("note_off", note=note, time=0.05 + HOLD)],
        duration=TOTAL, sample_rate=SR, buffer_size=512, reset=False)
    plugin([], duration=1.5, sample_rate=SR, reset=False)   # let the tail die before the next note
    mono = np.abs(audio).max(axis=0)
    if mono.max() == 0:
        sys.exit(f"note {note} rendered silent: is the plugin activated?")
    start = max(0, int(np.argmax(mono > 0.01 * mono.max())) - 64)
    audio = audio[:, start:]
    fade = int(0.3 * SR)
    audio[:, -fade:] *= np.linspace(1, 0, fade)
    takes[note] = audio
    print(note, round(float(mono.max()), 3), file=sys.stderr)

gain = 0.9 / max(float(np.abs(a).max()) for a in takes.values())
with tempfile.TemporaryDirectory() as tmp:
    for note, audio in takes.items():
        wav = os.path.join(tmp, f"{note}.wav")
        sf.write(wav, (audio * gain).T, SR, subtype="PCM_24")
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "112000", wav, os.path.join(OUT, f"{note}.m4a")], check=True)

with open(os.path.join(OUT, "manifest.json"), "w") as f:
    json.dump({"instrument": "Ample Guitar L", "low": LOW, "high": HIGH, "ext": "m4a"}, f)
