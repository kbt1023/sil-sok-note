#!/usr/bin/env python3
"""실속노트 본문 차트(SVG) 생성.
   공식 수치를 직접 막대로 그린 자체 제작 차트입니다. 외부 이미지를 가져오지 않습니다.
   사용: python3 tools/make-charts.py  →  assets/charts/*.svg
"""
from pathlib import Path
from xml.sax.saxutils import escape

OUT = Path(__file__).resolve().parent.parent / "assets" / "charts"
OUT.mkdir(parents=True, exist_ok=True)

W = 900

CHARTS = [
    {
        "file": "tax-deduction-rates",
        "title": "결제 수단별 소득공제율",
        "sub": "2026년 사용분 · 총급여의 25%를 넘는 금액에 적용",
        "unit": "%",
        "max": 40,
        "note": "문화체육(도서·공연·영화·수영장 등) 30%는 총급여 7,000만원 이하만 적용",
        "rows": [
            ("전통시장", 40, True),
            ("대중교통", 40, True),
            ("체크카드·현금영수증", 30, False),
            ("문화체육", 30, False),
            ("신용카드", 15, False),
        ],
    },
    {
        "file": "pension-tax-credit",
        "title": "연금계좌 납입액별 세액공제",
        "sub": "총급여 5,500만원 이하 기준 · 지방소득세 포함 16.5%",
        "unit": "만원",
        "max": 150,
        "note": "연금저축 단독 600만원, IRP 합산 900만원까지 공제 대상",
        "rows": [
            ("900만원 납입", 148.5, True),
            ("600만원 납입", 99, False),
            ("300만원 납입", 49.5, False),
        ],
    },
    {
        "file": "hidden-money-scale",
        "title": "잊고 있는 돈의 규모",
        "sub": "금융위원회·정부 발표 기준",
        "unit": "조원",
        "max": 11,
        "note": "숨은 보험금은 2026년 7월, 카드포인트는 2026년 11월 발표치",
        "rows": [
            ("숨은 보험금", 10.3, True),
            ("미사용 카드포인트", 2.1, False),
        ],
    },
    {
        "file": "rent-credit-compare",
        "title": "월세 연 960만원, 어느 쪽이 유리한가",
        "sub": "총급여 5,000만원 · 지방소득세 포함 기준",
        "unit": "만원",
        "max": 180,
        "note": "세액공제는 960만원의 17%, 소득공제는 960만원의 30%를 과세표준에서 뺀 뒤 16.5% 적용",
        "rows": [
            ("월세 세액공제", 163.2, True),
            ("현금영수증 소득공제", 47.5, False),
        ],
    },
    {
        "file": "telecom-24m",
        "title": "같은 100GB, 24개월 총액",
        "sub": "2026년 12월 요금 기준 · 부가세 포함",
        "unit": "만원",
        "max": 180,
        "note": "유심비·가입비 제외. 알뜰폰은 KT망 100GB+ 월 40,700원 기준",
        "rows": [
            ("통신 3사 정가", 165.6, False),
            ("3사 + 선택약정 25%", 124.2, False),
            ("알뜰폰", 97.7, True),
        ],
    },
    {
        "file": "energy-voucher",
        "title": "2026년 에너지바우처 지원 금액",
        "sub": "세대원 수 기준 · 하절기·동절기 합산 총액",
        "unit": "만원",
        "max": 80,
        "note": "한국에너지공단 안내. 사용 기간은 2027년 5월 31일까지",
        "rows": [
            ("1인", 29.5, False),
            ("2인", 40.8, False),
            ("3인", 53.3, False),
            ("4인 이상", 70.1, True),
        ],
    },
]


def render(chart):
    rows = chart["rows"]
    row_h = 64
    top = 132
    bottom = top + row_h * len(rows) + 52
    h = bottom + 46
    bar_x = 320
    bar_max = 395

    parts = []
    parts.append(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {h}" width="{W}" height="{h}" '
        f'role="img" aria-label="{escape(chart["title"])}">'
    )
    parts.append(
        "<style>"
        "text{font-family:'Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif;}"
        ".bg{fill:#fbfaf6}.t{fill:#1b1c18}.s{fill:#6f7068}.v{fill:#1b1c18}"
        ".bar{fill:#dcd7c9}.hi{fill:#14614b}.rule{stroke:#e3ded1}"
        "@media (prefers-color-scheme: dark){"
        ".bg{fill:#191b16}.t{fill:#ece9df}.s{fill:#9d9b8f}.v{fill:#ece9df}"
        ".bar{fill:#3a3d33}.hi{fill:#7ed3ae}.rule{stroke:#2e3128}}"
        "</style>"
    )
    parts.append(f'<rect class="bg" x="0" y="0" width="{W}" height="{h}" rx="14"/>')
    parts.append(f'<text class="t" x="52" y="62" font-size="34" font-weight="700">{escape(chart["title"])}</text>')
    parts.append(f'<text class="s" x="52" y="96" font-size="20">{escape(chart["sub"])}</text>')

    maxv = chart["max"]
    for i, (label, value, hi) in enumerate(rows):
        y = top + i * row_h
        parts.append(
            f'<text class="t" x="300" y="{y + 24}" font-size="21" text-anchor="end">{escape(label)}</text>'
        )
        parts.append(
            f'<rect class="bar" x="{bar_x}" y="{y}" width="{bar_max}" height="30" rx="6" opacity="0.35"/>'
        )
        w = max(6, round(bar_max * value / maxv))
        cls = "hi" if hi else "bar"
        parts.append(f'<rect class="{cls}" x="{bar_x}" y="{y}" width="{w}" height="30" rx="6"/>')
        shown = f'{value:g}' if isinstance(value, float) else str(value)
        parts.append(
            f'<text class="v" x="{bar_x + w + 14}" y="{y + 24}" font-size="21" font-weight="700">'
            f'{shown}{chart["unit"]}</text>'
        )

    parts.append(f'<line class="rule" x1="52" y1="{bottom}" x2="{W - 52}" y2="{bottom}"/>')
    parts.append(f'<text class="s" x="52" y="{bottom + 30}" font-size="16">{escape(chart["note"])}</text>')
    parts.append("</svg>")
    return "\n".join(parts)


if __name__ == "__main__":
    for c in CHARTS:
        svg = render(c)
        (OUT / f'{c["file"]}.svg').write_text(svg, encoding="utf-8")
        print(f'  assets/charts/{c["file"]}.svg')
    print("완료")
