#!/usr/bin/env python3
# ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
# SPDX-License-Identifier: GPL-3.0-or-later
"""Strums and single notes of real and of synthetic guitars, as events for the checker of the practice mode.

    events.py OUT --chords DIR (GuitarSet, comping) --solos DIR (GuitarSet) --electric DIR (Guitar-TECHS) [--final]

The data sets, their authors and licences (CC BY 4.0): library/midi/test/recordings.py and electric.py, and
docs/third-party.md. The user names the folders. GuitarSet's players 4 and 5 and Guitar-TECHS' player 3 are the
proof of the guitar-to-MIDI module; here they are read only with --final, for one single proof of all that is finished.

Players 0 and 1 and the first of the electric ones (`learn`) serve to train and to set the limits; players 2 and 3
and the second electric one (`proof`) only to measure. Written for each recording: NAME.s16, samples at 48 kHz, one
channel for each string (one in all for the electric guitar), and NAME.json, its events: the attack, the
notes that were struck, those that rang on, and the next attack. What is there already is kept.
"""
import argparse
import json
import sys
from dataclasses import dataclass, replace
from functools import partial
from itertools import chain, product
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly, sosfiltfilt

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'open-sharc-sounds/library/midi/test'))
import electric
import pluck
import recordings
from pluck import FS, GUITAR

ALLOWED = {'00': 'learn', '01': 'learn', '02': 'proof', '03': 'proof', 'P1': 'learn', 'P2': 'proof'}
FINAL = {'04': 'final', '05': 'final', 'P3': 'final'}
GAP, SPREAD = 0.07, 0.25     # s: from string to string, and of a whole strum
RING = 0.1                   # s that an old note goes on after the attack to count as ringing
BENT = 0.35                  # semitones off the fret
# The strings that a chord file of the electric set uses, by the name of its voicing: triads on three strings and
# chords of four. The pickup also labels strings that only rang along; those count as ringing, not as struck.
TRIADS = {'Set1': {3, 4, 5}, 'Set2': {2, 3, 4}, 'Set3': {1, 2, 3}, 'Set4': {0, 1, 2}}
FOURS = {'Set1': {2, 3, 4, 5}, 'Set2': {1, 2, 3, 4}, 'Drop3': {0, 2, 3, 4}}
SHAPES = {                   # frets from the low E; None: not played
    'open': {'C': (None, 3, 2, 0, 1, 0), 'A': (None, 0, 2, 2, 2, 0), 'G': (3, 2, 0, 0, 0, 3), 'E': (0, 2, 2, 1, 0, 0),
             'D': (None, None, 0, 2, 3, 2), 'Am': (None, 0, 2, 2, 1, 0), 'Em': (0, 2, 2, 0, 0, 0),
             'Dm': (None, None, 0, 2, 3, 1), 'G7': (3, 2, 0, 0, 0, 1), 'D7': (None, None, 0, 2, 1, 2),
             'A7': (None, 0, 2, 0, 2, 0), 'E7': (0, 2, 0, 1, 0, 0), 'Cmaj7': (None, 3, 2, 0, 0, 0)},
    'barre': {'E shape': (0, 2, 2, 1, 0, 0), 'Em shape': (0, 2, 2, 0, 0, 0), 'A shape': (None, 0, 2, 2, 2, 0),
              'Am shape': (None, 0, 2, 2, 1, 0)},
    'power': {'E string': (0, 2, 2, None, None, None), 'A string': (None, 0, 2, 2, None, None)},
}


@dataclass(frozen=True)
class Source:
    """A recording: its samples, a column for each string, and its notes."""
    kind: str
    use: str
    x: np.ndarray
    notes: list
    strings: frozenset = frozenset(range(-1, 6))   # those that are struck


# TRLC-LINKS: REQ-SND-912
def use_of(player):
    return (ALLOWED | FINAL)[player]


# TRLC-LINKS: REQ-SND-912
def acoustic(path, kind):
    """A recording with one channel for each string."""
    rate, x = wavfile.read(path)
    x = resample_poly(x / np.iinfo(x.dtype).max, FS // 300, rate // 300)
    x *= 0.5 / np.abs(x.sum(1)).max()
    with open(path.with_name(path.name.replace('_hex_cln.wav', '.jams')), encoding='utf-8') as fh:
        found = json.load(fh)['annotations']
    contours = [recordings.contour_of(a['data']) for a in found if a['namespace'] == 'pitch_contour']
    notes = []
    for s, data in enumerate(a['data'] for a in found if a['namespace'] == 'note_midi'):
        string = recordings.String(s, x[:, s], sosfiltfilt(recordings.ABOVE, x[:, s]), contours[s])
        notes += [recordings.played(o, string) for o in data]
    return Source(kind, use_of(path.name[:2]), x, notes)


# TRLC-LINKS: REQ-SND-912
def direct(path, player):
    """A recording of the electric guitar's own output."""
    found = electric.load(path)
    return Source('electric scales', use_of(player), found.x[:, None], list(found.notes))


# TRLC-LINKS: REQ-SND-912
def chord_name(path):
    return '%s-%s' % (path.parent.name, path.stem.removeprefix('midi_'))


# TRLC-LINKS: REQ-SND-912
def chord_file(path):
    """The chord recordings lie flat in one folder: the samples beside the labels."""
    rate, x = wavfile.read(path.with_name(path.name.replace('midi_', 'directinput_')).with_suffix('.wav'))
    x = x.reshape(len(x), -1).mean(1) / np.iinfo(x.dtype).max
    x = resample_poly(x, FS // 300, rate // 300)
    x *= 0.5 / np.abs(x).max()
    above = sosfiltfilt(recordings.ABOVE, x)
    given = electric.labels_of(path)
    late = electric.offset_of(above, given)
    notes = [recordings.Played(n.onset - late, n.end - late, n.pitch, n.string, recordings.first_peak(x, n.onset - late),
                               attack=True, slid=False) for n in given if n.onset - late > electric.BEGIN]
    voicing, quality = path.stem.removeprefix('midi_').split('_')
    strings = FOURS[voicing] if '7' in quality else TRIADS[voicing]
    return Source('electric chords', use_of(path.parent.name), x[:, None], notes, frozenset(strings))


# --- synthetic strings, whose mistakes are real ones ---
@dataclass(frozen=True)
class Chord:
    """The fret of each string, when it is struck, and the strings that are muted."""
    frets: tuple
    at: float
    muted: frozenset


pluck.NYQUIST = 5500.0          # the checker hears nothing above 5 kHz
# TRLC-LINKS: REQ-SND-912
def touch(rng, open_note, level):
    return pluck.Touch(open_note, level, where=rng.uniform(0.08, 0.25), pickup=rng.uniform(0.07, 0.25),
                       t60=rng.uniform(2, 6), bright=rng.uniform(0.6, 1.6), noise=rng.uniform(0.05, 0.3), length=1.2)


# TRLC-LINKS: REQ-SND-912
def strum(rng, lines, chord):
    """One strum, down or up; a muted string gives a thud."""
    frets, t, muted = chord.frets, chord.at, chord.muted
    strings = [s for s, f in enumerate(frets) if f is not None]
    if rng.random() < 0.35:
        strings.reverse()
    step, notes = rng.uniform(0.004, 0.022), []
    for i, s in enumerate(strings):
        at, level = t + i * step, 0.25 * rng.uniform(0.45, 1.0)
        if s in muted:
            lines[s].damp(at, 6)
            thud = pluck.scrape(rng, 0.5 * level, 20)
            first = int(at * FS)
            lines[s].x[first:first + len(thud)] += thud
            continue
        pitch = GUITAR[s] + frets[s] + rng.normal(0, 0.05)
        lines[s].pluck(at, pitch, touch(rng, GUITAR[s], level))
        notes.append(recordings.Played(at, t + 1.2, GUITAR[s] + frets[s], s, level, attack=True, slid=False))
    return notes


# TRLC-LINKS: REQ-SND-912
def shape_of(rng, group):
    names = sorted(SHAPES[group])
    frets = SHAPES[group][names[rng.integers(len(names))]]
    up = 0 if group == 'open' else int(rng.integers(1, 9))
    return tuple(None if f is None else f + up for f in frets)


# TRLC-LINKS: REQ-SND-912
def hush(rng, lines, chord):
    """The hand usually damps the strings that the new chord leaves out."""
    for line, fret in zip(lines, chord.frets, strict=True):
        if fret is None and rng.random() < 0.8:
            line.damp(chord.at)


# TRLC-LINKS: REQ-SND-912
def until(notes, t):
    return [replace(n, end=min(n.end, t)) for n in notes]


# TRLC-LINKS: REQ-SND-912
def synthetic(seed, group, use):
    """Twelve strums; in every third one a string is muted, which the events say."""
    rng = np.random.default_rng(seed)
    lines = [pluck.Line(rng, 17) for _ in GUITAR]
    notes, t = [], 0.5
    for i in range(12):
        frets = shape_of(rng, group)
        strings = [s for s, f in enumerate(frets) if f is not None]
        chord = Chord(frets, t, frozenset({int(rng.choice(strings))} if i % 3 == 2 else ()))
        hush(rng, lines, chord)
        notes = until(notes, t) + strum(rng, lines, chord)
        t += rng.uniform(0.35, 1.4)
    x = np.stack([line.x for line in lines], 1)
    x[:, 0] = x[:, 0] + pluck.finish(rng, np.zeros(len(x)))
    return Source('synthetic ' + group, use, 0.5 * x / np.abs(x.sum(1)).max(), notes)


# --- events ---
# TRLC-LINKS: REQ-SND-912
def groups(notes):
    """Notes that were struck in one go, each on a string of its own."""
    found = []
    for n in sorted(notes, key=lambda n: n.onset):
        last = found[-1] if found else []
        same = last and n.onset - last[-1].onset < GAP and n.onset - last[0].onset < SPREAD
        if same and n.string not in {o.string for o in last}:
            last.append(n)
        else:
            found.append([n])
    return found


# TRLC-LINKS: REQ-SND-912
def event(group, notes, following):
    """None when a note bends or slides, or when no attack can be seen: then nobody knows what is right."""
    at = group[0].onset
    if not any(n.attack for n in group) or any(n.slid or abs(n.pitch - round(n.pitch)) > BENT for n in group):
        return None
    ringing = [n for n in notes if n.onset < at - 0.02 and n.end > at + RING and n not in group]
    return {'at': round(at, 4), 'next': round(following, 4), 'last': round(group[-1].onset - at, 4),
            'notes': [[round(n.pitch), n.string] for n in group],
            'ringing': [[round(n.pitch), n.string] for n in ringing]}


# TRLC-LINKS: REQ-SND-912
def events(source):
    parts = groups([n for n in source.notes if n.string in source.strings])
    after = [g[0].onset for g in parts[1:]] + [len(source.x) / FS]
    found = [event(g, source.notes, t) for g, t in zip(parts, after, strict=True)]
    return [e for e in found if e]


# TRLC-LINKS: REQ-SND-912
def acoustic_sources(a):
    players = FINAL if a.final else ALLOWED
    for kind, folder, word in (('comping', a.chords, 'comp'), ('solo', a.solos, 'solo')):
        for path in sorted(p for p in folder.glob('*_%s_hex_cln.wav' % word) if p.name[:2] in players):
            yield path.stem.removesuffix('_hex_cln'), partial(acoustic, path, 'acoustic ' + kind)


# TRLC-LINKS: REQ-SND-912
def final_sources(a):
    for path in sorted(a.electric.glob('P3_music/midi/*.mid')):
        yield 'P3-' + path.stem.removeprefix('midi_'), partial(direct, path, 'P3')


# TRLC-LINKS: REQ-SND-912
def electric_sources(a):
    for path in sorted(a.electric_chords.glob('P[12]/midi_*.mid')):
        if path.with_name(path.name.replace('midi_', 'directinput_')).with_suffix('.wav').exists():
            yield chord_name(path), partial(chord_file, path)
    for path in sorted(a.electric.glob('P[12]_scales/midi/*.mid')):
        player = path.parts[-3][:2]
        yield '%s-%s' % (player, path.stem.removeprefix('midi_')), partial(direct, path, player)


# TRLC-LINKS: REQ-SND-912
def synthetic_sources(a):
    for use, first in (('learn', 0), ('proof', 1000)):
        for i, group in product(range(first, first + a.synthetic), SHAPES):
            yield 'synth-%s-%d' % (group, i), partial(synthetic, i, group, use)


# TRLC-LINKS: REQ-SND-912
def sources(a):
    """The name of each recording, and how to read it."""
    if a.final:
        return chain(acoustic_sources(a), final_sources(a))
    return chain(acoustic_sources(a), electric_sources(a), synthetic_sources(a))


# TRLC-LINKS: REQ-SND-912
def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    p.add_argument('out', type=Path)
    for name in ('chords', 'solos', 'electric', 'electric-chords'):
        p.add_argument('--' + name, type=Path, required=True)
    p.add_argument('--synthetic', type=int, default=10, help='recordings of each group of shapes')
    p.add_argument('--final', action='store_true', help='only the players that are kept back for the last proof')
    a = p.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    for name, read in sources(a):
        about = a.out / (name + '.json')
        if about.exists():
            continue
        s = read()
        found = events(s)
        (np.clip(s.x, -1, 1) * 32767).astype('<i2').tofile(a.out / (name + '.s16'))
        about.write_text(json.dumps({'name': name, 'kind': s.kind, 'use': s.use, 'channels': s.x.shape[1],
                                     'events': found}), encoding='utf-8')
        print('%-34s %-18s %-6s %4d events' % (name, s.kind, s.use, len(found)), flush=True)


if __name__ == '__main__':
    main()
