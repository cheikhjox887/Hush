#!/usr/bin/env python3
"""HUSH icon round two: rendered, minimal, dark. Three directions."""

from PIL import Image, ImageDraw, ImageFilter

S = 1024
OUT = "/downloads/hush-icons2"
ACCENT = (255, 62, 74)


def plate():
    base = Image.new("RGB", (S, S), (8, 8, 11))
    light = Image.radial_gradient("L").resize((S, S)).filter(ImageFilter.GaussianBlur(60))
    tint = Image.new("RGB", (S, S), (34, 34, 44))
    mask = light.point(lambda v: max(0, 58 - v // 3))
    base.paste(tint, (0, 0), mask)
    return base.convert("RGBA")


def rounded_mask(radius_ratio=0.235):
    m = Image.new("L", (S, S), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * radius_ratio), fill=255)
    return m


def finish(img, pad_ratio=0.0):
    mask = rounded_mask()
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(img.convert("RGBA"), (0, 0), mask)
    if pad_ratio <= 0:
        return out
    pad = int(S * pad_ratio)
    small = out.resize((S - pad * 2, S - pad * 2), Image.LANCZOS)
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    canvas.alpha_composite(small, (pad, pad))
    return canvas


def icon_door():
    img = plate()
    slab = Image.new("RGB", (S, S), (0, 0, 0))
    sd = ImageDraw.Draw(slab)
    for y in range(110, 990):
        t = (y - 110) / 880.0
        v = int(42 - 24 * t)
        sd.line([(140, y), (712, y)], fill=(v, v, v + 5))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rectangle([140, 110, 712, 990], fill=255)
    img.paste(slab, (0, 0), mask)
    d = ImageDraw.Draw(img)
    d.line([(712, 110), (712, 990)], fill=(104, 36, 36), width=5)
    gap = Image.new("RGB", (S, S), (0, 0, 0))
    gd = ImageDraw.Draw(gap)
    gd.rectangle([722, 128, 760, 972], fill=(255, 168, 140))
    gd.rectangle([734, 150, 750, 950], fill=(255, 236, 222))
    bloom = gap.filter(ImageFilter.GaussianBlur(58))
    core = gap.filter(ImageFilter.GaussianBlur(5))
    img = Image.alpha_composite(img, bloom.convert("RGBA"))
    img = Image.alpha_composite(img, core.convert("RGBA"))
    floor = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    fd = ImageDraw.Draw(floor)
    fd.polygon([(722, 966), (760, 966), (930, 1024), (520, 1024)], fill=ACCENT + (120,))
    floor = floor.filter(ImageFilter.GaussianBlur(40))
    img = Image.alpha_composite(img, floor)
    return finish(img)


def icon_orb():
    img = plate()
    r = int(S * 0.30)
    cx, cy = S // 2, S // 2
    grad = Image.radial_gradient("L").resize((r * 2, r * 2))
    body = Image.new("RGB", (r * 2, r * 2), (6, 6, 9))
    hi = Image.new("RGB", (r * 2, r * 2), (58, 58, 72))
    mask = grad.point(lambda v: max(0, 190 - v))
    body.paste(hi, (0, 0), mask)
    circle = Image.new("L", (r * 2, r * 2), 0)
    ImageDraw.Draw(circle).ellipse([0, 0, r * 2 - 1, r * 2 - 1], fill=255)
    sphere = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sphere.paste(body.convert("RGBA"), (cx - r, cy - r), circle)
    img = Image.alpha_composite(img, sphere)
    pool = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(pool).ellipse([cx - r * 0.9, cy + r * 0.55, cx + r * 0.9, cy + r * 1.25], fill=ACCENT + (90,))
    img = Image.alpha_composite(img, pool.filter(ImageFilter.GaussianBlur(50)))
    rim = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim)
    rd.ellipse([cx - r, cy - r, cx + r, cy + r], outline=ACCENT + (255,), width=int(r * 0.09))
    cut = Image.new("L", (S, S), 0)
    ImageDraw.Draw(cut).ellipse([cx - r - 60, cy - r - 60, cx + r - 30, cy + r - 30], fill=255)
    keep = Image.eval(cut, lambda v: 255 - v)
    rim.putalpha(Image.composite(rim.getchannel("A"), Image.new("L", (S, S), 0), keep))
    rim = rim.filter(ImageFilter.GaussianBlur(3))
    glow = rim.filter(ImageFilter.GaussianBlur(38))
    img = Image.alpha_composite(img, glow)
    img = Image.alpha_composite(img, rim)
    return finish(img)


def icon_keyhole():
    """A keyhole cut in the dark, lit from behind."""
    img = plate()
    cx = S // 2
    shape = Image.new("L", (S, S), 0)
    sh = ImageDraw.Draw(shape)
    sh.ellipse([cx - 132, 214, cx + 132, 486], fill=255)
    sh.polygon([(cx - 70, 440), (cx + 70, 440), (cx + 128, 838), (cx - 128, 838)], fill=255)

    light = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    light.paste(Image.new("RGBA", (S, S), (255, 104, 84, 255)), (0, 0), shape)
    img = Image.alpha_composite(img, light.filter(ImageFilter.GaussianBlur(56)))
    img = Image.alpha_composite(img, light.filter(ImageFilter.GaussianBlur(4)))

    # the hole reads as a hole: darkened inside, bright rim only
    hole = shape.filter(ImageFilter.MinFilter(11))
    dark = Image.new("RGBA", (S, S), (5, 4, 6, 255))
    img.paste(dark, (0, 0), hole)

    rim = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    rim.paste(Image.new("RGBA", (S, S), (255, 158, 130, 255)), (0, 0), shape)
    inner_mask = shape.filter(ImageFilter.MinFilter(11)).point(lambda v: 255 - v)
    rim.putalpha(Image.composite(rim.getchannel("A"), Image.new("L", (S, S), 0), inner_mask))
    img = Image.alpha_composite(img, rim.filter(ImageFilter.GaussianBlur(2)))

    spill = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(spill).ellipse([cx - 210, 800, cx + 210, 1040], fill=ACCENT + (80,))
    img = Image.alpha_composite(img, spill.filter(ImageFilter.GaussianBlur(60)))
    return finish(img)


def main():
    icons = {"1-door": icon_door(), "2-orb": icon_orb(), "3-keyhole": icon_keyhole()}
    for name, img in icons.items():
        img.resize((512, 512), Image.LANCZOS).save(OUT + "/" + name + "-512.png")
        img.resize((180, 180), Image.LANCZOS).save(OUT + "/" + name + "-180.png")
        img.resize((60, 60), Image.LANCZOS).save(OUT + "/" + name + "-60.png")
    sheet = Image.new("RGB", (960, 640), (14, 14, 18))
    sd = ImageDraw.Draw(sheet)
    for i, (name, img) in enumerate(icons.items()):
        cx = 40 + i * 300
        sheet.paste(img.resize((260, 260), Image.LANCZOS).convert("RGB"), (cx + 10, 40))
        sheet.paste(img.resize((150, 150), Image.LANCZOS).convert("RGB"), (cx + 65, 330))
        sheet.paste(img.resize((60, 60), Image.LANCZOS).convert("RGB"), (cx + 110, 510))
        sd.line([(cx + 280, 30), (cx + 280, 610)], fill=(34, 34, 42), width=2)
    sheet.save(OUT + "/hush-icon-options-2.png")
    print("written")


if __name__ == "__main__":
    main()
