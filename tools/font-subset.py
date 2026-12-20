#!/usr/bin/env python3
"""실속노트 웹폰트 서브셋 생성기 (2026-12-20 68차).

모바일 FCP·LCP 병목은 페이지마다 받던 Pretendard 동적 서브셋 19~40개(약 480KB~1MB)였다.
사이트에 실제로 쓰이는 글자만 남긴 가변폰트 한 파일(약 170KB)로 만들어 /assets/fonts/ 에 둔다.

- 원본: Pretendard Variable v1.3.9 (SIL Open Font License 1.1, Reserved Font Name "Pretendard")
- Reserved Font Name 규칙에 따라 수정본(서브셋)의 이름은 "Silsok Note Sans" 로 바꿔 배포한다.
  (글자 모양·굵기 축은 원본 그대로)
- 글자가 추가된 글을 쓰면 build.js가 "폰트 서브셋에 없는 글자" 로 빌드를 멈춘다.
  그때 이 스크립트를 다시 돌리면 글자 목록이 누적(기존 목록 ∪ 새 글자)되어 다시 만들어진다.

사용법:
    python3 tools/font-subset.py [--source /path/PretendardVariable.woff2]
필요: pip install fonttools brotli (작업 환경에만 필요, 빌드 서버 불필요)
"""
import glob
import hashlib
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_OUT = os.path.join(ROOT, "assets", "fonts", "silsok-sans.woff2")
MANIFEST_OUT = os.path.join(ROOT, "assets", "fonts", "silsok-sans-glyphs.json")
LICENSE_OUT = os.path.join(ROOT, "assets", "fonts", "OFL.txt")
CSS_PATH = os.path.join(ROOT, "assets", "style.css")

SOURCE_URL = (
    "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/"
    "packages/pretendard/dist/web/variable/woff2/PretendardVariable.woff2"
)
LICENSE_URL = "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/LICENSE"
DEFAULT_SOURCE = "/tmp/PretendardVariable-v1.3.9.woff2"

FAMILY = "Silsok Note Sans"
# 원본 Pretendard의 이름 레코드(ID 1·3·4·6·16·17·21·22·25)를 수정본 이름으로 바꾼다.
RENAMES = {
    1: FAMILY,
    3: "1.309;SNSS;SilsokNoteSans-Regular",
    4: FAMILY,
    6: "SilsokNoteSans-Regular",
    16: FAMILY,
    17: "Regular",
    21: FAMILY,
    22: "Regular",
    25: "SilsokNoteSans",
}
DESCRIPTION = (
    "Subset of Pretendard Variable v1.3.9 for silsok-note.com. "
    "Renamed to Silsok Note Sans per SIL OFL 1.1 Reserved Font Name. "
    "Copyright (c) 2021, Kil Hyung-jin (https://github.com/orioncactus/pretendard)."
)

# 본문·스크립트에서 쓰는 글자 전부 + 렌더링에 필요한 기본 문자(ASCII·라틴 기호·문장부호·단위)
SOURCE_GLOBS = [
    "posts/*.md",
    "pages/*.md",
    "lib/*.js",
    "assets/app.js",
    "assets/tools.js",
    "build.js",
    "site.config.js",
]
EXTRA = (
    "".join(chr(c) for c in range(0x20, 0x7F))
    + "".join(chr(c) for c in range(0xA0, 0x100))
    + "…—–‘’“”·•※→←↑↓↔×÷±°₩℃㎡㎏㎞㎥㈜□■○●△▲▽▼★☆✓✔"
)
LAYOUT_FEATURES = ["kern", "tnum", "ccmp", "locl", "mark", "mkmk"]


def fetch(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    print(f"내려받기: {url}")
    urllib.request.urlretrieve(url, dest)


def collect_codepoints():
    cps = {ord(c) for c in EXTRA if ord(c) >= 0x20}
    for pattern in SOURCE_GLOBS:
        for path in glob.glob(os.path.join(ROOT, pattern)):
            with open(path, encoding="utf-8") as f:
                cps.update(ord(c) for c in f.read() if ord(c) >= 0x20)
    # 기존 목록은 버리지 않는다(새 글이 지운 글자를 예전 글/검색어에서 다시 쓸 수 있다).
    if os.path.exists(MANIFEST_OUT):
        try:
            prev = json.load(open(MANIFEST_OUT, encoding="utf-8")).get("codepoints", [])
            cps.update(int(c) for c in prev if int(c) >= 0x20)
        except Exception as e:  # noqa: BLE001
            print(f"! 기존 글자 목록을 읽지 못했습니다: {e}")
    return sorted(cps)


def rename_font(font):
    name = font["name"]
    combos = set()
    for nr in list(name.names):
        if nr.nameID in RENAMES:
            combos.add((nr.platformID, nr.platEncID, nr.langID))
            combos.add((3, 1, 0x409))
    for name_id, value in RENAMES.items():
        combos.add((3, 1, 0x409))
    for pid, peid, lid in sorted(combos):
        for name_id, value in RENAMES.items():
            name.setName(value, name_id, pid, peid, lid)
    for pid, peid, lid in ((3, 1, 0x409),):
        name.setName(DESCRIPTION, 10, pid, peid, lid)
        name.setName(
            "This Font Software is licensed under the SIL Open Font License, Version 1.1. "
            "This license is available with a FAQ at: https://openfontlicense.org",
            13,
            pid,
            peid,
            lid,
        )
        name.setName("https://openfontlicense.org", 14, pid, peid, lid)


def main():
    source = DEFAULT_SOURCE
    if "--source" in sys.argv:
        source = sys.argv[sys.argv.index("--source") + 1]
    fetch(SOURCE_URL, source)

    try:
        from fontTools import subset  # noqa: PLC0415
    except ImportError:
        sys.exit("fontTools가 없습니다. `python3 -m pip install fonttools brotli` 후 다시 실행하세요.")

    cps = collect_codepoints()
    os.makedirs(os.path.dirname(FONT_OUT), exist_ok=True)

    opt = subset.Options()
    opt.flavor = "woff2"
    opt.layout_features = LAYOUT_FEATURES
    opt.hinting = False
    opt.name_IDs = ["*"]
    opt.name_languages = ["*"]
    opt.notdef_outline = True
    font = subset.load_font(source, opt)
    sub = subset.Subsetter(opt)
    sub.populate(unicodes=cps)
    sub.subset(font)
    rename_font(font)
    subset.save_font(font, FONT_OUT, opt)
    font.close()

    data = open(FONT_OUT, "rb").read()
    version = hashlib.sha1(data).hexdigest()[:10]
    with open(MANIFEST_OUT, "w", encoding="utf-8") as f:
        json.dump(
            {
                "family": FAMILY,
                "base": "Pretendard Variable v1.3.9",
                "license": "SIL Open Font License 1.1",
                "generator": "tools/font-subset.py",
                "codepoints": cps,
            },
            f,
            ensure_ascii=False,
            separators=(",", ":"),
        )
        f.write("\n")

    css = open(CSS_PATH, encoding="utf-8").read()
    css2, n = re.subn(
        r"(/assets/fonts/silsok-sans\.woff2\?v=)[0-9a-f]+", r"\g<1>" + version, css
    )
    if n == 0:
        sys.exit("style.css에 @font-face의 /assets/fonts/silsok-sans.woff2 URL이 없습니다.")
    with open(CSS_PATH, "w", encoding="utf-8") as f:
        f.write(css2)

    tmp_license = "/tmp/Pretendard-LICENSE.txt"
    fetch(LICENSE_URL, tmp_license)
    note = (
        "[silsok-note.com 수정본 안내]\n"
        "assets/fonts/silsok-sans.woff2 는 Pretendard Variable v1.3.9(SIL OFL 1.1)의 서브셋 수정본이며,\n"
        "Reserved Font Name 규칙에 따라 폰트 이름을 'Silsok Note Sans' 로 바꿔 배포합니다.\n"
        "글자 모양과 굵기 축(45~930)은 원본 그대로입니다.\n\n"
    )
    with open(LICENSE_OUT, "w", encoding="utf-8") as f:
        f.write(note + open(tmp_license, encoding="utf-8").read())

    print(f"폰트 서브셋 생성: {os.path.relpath(FONT_OUT, ROOT)} ({len(data):,}B, v={version})")
    print(f"글자 {len(cps):,}개 (한글 {sum(1 for c in cps if 0xAC00 <= c <= 0xD7A3):,}개)")
    print(f"style.css URL 갱신: {n}곳 · 라이선스: {os.path.relpath(LICENSE_OUT, ROOT)}")


if __name__ == "__main__":
    main()
