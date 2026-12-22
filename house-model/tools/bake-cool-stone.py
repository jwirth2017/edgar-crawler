#!/usr/bin/env python3
"""The cooler gray-cream version of the stone scan: same stones, most of the tan taken out.
   bake-cool-stone.py <public/photo>"""
import sys
import numpy as np
from PIL import Image
p = sys.argv[1]
a = (np.asarray(Image.open(f'{p}/stone.webp').convert('RGB')).astype(np.float32) / 255) ** 2.2
l = (a @ np.array([.2126, .7152, .0722], np.float32))[..., None]
c = l + (a - l) * 0.56                                   # keep the stone-to-stone variation, lose the overall tan
c *= np.array([1.0, 1.0, 1.0]) * (l.mean() / (c @ np.array([.2126, .7152, .0722])).mean()) * 1.45        # and lighter, like the reference stone
c = c / (1 + np.maximum(c - .55, 0) * .6)                 # ease the brightest stones off pure white
Image.fromarray((np.clip(c, 0, 1) ** (1 / 2.2) * 255 + .5).astype('uint8')).save(f'{p}/stone-cool.webp', quality=82)
m = c.mean((0, 1)); print('mean', m, 'red/blue', m[0] / m[2], 'was', a.mean((0, 1))[0] / a.mean((0, 1))[2])
