#!/usr/bin/env python3
# ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
# SPDX-License-Identifier: GPL-3.0-or-later
"""Trains the network that hears a strum: strokes.py SAMPLES [--out OUT.json] [--without PLAYER]

SAMPLES is what strokes.ts wrote. The network looks at each string of the chord by itself, with the same weights, and
then at all of them. It answers: is there a strum at this moment, which way, damped or not, and when its first
string and its middle come. --without trains on the other players and measures on this one; --out writes the weights.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional

STRINGS, ROWS, FRAMES, ABOUT, BANDS = 6, 16, 46, 26, 5
WIDE, STRING, ALL, BAND = 16, 24, 64, 6
ANSWERS = ('there', 'way', 'damped', 'first', 'middle', 'spread', 'strings', 'natural', 'player')
OUT = ('there', 'way', 'damped', 'first', 'middle')
SCALE = 30                   # ms: a time of 1 in the network
BATCH, RATE, DECAY, DROPPED = 128, 5e-3, 0.02, 0.2
TIMES, REAL = 0.5, 3         # weight of the times, and of strums as they were played
WRONG = 0.02                 # the share of wrong answers at which the ways are compared


class Net(nn.Module):
    # TRLC-LINKS: REQ-SND-912
    def __init__(self):
        super().__init__()
        self.rise = nn.Conv1d(2 * ROWS, WIDE, 5, stride=2, padding=2)
        self.shape = nn.Conv1d(WIDE, WIDE, 5, stride=2, padding=2)
        self.string = nn.Linear(WIDE * 12 + ABOUT, STRING)
        self.band = nn.Conv1d(2 * BANDS, BAND, 5, stride=2, padding=2)
        self.all = nn.Linear(STRINGS * STRING + BAND * 23 + BANDS, ALL)
        self.out = nn.Linear(ALL, len(OUT))
        self.drop = nn.Dropout(DROPPED)

    # TRLC-LINKS: REQ-SND-912
    def forward(self, s):
        rises = both(s['rises'].view(-1, ROWS, FRAMES))
        seen = torch.relu(self.shape(torch.relu(self.rise(rises)))).flatten(1)
        about = s['about'].view(-1, ABOUT)
        each = torch.relu(self.string(self.drop(torch.cat([seen, about], 1)))) * about[:, ABOUT - 2:ABOUT - 1]
        bands = torch.relu(self.band(both(s['bands'].view(-1, BANDS, FRAMES)))).flatten(1)
        whole = torch.cat([each.view(len(bands), -1), bands, s['levels']], 1)
        return self.out(self.drop(torch.relu(self.all(self.drop(whole)))))


# TRLC-LINKS: REQ-SND-912
def both(x):
    """The sizes, and once more on a scale of decibels."""
    x = x.float() / 255
    return torch.cat([x, torch.log10(x + 0.01) / 2 + 1], 1)


class Samples:
    # TRLC-LINKS: REQ-SND-912
    def __init__(self, folder):
        parts = sorted(folder.glob('strokes-*.u8'))
        shapes = np.concatenate([np.fromfile(p, np.uint8) for p in parts]).reshape(-1, (STRINGS * ROWS + BANDS) * FRAMES)
        rest = np.concatenate([np.fromfile(p.with_suffix('.f32'), '<f4') for p in parts])
        rest = rest.reshape(len(shapes), -1)
        cut = STRINGS * ROWS * FRAMES
        self.x = {'rises': torch.from_numpy(shapes[:, :cut]), 'bands': torch.from_numpy(shapes[:, cut:]),
                  'about': torch.from_numpy(rest[:, :STRINGS * ABOUT]),
                  'levels': torch.from_numpy(rest[:, STRINGS * ABOUT:STRINGS * ABOUT + BANDS])}
        self.y = dict(zip(ANSWERS, rest[:, STRINGS * ABOUT + BANDS:].T, strict=True))

    # TRLC-LINKS: REQ-SND-912
    def part(self, which):
        return {k: v[which] for k, v in self.x.items()}


# TRLC-LINKS: REQ-SND-912
def loss_of(out, answers, weight):
    total = 0
    for k, name in enumerate(OUT):
        truth = answers[name] / SCALE if name in ('first', 'middle') else answers[name]
        known = torch.isfinite(truth).float() * (1 if name == 'there' else answers['there'])
        truth = torch.nan_to_num(truth)
        if name in ('first', 'middle'):
            each = TIMES * functional.smooth_l1_loss(out[:, k], truth, reduction='none')
        else:
            each = functional.binary_cross_entropy_with_logits(out[:, k], truth, reduction='none')
        total = total + (each * known * weight).mean()
    return total


# TRLC-LINKS: REQ-SND-912
def train(samples, which, rounds):
    net = Net()
    which = torch.from_numpy(np.nonzero(which)[0])
    answers = {k: torch.from_numpy(v.copy()) for k, v in samples.y.items()}
    optimiser = torch.optim.AdamW(net.parameters(), lr=RATE, weight_decay=DECAY)
    steps = (len(which) // BATCH + 1) * rounds
    plan = torch.optim.lr_scheduler.OneCycleLR(optimiser, RATE, total_steps=steps)
    for _ in range(rounds):
        for part in which[torch.randperm(len(which))].split(BATCH):
            now = {k: v[part] for k, v in answers.items()}
            optimiser.zero_grad()
            loss_of(net(samples.part(part)), now, 1 + (REAL - 1) * now['natural']).backward()
            optimiser.step()
            plan.step()
    return net.eval()


# TRLC-LINKS: REQ-SND-912
def answers_of(net, samples, which):
    with torch.no_grad():
        return np.concatenate([net(samples.part(p)).numpy() for p in torch.from_numpy(np.nonzero(which)[0]).split(1024)])


# TRLC-LINKS: REQ-SND-912
def compare(name, out, truth):
    """How many yes and no are told when WRONG of the others are called so."""
    yes, no = out[truth > 0], out[truth <= 0]
    high, low = np.quantile(no, 1 - WRONG), np.quantile(yes, WRONG)
    high, low = max(high, low), min(high, low)
    right = np.mean((out > 0) == (truth > 0))
    print('%-30s %6d  yes %.2f  no %.2f  forced %.3f' % (name, len(out), (yes > high).mean(), (no < low).mean(), right))


# TRLC-LINKS: REQ-SND-912
def measure(net, samples, which):
    out, y = answers_of(net, samples, which), {k: v[which] for k, v in samples.y.items()}
    there = y['there'] > 0
    for made in (1, 0):
        kind = y['natural'] == made
        name = 'as played' if made else 'made'
        compare('strum or none, ' + name, out[kind, 0], y['there'][kind])
        ringing = kind & there & np.isfinite(y['way'])
        for low, high in ((0, 200), (0, 15), (15, 30), (30, 60)):
            now = ringing & (y['spread'] >= low) & (y['spread'] < high) & (y['strings'] > 3)
            compare('way, %s, %d to %d ms' % (name, low, high), out[now, 1], y['way'][now])
        for k in (3, 4):
            off = out[kind & there, k] * SCALE - y[OUT[k]][kind & there]
            print('  %s off by %.1f ms, 95 %% within %.1f' % (OUT[k], np.median(off), np.quantile(abs(off), 0.95)))
    compare('damped', out[there & (y['natural'] == 0), 2], y['damped'][there & (y['natural'] == 0)])


# TRLC-LINKS: REQ-SND-912
def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    p.add_argument('samples', type=Path)
    p.add_argument('--out', type=Path)
    p.add_argument('--without', type=int)
    p.add_argument('--rounds', type=int, default=5)
    a = p.parse_args()
    torch.manual_seed(1)
    torch.set_num_threads(1)
    samples = Samples(a.samples)
    learners = samples.y['player'] != (-1 if a.without is None else a.without)
    print(learners.sum(), 'samples,', sum(v.numel() for v in Net().parameters()), 'weights', flush=True)
    net = train(samples, learners, a.rounds)
    if a.without is not None:
        measure(net, samples, ~learners)
    if a.out:
        a.out.write_text(json.dumps({k: {'size': list(v.shape), 'values': [round(x, 4) for x in v.flatten().tolist()]}
                                     for k, v in net.state_dict().items()}) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
