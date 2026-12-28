#!/usr/bin/env python3
# ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
# SPDX-License-Identifier: GPL-3.0-or-later
"""The rule of the page and a network together, for chords: both.py SAMPLES QUESTIONS [--proof]

The rule keeps the last word on each string: below its lower limit a note is wrong, whatever the network says. A note
that the rule leaves open becomes right when the network accepts it and the rule has nothing against it, which is a
limit of its own (`clear`). All limits come from the learning players, with a network that has not heard the player.

The bar, written down before the players held back were looked at for this (it is their second use, so the figures are
a little kinder than those of fresh players would be): at least 80 % of rightly strummed acoustic chords called right,
at most 1 % of right chords called wrong in each kind of recording, at most 5 % of each kind of mistake let through.
If it is missed, the rule stays alone and the matter is closed for the first version.
"""
import argparse
from dataclasses import dataclass
from itertools import product
from pathlib import Path

import numpy as np
import torch
import train
import ways

BAR_RIGHT, BAR_WRONG, BAR_PASSED = 80, 1, 5            # per cent
AIM_WRONG, AIM_PASSED = 0.003, 0.035                   # shares, on the learning players
FEW = 50                                               # cases that say something about a kind of mistake


# TRLC-LINKS: REQ-SND-912
def player(name):
    return name[:2]


# TRLC-LINKS: REQ-SND-912
def unheard(samples, asked):
    """The network's score for each note, from one that was trained without the player."""
    of_sample = np.array([player(n) for n in samples.recordings])
    of_note = np.repeat([player(r['recording']) for r in asked.rows], [len(r['asked']) for r in asked.rows])
    out = np.zeros(len(asked.figures), np.float32)
    for one in np.unique(of_note):
        kept = np.flatnonzero(of_sample != one)
        _, recording = np.unique(samples.recordings[kept], return_inverse=True)
        held = torch.from_numpy(recording % train.HELD == train.HELD - 1)
        net = train.train(samples.tensors(kept), held, train.network)
        out[of_note == one] = ways.answers(net, samples.scaled(asked.figures[of_note == one]))
    return out


@dataclass
class Limits:
    no: float          # of the rule: below it a note is wrong
    yes: float         # of the rule: from here on it is right
    clear: float       # of the rule: from here on it has nothing against the note
    accept: float      # of the network


# TRLC-LINKS: REQ-SND-912
def verdicts(q, scores, limits):
    """For each question: wrong, right, or neither."""
    rule, net = scores
    right = (rule >= limits.yes) | ((rule >= limits.clear) & (net >= limits.accept))
    wrong = np.logical_or.reduceat(rule < limits.no, q.first)
    return wrong, np.logical_and.reduceat(right, q.first) & ~wrong


# TRLC-LINKS: REQ-SND-912
def kinds_of(q):
    """The chords of each kind of real recording and each kind of mistake."""
    names = [(r['from'], r['kind']) if r['size'] > 1 and not r['from'].startswith('synthetic') else None for r in q.rows]
    return {k: np.array([n == k for n in names]) for k in sorted(set(names) - {None})}


# TRLC-LINKS: REQ-SND-912
def lower_limit(q, rule):
    """The rule's lower limit: hardly any right chord below it, in any kind of recording."""
    lowest = np.minimum.reduceat(rule, q.first)
    return min(float(np.quantile(lowest[m], AIM_WRONG)) for (_, kind), m in kinds_of(q).items() if kind == 'right')


# TRLC-LINKS: REQ-SND-912
def choose(q, scores):
    """The limits with the most right strums, as long as no kind of mistake passes too often."""
    kinds = kinds_of(q)
    no = lower_limit(q, scores[0])
    best = (-1, None)
    grid = product(np.linspace(-1.9, -0.9, 11), np.linspace(-2.4, -1.4, 11), np.linspace(-3, 6, 19))
    for yes, clear, accept in grid:
        limits = Limits(no, yes, min(clear, yes), accept)
        _, right = verdicts(q, scores, limits)
        passed = max(right[m].mean() for (_, kind), m in kinds.items() if kind != 'right' and m.sum() >= FEW)
        good = np.mean([right[m].mean() for (_, kind), m in kinds.items() if kind == 'right'])
        if passed <= AIM_PASSED and good > best[0]:
            best = (good, limits)
    return best[1]


# TRLC-LINKS: REQ-SND-912
def report(q, scores, limits):
    print(limits)
    wrong, right = verdicts(q, scores, limits)
    for (source, kind), m in kinds_of(q).items():
        r, w = 100 * right[m].mean(), 100 * wrong[m].mean()
        print('  %-18s %-24s %6d  right %5.1f  wrong %5.1f  not sure %5.1f' % (
            source, kind, m.sum(), r, w, abs(100 - r - w)))


# TRLC-LINKS: REQ-SND-912
def met(q, scores, limits):
    wrong, right = verdicts(q, scores, limits)
    kinds = kinds_of(q)
    strums = 100 * right[kinds['acoustic comping', 'right']].mean() >= BAR_RIGHT
    fair = all(100 * wrong[m].mean() <= BAR_WRONG for (_, kind), m in kinds.items() if kind == 'right')
    strict = all(100 * right[m].mean() <= BAR_PASSED for (_, kind), m in kinds.items()
                 if kind != 'right' and m.sum() >= FEW)
    return {'strums': bool(strums), 'fair': fair, 'strict': strict}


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
    learn = ways.questions(a.questions, 'learn')
    scores = (ways.rule(learn), unheard(samples, learn))
    limits = choose(learn, scores)
    alone = Limits(limits.no, limits.yes, limits.yes, np.inf)
    print('\nboth, learning players:')
    report(learn, scores, limits)
    print('\nrule alone with the same limits, learning players:')
    report(learn, scores, alone)
    if a.proof:
        held = ways.questions(a.questions, 'proof')
        scores = (ways.rule(held), ways.answers(samples.net(train.network), samples.scaled(held.figures)))
        print('\nboth, players held back:')
        report(held, scores, limits)
        print('  the bar:', met(held, scores, limits))


if __name__ == '__main__':
    main()
