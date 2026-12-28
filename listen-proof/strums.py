#!/usr/bin/env python3
# ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
# SPDX-License-Identifier: GPL-3.0-or-later
"""When each string of a strum starts: strums.py EVENTS CHORDS learn|proof|final OUT.json

EVENTS is what events.py wrote, CHORDS the folder of GuitarSet. Its pickup has an output for each string, so the
start of a string is heard on its own channel: the steepest rise within 15 ms of the label of the data set. For each
recording and each of its events OUT.json has the seconds at which the strings start, or null for less than a strum.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt

FS, STEP = 48000, 24         # samples; half a millisecond
ABOVE = 200                  # Hz: below it the strings that ring hide the pick
AROUND, RISE = 36, 6         # steps on each side of the label, and from one level to the next (3 ms)
LEAST = 6                    # dB
STRUM = 3                    # strings
LATE = 0.03                  # s that a label may lie outside of the strum


# TRLC-LINKS: REQ-SND-912
def rise(level, label):
    """The start of a string near its label, in seconds; None when it cannot be seen."""
    middle = round(label * FS / STEP)
    near = level[max(0, middle - AROUND):middle + AROUND]
    if len(near) < 2 * AROUND:
        return None
    rises = near[RISE:] - near[:-RISE]
    best = int(np.argmax(rises))
    return label + (best + RISE / 2 - AROUND) * STEP / FS if rises[best] >= LEAST else None


# TRLC-LINKS: REQ-SND-912
def labels(path):
    """The starts of the notes of each string, by the data set."""
    found = json.loads(path.read_text(encoding='utf-8'))['annotations']
    return [[o['time'] for o in a['data']] for a in found if a['namespace'] == 'note_midi']


# TRLC-LINKS: REQ-SND-912
def starts(event, level, known):
    middle = event['at'] + event['last'] / 2
    out = {}
    for _, string in event['notes']:
        near = [t for t in known[string] if -LATE < t - event['at'] < event['last'] + LATE]
        if near:
            out[string] = rise(level[:, string], min(near, key=lambda t: abs(t - middle)))
    return {s: round(t, 4) for s, t in out.items() if t is not None}


# TRLC-LINKS: REQ-SND-912
def recording(path, chords):
    about = json.loads(path.read_text(encoding='utf-8'))
    x = np.fromfile(path.with_suffix('.s16'), '<i2').reshape(-1, about['channels']) / 32768
    y = sosfilt(butter(2, ABOVE, 'high', fs=FS, output='sos'), x, axis=0)
    n = len(y) // STEP
    level = 10 * np.log10((y[:n * STEP] ** 2).reshape(n, STEP, -1).mean(1) + 1e-9)
    known = labels(chords / (path.stem + '.jams'))
    return [starts(e, level, known) if len(e['notes']) >= STRUM else None for e in about['events']]


# TRLC-LINKS: REQ-SND-912
def main():
    events, chords, use = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
    names = [p for p in sorted(events.glob('0*_comp.json')) if json.loads(p.read_text(encoding='utf-8'))['use'] == use]
    if not names:
        raise SystemExit('No comping for "%s" in %s.' % (use, events))
    out = {p.stem: recording(p, chords) for p in names}
    Path(sys.argv[4]).write_text(json.dumps(out) + '\n', encoding='utf-8')
    print(len(out), 'recordings,', sum(e is not None for r in out.values() for e in r), 'strums')


if __name__ == '__main__':
    main()
