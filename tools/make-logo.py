#!/usr/bin/env python3
"""구조화 데이터(publisher.logo)용 정사각 로고 PNG를 만든다.

구글은 publisher.logo에 정사각형에 가까운 로고 이미지를 요구하므로,
OG 카드(1200x630)와 별도로 512x512 PNG를 둔다.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "logo.png"
FONT = "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf"
FALLBACK = "/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf"

SIZE = 512
BG = (20, 97, 75)          # --accent (#14614b)
INK = (255, 255, 255)


def main():
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    radius = int(SIZE * 0.22)
    d.rounded_rectangle((0, 0, SIZE - 1, SIZE - 1), radius=radius, fill=BG)

    font = None
    for path in (FONT, FALLBACK):
        try:
            font = ImageFont.truetype(path, int(SIZE * 0.58))
            break
        except OSError:
            continue
    if font is None:
        raise SystemExit("한글 폰트를 찾지 못했습니다.")

    text = "실"
    box = d.textbbox((0, 0), text, font=font)
    w = box[2] - box[0]
    h = box[3] - box[1]
    d.text(((SIZE - w) / 2 - box[0], (SIZE - h) / 2 - box[1]), text, font=font, fill=INK)

    img.save(OUT, "PNG", optimize=True)
    print(f"저장: {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024}KB)")


if __name__ == "__main__":
    main()
