#!/usr/bin/env python3
"""dist/ 산출물 자체 점검: 구조·스키마·메타 길이·링크."""
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree

DIST = Path(__file__).resolve().parent.parent / "dist"
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
errors = []
warnings = []


class Checker(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.h1 = 0
        self.ids = {}
        self.ld = []
        self.in_ld = False
        self.ld_buf = ""
        self.tags = {}
        self.imgs_without_alt = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.tags[tag] = self.tags.get(tag, 0) + 1
        if tag == "h1":
            self.h1 += 1
        if "id" in a:
            self.ids[a["id"]] = self.ids.get(a["id"], 0) + 1
        if tag == "script" and a.get("type") == "application/ld+json":
            self.in_ld = True
            self.ld_buf = ""
        if tag == "img" and "alt" not in a:
            self.imgs_without_alt += 1
        if tag not in VOID:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if not self.stack:
            errors.append(f"닫는 태그 과다: </{tag}>")
            return
        if self.stack[-1] != tag:
            errors.append(f"태그 불일치: <{self.stack[-1]}> 안에서 </{tag}>")
            # 복구
            if tag in self.stack:
                while self.stack and self.stack.pop() != tag:
                    pass
        else:
            self.stack.pop()

    def handle_data(self, data):
        if self.in_ld:
            self.ld_buf += data

    def close(self):
        super().close()
        if self.stack:
            errors.append(f"닫히지 않은 태그: {self.stack}")


def main():
    pages = sorted(DIST.rglob("*.html"))
    for page in pages:
        rel = page.relative_to(DIST)
        html = page.read_text(encoding="utf-8")
        c = Checker()
        c.feed(html)
        c.close()
        for buf in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
            try:
                c.ld.append(json.loads(buf))
            except json.JSONDecodeError as e:
                errors.append(f"{rel}: JSON-LD 파싱 실패 {e}")

        if c.h1 != 1:
            errors.append(f"{rel}: h1 {c.h1}개")
        for tag in ("main", "header", "footer", "nav"):
            if c.tags.get(tag, 0) < 1:
                warnings.append(f"{rel}: <{tag}> 없음")
        dup = [k for k, v in c.ids.items() if v > 1]
        if dup:
            errors.append(f"{rel}: 중복 id {dup}")
        if c.imgs_without_alt:
            warnings.append(f"{rel}: alt 없는 img {c.imgs_without_alt}개")
        if not c.ld:
            warnings.append(f"{rel}: JSON-LD 없음")

        m = re.search(r'<meta name="description" content="([^"]*)"', html)
        if not m:
            errors.append(f"{rel}: description 없음")
        else:
            n = len(m.group(1))
            if not (120 <= n <= 155):
                warnings.append(f"{rel}: description {n}자")
        for need in ('rel="canonical"', 'property="og:title"', 'name="twitter:card"'):
            if need not in html:
                errors.append(f"{rel}: {need} 없음")
        if 'name="robots"' in html and "noindex" in html and rel.name != "404.html":
            warnings.append(f"{rel}: noindex")

    # sitemap
    sm = DIST / "sitemap.xml"
    if not sm.exists():
        errors.append("sitemap.xml 없음")
    else:
        root = ElementTree.fromstring(sm.read_text(encoding="utf-8"))
        ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
        urls = root.findall("s:url/s:loc", ns)
        for u in root.findall("s:url", ns):
            if u.find("s:lastmod", ns) is None:
                errors.append("sitemap: lastmod 없는 url")
        if len(urls) < len(pages):
            warnings.append(f"sitemap URL {len(urls)} < 페이지 {len(pages)}")

    # rss
    rss = DIST / "rss.xml"
    if rss.exists():
        try:
            ElementTree.fromstring(rss.read_text(encoding="utf-8"))
        except ElementTree.ParseError as e:
            errors.append(f"rss.xml 파싱 실패 {e}")
    else:
        errors.append("rss.xml 없음")

    for name in ("robots.txt", "ads.txt", "_headers", "404.html", "assets/style.css", "assets/app.js", "assets/favicon.svg"):
        if not (DIST / name).exists():
            errors.append(f"{name} 없음")

    print(f"페이지 {len(pages)}개 검사")
    for w in warnings:
        print("  경고:", w)
    for e in errors:
        print("  오류:", e)
    print("결과:", "통과" if not errors else f"오류 {len(errors)}건")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
