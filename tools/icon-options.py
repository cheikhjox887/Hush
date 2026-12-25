#!/usr/bin/env python3
"""Three icon directions for HUSH, rendered at 512/180/60 plus a comparison sheet."""

from PIL import Image, ImageDraw, ImageFilter

S = 512
BG = (7, 7, 12)
BLOOD = (214, 45, 58)
BLOOD_DEEP = (150, 26, 36)
PALE = (240, 234, 234)
OUT = "/downloads/hush-icons"


def plate(size=S, pad_ratio=0.0):
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    pad = int(size * pad_ratio)
    inner = size - pad * 2
    p = Image.new("RGBA", (inner, inner), (0, 0, 0, 0))
    d = ImageDraw.Draw(p)
    d.rounded_rectangle([0, 0, inner - 1, inner - 1], radius=int(inner * 0.23), fill=BG + (255,))
    canvas.alpha_composite(p, (pad, pad))
    return canvas


def glow(layer, blur):
    return layer.filter(ImageFilter.GaussianBlur(blur))


# ---------------------------------------------------------------- A: shush

def icon_shush():
    img = plate()
    d = ImageDraw.Draw(img)

    # lips
    lips = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lips)
    ld.ellipse([86, 292, 426, 396], fill=BLOOD + (255,))
    ld.ellipse([150, 340, 362, 374], fill=BLOOD_DEEP + (255,))
    img.alpha_composite(glow(lips, 20))
    img.alpha_composite(lips)

    # finger over the lips
    finger = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    fd = ImageDraw.Draw(finger)
    fd.rounded_rectangle([226, 108, 288, 396], radius=31, fill=PALE + (255,))
    fd.ellipse([218, 96, 296, 178], fill=PALE + (255,))
    fd.arc([226, 250, 288, 320], start=200, end=340, fill=(196, 186, 190, 255), width=8)
    img.alpha_composite(finger)
    return img


# ---------------------------------------------------------------- B: mouth

def icon_mouth():
    img = plate()
    mouth = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    md = ImageDraw.Draw(mouth)
    md.ellipse([96, 170, 416, 342], fill=BLOOD + (255,))
    md.ellipse([126, 196, 386, 316], fill=(10, 5, 8, 255))
    md.ellipse([126, 196, 386, 232], fill=(232, 226, 226, 235))
    img.alpha_composite(glow(mouth, 26))
    img.alpha_composite(mouth)
    return img


# ---------------------------------------------------------------- C: cut sound

def icon_silence():
    img = plate()
    bars = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bars)
    heights = [120, 200, 250, 160]
    x = 92
    for h in heights:
        bd.rounded_rectangle([x, 256 - h // 2, x + 54, 256 + h // 2], radius=27, fill=BLOOD + (255,))
        x += 84
    img.alpha_composite(glow(bars, 20))
    img.alpha_composite(bars)

    slash = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(slash)
    sd.line([(120, 372), (392, 140)], fill=PALE + (255,), width=34)
    img.alpha_composite(slash)
    return img


def main():
    icons = {"a-shush": icon_shush(), "b-mouth": icon_mouth(), "c-silence": icon_silence()}
    for name, img in icons.items():
        img.resize((512, 512), Image.LANCZOS).save(f"{OUT}/{name}-512.png")
        img.resize((180, 180), Image.LANCZOS).save(f"{OUT}/{name}-180.png")
        img.resize((60, 60), Image.LANCZOS).save(f"{OUT}/{name}-60.png")

    sheet = Image.new("RGBA", (960, 640), (16, 16, 22, 255))
    sd = ImageDraw.Draw(sheet)
    for i, (name, img) in enumerate(icons.items()):
        cx = 40 + i * 300
        big = img.resize((260, 260), Image.LANCZOS)
        sheet.alpha_composite(big, (cx + 10, 40))
        mid = img.resize((150, 150), Image.LANCZOS)
        sheet.alpha_composite(mid, (cx + 65, 330))
        small = img.resize((60, 60), Image.LANCZOS)
        sheet.alpha_composite(small, (cx + 110, 510))
        sd.line([(cx + 280, 30), (cx + 280, 610)], fill=(40, 40, 52, 255), width=2)
    sheet.convert("RGB").save(f"{OUT}/hush-icon-options.png")
    print("written")


if __name__ == "__main__":
    main()
