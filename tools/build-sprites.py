#!/usr/bin/env python3
"""Build four-frame pixel sprites from the generated character portraits.

Requires Pillow. Each sheet has four 64x96 frames per row, in the order
idle, walk, sit, wave, love, mad, dance, sleep. Nearest-neighbour processing
preserves the generated pixel art. The original images remain untouched.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'assets' / 'characters'
OUTPUT = ROOT / 'assets' / 'sprites'
OUTPUT.mkdir(parents=True, exist_ok=True)
W, H = 64, 96
STATES = ('idle', 'walk', 'sit', 'wave', 'love', 'mad', 'dance', 'sleep')


def paste(canvas, image, xy):
    canvas.alpha_composite(image, xy)


def animate(base, state, frame):
    result = Image.new('RGBA', (W, H))
    if state == 'idle':
        paste(result, base, ([0, 0, 0, 1][frame], [0, -1, -2, -1][frame]))
    elif state == 'walk':
        # Move the two feet in opposing directions while the upper body bobs.
        bob = [0, -2, 0, -1][frame]
        paste(result, base.crop((0, 0, W, 74)), (0, bob))
        left, right = [-2, 0, 2, 0][frame], [2, 0, -2, 0][frame]
        paste(result, base.crop((0, 74, 32, H)), (left, 74))
        paste(result, base.crop((32, 74, W, H)), (32 + right, 74))
    elif state in ('sit', 'sleep'):
        height = [73, 74, 75, 72][frame]
        seated = base.resize((W, height), Image.Resampling.NEAREST)
        paste(result, seated, (0, H - height))
    elif state == 'wave':
        # Raise and swing the right arm, while retaining the same character.
        body = base.copy()
        arm = base.crop((45, 59, 64, 79))
        body.paste((0, 0, 0, 0), (45, 59, 64, 79))
        paste(result, body, (0, [0, -1, 0, 1][frame]))
        arm = arm.rotate([15, 35, 55, 35][frame], resample=Image.Resampling.NEAREST, expand=True)
        paste(result, arm, (43, [51, 47, 45, 47][frame]))
    elif state == 'love':
        paste(result, base, ([0, 0, 0, 1][frame], [0, -3, -6, -3][frame]))
    elif state == 'mad':
        paste(result, base, ([-2, -1, 2, 1][frame], 0))
    elif state == 'dance':
        angle = [-7, -2, 7, 2][frame]
        tilted = base.rotate(angle, resample=Image.Resampling.NEAREST, expand=False, center=(32, 85))
        paste(result, tilted, (0, [0, -3, 0, -3][frame]))
    return result


for path in sorted(SOURCE.glob('*.png')):
    source = Image.open(path).convert('RGBA')
    bounds = source.getchannel('A').getbbox()
    if bounds is None:
        raise ValueError(f'Empty character: {path}')
    # Explicit common dimensions and baseline prevent different apparent sizes.
    source = source.crop(bounds).resize((54, 76), Image.Resampling.NEAREST)
    base = Image.new('RGBA', (W, H))
    paste(base, source, (5, 12))
    sheet = Image.new('RGBA', (W * 4, H * len(STATES)))
    for row, state in enumerate(STATES):
        for frame in range(4):
            paste(sheet, animate(base, state, frame), (frame * W, row * H))
    sheet.save(OUTPUT / path.name, optimize=True)
