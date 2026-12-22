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
    """A few forked twigs with leaves bunched toward the ends, open sky between them."""
    rnd = random.Random(seed)
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    base = {'oak': (98, 124, 56), 'ash': (104, 130, 62)}[kind]
    L = []

    def twig(x, y, an, l, depth):
        n = 7
        for i in range(n):                                  # a little crooked, like the real thing
            an += rnd.uniform(-.13, .13)
            x2, y2 = x + math.cos(an) * l / n, y + math.sin(an) * l / n
            d.line([(x, y), (x2, y2)], fill=(74, 62, 44, 255), width=[13, 8, 5][depth])
            x, y = x2, y2
            t = (i + 1) / n
            if depth < 2 and i in ((1, 2, 3, 4, 5) if depth == 0 else (2, 4)):
                s = 1 if (i + depth) % 2 else -1
                twig(x, y, an + s * rnd.uniform(.5, 1.0), l * rnd.uniform(.42, .62) * (1.1 - .3 * t), depth + 1)
            if t > (.72 if depth == 0 else .35):
                for _ in range(2 if depth else 1):
                    L.append((x, y, an + rnd.choice((-1, 1)) * rnd.uniform(.35, 1.35)))
        for a in (-.7, -.25, .2, .65):
            L.append((x, y, an + a + rnd.uniform(-.15, .15)))
    twig(S / 2, S * .99, -math.pi / 2, S * .74, 0)
    rnd.shuffle(L)
    for i, (x, y, an) in enumerate(L):
        k = .46 + .66 * i / len(L) + rnd.uniform(-.17, .17)
        h = rnd.uniform(-9, 9)
        size = S * (rnd.uniform(.075, .125) if kind == 'oak' else rnd.uniform(.07, .105))
        size = min(size, .99 * min(x, S - x, y) + 20)
        leaf(im, x, y, an, size, kind, ((base[0] + h) * k, base[1] * k, (base[2] - h * .5) * k), rnd)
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
