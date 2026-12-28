#!/usr/bin/env python3
# ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
# SPDX-License-Identifier: GPL-3.0-or-later
"""Trains the network of the practice mode's checker: train.py SAMPLES OUT.json

Input: the figures of studio/src/lib/practice/evidence.ts for notes that were struck and for notes that were
not (samples.ts). Every kind of recording counts the same. A fifth of the recordings says when to stop.
"""
import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch

SIZES = (64, 32)
ROUNDS, PATIENCE, BATCH = 300, 8, 1024
HELD = 5                     # every fifth recording says when to stop


@dataclass
class Part:
    """Figures, answers and weights."""
    x: torch.Tensor
    y: torch.Tensor
    w: torch.Tensor

    # TRLC-LINKS: REQ-SND-912
    def part(self, which):
        return Part(self.x[which], self.y[which], self.w[which])


class Samples:
    # TRLC-LINKS: REQ-SND-912
    def __init__(self, folder):
        about = json.loads((folder / 'samples.json').read_text(encoding='utf-8'))
        data = np.fromfile(folder / 'samples.f32', '<f4').reshape(-1, about['figures'] + 1)
        kinds, which = np.unique(about['kinds'], return_inverse=True)
        share = np.bincount(which)
        for k, n in zip(kinds, share, strict=True):
            print('%-20s %7d samples' % (k, n))
        self.recordings, self.y, self.x = np.array(about['recordings']), data[:, 0], data[:, 1:]
        self.w = ((len(which) / len(kinds) / share)[which] ** 0.5).astype(np.float32)
        self.mean, self.scale = self.x.mean(0), self.x.std(0) + 1e-3

    # TRLC-LINKS: REQ-SND-912
    def scaled(self, x):
        return (x - self.mean) / self.scale

    # TRLC-LINKS: REQ-SND-912
    def tensors(self, which):
        return Part(*(torch.from_numpy(v[which]) for v in (self.scaled(self.x), self.y, self.w)))

    # TRLC-LINKS: REQ-SND-912
    def net(self, network):
        """Trained on all of them, but for the fifth of the recordings that says when to stop."""
        _, which = np.unique(self.recordings, return_inverse=True)
        return train(self.tensors(slice(None)), torch.from_numpy(which % HELD == HELD - 1), network)


# TRLC-LINKS: REQ-SND-912
def network(width):
    sizes = (width, *SIZES)
    layers = []
    for a, b in zip(sizes, sizes[1:], strict=False):
        layers += [torch.nn.Linear(a, b), torch.nn.ReLU()]
    return torch.nn.Sequential(*layers, torch.nn.Linear(sizes[-1], 1))


# TRLC-LINKS: REQ-SND-912
def loss_of(net, s):
    each = torch.nn.functional.binary_cross_entropy_with_logits(net(s.x)[:, 0], s.y, reduction='none')
    return (each * s.w).sum() / s.w.sum()


# TRLC-LINKS: REQ-SND-912
def train(s, held, network):
    net = network(s.x.shape[1])
    test = s.part(held)
    best, state, waited = np.inf, None, 0
    optimiser = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=1e-2)
    kept = torch.nonzero(~held)[:, 0]
    for _ in range(ROUNDS):
        for part in kept[torch.randperm(len(kept))].split(BATCH):
            optimiser.zero_grad()
            loss_of(net, s.part(part)).backward()
            optimiser.step()
        with torch.no_grad():
            now = float(loss_of(net, test))
        if now < best:
            best, waited = now, 0
            state = {k: v.clone() for k, v in net.state_dict().items()}
        elif (waited := waited + 1) == PATIENCE:
            break
    print('loss %.4f' % best, flush=True)
    net.load_state_dict(state)
    return net


# TRLC-LINKS: REQ-SND-912
def written(net, mean, scale):
    layers = [m for m in net if isinstance(m, torch.nn.Linear)]
    return {'mean': np.round(mean, 4).tolist(), 'scale': np.round(scale, 4).tolist(),
            'layers': [{'weights': [[round(v, 4) for v in row] for row in m.weight.tolist()],
                        'bias': [round(v, 4) for v in m.bias.tolist()]} for m in layers]}


# TRLC-LINKS: REQ-SND-912
def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    p.add_argument('samples', type=Path)
    p.add_argument('out', type=Path)
    a = p.parse_args()
    torch.manual_seed(1)
    torch.set_num_threads(1)
    samples = Samples(a.samples)
    net = samples.net(network)
    a.out.write_text(json.dumps(written(net, samples.mean, samples.scale)) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
