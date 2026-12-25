#!/usr/bin/env python3
"""Icons for The Hunt: a red eye in the dark."""

from PIL import Image, ImageDraw, ImageFilter

OUT = "/workspace/hunt/public/icons"
S = 1024
BLOOD = (224, 53, 63)
PALE = (255, 226, 226)
BG = (5, 5, 10)


def build(padding_ratio=0.0):
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    pad = int(S * padding_ratio)
    inner = S - pad * 2
    radius = int(inner * 0.23)

    plate = Image.new("RGBA", (inner, inner), (0, 0, 0, 0))
    pd = ImageDraw.Draw(plate)
    pd.rounded_rectangle([0, 0, inner - 1, inner - 1], radius=radius, fill=BG + (255,))

    glow = Image.new("RGBA", (inner, inner), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([inner * 0.16, inner * 0.32, inner * 0.84, inner * 0.68], fill=BLOOD + (150,))
    glow = glow.filter(ImageFilter.GaussianBlur(inner * 0.07))
    plate.alpha_composite(glow)

    eye = Image.new("RGBA", (inner, inner), (0, 0, 0, 0))
    ed = ImageDraw.Draw(eye)
    w = max(6, int(inner * 0.035))
    box = [inner * 0.14, inner * 0.20, inner * 0.86, inner * 0.80]
    ed.arc(box, start=200, end=340, fill=PALE + (235,), width=w)
    ed.arc(box, start=20, end=160, fill=PALE + (235,), width=w)

    cx = cy = inner // 2
    r = int(inner * 0.135)
    ed.ellipse([cx - r, cy - r, cx + r, cy + r], fill=BLOOD + (255,))
    r2 = int(inner * 0.055)
    ed.ellipse([cx - r2, cy - r2, cx + r2, cy + r2], fill=(8, 6, 10, 255))

    plate.alpha_composite(eye)
    canvas.alpha_composite(plate, (pad, pad))
    return canvas


def main():
    master = build(0.0)
    maskable = build(0.16)
    master.save(f"{OUT}/icon-1024.png")
    for size in (512, 192, 180, 32):
        master.resize((size, size), Image.LANCZOS).save(f"{OUT}/icon-{size}.png")
    maskable.resize((512, 512), Image.LANCZOS).save(f"{OUT}/icon-512-maskable.png")
    master.resize((180, 180), Image.LANCZOS).save(f"{OUT}/apple-touch-icon-180.png")
    master.resize((32, 32), Image.LANCZOS).save(f"{OUT}/favicon-32.png")
    print("icons written")


if __name__ == "__main__":
    main()
