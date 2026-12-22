#!/usr/bin/env python3
"""Arrowhead's wall stone: a CC0 scan (Poly Haven "Castle Wall Varriation", 6.56 ft) re-laid into a 20 ft
   pattern with no visible repeat (image quilting: pieces overlap and join along the least visible seam),
   then colored to the real house: warm gray stones, light flush mortar.
   bake-stone.py <diff.jpg> <nor_gl.jpg> <public/photo>"""
import sys
import numpy as np
from PIL import Image
diff, nor, out = sys.argv[1:4]
N, B, O = 3072, 256, 80                     # output, step between pieces, overlap (px); 154 px per foot
src = np.asarray(Image.open(diff).convert('RGB').resize((1024, 1024), Image.LANCZOS)).astype(np.float32) / 255
srn = np.asarray(Image.open(nor).convert('RGB').resize((1024, 1024), Image.LANCZOS)).astype(np.float32) / 255
rng = np.random.default_rng(7)
L = src.mean(2)
W = B + O
D = 4                                        # search at quarter size
low = np.asarray(Image.fromarray((src * 255).astype('uint8')).resize((1024 // D,) * 2, Image.BOX)).astype(np.float32) / 255
wrap = np.concatenate([low, low[: W // D + 1]], 0); wrap = np.concatenate([wrap, wrap[:, : W // D + 1]], 1)
res = np.zeros((N + O, N + O, 3), np.float32); rsn = res.copy()
n = N // B
used = []


def cut(err):
    """Least visible path down an overlap strip; returns a soft mask (1 = new piece)."""
    c = err.copy()
    for i in range(1, len(c)):
        p = np.pad(c[i - 1], 1, constant_values=1e9)
        c[i] += np.minimum(np.minimum(p[:-2], p[1:-1]), p[2:])
    j = int(c[-1].argmin()); m = np.zeros_like(c); x = np.arange(c.shape[1])
    for i in range(len(c) - 1, -1, -1):
        m[i] = np.clip((x - j) / 3 + .5, 0, 1)
        if i:
            a = max(0, j - 1); j = a + int(c[i - 1][a:j + 2].argmin())
    return m


def take(a, y, x):
    return np.take(np.take(a, np.arange(y, y + W) % 1024, 0), np.arange(x, x + W) % 1024, 1)


ys = np.arange(0, 1024 // D, 2)
for r in range(n):
    for k in range(n):
        y, x = r * B, k * B
        tgt = res[y:y + W, x:x + W]
        known = np.zeros((W, W), bool)
        if r: known[:O] = 1
        if k: known[:, :O] = 1
        if r == n - 1: known[B:] = 1         # meets the first row and column again, so the result repeats cleanly
        if k == n - 1: known[:, B:] = 1
        t2, k2 = tgt[::D, ::D], known[::D, ::D]
        e = np.zeros((len(ys), len(ys)), np.float32)
        if known.any():
            idx = np.argwhere(k2); idx = idx[rng.permutation(len(idx))[:260]]
            for a, b in idx:
                e += ((wrap[a:a + 1024 // D, b:b + 1024 // D][::2, ::2] - t2[a, b]) ** 2).sum(2)
            e /= len(idx)
        for (py, px, uy, ux) in used:       # do not lay the same stones close together
            if min(abs(py - r), n - abs(py - r)) + min(abs(px - k), n - abs(px - k)) <= 3:
                dy = np.abs(ys * D - uy); dx = np.abs(ys * D - ux)
                dy = np.minimum(dy, 1024 - dy)[:, None]; dx = np.minimum(dx, 1024 - dx)[None]
                e = e + .05 * np.exp(-(dy ** 2 + dx ** 2) / (2 * 120.0 ** 2))
        c = np.argsort(e.ravel())[:3]
        iy, ix = np.unravel_index(int(rng.choice(c)), e.shape)
        uy, ux = int(ys[iy] * D), int(ys[ix] * D)
        used.append((r, k, uy, ux))
        p, q = take(src, uy, ux), take(srn, uy, ux)
        m = np.ones((W, W), np.float32)
        d = ((p - tgt) ** 2).sum(2)
        if k: m[:, :O] = np.minimum(m[:, :O], cut(d[:, :O]))
        if r: m[:O] = np.minimum(m[:O], cut(d[:O].T).T)
        if k == n - 1: m[:, B:] = np.minimum(m[:, B:], cut(d[:, B:][:, ::-1])[:, ::-1])
        if r == n - 1: m[B:] = np.minimum(m[B:], cut(d[B:].T[:, ::-1])[:, ::-1].T)
        for R, s in ((res, p), (rsn, q)):
            v = R[y:y + W, x:x + W] * (1 - m[..., None]) + s * m[..., None]
            R[y:y + W, x:x + W] = v
            if k == 0: R[y:y + W, N:N + O] = R[y:y + W, :O]
            if r == 0: R[N:N + O, x:x + W] = R[:O, x:x + W]
            if k == n - 1: R[y:y + W, :O] = R[y:y + W, N:N + O]
            if r == n - 1: R[:O, x:x + W] = R[N:N + O, x:x + W]
res, rsn = res[:N, :N], rsn[:N, :N]

# color: linear light. Keep each stone's own shade, take out the orange, olive and blue, settle on a warm gray
a = res ** 2.2
l = (a @ np.array([.2126, .7152, .0722], np.float32))[..., None]
mean = l.mean()
c = l + (a - l) * .27
c *= np.array([1.125, 1.0, .85], np.float32) / (c.mean((0, 1)) / mean)
lc = np.maximum((c @ np.array([.2126, .7152, .0722], np.float32))[..., None], 1e-4)
want = .325 * (lc / mean) ** .6             # softer contrast from stone to stone, as in the photographs
c = c / lc * want
c = np.minimum(c, .41 + (c - .41) * .25)
print('mean', c.mean((0, 1)).round(3), 'red/blue', (c.mean((0, 1))[0] / c.mean((0, 1))[2]).round(2))
Image.fromarray((np.clip(c, 0, 1) ** (1 / 2.2) * 255 + .5).astype('uint8')).save(f'{out}/stone-arrowhead.webp', quality=84)
Image.fromarray((np.clip(rsn, 0, 1) * 255 + .5).astype('uint8')).save(f'{out}/stone-arrowhead-n.webp', quality=86)
