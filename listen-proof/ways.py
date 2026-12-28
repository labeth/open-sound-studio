#!/usr/bin/env python3
# ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
# SPDX-License-Identifier: GPL-3.0-or-later
"""Compares ways to answer the same questions: ways.py SAMPLES QUESTIONS [--proof]

`rule` is the checker of the page, `weights` is one weight for each figure, `network` is the network of train.py.
Limits are set on real recordings of the learning players, for the learned ways on recordings that the fold did not
train on, for few right ones marked wrong in every kind of recording and 3.5 % wrong marked right. --proof then measures the players that
are held back, with the same limits. Written down before they were looked at: the network stays only if it calls
at least 10 of 100 more rightly strummed acoustic chords right than the rule, without more wrong verdicts. (That
was measured with 0.7 % over all kinds together; the lower limit was made more careful afterwards.)
"""
import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch
import train

FOLDS = 5
RIGHT_AS_WRONG = {False: 0.007, True: 0.003}      # of single notes and of chords, in every kind of recording
WRONG_AS_RIGHT = 0.035


@dataclass
class Questions:
    figures: np.ndarray                # a row for each note
    first: np.ndarray                  # of each question
    rows: list


# TRLC-LINKS: REQ-SND-912
def questions(folder, use):
    about = json.loads((folder / (use + '.json')).read_text(encoding='utf-8'))
    x = np.fromfile(folder / (use + '.f32'), '<f4').reshape(-1, about['figures'])
    sizes = [len(r['asked']) for r in about['rows']]
    return Questions(x, np.concatenate([[0], np.cumsum(sizes)[:-1]]), about['rows'])


# TRLC-LINKS: REQ-SND-912
def rule(q):
    """What the page itself says (studio/src/lib/practice/evidence.ts), written by questions.ts."""
    return np.concatenate([r['evidence'] for r in q.rows])


# --- learned ways ---
# TRLC-LINKS: REQ-SND-912
def single_layer(width):
    return torch.nn.Sequential(torch.nn.Linear(width, 1))


# TRLC-LINKS: REQ-SND-912
def answers(net, x):
    with torch.no_grad():
        return net(torch.from_numpy(x))[:, 0].numpy()


# TRLC-LINKS: REQ-SND-912
def learned(samples, network, asked):
    """Scores for the learning questions, each from a fold without its recording."""
    names, which = np.unique(samples.recordings, return_inverse=True)
    fold = np.random.default_rng(1).permutation(len(names)) % FOLDS
    of_note = np.repeat([fold[np.searchsorted(names, r['recording'])] for r in asked.rows],
                        [len(r['asked']) for r in asked.rows])
    out = np.zeros(len(asked.figures), np.float32)
    for f in range(FOLDS):
        kept = fold[which] != f
        # A fifth of the rest says when to stop.
        held = torch.from_numpy(fold[which][kept] == (f + 1) % FOLDS)
        net = train.train(samples.tensors(kept), held, network)
        mine = of_note == f
        out[mine] = answers(net, samples.scaled(asked.figures[mine]))
    return out


# --- limits and tables ---
# TRLC-LINKS: REQ-SND-912
def quantile(values, kinds, share):
    """The value below which this share lies, when every kind of recording counts the same."""
    names, which = np.unique(kinds, return_inverse=True)
    weight = (1 / np.bincount(which) / len(names))[which]
    order = np.argsort(values)
    return float(values[order][np.searchsorted(np.cumsum(weight[order]), share)])


@dataclass
class Asked:
    """For each question the lowest score of its notes, and what it was about."""
    lowest: np.ndarray
    kind: np.ndarray
    source: np.ndarray
    chord: np.ndarray

    # TRLC-LINKS: REQ-SND-912
    def limits(self, chord):
        real = (self.chord == chord) & ~np.char.startswith(self.source, 'synthetic')
        right, wrong = real & (self.kind == 'right'), real & (self.kind != 'right')
        no = min(float(np.quantile(self.lowest[right & (self.source == s)], RIGHT_AS_WRONG[chord]))
                 for s in np.unique(self.source[right]))
        return no, max(no, quantile(self.lowest[wrong], self.source[wrong], 1 - WRONG_AS_RIGHT))


# TRLC-LINKS: REQ-SND-912
def asked_of(q, scores):
    column = [np.array(v) for v in zip(*((r['kind'], r['from'], r['size'] > 1) for r in q.rows), strict=True)]
    return Asked(np.minimum.reduceat(scores, q.first), *column)


# TRLC-LINKS: REQ-SND-912
def line(name, v, limits):
    wrong, right = 100 * (v < limits[0]).mean(), 100 * (v >= limits[1]).mean()
    print('  %-9s %-18s %-26s %6d  right %5.1f  wrong %5.1f  not sure %5.1f' % (
        *name, len(v), right, wrong, abs(100 - right - wrong)))


# TRLC-LINKS: REQ-SND-912
def table(a, limits):
    for chord, source, kind in sorted(set(zip(a.chord.tolist(), a.source, a.kind, strict=True))):
        v = a.lowest[(a.source == source) & (a.kind == kind) & (a.chord == chord)]
        line(('chord' if chord else 'one note', source, kind), v, limits[chord])


# TRLC-LINKS: REQ-SND-912
def report(way, a, limits):
    print('\n%s: limits for one note %.3f %.3f, for chords %.3f %.3f' % (way, *limits[False], *limits[True]))
    table(a, limits)


# TRLC-LINKS: REQ-SND-912
def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    p.add_argument('samples', type=Path)
    p.add_argument('questions', type=Path)
    p.add_argument('--proof', action='store_true', help='measure the players that are held back')
    a = p.parse_args()
    torch.manual_seed(1)
    torch.set_num_threads(1)
    samples = train.Samples(a.samples)
    learn = questions(a.questions, 'learn')
    ways = {'weights': single_layer, 'network': train.network}
    scores = {'rule': rule(learn)} | {w: learned(samples, n, learn) for w, n in ways.items()}
    limits = {}
    for way, s in scores.items():
        found = asked_of(learn, s)
        limits[way] = {c: found.limits(c) for c in (False, True)}
        report(way + ', learning players', found, limits[way])
    if a.proof:
        held = questions(a.questions, 'proof')
        nets = {w: samples.net(n) for w, n in ways.items()}
        final = {w: answers(net, samples.scaled(held.figures)) for w, net in nets.items()}
        for way, s in ({'rule': rule(held)} | final).items():
            report(way + ', players held back', asked_of(held, s), limits[way])


if __name__ == '__main__':
    main()
