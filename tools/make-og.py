#!/usr/bin/env python3
"""실속노트 OpenGraph 이미지(1200x630) 생성 스크립트.
    사용: python3 tools/make-og.py
    결과: assets/og/default.png, assets/og/<slug>.png
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "og"
OUT.mkdir(parents=True, exist_ok=True)

SERIF = "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf"
SANS = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"

BG = (251, 250, 246)
INK = (27, 28, 24)
SOFT = (74, 75, 68)
MUTED = (111, 112, 104)
GREEN = (20, 97, 75)
GREEN_SOFT = (230, 241, 235)

W, H = 1200, 630

CARDS = [
    ("default", "생활경제를 숫자로 확인하는 곳", "연말정산·지원금·환급금·고정지출", None),
    (
        "year-end-tax-2026-december-checklist",
        "연말정산 2026년 귀속,\n12월 31일 전에 결정되는 5가지",
        "연말정산·절세",
        "신용카드 한도 · 연금저축·IRP · 고향사랑기부금",
    ),
    (
        "hidden-money-official-channels",
        "숨은 보험금 조회,\n카드포인트·미환급금까지 공식 창구 6곳",
        "카드·포인트·앱테크",
        "내보험찾아줌 · 어카운트인포 · 카드포인트 통합조회",
    ),
    (
        "monthly-rent-tax-credit-vs-cash-receipt",
        "월세 세액공제,\n현금영수증 소득공제와 중복 불가",
        "연말정산·절세",
        "17% vs 15% · 1,000만원 한도 · 유리한 쪽 계산",
    ),
    (
        "telecom-subscription-cost-checklist",
        "통신비 절약,\n선택약정 25%·알뜰폰·구독료 12월 점검표",
        "고정지출 줄이기",
        "24개월 총액 · 결합할인 · OTT 요금표",
    ),
    (
        "december-2026-benefit-deadlines",
        "12월 31일 마감 지원금 6개,\n에너지바우처부터 문화누리카드까지",
        "지원금·환급금",
        "문화누리카드 · 청년패스 · 건강검진 · 고향사랑기부",
    ),
]


def wrap(draw, text, font, max_width):
    lines = []
    for paragraph in text.split("\n"):
        if not paragraph:
            lines.append("")
            continue
        line = ""
        for ch in paragraph:
            trial = line + ch
            if draw.textlength(trial, font=font) <= max_width:
                line = trial
            else:
                lines.append(line)
                line = ch
        lines.append(line)
    return lines


def make(slug, title, category, sub):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    # 배경 장식
    d.ellipse((880, -220, 1420, 320), fill=GREEN_SOFT)
    d.rectangle((0, 0, 14, H), fill=GREEN)

    brand_font = ImageFont.truetype(SERIF, 32)
    d.text((78, 58), "실속노트", font=brand_font, fill=INK)
    d.rectangle((78, 104, 200, 108), fill=GREEN)

    if sub:
        cat_font = ImageFont.truetype(SANS, 22)
        d.text((78, 140), category, font=cat_font, fill=GREEN)

    if slug == "default":
        title_font = ImageFont.truetype(SERIF, 54)
        max_w = 900
        y = 240
    else:
        max_w = 960
        y = 208
        for size in (52, 48, 44, 40):
            title_font = ImageFont.truetype(SERIF, size)
            lines = wrap(d, title, title_font, max_w)
            if max(d.textlength(line, font=title_font) for line in lines) <= max_w:
                break

    lines = wrap(d, title, title_font, max_w)
    for line in lines:
        d.text((78, y), line, font=title_font, fill=INK, stroke_width=1, stroke_fill=INK)
        y += int(title_font.size * 1.42)

    if sub:
        sub_font = ImageFont.truetype(SANS, 24)
        d.text((78, y + 18), sub, font=sub_font, fill=SOFT)

    d.line((78, 536, 1122, 536), fill=(227, 222, 209), width=1)
    foot = ImageFont.truetype(SANS, 21)
    d.text((78, 556), "공식 자료로 확인한 숫자와 마감일", font=foot, fill=MUTED)
    url = "economy-note.pages.dev"
    d.text((1122 - d.textlength(url, font=foot), 556), url, font=foot, fill=GREEN)

    img.save(OUT / f"{slug}.png", optimize=True)
    print(f"  assets/og/{slug}.png")


if __name__ == "__main__":
    for slug, title, category, sub in CARDS:
        make(slug, title, category, sub)
    print("완료")
