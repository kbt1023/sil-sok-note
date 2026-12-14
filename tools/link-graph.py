#!/usr/bin/env python3
"""dist/ 내부 링크 인바운드 표 — 글 58편·계산기 17종이 어디서 링크되는지 센다(21차).

자동 '관련 글'·앞뒤 글·계산기 추천 상자는 태그·카테고리가 겹치는 글끼리만 이어지고
사이트 전역 머리글·바닥글은 모든 페이지에 같게 붙는다. 그래서 두 수를 나눠 본다.

  main   : <main> 안의 링크(자동 상자 포함)
  prose  : 본문(div.prose) 문맥 링크 — 편집자가 문장 안에서 건 링크

사용:
    python3 tools/link-graph.py            # 약한 순서로 전부
    python3 tools/link-graph.py --top 10   # 약한 10개만
    python3 tools/link-graph.py --json     # 기계가 읽을 형태
"""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
A_HREF = re.compile(r'<a\b[^>]*href="([^"]+)"')
PROSE = re.compile(
    r'<div class="prose">(.*?)(?:<section class="faq"|<section class="sources"|<aside class="ad-slot"|</article>)',
    re.S,
)
MAIN = re.compile(r'<main id="main">(.*?)</main>', re.S)


def pages():
    out = {}
    for page in sorted(DIST.rglob("*.html")):
        parts = page.relative_to(DIST).parts[:-1]
        out["/" + "/".join(parts) + "/" if parts else "/"] = page
    return out


def target(href, known):
    if href.startswith(("#", "mailto:", "tel:", "javascript:")):
        return None
    path = href.split("#")[0].split("?")[0]
    if not path.startswith("/") or path.startswith("/assets/"):
        return None
    if path.endswith((".xml", ".txt", ".json", ".css", ".js", ".png", ".svg", ".jpg")):
        return None
    if not path.endswith("/"):
        path += "/"
    return path if path in known else None


def main():
    argv = sys.argv[1:]
    as_json = "--json" in argv
    top = None
    if "--top" in argv:
        top = int(argv[argv.index("--top") + 1])

    known = pages()
    main_in = defaultdict(set)
    prose_in = defaultdict(set)
    for url, page in known.items():
        html = page.read_text(encoding="utf-8")
        m = MAIN.search(html)
        p = PROSE.search(html)
        for chunk, bucket in ((m.group(1) if m else "", main_in), (p.group(1) if p else "", prose_in)):
            for href in A_HREF.findall(chunk):
                t = target(href, known)
                if t and t != url:
                    bucket[t].add(url)

    posts = ["/" + f.stem + "/" for f in sorted((ROOT / "posts").glob("*.md"))]
    calcs = sorted(u for u in known if re.fullmatch(r"/tools/[a-z_]+/", u))
    rows = [
        {"url": u, "kind": "post" if u in posts else "calc",
         "prose": len(prose_in[u]), "main": len(main_in[u]),
         "from": sorted(prose_in[u])}
        for u in posts + calcs
    ]
    rows.sort(key=lambda r: (r["prose"], r["main"]))

    if as_json:
        print(json.dumps(rows, ensure_ascii=False, indent=1))
        return 0

    shown = rows[:top] if top else rows
    print(f"{'구분':4s} {'본문':>4s} {'main':>5s}  URL")
    for r in shown:
        print(f"{r['kind']:4s} {r['prose']:4d} {r['main']:5d}  {r['url']}")
    zero_prose = [r["url"] for r in rows if not r["prose"]]
    print(f"\n대상 {len(rows)}개(글 {len(posts)}·계산기 {len(calcs)}) · "
          f"본문 인바운드 최소 {min(r['prose'] for r in rows)}건 · "
          f"본문 링크 0건 {len(zero_prose)}개")
    if zero_prose:
        print("본문 링크 필요:", ", ".join(zero_prose))
    return 0


if __name__ == "__main__":
    sys.exit(main())
