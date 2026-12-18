#!/usr/bin/env python3
"""Compose an original score to the edit's timeline.

72 BPM (1 beat = 20 frames @24fps). Each act of the edit gets its own texture:
  city    - D major, light piano arpeggios, airy pad (busy but lonely)
  rain    - B minor, sparse piano, low strings (the night it falls apart)
  journey - builds: arpeggios + strings swelling (the ride home)
  home    - warm piano melody, soft strings (おかえり)
  stars   - finale: full strings, piano, celesta sparkle, resolves on D
Usage: compose_music.py timeline.json out.mid
"""
import json
import random
import sys

from midiutil import MIDIFile

BPM = 72
SPB = 60 / BPM  # seconds per beat
random.seed(7)

# chord name -> (bass midi, voicing midi list, melody-friendly chord tones in upper octave)
CH = {
    "D":    (38, [62, 66, 69], [74, 78, 81]),
    "A/C#": (37, [61, 64, 69], [73, 76, 81]),
    "A":    (45, [61, 64, 69], [73, 76, 81]),
    "Bm":   (35, [62, 66, 71], [74, 78, 83]),
    "G":    (43, [62, 67, 71], [74, 79, 83]),
    "Em":   (40, [64, 67, 71], [76, 79, 83]),
    "F#":   (42, [61, 66, 70], [73, 78, 82]),
    "F#m":  (42, [61, 66, 69], [73, 78, 81]),
    "D/F#": (42, [62, 66, 69], [74, 78, 81]),
    "Gmaj7": (43, [62, 66, 71], [74, 78, 83]),
    "Asus": (45, [62, 64, 69], [74, 76, 81]),
}

PROG = {
    "city":    ["D", "A/C#", "Bm", "Gmaj7"],
    "rain":    ["Bm", "Gmaj7", "Em", "F#"],
    "journey": ["Gmaj7", "A", "F#m", "Bm", "Gmaj7", "Asus", "A", "A"],
    "home":    ["D", "Bm", "Gmaj7", "A", "D", "F#m", "Gmaj7", "Asus"],
    "stars":   ["Gmaj7", "A", "F#m", "Bm", "Gmaj7", "A", "D", "D"],
}

# channels / programs (General MIDI)
PIANO, STR, PAD, CEL, BASS = 0, 1, 2, 3, 4
PROGRAMS = {PIANO: 0, STR: 48, PAD: 89, CEL: 8, BASS: 49}  # 49 = slow strings for low end

# melodic phrase per bar: (beat offset, length, index into upper chord tones or scale step offset)
PHRASES = [
    [(0, 1.5, 1), (1.5, 0.5, 2), (2, 2, 1)],
    [(0, 1, 2), (1, 1, 1), (2, 1.5, 0), (3.5, 0.5, 1)],
    [(0, 2, 0), (2, 1, 1), (3, 1, 2)],
    [(0, 3, 1), (3, 1, 0)],
]


def main(tl_path, out_path):
    tl = json.load(open(tl_path, encoding="utf-8"))
    total_beats = int(tl["duration"] / SPB) + 1
    secs = tl["sections"]
    # snap section starts to the beat grid
    starts = [round(s["start"] / SPB) for s in secs] + [total_beats]
    starts[0] = 0

    m = MIDIFile(5, deinterleave=False)
    for tr in range(5):
        m.addTempo(tr, 0, BPM)
        m.addProgramChange(tr, tr, 0, PROGRAMS[tr])
    # stereo placement + expression
    for tr, pan in ((PIANO, 60), (STR, 70), (PAD, 64), (CEL, 84), (BASS, 52)):
        m.addControllerEvent(tr, tr, 0, 10, pan)
        m.addControllerEvent(tr, tr, 0, 91, 90)   # reverb send

    def note(tr, pitch, beat, dur, vel):
        vel = max(1, min(127, int(vel)))
        m.addNote(tr, tr, pitch, beat, dur, vel)

    for si, s in enumerate(secs):
        name = s["name"]
        b0, b1 = starts[si], starts[si + 1]
        prog = PROG[name]
        bar = 0
        b = b0
        while b < b1:
            length = min(4, b1 - b)
            cname = prog[bar % len(prog)]
            # the very last chord of the piece rings to the end
            final = name == "stars" and b + 4 >= b1 - 2
            if final:
                cname, length = "D", b1 - b
            bass, voic, upper = CH[cname]
            prog_frac = (b - b0) / max(1, b1 - b0)  # 0..1 progress through the section

            if name == "city":
                for k in range(int(length * 2)):  # 8th-note arpeggio
                    pat = [bass + 12, voic[0], voic[1], voic[2], voic[1] + 12, voic[2], voic[1], voic[0]]
                    note(PIANO, pat[k % 8], b + k * 0.5, 0.6, 62 + (8 if k % 4 == 0 else 0))
                note(PAD, voic[0], b, length, 38)
                note(PAD, voic[2], b, length, 34)
                note(BASS, bass, b, length, 44)
                if bar % 2 == 1:
                    for off, ln, idx in PHRASES[bar % 4]:
                        if off < length:
                            note(CEL, upper[idx] + 12, b + off, min(ln, length - off), 46)

            elif name == "rain":
                for k, off in enumerate((0, 1.5, 2.5)):
                    if off < length:
                        p = [voic[0] + 12, voic[2], voic[1] + 12][k]
                        note(PIANO, p, b + off, 1.6, 48 - k * 4)
                note(STR, bass + 12, b, length, 46)
                note(STR, voic[0], b, length, 34)
                note(BASS, bass, b, length, 40)

            elif name == "journey":
                swell = 50 + 30 * prog_frac
                for k in range(int(length * 2)):
                    pat = [bass + 12, voic[0], voic[2], voic[1] + 12]
                    note(PIANO, pat[k % 4], b + k * 0.5, 0.55, 54 + 14 * prog_frac + (6 if k % 2 == 0 else 0))
                for p in voic:
                    note(STR, p, b, length, swell)
                note(BASS, bass, b, length, swell)
                if prog_frac > 0.45:
                    for off, ln, idx in PHRASES[(bar + 2) % 4]:
                        if off < length:
                            note(STR, upper[idx], b + off, min(ln, length - off), swell + 8)

            elif name == "home":
                # broken chord in quarters + piano melody
                for k in range(int(length)):
                    p = [bass + 12, voic[1], voic[2], voic[1]][k % 4]
                    note(PIANO, p, b + k, 1.2, 50)
                for off, ln, idx in PHRASES[bar % 4]:
                    if off < length:
                        note(PIANO, upper[idx], b + off, min(ln, length - off), 70)
                note(STR, voic[0], b, length, 40)
                note(STR, voic[2], b, length, 36)
                note(BASS, bass, b, length, 42)

            elif name == "stars":
                last = final
                for p in voic + [voic[0] - 12]:
                    note(STR, p, b, length, 72 if not last else 64)
                note(BASS, bass, b, length, 70)
                if not last:
                    for k in range(int(length * 2)):
                        pat = [bass + 12, voic[0], voic[1], voic[2], voic[1] + 12, voic[2]]
                        note(PIANO, pat[k % 6], b + k * 0.5, 0.6, 60)
                    for off, ln, idx in PHRASES[(bar + 1) % 4]:
                        if off < length:
                            note(STR, upper[idx], b + off, min(ln, length - off), 80)
                    for k in range(int(length * 2)):  # celesta twinkles
                        if random.random() < 0.55:
                            note(CEL, random.choice(upper) + 12, b + k * 0.5, 0.5, 34 + random.randint(0, 14))
                else:
                    # final resolution: rolled D major chord on piano + one high celesta note
                    for k, p in enumerate([50, 57, 62, 66, 69, 74, 78]):
                        note(PIANO, p, b + k * 0.12, length, 58)
                    note(CEL, 90, b + 1, 3, 40)
            b += length
            bar += 1

    with open(out_path, "wb") as f:
        m.writeFile(f)
    print(f"score: {total_beats} beats, sections at beats {starts}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
