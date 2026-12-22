#!/usr/bin/env python3
"""Draws the leaf sprays in public/nature from scratch (no photographs, so no licence questions).
   draw-leaves.py <public/nature>"""
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1]
S = 1536


def leaf(im, x, y, ang, L, kind, tone, rnd):
    """One leaf: outline, lit half / shaded half, midrib and side veins."""
    n = 40
    ca, sa = math.cos(ang), math.sin(ang)
    def half(t):
        if kind == 'oak':                       # rounded lobes, wider past the middle
            body = math.sin(math.pi * min(1, t ** 1.25)) ** 0.8 * 0.34
            return body * (0.72 + 0.34 * math.cos(t * 2 * math.pi * 3.6 + 2.6)) + 0.012
        return math.sin(math.pi * t ** 0.85) ** 1.1 * 0.2 + 0.006
    bend = rnd.uniform(-.18, .18)
    def P(t, s):
        u, v = t * L, s * L + bend * L * t * t
        return (x + u * ca - v * sa, y + u * sa + v * ca)
    d = ImageDraw.Draw(im)
    c = np.array(tone, float)
    f = lambda k: tuple(int(max(0, min(255, v))) for v in c * k) + (255,)
    ts = [i / n for i in range(n + 1)]
    up = [P(t, half(t)) for t in ts]
    dn = [P(t, -half(t)) for t in ts]
    mid = [P(t, 0) for t in ts]
    a, b = (1.08, .84) if rnd.random() < .5 else (.86, 1.06)
    d.polygon(up + mid[::-1], fill=f(a))
    d.polygon(dn + mid[::-1], fill=f(b))
    for i in range(1, 7):
        t = i / 7.6
        for s in (1, -1):
            d.line([P(t, 0), P(min(1, t + .1), s * half(min(1, t + .1)) * .85)], fill=f(1.2 if s > 0 else 1.05), width=2)
    d.line(mid, fill=f(1.32), width=4)


def spray(kind, seed):
    rnd = random.Random(seed)
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    base = {'oak': (108, 138, 68), 'ash': (118, 152, 72)}[kind]
    twigs = [((S / 2, S * .99), (S / 2 + rnd.uniform(-60, 60), S * .2))]
    for i in range(8):
        t = .12 + i * .1
        s = 1 if i % 2 else -1
        a = (S / 2, S * (.99 - .79 * t))
        l = S * rnd.uniform(.26, .4) * (1.1 - t * .5)
        an = -math.pi / 2 + s * rnd.uniform(.7, 1.15)
        twigs.append((a, (a[0] + math.cos(an) * l, a[1] + math.sin(an) * l)))
    for a, b in twigs:
        d.line([a, b], fill=(84, 70, 48, 255), width=9)
    L = []
    for a, b in twigs:
        an = math.atan2(b[1] - a[1], b[0] - a[0])
        n = 8 if kind == 'oak' else 11
        for i in range(n):
            t = .2 + .8 * i / (n - 1)
            s = 1 if i % 2 else -1
            L.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, an + (s * rnd.uniform(.5, 1.25) if i < n - 1 else 0)))
    rnd.shuffle(L)
    for i, (x, y, an) in enumerate(L):
        k = .5 + .62 * i / len(L) + rnd.uniform(-.14, .14)      # leaves underneath are darker
        h = rnd.uniform(-10, 8)
        leaf(im, x, y, an, S * (rnd.uniform(.115, .165) if kind == 'oak' else rnd.uniform(.105, .15)), kind, ((base[0] + h) * k, base[1] * k, (base[2] - h * .5) * k), rnd)
    return im


def cedar(seed):
    rnd = random.Random(seed)
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    def twig(x, y, an, l, depth, k):
        x2, y2 = x + math.cos(an) * l, y + math.sin(an) * l
        c = tuple(int(v * k) for v in (104, 134, 84)) + (255,)
        d.line([(x, y), (x2, y2)], fill=c, width=[30, 28, 24, 20][depth])
        if depth < 3:
            n = [13, 7, 5][depth]
            for i in range(n):
                t = (i + 1) / n
                twig(x + (x2 - x) * t, y + (y2 - y) * t, an + (1 if i % 2 else -1) * rnd.uniform(.35, .8), l * [.42, .42, .4][depth] * (1.15 - .5 * t), depth + 1, k * rnd.uniform(.85, 1.2))
    twig(S / 2, S * .99, -math.pi / 2, S * .82, 0, .8)
    return im


def save(im, name):
    im = im.resize((512, 512), Image.LANCZOS)
    a = np.asarray(im).astype(float)
    # leaf color carried under the clear parts so edges never turn dark
    m = a[..., 3] > 128
    a[a[..., 3] < 40, :3] = a[m][:, :3].mean(0)
    Image.fromarray(a.astype('uint8'), 'RGBA').save(f'{out}/{name}.webp', quality=88, exact=True)
    print(name, 'cover', m.mean())


save(spray('oak', 3), 'oak'); save(spray('ash', 8), 'ash'); save(cedar(5), 'cedar')
