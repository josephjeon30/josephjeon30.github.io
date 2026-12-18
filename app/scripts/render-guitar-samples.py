"""Record one note per pitch from a plugin, as a sound set for the chord notebook page.

The plugin plays the notes itself, hosted by Spotify's pedalboard, so it has to be
installed and activated on this machine.

    python3 -m venv venv && ./venv/bin/pip install pedalboard mido numpy soundfile zstandard cbor2
    R="./venv/bin/python app/scripts/render-guitar-samples.py"
    S2="/Library/Audio/Presets/Xfer Records/Serum 2 Presets/Presets/Factory/Guitar/Acoustic"

    # Published with the site: app/public/chords/samples/<id>/
    # Ample Guitar L (Ample Sound gave permission to publish these single-note recordings).
    # --set switches a plugin option: here its effects rack on, and double-tracking on.
    $R agl agl "Ample Guitar L" --hold 4.5 --set fx_bypassed=false --set m_doubling_tog=true
    # A synthesized Serum 2 preset (--transpose 12: it sounds an octave below the key played).
    $R serum2 modelled "Modelled acoustic (Serum 2)" --preset "$S2/GTR - Acoustic Modelled String Pluck.SerumPreset" --transpose 12

    # Sets made of someone's guitar recordings that I have no permission to share stay on this
    # computer: --local puts them in app/public/chords/samples/local/, which is git-ignored.
    $R serum2 room "Acoustic guitar in a room (Serum 2)" --preset "$S2/GTR - Acoustic Guitar in a Room.SerumPreset" --local

    # Serum 1 presets (.fxp) work too:  $R serum <id> <name> --preset some.fxp

Each run adds its set to index.json next to the sets, which is what the page reads. It also
measures how far each recording is from true pitch (a sampled guitar is a real guitar, and
some frets are tens of cents out) and writes that down for the page to correct.
"""
import argparse, hashlib, json, os, re, struct, subprocess, sys, tempfile, time
import numpy as np
import soundfile as sf
from mido import Message
from pedalboard import load_plugin

SAMPLES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "chords", "samples")
SR = 44100
LOW, HIGH = 40, 81          # E2 (open low string) to A5 (17th fret, high string)

args = argparse.ArgumentParser()
args.add_argument("kind", choices=["serum", "serum2", "agl"])
args.add_argument("id")
args.add_argument("name")
args.add_argument("--preset")
args.add_argument("--local", action="store_true")
args.add_argument("--transpose", type=int, default=0)
args.add_argument("--hold", type=float, default=3.0)
args.add_argument("--set", action="append", default=[], metavar="NAME=VALUE", help="a plugin parameter to change before recording")
args = args.parse_args()
out = os.path.join(SAMPLES, "local" if args.local else "", args.id)
hold, total = args.hold, args.hold + 1.5


def juce_base64(data):
    """JUCE's own base64 (MemoryBlock::toBase64Encoding): the size, a dot, then six bits a character, lowest bit first."""
    table = ".ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+"
    bits = int.from_bytes(data, "little")
    return f"{len(data)}." + "".join(table[(bits >> (6 * i)) & 63] for i in range((len(data) * 8 + 5) // 6))


def set_state(plugin, chunk):
    xml = f'<?xml version="1.0" encoding="UTF-8"?> <VST3PluginState><IComponent>{juce_base64(chunk)}</IComponent></VST3PluginState>'.encode()
    plugin.raw_state = b"VC2!" + struct.pack("<I", len(xml)) + xml + b"\x00"


def load_fxp(plugin, path):
    """Give Serum a .fxp preset. The preset's chunk is the same data the VST3 keeps as its state."""
    d = open(path, "rb").read()
    if d[:4] != b"CcnK" or d[8:12] != b"FPCh":
        sys.exit(f"{path} is not a .fxp preset with a chunk")
    set_state(plugin, d[0x3C:0x3C + struct.unpack(">I", d[0x38:0x3C])[0]])


def xfer_unpack(data):
    """Serum 2 files and states: "XferJson", a JSON header, then a zstd-compressed CBOR map."""
    import cbor2, zstandard
    n = struct.unpack("<Q", data[9:17])[0]
    body = zstandard.ZstdDecompressor().decompress(data[17 + n + 8:], max_output_size=1 << 28)
    return json.loads(data[17:17 + n]), cbor2.loads(body)


def load_serum2(plugin, path):
    """Give Serum 2 a .SerumPreset: the preset's settings, laid over the state the plugin starts with."""
    import cbor2, zstandard
    table = ".ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+"
    text = re.search(rb"<IComponent>(\d+)\.([^<]*)</IComponent>", plugin.raw_state)
    bits = sum(table.index(chr(c)) << (6 * i) for i, c in enumerate(text.group(2)))
    header, state = xfer_unpack(bits.to_bytes(len(text.group(2)) * 6 // 8 + 1, "little")[:int(text.group(1))])
    _, preset = xfer_unpack(open(path, "rb").read())
    raw = cbor2.dumps({**state, **preset})
    packed = zstandard.ZstdCompressor().compress(raw)
    header = json.dumps({**header, "hash": hashlib.md5(packed).hexdigest()}, separators=(",", ":")).encode()
    set_state(plugin, b"XferJson\x00" + struct.pack("<Q", len(header)) + header + struct.pack("<II", len(raw), 2) + packed)


if args.kind == "serum":
    plugin = load_plugin("/Library/Audio/Plug-Ins/VST3/Serum.vst3")
    load_fxp(plugin, args.preset)
elif args.kind == "serum2":
    plugin = load_plugin("/Library/Audio/Plug-Ins/VST3/Serum2.vst3", plugin_name="Serum 2")
    load_serum2(plugin, args.preset)
else:
    plugin = load_plugin("/Library/Audio/Plug-Ins/VST3/AGL.vst3")
for setting in args.set:
    key, value = setting.split("=", 1)
    if key not in plugin.parameters:
        sys.exit(f"the plugin has no parameter called {key}")
    setattr(plugin, key, {"true": True, "false": False}.get(value.lower(), value) if value.lower() in ("true", "false") else float(value))
    print(key, "=", getattr(plugin, key), file=sys.stderr)
# A sampler loads its recordings in the background, and until it has, notes come out silent
# or thin. Give it real time to finish, running audio through it meanwhile.
for _ in range(10 if args.kind == "agl" else 2):
    time.sleep(1.0)
    plugin([], duration=0.5, sample_rate=SR, reset=False)

def cents_off(audio, note):
    """How far a take's pitch is from the note it should be, in cents, by its fundamental."""
    want = 440 * 2 ** ((note - 69) / 12)
    size = 1 << 18
    freqs = np.fft.rfftfreq(size, 1 / SR)
    near = (freqs > want * 0.94) & (freqs < want * 1.06)
    found = []
    for channel in audio:
        part = channel[int(0.2 * SR):int(1.2 * SR)]
        spectrum = np.abs(np.fft.rfft(part * np.hanning(len(part)), size))
        if spectrum[near].max() < 8 * np.median(spectrum[near]):
            continue   # no clear fundamental to measure
        found.append(1200 * np.log2(freqs[near][np.argmax(spectrum[near])] / want))
    return round(float(np.mean(found)), 1) if found else 0.0


def record(note):
    audio = plugin(
        [Message("note_on", note=note + args.transpose, velocity=100, time=0.05), Message("note_off", note=note + args.transpose, time=0.05 + hold)],
        duration=total, sample_rate=SR, buffer_size=512, reset=False)
    plugin([], duration=1.5, sample_rate=SR, reset=False)   # let the tail die before the next note
    return audio


takes, tune = {}, {}
for note in range(LOW, HIGH + 1):
    # Keep a take only once two in a row come out equally loud: a note whose samples were still
    # loading is quieter than it should be.
    audio, before = record(note), -1.0
    for _ in range(4):
        peak = float(np.abs(audio).max())
        if before > 0 and abs(peak - before) <= 0.1 * before:
            break
        before, audio = peak, record(note)
    level = np.abs(audio).max(axis=0)
    if level.max() == 0:
        sys.exit(f"note {note} rendered silent: is the plugin activated?")
    start = max(0, int(np.argmax(level > 0.01 * level.max())) - 64)
    audio = audio[:, start:]
    fade = int(0.3 * SR)
    audio[:, -fade:] *= np.linspace(1, 0, fade)
    takes[note] = audio
    tune[note] = cents_off(audio, note)
    print(note, round(float(level.max()), 3), f"{tune[note]:+.1f} cents", file=sys.stderr)

os.makedirs(out, exist_ok=True)
# Bring every note halfway toward the typical loudness, so no one fret jumps out of a chord.
peaks = {note: float(np.abs(a).max()) for note, a in takes.items()}
typical = float(np.median(list(peaks.values())))
gains = {note: min(0.95 / p, 0.6 / (p * typical) ** 0.5) for note, p in peaks.items()}
with tempfile.TemporaryDirectory() as tmp:
    for note, audio in takes.items():
        wav = os.path.join(tmp, f"{note}.wav")
        sf.write(wav, (audio * gains[note]).T, SR, subtype="PCM_24")
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "96000", wav, os.path.join(out, f"{note}.m4a")], check=True)

index = os.path.join(os.path.dirname(out), "index.json")
sets = json.load(open(index)) if os.path.exists(index) else []
made = {
    "id": args.id, "name": args.name, "low": LOW, "high": HIGH, "ext": "m4a",
    # How far each recording is from true pitch, for the page to correct as it plays.
    "tune": {str(note): cents for note, cents in tune.items() if abs(cents) >= 2},
}
# A set recorded again keeps its place in the list: the first one is the page's default.
sets = [made if s["id"] == args.id else s for s in sets] if any(s["id"] == args.id for s in sets) else sets + [made]
with open(index, "w") as f:
    json.dump(sets, f, indent=2)
    f.write("\n")
