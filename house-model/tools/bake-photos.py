#!/usr/bin/env python3
"""Turns Poly Haven downloads (CC0) into the compact files in public/photo.

  bake-photos.py <folder with downloads> <public/photo> sky|stone|roof

sky:   upper half of an 8k HDR sky, sun moved to the middle, brightness stored as a 1/3 power (x 16).
stone: a 5 ft wall scan re-stitched (color + relief together) into a 15 ft seamless piece, so no repeat shows.
"""
import sys
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src, out, what = sys.argv[1:4]


def read_hdr(p):
    b = open(p, 'rb').read()
    i = b.index(b'\n\n') + 2
    j = b.index(b'\n', i)
    _, h, _, w = b[i:j].split()
    h, w = int(h), int(w)
    pos = j + 1
    rgbe = np.zeros((h // 2 + 8, w, 4), np.uint8)
    for y in range(h // 2 + 8):
        pos += 4
        for c in range(4):
            x = 0
            row = bytearray()
            while x < w:
                n = b[pos]
                if n > 128:
                    n -= 128
                    row += b[pos + 1:pos + 2] * n
                    pos += 2
                else:
                    row += b[pos + 1:pos + 1 + n]
                    pos += 1 + n
                x += n
            rgbe[y, :, c] = np.frombuffer(bytes(row), np.uint8)
    e = np.ldexp(1.0, rgbe[..., 3].astype(int) - 136)
    return (rgbe[..., :3] * e[..., None]).astype(np.float32), h


def sky():
    a, h = read_hdr(f'{src}/sky8.hdr')
    a = a[:h // 2]
    w = a.shape[1]
    lum = a @ [0.3, 0.59, 0.11]
    k = 16
    small = lum[:h // 2 // k * k].reshape(h // 2 // k, k, w // k, k).mean((1, 3))
    y, x = np.unravel_index(small.argmax(), small.shape)
    print('sun elevation', 90 - (y + .5) * k / h * 180, 'peak', lum.max())
    a = np.roll(a, w // 2 - int((x + .5) * k), 1)
    lum = np.minimum(a @ [0.3, 0.59, 0.11], 60 * np.median(lum))
    ev = (0.5 - (np.arange(h // 2) + .5) / h) * np.pi
    E = (lum * (np.sin(ev) * np.cos(ev))[:, None]).sum() * (np.pi / h) * (2 * np.pi / w)
    a = np.clip(a * (2.0 / E) / 16, 0, 1) ** (1 / 3)
    im = Image.fromarray((a * 255 + .5).astype(np.uint8)).resize((6144, 1536), Image.LANCZOS)
    im.save(f'{out}/sky-golden.webp', quality=92, method=5)
    im.resize((1440, 360)).save(f'{src}/sky-check.jpg')


def stone():
    N = 1024
    d = np.asarray(Image.open(f'{src}/rustic_stone_wall_02_diff.jpg').convert('RGB').resize((N, N), Image.LANCZOS)).astype(np.float32)
    n = np.asarray(Image.open(f'{src}/rustic_stone_wall_02_nor_gl.jpg').convert('RGB').resize((N, N), Image.LANCZOS)).astype(np.float32)
    # even out the big light/dark areas of the photograph so patches from different spots match
    low = np.asarray(Image.fromarray(d.astype(np.uint8)).resize((4, 4), Image.BOX).resize((N, N), Image.BICUBIC)).astype(np.float32)
    d = np.clip(d * (d.mean((0, 1)) / np.maximum(low, 1)) ** 0.8, 0, 255)
    S = np.concatenate([d, n], 2)
    S = np.concatenate([np.concatenate([S, S], 1)] * 2, 0)      # the scan itself tiles
    P, O, G = 384, 128, 12
    step = P - O
    T = G * step
    W = np.zeros((T + O, T + O, 6), np.float32)
    rng = np.random.default_rng(5)
    s4 = S[::4, ::4, :3]

    def seam(e):
        """Cheapest top-to-bottom path through an error patch (rows x overlap)."""
        c = e.copy()
        for i in range(1, len(c)):
            p = c[i - 1]
            c[i] += np.minimum(np.minimum(np.r_[1e9, p[:-1]], p), np.r_[p[1:], 1e9])
        path = [int(c[-1].argmin())]
        for i in range(len(c) - 2, -1, -1):
            j = path[-1]
            lo = max(0, j - 1)
            path.append(lo + int(c[i, lo:j + 2].argmin()))
        path = np.array(path[::-1])[:, None]
        x = np.arange(e.shape[1])[None]
        return np.clip((x - path) / 5 + .5, 0, 1)                # 5 px feather

    used = []
    for gy in range(G + 1):
        for gx in range(G + 1):
            y0, x0 = gy * step, gx * step
            h = P if gy < G else O
            w = P if gx < G else O
            if gy == G or gx == G:
                continue
            tgt = np.zeros((P, P, 6), np.float32)
            have = np.zeros((P, P), bool)
            ys = (y0 + np.arange(P))
            xs = (x0 + np.arange(P))
            tgt = W[np.ix_(ys % T, xs % T)]
            L, U = gx > 0, gy > 0
            R, D = gx == G - 1, gy == G - 1
            m = np.zeros((P, P), bool)
            if L: m[:, :O] = 1
            if U: m[:O] = 1
            if R: m[:, -O:] = 1
            if D: m[-O:] = 1
            t4, m4 = tgt[::4, ::4, :3], m[::4, ::4]
            best, bo = 1e18, (0, 0)
            for _ in range(700 if m.any() else 1):
                oy, ox = rng.integers(0, N // 4, 2)
                if any(min(abs(oy - a), N // 4 - abs(oy - a)) + min(abs(ox - b), N // 4 - abs(ox - b)) < 14 for a, b in used[-14:]):
                    continue
                c = s4[oy:oy + P // 4, ox:ox + P // 4]
                v = ((c - t4)[m4] ** 2).mean() if m.any() else 0
                if v < best: best, bo = v, (oy, ox)
            used.append(bo)
            c = S[bo[0] * 4:bo[0] * 4 + P, bo[1] * 4:bo[1] * 4 + P]
            e = ((c[..., :3] - tgt[..., :3]) ** 2).mean(2)
            a = np.ones((P, P), np.float32)
            if L: a[:, :O] = np.minimum(a[:, :O], seam(e[:, :O]))
            if U: a[:O] = np.minimum(a[:O], seam(e[:O].T).T)
            if R: a[:, -O:] = np.minimum(a[:, -O:], seam(e[:, ::-1][:, :O])[:, ::-1])
            if D: a[-O:] = np.minimum(a[-O:], seam(e[::-1][:O].T).T[::-1])
            W[np.ix_(ys % T, xs % T)] = tgt * (1 - a[..., None]) + c * a[..., None]
    W = W[:T, :T]
    print('px', T, 'feet', T / N * 1.5 / 0.3048)
    Image.fromarray(np.clip(W[..., :3], 0, 255).astype(np.uint8)).save(f'{out}/stone.webp', quality=82, method=5)
    Image.fromarray(np.clip(W[..., 3:], 0, 255).astype(np.uint8)).save(f'{out}/stone-n.webp', quality=80, method=5)
    Image.fromarray(np.clip(W[..., :3], 0, 255).astype(np.uint8)).resize((1000, 1000), Image.LANCZOS).save(f'{src}/stone-check.jpg')


def roof():
    for k, o in [('diff', ''), ('nor_gl', '-n')]:
        Image.open(f'{src}/grey_roof_01_{k}.jpg').convert('RGB').save(f'{out}/slate{o}.webp', quality=82, method=5)
    for k, o in [('diff', ''), ('nor_gl', '-n')]:
        Image.open(f'{src}/gravel_concrete_{k}.jpg').convert('RGB').resize((1024, 1024), Image.LANCZOS).save(f'{out}/drive{o}.webp', quality=80, method=5)


{'sky': sky, 'stone': stone, 'roof': roof}[what]()
