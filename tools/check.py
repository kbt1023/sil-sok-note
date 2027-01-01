#!/usr/bin/env python3
"""dist/ 산출물 자체 점검: 구조·스키마·메타 길이·링크·캐시·색인.

2026-12-13 업그레이드 1차에서 검사 항목을 넓혔다.
- 페이지별 canonical 일치, 중복 title/description
- JSON-LD 필수 필드(Article·BreadcrumbList·ItemList·FAQPage·WebSite/SearchAction)
- 이미지 width/height·loading·decoding, /assets/ URL의 ?v= 캐시 버스팅
- 표 th의 scope, 페이지 안 앵커(#id) 연결
- sitemap URL과 실제 페이지 일치, search-index.json과 글 목록 일치
- 개인정보·내부 경로 문자열 노출
"""
import datetime
import json
import os
import re
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree
from collections import defaultdict

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
SITE = "https://silsok-note.com"
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
errors = []
warnings = []
stats = {"pages": 0, "posts": 0, "jsonld": 0, "tables": 0, "images": 0}


def page_html(path):
    """화면 글자를 대조하는 검사용 읽기.

    금액은 '221만\u00a07,563원'처럼 NBSP로 묶여 나온다(줄바꿈으로 숫자가 쪼개지지 않게).
    검사는 보통 공백으로 바꿔 비교한다.
    """
    return path.read_text(encoding="utf-8").replace("\u00a0", " ")


# 공개되어서는 안 되는 내부 경로와 개인정보 패턴
# 저장소에 경로 문자열 자체가 남지 않도록 조각을 붙여 검사한다.
WORKSPACE_PATH = "/work" + "space"
INTERNAL_PATHS = (WORKSPACE_PATH, "file:///")
PII_PATTERNS = (
    (re.compile(r"01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}"), "휴대전화번호"),
    (re.compile(r"\b\d{6}-\d{7}\b"), "주민등록번호"),
)


class Checker(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.h1 = 0
        self.ids = {}
        self.anchors = []
        self.ld_bufs = []
        self.in_ld = False
        self.ld_buf = ""
        self.tags = {}
        self.imgs_without_alt = 0
        self.imgs = []
        self.th_without_scope = 0
        self.headings = []
        self.lang = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.tags[tag] = self.tags.get(tag, 0) + 1
        if tag == "html":
            self.lang = a.get("lang")
        if tag == "h1":
            self.h1 += 1
        if tag in ("h1", "h2", "h3", "h4"):
            self.headings.append(int(tag[1]))
        if "id" in a:
            self.ids[a["id"]] = self.ids.get(a["id"], 0) + 1
        if tag == "a" and a.get("href", "").startswith("#"):
            self.anchors.append(a["href"][1:])
        if tag == "script" and a.get("type") == "application/ld+json":
            self.in_ld = True
            self.ld_buf = ""
        if tag == "img":
            self.imgs.append(a)
            if "alt" not in a:
                self.imgs_without_alt += 1
        if tag == "th" and "scope" not in a:
            self.th_without_scope += 1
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


def expected_path(page):
    """dist 기준 페이지의 URL 경로. 루트 index.html은 '/'."""
    rel = page.relative_to(DIST)
    if rel.name != "index.html":
        return None
    parts = rel.parts[:-1]
    return "/" + "".join(f"{p}/" for p in parts)


def ld_types(blocks):
    return {b.get("@type") for b in blocks if isinstance(b, dict)}


def check_jsonld(rel, blocks):
    if not blocks:
        return
    types = ld_types(blocks)
    for b in blocks:
        if not isinstance(b, dict):
            errors.append(f"{rel}: JSON-LD 최상위가 객체가 아님")
            continue
        if b.get("@context") != "https://schema.org":
            errors.append(f"{rel}: JSON-LD @context 누락/오류 ({b.get('@type')})")
        t = b.get("@type")
        if t == "Article":
            for key in ("headline", "description", "datePublished", "dateModified", "author", "publisher", "mainEntityOfPage", "image"):
                if not b.get(key):
                    errors.append(f"{rel}: Article {key} 없음")
            pub = b.get("publisher") or {}
            logo = (pub.get("logo") or {}) if isinstance(pub, dict) else {}
            if isinstance(logo, dict) and not logo.get("url"):
                errors.append(f"{rel}: publisher.logo.url 없음")
            if b.get("dateModified") and b.get("datePublished") and b["dateModified"] < b["datePublished"]:
                errors.append(f"{rel}: dateModified가 datePublished보다 빠름")
        elif t == "BreadcrumbList":
            items = b.get("itemListElement") or []
            if len(items) < 2:
                errors.append(f"{rel}: BreadcrumbList 항목 {len(items)}개")
            for i, it in enumerate(items, 1):
                if it.get("position") != i:
                    errors.append(f"{rel}: BreadcrumbList position 순서 오류({i}번째)")
                if not it.get("item"):
                    errors.append(f"{rel}: BreadcrumbList item URL 없음")
        elif t == "ItemList":
            items = b.get("itemListElement") or []
            if not items:
                errors.append(f"{rel}: ItemList 항목 없음")
            elif b.get("numberOfItems") != len(items):
                errors.append(f"{rel}: ItemList numberOfItems({b.get('numberOfItems')}) != 항목 {len(items)}")
        elif t == "FAQPage":
            ents = b.get("mainEntity") or []
            if not ents:
                errors.append(f"{rel}: FAQPage mainEntity 없음")
            for q in ents:
                if not q.get("name") or not (q.get("acceptedAnswer") or {}).get("text"):
                    errors.append(f"{rel}: FAQPage 질문/답 누락")
                    break
        elif t == "WebSite":
            if not b.get("url") or not b.get("name"):
                errors.append(f"{rel}: WebSite name/url 없음")
            pa = b.get("potentialAction") or {}
            if pa:
                target = pa.get("target") or {}
                tmpl = target.get("urlTemplate") if isinstance(target, dict) else None
                if pa.get("@type") != "SearchAction" or not tmpl or "{search_term_string}" not in tmpl:
                    errors.append(f"{rel}: SearchAction target urlTemplate 오류")
                if "required name=search_term_string" not in str(pa.get("query-input", "")):
                    errors.append(f"{rel}: SearchAction query-input 누락")
    return types


def check_image_licenses():
    """공식 자료 이미지 등록부(tools/image-licenses.json)와 실제 사용을 대조한다.

    근거 없는 공식 이미지가 다시 들어오면 배포 전에 막는다.
    """
    reg_path = ROOT / "tools" / "image-licenses.json"
    if not reg_path.exists():
        errors.append("tools/image-licenses.json 없음(공식 이미지 이용 조건 등록부)")
        return
    reg = json.loads(reg_path.read_text(encoding="utf-8"))
    verified = {img["file"]: img for img in reg.get("images", [])}
    removed = {img["file"]: img for img in reg.get("removed", [])}
    official_dir = ROOT / "assets" / "official"
    on_disk = {p.name for p in official_dir.glob("*") if p.is_file()} if official_dir.exists() else set()

    for name, meta in verified.items():
        for field in ("agency", "material", "basis", "basisNote", "verified"):
            if not meta.get(field):
                errors.append(f"image-licenses: {name} — '{field}' 없음")
        if meta.get("basis") not in ("kogl1", "data_portal", "statutory"):
            errors.append(f"image-licenses: {name} — 근거 유형 '{meta.get('basis')}' 확인 필요")
        if name not in on_disk:
            errors.append(f"image-licenses: {name} — 등록부에는 있는데 assets/official/에 없음")

    for name in on_disk:
        if name not in verified and name not in removed:
            errors.append(f"image-licenses: assets/official/{name} 이용 근거 미등록")

    for name in removed:
        if name in on_disk:
            errors.append(f"image-licenses: {name} — 제거 기록이 있는데 파일이 남아 있음")

    used = set()
    for page in DIST.rglob("*.html"):
        html = page.read_text(encoding="utf-8")
        for src in re.findall(r"/assets/official/([^\"?]+)", html):
            used.add(src)
    for name in sorted(used):
        if name not in verified:
            errors.append(f"공식 이미지 근거 없음: /assets/official/{name}")
    for name in verified:
        if name not in used and reg.get("staleWarning", True):
            warnings.append(f"image-licenses: {name} — 등록부에는 있으나 본문에서 쓰지 않음")
    stats["official_images"] = len(used)


DATE_LINE = re.compile(r"^[+-](date|updated):")


def last_content_commit_date(rel):
    """그 파일의 '본문이 바뀐' 마지막 커밋 날짜(KST).

    `date:`·`updated:` 한 줄만 바꾼 커밋은 본문 수정이 아니므로 건넌다(동기화 직후
    다시 커밋해도 경고가 쌓이지 않게). git 기록이 없으면 None.
    """
    env = dict(os.environ, TZ="Asia/Seoul")
    try:
        log = subprocess.run(
            ["git", "log", "-5", "--format=%H %cd", "--date=format-local:%Y-%m-%d", "--", rel],
            cwd=ROOT, capture_output=True, text=True, timeout=15, env=env,
        ).stdout
    except (OSError, subprocess.SubprocessError):
        return None
    for line in log.splitlines():
        parts = line.split()
        if len(parts) != 2:
            continue
        sha, date = parts
        try:
            diff = subprocess.run(
                ["git", "show", "--unified=0", "--format=", sha, "--", rel],
                cwd=ROOT, capture_output=True, text=True, timeout=15, env=env,
            ).stdout
        except (OSError, subprocess.SubprocessError):
            return None
        changed = [
            ln
            for ln in diff.splitlines()
            if (ln.startswith("+") or ln.startswith("-"))
            and not ln.startswith(("+++", "---"))
            and not DATE_LINE.match(ln)
        ]
        if changed:
            return date
    return None


def check_updated_dates():
    """글·고정 페이지의 `updated`가 실제 마지막 수정일(커밋 날짜)보다 뒤처지지 않는지 본다.

    사이트맵 lastmod와 Article.dateModified가 이 값에서 나오므로, 본문을 고치고
    `updated`를 그대로 두면 구글에 "안 바뀌었다"고 알리는 셈이 된다(20차 발견).
    git 기록이 없는 환경(얕은 클론 등)에서는 이 검사만 건넌다.
    """
    env = dict(os.environ, TZ="Asia/Seoul")
    for folder in (ROOT / "posts", ROOT / "pages"):
        for path in sorted(folder.glob("*.md")):
            head = path.read_text(encoding="utf-8")[:1200]
            date_m = re.search(r"^date:\s*(\d{4}-\d{2}-\d{2})\s*$", head, re.M)
            upd_m = re.search(r"^updated:\s*(\S+)\s*$", head, re.M)
            rel = path.relative_to(ROOT).as_posix()
            if not date_m:
                continue
            updated = upd_m.group(1) if upd_m else date_m.group(1)
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", updated):
                errors.append(f"{rel}: updated 형식 '{updated}'")
                continue
            if updated < date_m.group(1):
                errors.append(f"{rel}: updated({updated})가 date({date_m.group(1)})보다 빠름")
            if not upd_m:
                warnings.append(f"{rel}: updated 없음(date 사용)")
            commit = last_content_commit_date(rel)
            if commit and commit > updated:
                warnings.append(f"{rel}: updated {updated} < 마지막 본문 수정 {commit} — tools/sync-updated.py 실행")


READABILITY_PARAGRAPH_LIMIT = 260
REPORT_STYLE = (
    "산정합니다", "산정된다", "산출합니다", "계상합니다", "해당됩니다", "귀속됩니다",
)


def check_readability():
    """본문 문단이 모바일 한 화면에 너무 길게 붙지 않는지, 보고서체로 끝나지 않는지 본다.

    21차에서 긴 문단 17곳, 24차에서 23곳을 나눈 것처럼 같은 문제가 되풀이되어
    검사로 막는다. 표·목록·이미지·인용 줄은 문단이 아니므로 건넌다.
    """
    longest = 0
    long_count = 0
    for path in sorted((ROOT / "posts").glob("*.md")):
        text = path.read_text(encoding="utf-8")
        body = text.split("---", 2)[2] if text.startswith("---") else text
        for line in body.split("\n"):
            s = line.strip()
            if not s or s.startswith(("|", "#", "!", "<", ">", "-", "*", "[", "`", "\u2022")):
                continue
            longest = max(longest, len(s))
            if len(s) > READABILITY_PARAGRAPH_LIMIT:
                long_count += 1
                warnings.append(
                    f"{path.name}: 한 문단 {len(s)}자 — {READABILITY_PARAGRAPH_LIMIT}자 이하로 나눈다(모바일 가독성)"
                )
        for word in REPORT_STYLE:
            for m in re.finditer(re.escape(word), body):
                warnings.append(f"{path.name}: 보고서체 '{word}' — 사람이 주어인 문장으로")
    stats["readability_longest"] = longest
    stats["readability_long"] = long_count


KEY_POINT_LIMIT = 95
KEY_POINT_TARGET = 85
KEY_POINT_TOTAL_LIMIT = 270
KEY_POINTS_BLOCK = re.compile(r"^key_points:\n((?:  - .*\n)+)", re.M)


def check_key_points():
    """첫 화면 3줄 요약(key_points)이 모바일에서 스캔되는 길이인지 본다.

    25차(2026-12-15) 390px 실측: 본문 폭 346px·글자 15.5px·행간 28.9px에서
    한 줄 85자≒4줄(116px), 95자≒5줄(145px)이다. 190자짜리 3줄은 카드가
    846px로 한 화면(740px)을 넘었다. 그때 41편 118줄을 다시 썼으므로
    같은 문제가 되돌아오지 않게 검사로 막는다.
    """
    longest = 0
    worst_total = 0
    over_target = 0
    for path in sorted((ROOT / "posts").glob("*.md")):
        text = path.read_text(encoding="utf-8")
        if not text.startswith("---"):
            continue
        front = text.split("---", 2)[1]
        block = KEY_POINTS_BLOCK.search(front)
        if not block:
            warnings.append(f"{path.name}: key_points(3줄 요약) 없음")
            continue
        lines = [l[4:].strip().strip('"') for l in block.group(1).splitlines()]
        if len(lines) != 3:
            warnings.append(f"{path.name}: 3줄 요약이 {len(lines)}줄")
        total = 0
        for line in lines:
            total += len(line)
            longest = max(longest, len(line))
            if len(line) > KEY_POINT_LIMIT:
                warnings.append(
                    f"{path.name}: 3줄 요약 {len(line)}자 — {KEY_POINT_LIMIT}자(390px 5줄) 이하로 줄인다"
                )
            elif len(line) > KEY_POINT_TARGET:
                over_target += 1
        worst_total = max(worst_total, total)
        if total > KEY_POINT_TOTAL_LIMIT:
            warnings.append(
                f"{path.name}: 3줄 요약 합계 {total}자 — {KEY_POINT_TOTAL_LIMIT}자 이하로 줄인다"
            )
    stats["kp_longest"] = longest
    stats["kp_worst_total"] = worst_total
    stats["kp_over_target"] = over_target


A_HREF = re.compile(r'<a\b[^>]*href="([^"]+)"')


LIST_MARKER_DUP = re.compile(r"^\s*[-*+]\s+[-*+\u2022]\s")


def check_list_markers():
    """목록 기호를 두 번 적어 화면에 '- '가 같이 찍히는 줄을 잡는다(31차 신설).

    january-2027-calendar-benefit-tax 체크리스트 한 줄이 `- - 차량이…`로 적혀
    모바일 체크박스에 `- 차량이…`로 보였다(31차 발견). 글자 하나 차이라 눈으로는
    지나치기 쉬운 종류라 검사로 막는다.
    """
    bad = 0
    for path in sorted((ROOT / "posts").glob("*.md")):
        text = path.read_text(encoding="utf-8")
        body = text.split("---", 2)[2] if text.startswith("---") else text
        for num, line in enumerate(body.split("\n"), 1):
            if LIST_MARKER_DUP.match(line):
                bad += 1
                errors.append(
                    f"{path.name}:{num}: 목록 기호가 두 번 적혀 '- '가 본문에 찍힌다 — {line.strip()[:40]}"
                )
    stats["list_marker_dup"] = bad


SOURCE_SECTION = re.compile(r"^## 확인한 자료\s*$", re.M)
MD_LINK = re.compile(r"\[([^\]]+)\]\((https?://[^)\s]+)\)")
OFFICIAL_SUFFIXES = (".go.kr",)
OFFICIAL_HOSTS = {
    "korea.kr", "law.go.kr", "cardpoint.or.kr", "kepco.co.kr", "en-ter.co.kr",
    "fss.or.kr", "kftc.or.kr", "giro.or.kr", "gov.kr", "bokjiro.go.kr",
    # kfb.or.kr: 전국은행연합회. 변동금리 대출의 기준이 되는 COFIX(자금조달비용지수)와
    # 중도상환수수료율을 공시하는 은행권 공식 기구다
    # (35차 2026-12-16 추가 — COFIX 2026년 11월 기준 공시를 credit-score 글에 연결).
    "kfb.or.kr",
    # koreanair.com: 대한항공 공식 누리집(마일리지 통합 안내 oneskypass.koreanair.com).
    # 2026-12-17 대한항공·아시아나항공 마일리지 통합을 안내하는 항공사 원문이다
    # (56차 2026-12-19 추가 — expiring-points 글의 통합 안내 링크).
    "koreanair.com",
    # sbiz24.kr: 소상공인시장진흥공단이 운영하는 소상공인24·소상공인 경영안정 바우처 공식 누리집
    # (voucher.sbiz24.kr). 2026년 소상공인 경영안정 바우처의 신청 안내와 기한 변경을 안내하는
    # 공고 원문이다 (57차 2026-12-19 추가 — 소상공인 경영안정 바우처 글).
    "sbiz24.kr",
    # nps.or.kr: 국민연금공단 공식 누리집. 2027년 1월 청년 생애 첫 연금보험료 지원의
    # 신청 자격·방법·보도자료와 국민연금법 공포 안내의 원문이다
    # (65차 2026-12-20 추가 — national-pension-first-premium-2027 글).
    "nps.or.kr",
    # onnuri.gift: 소상공인시장진흥공단이 운영하는 온누리상품권 공식 누리집.
    # 지류 온누리상품권 카드결제 제한 시행안내(2026.12.22.) 공지 원문이다
    # (82차 2026-12-22 추가 — regional-voucher-onnuri-voucher-2027 글).
    "onnuri.gift",
    # korea-pass.kr: 국토교통부·한국교통안전공단이 운영하는 모두의카드(K-패스) 공식 누리집.
    # 카드 발급 → 회원가입 → 대중교통 이용 → 익월 환급금 지급 이용 방법과 카드 발급 안내 원문이다
    # (131차 2026-12-26 추가 — kpass-climate-pass-comparison-2026 글).
    "korea-pass.kr",
    # nhis.or.kr: 국민건강보험공단 공식 누리집. 「소득 조정·정산 신청 및 조회」의
    # 온라인 신청(소득이 감소한 경우만)·신청 취소 90일·조정 기간 예외·서류·처리 절차 원문이다
    # (133차 2026-12-26 추가 — health-insurance-premium-cut-2026 글).
    "nhis.or.kr",
}


def official_host(host):
    host = host.lower().split(":")[0]
    if host.endswith(OFFICIAL_SUFFIXES) or host in OFFICIAL_HOSTS:
        return True
    return any(host.endswith("." + h) for h in OFFICIAL_HOSTS)


def check_source_links():
    """'확인한 자료'에 적은 출처 링크가 공식 기관 원문인지 본다(32차 신설).

    2026-12-15 GSC 실적에 '지방세 카드 수수료' 등 실제 검색어 노출이 잡혔지만
    글 58편 어디에도 출처 주소가 없었다(기관·자료명만 텍스트로 적혀 있었다).
    독자와 심사자가 값을 직접 대조할 수 있도록 공식 원문 링크를 붙이되, 블로그·
    카페·뉴스 재인용으로 흐르지 않게 도메인을 좁힌다. http 링크도 막는다.
    링크 접속 여부는 검사하지 않는다(빌드가 네트워크에 의존하면 안 된다) —
    대신 글마다 링크를 붙인 날짜를 '확인일'로 함께 적는 규칙을 둔다.
    """
    linked = 0
    total_links = 0
    for path in sorted((ROOT / "posts").glob("*.md")):
        text = path.read_text(encoding="utf-8")
        body = text.split("---", 2)[2] if text.startswith("---") else text
        m = SOURCE_SECTION.search(body)
        if not m:
            warnings.append(f"{path.name}: '## 확인한 자료' 절 없음")
            continue
        section = body[m.end():]
        nxt = re.search(r"^## ", section, re.M)
        if nxt:
            section = section[: nxt.start()]
        links = MD_LINK.findall(section)
        total_links += len(links)
        if links:
            linked += 1
        for label, url in links:
            if url.startswith("http://"):
                errors.append(f"{path.name}: 확인한 자료 링크가 http — https로 바꾼다 ({url[:50]})")
            host = url.split("//", 1)[1].split("/")[0]
            if not official_host(host):
                errors.append(
                    f"{path.name}: 확인한 자료 링크 '{host}'는 공식 기관 도메인이 아니다 — 원문 기관(go.kr 등)으로"
                )
            if not label.strip():
                errors.append(f"{path.name}: 확인한 자료 링크에 설명이 없다 ({url[:50]})")
    stats["source_link_posts"] = linked
    stats["source_links"] = total_links


def a_href_target(href, pages):
    """앵커 href를 사이트 안의 페이지 URL로 정규화한다. 바깥 링크·자산·파일은 None."""
    if href.startswith(("#", "mailto:", "tel:", "javascript:")):
        return None
    path = href.split("#")[0].split("?")[0]
    if not path.startswith("/") or path.startswith("/assets/"):
        return None
    if path.endswith((".xml", ".txt", ".json", ".css", ".js", ".png", ".svg", ".jpg")):
        return None
    if not path.endswith("/"):
        path += "/"
    return path if path in pages else None


def check_internal_links():
    """글 58편·계산기 17종으로 들어오는 내부 링크를 센다(21차).

    사이트 전역 머리글·바닥글 링크는 모든 페이지에 같게 붙어 발견 신호가 약하고,
    자동 '관련 글'·'이전/다음' 상자는 태그·카테고리가 겹치는 글끼리만 이어진다.
    그래서 <main> 안의 링크를 세고, 그중 본문(div.prose) 문맥 링크를 따로 센다.
      - <main> 인바운드 0  → 오류(사실상 고아 페이지)
      - 본문 인바운드 0 → 경고(문맥 링크 보강 대상)
    """
    pages = {}
    for page in sorted(DIST.rglob("*.html")):
        parts = page.relative_to(DIST).parts[:-1]
        pages["/" + "/".join(parts) + "/" if parts else "/"] = page

    main_in = defaultdict(set)
    prose_in = defaultdict(set)
    prose_pages = 0
    for url, page in pages.items():
        html = page.read_text(encoding="utf-8")
        m = re.search(r'<main id="main">(.*?)</main>', html, re.S)
        main = m.group(1) if m else ""
        pm = re.search(
            r'<div class="prose">(.*?)(?:<section class="faq"|<section class="sources"|<aside class="ad-slot"|</article>)',
            html, re.S,
        )
        prose = pm.group(1) if pm else ""
        if pm:
            prose_pages += 1
        for chunk, bucket in ((main, main_in), (prose, prose_in)):
            for href in A_HREF.findall(chunk):
                target = a_href_target(href, pages)
                if target and target != url:
                    bucket[target].add(url)

    posts = ["/" + p.stem + "/" for p in sorted((ROOT / "posts").glob("*.md"))]
    calcs = sorted(u for u in pages if re.fullmatch(r"/tools/[a-z_]+/", u))
    targets = [u for u in posts if u in pages] + calcs

    for url in targets:
        if not main_in[url]:
            errors.append(f"본문에서 들어오는 링크가 없는 고아 페이지: {url}")
        elif prose_pages and not prose_in[url]:
            warnings.append(f"문맥 링크 있는 글이 없음: {url} — 관련 글 본문에 링크 추가")
    stats["link_targets"] = len(targets)
    stats["link_min_prose"] = min((len(prose_in[u]) for u in targets), default=0)
    if targets:
        weakest = sorted(targets, key=lambda u: (len(prose_in[u]), len(main_in[u])))[:3]
        stats["link_weakest"] = ", ".join(f"{u}({len(prose_in[u])})" for u in weakest)


def check_calc_facts():
    """계산기 17종 핵심 수치·제도 상태가 글 58편과 어긋나지 않는지 본다(29차 신설).

    28차에 수동 대조로 잡은 불일치 3건을 기준표(tools/calc-facts.json)로 옮겨
    배포 전마다 확인한다. 상세 규칙은 tools/check_facts.py 머리말 참고.
    """
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    try:
        import check_facts
    except ImportError as exc:  # 검사기가 사라지면 조용히 통과시키지 않는다
        errors.append(f"계산기 사실 검사기를 불러오지 못함: {exc}")
        return
    facts_errors, facts_warnings, stats = check_facts.run_registry()
    errors.extend(facts_errors)
    warnings.extend(facts_warnings)
    stats_out["number_facts"] = stats.get("number_facts", 0)
    stats_out["number_seen"] = stats.get("number_seen", 0)
    stats_out["state_facts"] = stats.get("state_facts", 0)
    stats_out["conditions"] = stats.get("conditions", 0)


stats_out = {}


def check_inline_charts():
    """49차: 본문 차트는 인라인 SVG다 — 파일 링크로 남거나, 모바일 판·접근성 이름이 빠지지 않게.

    <img> 안 SVG는 페이지 웹폰트를 쓸 수 없어 차트 글자만 시스템 글꼴로 어긋났다.
    인라인 SVG마다 role="img"·aria-label이 있고(장식용 차트가 아닌 대체 텍스트),
    모바일 판이 있는 그림(has-mobile)에는 chart-m이 짝으로 있어야 한다.
    """
    total = 0
    for page in sorted(DIST.rglob("*.html")):
        rel = page.relative_to(DIST)
        html = page.read_text(encoding="utf-8")
        if "/assets/charts/" in html:
            errors.append(f"{rel}: 차트가 인라인 SVG가 아니라 파일 링크로 남음")
        figs = re.findall(r'<figure class="chart chart-inline(r?[^"]*)"', html)
        d_count = html.count('class="chart-svg chart-d"')
        m_count = html.count('class="chart-svg chart-m"')
        total += d_count
        if len(figs) != d_count:
            errors.append(f"{rel}: 인라인 차트 그림 {len(figs)}개 != svg {d_count}개")
        has_mobile = sum(1 for f in figs if "has-mobile" in f)
        if has_mobile != m_count:
            errors.append(f"{rel}: 모바일 차트 짝 {has_mobile}개 != chart-m {m_count}개")
        for head in re.findall(r'<svg class="chart-svg[^>]*>', html):
            if 'role="img"' not in head or 'aria-label=' not in head:
                errors.append(f"{rel}: 인라인 차트에 role/aria-label 없음")
                break
            if "font-family" in head:
                errors.append(f"{rel}: 인라인 차트 루트에 font-family 고정")
                break
        for svg_body in re.findall(r'<svg class="chart-svg[\s\S]*?</svg>', html):
            if "<style" in svg_body or "font-family" in svg_body:
                errors.append(f"{rel}: 인라인 차트에 <style>·font-family 잔존")
                break
    stats["inline_charts"] = total


def _hex_luminance(hexv):
    h = hexv.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))

    def f(v):
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4

    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def _contrast(a, b):
    la, lb = _hex_luminance(a), _hex_luminance(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def check_deadline_counts_64():
    """64차 신설 — 마감 건수 텍스트가 방문 시점에 다시 계산되도록 묶인 채 남아 있는지 본다.

    홈 "마감 26건"·"12월 31일 마감 12건부터"·"다가오는 마감 26건"은 빌드 시점 값이므로
    #sn-deadlines(날짜별 건수 JSON)와 data-deadline-total·data-deadline-first가 함께 있어야
    app.js refreshDday()가 다시 센다.
    """
    home = DIST / "index.html"
    if not home.exists():
        return
    html = home.read_text(encoding="utf-8")
    m = re.search(r'<script type="application/json" id="sn-deadlines">(.*?)</script>', html, re.S)
    if not m:
        if "data-deadline-total" in html:
            errors.append("dist/index.html: 마감 건수 요소가 있는데 #sn-deadlines JSON이 없다")
        return
    try:
        groups = json.loads(m.group(1))
    except Exception as e:
        errors.append(f"#sn-deadlines JSON 파싱 오류 — {e}")
        return
    if not isinstance(groups, list):
        errors.append("#sn-deadlines가 배열이 아니다")
        return
    total = sum(int(g.get("n", 0)) for g in groups if isinstance(g, dict))
    kicker = re.search(r'<span class="action-kicker" data-deadline-total="kicker">마감 (\d+)건</span>', html)
    if not kicker:
        errors.append('dist/index.html: data-deadline-total="kicker" 없음 — 마감 건수가 방문 시점에 갱신되지 않는다')
    elif total > 0 and int(kicker.group(1)) != total:
        errors.append(f"dist/index.html: 홈 '마감 {kicker.group(1)}건' ≠ #sn-deadlines 합계 {total}건")
    if groups:
        first = groups[0]
        fm = re.search(
            r'<span data-deadline-first>\d+월 \d+일 마감 (\d+)건부터 · <span class="dday[^"]*" data-deadline="([\d-]+)"',
            html,
        )
        if not fm:
            errors.append("dist/index.html: data-deadline-first 첫 마감 표시 없음")
        elif fm.group(2) != first.get("date") or int(fm.group(1)) != int(first.get("n", 0)):
            errors.append(
                f"dist/index.html: 첫 마감 표시({fm.group(2)}·{fm.group(1)}건) ≠ #sn-deadlines 첫 묶음({first.get('date')}·{first.get('n')}건)"
            )
        if 'data-deadline-total="button"' not in html:
            errors.append('dist/index.html: data-deadline-total="button" 없음')
    for page in DIST.rglob("index.html"):
        h = page.read_text(encoding="utf-8")
        mm = re.search(r'data-deadline-total="more">다가오는 마감 (\d+)건', h)
        if not mm:
            continue
        if 'id="sn-deadlines"' not in h:
            errors.append(f"{page.relative_to(DIST)}: data-deadline-total=more가 있는데 #sn-deadlines 없음")
        elif int(mm.group(1)) != total:
            errors.append(f"{page.relative_to(DIST)}: 다가오는 마감 {mm.group(1)}건 ≠ #sn-deadlines 합계 {total}건")


def check_deadline_board_65():
    """65차 신설 --- 홈 '지금 챙길 마감' 판이 지난 항목을 빼고 다음 마감으로 빈자리를 채우는지 본다.

    build.js는 마감 항목을 모두 싣고 앞 4개만 보이며 나머지는 hidden으로 둔다(65차).
    app.js refreshDday()가 [data-deadline-board]를 찾아 4개까지 다시 채우므로,
    HTML에서 data-deadline-board·data-deadline-section과 hidden 예비 항목이 빠지면
    안 된다.
    """
    home = DIST / "index.html"
    if not home.exists():
        return
    html = home.read_text(encoding="utf-8")
    m = re.search(r'<script type="application/json" id="sn-deadlines">(.*?)</script>', html, re.S)
    if not m:
        return
    try:
        groups = json.loads(m.group(1))
    except Exception:
        return
    total = sum(int(g.get("n", 0)) for g in groups if isinstance(g, dict))
    if not re.search(r'<section[^>]*class="[^"]*home-deadlines[^"]*"[^>]*data-deadline-section', html):
        errors.append("dist/index.html: 홈 마감판 section에 data-deadline-section 없음 --- 마감이 모두 지나도 판이 숨지 않는다")
    bm = re.search(r'<ul[^>]*class="deadline-board"[^>]*data-deadline-board[^>]*>(.*?)</ul>', html, re.S)
    if not bm:
        errors.append("dist/index.html: ul.deadline-board에 data-deadline-board 없음 --- 지난 마감 후 빈자리를 다시 채우지 않는다")
        return
    lis = re.findall(r'<li data-deadline-item="([\d-]+)"([^>]*)>(.*?)</li>', bm.group(1), re.S)
    # 빈자리 채우기 전제: 마감 항목이 #sn-deadlines 합계와 같고 앞 4개만 노출
    visible = [d for d, attrs, _ in lis if " hidden" not in attrs]
    spare = [d for d, attrs, _ in lis if " hidden" in attrs]
    if total > 0:
        if len(lis) != total:
            errors.append(f"dist/index.html: 마감판 항목 {len(lis)}개 ≠ #sn-deadlines 합계 {total}건 --- 예비 항목이 없으면 빈자리를 채울 수 없다")
        if len(visible) != min(4, total):
            errors.append(f"dist/index.html: 마감판 노출 항목 {len(visible)}개(4개여야 함)")
        if total > 4 and not spare:
            errors.append("dist/index.html: 마감판 hidden 예비 항목 없음 --- 12월 31일 지난 뒤 판이 비어 버린다")
        flat = [g["date"] for g in groups for _ in range(int(g.get("n", 0)))]
        if [d for d, _, _ in lis] != flat:
            errors.append("dist/index.html: 마감판 항목 날짜 순서가 #sn-deadlines와 다르다")
        for d, _, inner in lis:
            if f'data-deadline="{d}"' not in inner:
                errors.append(f"dist/index.html: 마감판 {d} 항목에 data-deadline 배지 없음")
                break


def check_deadline_board_81():
    """81차 신설 --- 홈 '지금 챙길 마감' 판에 같은 마감이 두 번 실리지 않는지 본다.

    81차 감사에서 1/25 부가세(1월 달력 글·부가세 글), 5/31 종합소득세(프리랜서 글 2편),
    12/31 연금저축·IRP(연금저축 글·퇴직연금 글)가 같은 날 같은 일로 두 번 올라와 있었다.
    대표 글이 아닌 글에 frontmatter `deadline_board: false`를 두어 홈 판에서만 뺐다(그 글의
    마감 배지·목록 정렬은 그대로). 이 검사는 그 세 글이 다시 판에 들어오거나, 같은 날짜에
    같은 이름의 마감이 두 번 생기면 잡는다.
    """
    DEADLINE_BOARD_EXCLUDE_81 = {
        "january-2027-calendar-benefit-tax": "2027-01-25",
        "retirement-pension-withdrawal-tax-2027": "2026-12-31",
        "side-job-freelancer-tax-health-2026": "2027-05-31",
    }
    home = DIST / "index.html"
    if not home.exists():
        return
    html = home.read_text(encoding="utf-8")
    bm = re.search(r'<ul[^>]*class="deadline-board"[^>]*data-deadline-board[^>]*>(.*?)</ul>', html, re.S)
    if not bm:
        return
    board = bm.group(1)
    board_slugs = re.findall(r'<a href="/([^/"]+)/">', board)
    for slug in DEADLINE_BOARD_EXCLUDE_81:
        if slug in board_slugs:
            errors.append(
                f"dist/index.html: 홈 마감판에 대표 글이 아닌 '{slug}'가 다시 실렸다 — 같은 마감이 두 번 보인다"
            )
    seen = {}
    for date, label in re.findall(
        r'<li data-deadline-item="([\d-]+)"[^>]*>.*?<span class="deadline-label">(.*?)</span>', board, re.S
    ):
        key = (date, re.sub(r"\s+", "", label))
        if key in seen:
            errors.append(f"dist/index.html: 홈 마감판에 같은 마감이 두 번 — {date} '{label}'")
        seen[key] = True
    # 홈 판에서 뺐어도 /posts/ 목록의 마감 정렬 값(data-deadline)은 그대로 남아 있어야 한다.
    list_page = DIST / "posts" / "index.html"
    list_html = list_page.read_text(encoding="utf-8") if list_page.exists() else ""
    listed = {
        (m.group(2), m.group(1))
        for m in re.finditer(
            r'<li data-filter-item[^>]*data-deadline="([^"]*)"[^>]*>\s*<a href="/([^/"]+)/"', list_html
        )
    }
    today = datetime.date.today().isoformat()
    for slug, date in DEADLINE_BOARD_EXCLUDE_81.items():
        if date < today:
            # 167차: 마감일이 지나면 build.js가 /posts/ 목록의 data-deadline을 비운다(2027-01-01부터 2026-12-31 마감).
            continue
        if not (DIST / slug / "index.html").exists():
            errors.append(f"/{slug}/ 없음 — deadline_board 제외 대상 글")
        elif (slug, date) not in listed:
            errors.append(
                f"/posts/: '{slug}'의 data-deadline이 {date}에서 빠졌다 — deadline_board는 홈 판에서만 빼는 플래그다"
            )


def check_search_noindex_81():
    """81차 신설 --- 통합 검색(/search/)은 noindex,follow이고 사이트맵에 없다.

    /search/는 글 77편·질문 231개를 그대로 펼친 검색 도구 화면이다. /faq/ 허브·글과
    내용이 겹쳐 검색에 실릴 고유 페이지가 아니므로 색인에서 뺀다(주소는 살아 있다).
    noindex를 풀거나 사이트맵에 다시 넣으면 색인 보고서에 중복 페이지가 다시 들어온다.
    """
    sp = DIST / "search" / "index.html"
    if not sp.exists():
        return
    if '<meta name="robots" content="noindex, follow">' not in sp.read_text(encoding="utf-8"):
        errors.append("/search/: robots meta가 noindex, follow가 아니다")
    sm = DIST / "sitemap.xml"
    if sm.exists() and f"{SITE}/search/" in sm.read_text(encoding="utf-8"):
        errors.append("sitemap.xml: noindex인 /search/가 다시 들어왔다")


def check_compare_hub_88():
    """88차 신설 --- 'A vs B 비교표' 8종이 홈·/posts/·/tools/ 허브에 모두 고정돼 있는지 본다.

    비교 글은 검색으로 들어온 방문자와 심사관이 보는 대표 자산이므로, 어느 허브로
    들어와도 같은 8종을 볼 수 있어야 하고, 각 비교 글 첫머리(요약 아래)에 계산기
    링크(calc-inline)가 있어야 한다.
    """
    compare = [
        ("buy-vs-jeonse-vs-rent-2026", "/tools/buy_vs_rent/"),
        ("jeonse-loan-bultimmok-vs-bank-2026", "/tools/jeonse_loan/"),
        ("didimdol-vs-newborn-special-loan-2026", "/tools/dsr_limit/"),
        ("jeonse-loan-vs-rent-credit-2026", "/tools/jeonse_vs_rent/"),
        ("mortgage-refinance-prepayment-fee-2027", "/tools/refinance/"),
        ("severance-vs-retirement-pension-irp-2026", "/tools/severance_tax/"),
        ("yellow-umbrella-vs-irp-tax-2026", "/tools/pension/"),
        ("monthly-rent-tax-credit-vs-cash-receipt", "/tools/card/"),
    ]
    for rel in ("index.html", "posts/index.html", "tools/index.html"):
        page = DIST / rel
        if not page.exists():
            errors.append(f"/{rel.replace('index.html', '')}: 비교표 허브 확인 불가(파일 없음)")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r'<section[^>]*data-compare-hub[\s\S]*?</section>', html)
        if not m:
            errors.append(f"/{rel.replace('index.html', '')}: A vs B 비교표 묶음(data-compare-hub) 없음")
            continue
        block = m.group(0)
        for slug, _tool in compare:
            if f'href="/{slug}/"' not in block:
                errors.append(f"/{rel.replace('index.html', '')}: 비교표 묶음에 /{slug}/ 없음")
    for slug, tool in compare:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r'<p class="calc-inline">([\s\S]*?)</p>', html)
        if not m:
            errors.append(f"/{slug}/: 첫머리 계산기 링크(calc-inline) 없음")
            continue
        if f'href="{tool}"' not in m.group(1):
            errors.append(f"/{slug}/: 첫머리 계산기 링크에 {tool} 없음")


def check_cycle89_blocks():
    """89차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 5편과 '10초 미니 계산' 3편을 본다.

    B-2712: 2027-changes-summary·basic-pension-2027-january-amount·
    severance-vs-retirement-pension-irp-2026·retirement-pension-withdrawal-tax-2027·
    tax-changes-2027-household의 판단 표 절(H2)과 그 안의 표·계산기 링크.
    B-2728: 노출 상위 3편(tax-payment-card-fee·salary-take-home·isa) 본문 중간
    '10초 미니 계산' H3와 해당 계산기 직결 링크. 표·링크가 사라지면 다시 잡는다.
    """
    judgment = [
        ("2027-changes-summary", ("/tools/take_home/", "/tools/card/", "/tools/pension/")),
        ("basic-pension-2027-january-amount", ()),
        ("severance-vs-retirement-pension-irp-2026", ("/tools/severance_tax/", "/tools/irp/", "/tools/health_insurance/")),
        ("retirement-pension-withdrawal-tax-2027", ("/tools/severance_tax/", "/tools/irp/", "/tools/pension/")),
        ("tax-changes-2027-household", ("/tools/card/", "/tools/pension/", "/tools/hometown/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("salary-take-home-2026-2027", "/tools/take_home/"),
        ("tax-payment-card-fee-2026", "/tools/card/"),
        ("isa-tax-free-2026-2027", "/tools/pension/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")

    # 주제 허브 4곳 상단의 대표 계산기·비교표 바로가기
    cats = [
        ("tax", ("/tools/pension/", "/tools/card/", "/buy-vs-jeonse-vs-rent-2026/")),
        ("benefit", ("/tools/take_home/", "/tools/health_insurance/", "/tools/unemployment/")),
        ("card", ("/tools/card/",)),
        ("spend", ("/tools/dsr_limit/", "/didimdol-vs-newborn-special-loan-2026/")),
    ]
    for slug, links in cats:
        page = DIST / "category" / slug / "index.html"
        if not page.exists():
            errors.append(f"/category/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r'<section class="cat-quick"[^>]*data-cat-quick[\s\S]*?</section>', html)
        if not m:
            errors.append(f"/category/{slug}/: 상단 계산기·비교표 바로가기(cat-quick) 없음")
            continue
        block = m.group(0)
        for href in links:
            if f'href="{href}"' not in block:
                errors.append(f"/category/{slug}/: cat-quick에 {href} 링크 없음")


def check_cycle90_blocks():
    """90차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편을 본다.

    B-2730: national-pension-premium-10-percent-2027·four-insurances-rates-2027·
    minimum-wage-2027-hourly-monthly·year-end-tax-2026-december-checklist의
    판단 표 절(H2)과 그 안의 표·계산기 링크.
    B-2728 확대: four-insurances-rates-2027·severance-vs-retirement-pension-irp-2026·
    didimdol-vs-newborn-special-loan-2026 본문 중간 '10초 미니 계산' H3와 계산기 직결 링크.
    """
    judgment = [
        ("national-pension-premium-10-percent-2027", ("/tools/take_home/", "/tools/health_insurance/")),
        ("four-insurances-rates-2027", ("/tools/take_home/", "/tools/health_insurance/")),
        ("minimum-wage-2027-hourly-monthly", ("/tools/take_home/", "/tools/unemployment/")),
        ("year-end-tax-2026-december-checklist", ("/tools/card/", "/tools/pension/", "/tools/hometown/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("four-insurances-rates-2027", "/tools/take_home/"),
        ("severance-vs-retirement-pension-irp-2026", "/tools/severance_tax/"),
        ("didimdol-vs-newborn-special-loan-2026", "/tools/dsr_limit/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")


def check_cycle91_blocks():
    """91차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편을 본다.

    B-2731: national-pension-premium-10-percent-2027·minimum-wage-2027-hourly-monthly·
    year-end-tax-2026-december-checklist의 미니 계산 H3와 계산기 직결 링크.
    판단 표 확대: health-insurance-premium-cut-2026·monthly-rent-tax-credit-vs-cash-receipt·
    childbirth-parental-allowance-2026-2027·education-medical-tax-credit-2026의 판단 표 절(H2)과
    그 안의 표·계산기 링크.
    """
    judgment = [
        ("health-insurance-premium-cut-2026", ("/tools/health_insurance/",)),
        ("monthly-rent-tax-credit-vs-cash-receipt", ("/tools/jeonse_vs_rent/", "/tools/card/")),
        ("childbirth-parental-allowance-2026-2027", ("/tools/parental_leave/", "/tools/health_insurance/")),
        ("education-medical-tax-credit-2026", ("/tools/card/", "/tools/pension/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("national-pension-premium-10-percent-2027", "/tools/take_home/"),
        ("minimum-wage-2027-hourly-monthly", "/tools/unemployment/"),
        ("year-end-tax-2026-december-checklist", "/tools/hometown/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")


def check_cycle92_blocks():
    """92차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편을 본다.

    B-2732: insurance-renewal-checklist-2026·freelancer-income-tax-2027-refund-expense-rate·
    youth-support-2026-2027-comparison·unemployment-benefit-2027-limits-guide의
    판단 표 절(H2)과 그 안의 표·링크.
    '10초 미니 계산' 확대: unemployment-benefit-2027-limits-guide·
    pension-savings-irp-tax-credit-2026·health-insurance-premium-cut-2026의 미니 계산 H3와
    계산기 직결 링크.
    """
    judgment = [
        ("insurance-renewal-checklist-2026", ("/insurance-premium-tax-credit-2026/",)),
        ("freelancer-income-tax-2027-refund-expense-rate", ("/tools/health_insurance/", "/tools/pension/")),
        ("youth-support-2026-2027-comparison", ("/tools/jeonse_vs_rent/",)),
        ("unemployment-benefit-2027-limits-guide", ("/tools/unemployment/",)),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("unemployment-benefit-2027-limits-guide", "/tools/unemployment/"),
        ("pension-savings-irp-tax-credit-2026", "/tools/pension/"),
        ("health-insurance-premium-cut-2026", "/tools/health_insurance/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")


def check_cycle93_blocks():
    """93차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편을 본다.

    B-2733: pension-savings-irp-tax-credit-2026·mid-year-resignation-tax-refund-2026·
    side-job-freelancer-tax-health-2026·jeonse-loan-vs-rent-credit-2026의
    판단 표 절(H2)과 그 안의 표·링크.
    '10초 미니 계산' 확대: monthly-rent-tax-credit-vs-cash-receipt·
    retirement-pension-withdrawal-tax-2027·youth-support-2026-2027-comparison의 미니 계산 H3와
    계산기 직결 링크.
    """
    judgment = [
        ("pension-savings-irp-tax-credit-2026", ("/tools/pension/", "/tools/irp/")),
        ("mid-year-resignation-tax-refund-2026", ("/tools/severance_tax/", "/tools/health_insurance/", "/tools/unemployment/")),
        ("side-job-freelancer-tax-health-2026", ("/tools/health_insurance/", "/tools/take_home/")),
        ("jeonse-loan-vs-rent-credit-2026", ("/tools/jeonse_vs_rent/", "/monthly-rent-tax-credit-vs-cash-receipt/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("monthly-rent-tax-credit-vs-cash-receipt", "/tools/card/"),
        ("retirement-pension-withdrawal-tax-2027", "/tools/severance_tax/"),
        ("youth-support-2026-2027-comparison", "/tools/jeonse_vs_rent/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")


def check_cycle94_blocks():
    """94차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편을 본다.

    B-2734: hometown-donation-2026-2027-tax-credit·housing-deduction-2026-comparison·
    inheritance-tax-deduction-2026-2027·year-end-tax-refund-timing-2027의
    판단 표 절(H2)과 그 안의 표·링크.
    '10초 미니 계산' 확대: child-tax-credit-childcare-allowance-2026·
    hometown-donation-2026-2027-tax-credit·gift-tax-family-loan-2026-2027의 미니 계산 H3와
    계산기 직결 링크.
    """
    judgment = [
        ("hometown-donation-2026-2027-tax-credit", ("/tools/hometown/", "/year-end-tax-2026-december-checklist/")),
        ("housing-deduction-2026-comparison", ("/tools/jeonse_vs_rent/", "/tools/jeonse_loan/")),
        ("inheritance-tax-deduction-2026-2027", ("/tools/gift_tax/", "/tools/capital_gains/")),
        ("year-end-tax-refund-timing-2027", ("/tools/card/", "/tools/take_home/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("child-tax-credit-childcare-allowance-2026", "/tools/card/"),
        ("hometown-donation-2026-2027-tax-credit", "/tools/hometown/"),
        ("gift-tax-family-loan-2026-2027", "/tools/gift_tax/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")


def check_cycle95_blocks():
    """95차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편을 본다.

    B-2735: gift-tax-family-loan-2026-2027·parental-leave-benefit-2026-2027·
    health-insurance-dependent-voluntary-2026·capital-gains-deduction-2028의
    판단 표 절(H2)과 그 안의 표·링크.
    '10초 미니 계산' 확대: jeonse-loan-bultimmok-vs-bank-2026·
    mortgage-refinance-prepayment-fee-2027·car-tax-prepayment-january-2027의 미니 계산 H3와
    계산기 직결 링크.
    """
    judgment = [
        ("gift-tax-family-loan-2026-2027", ("/tools/gift_tax/", "/inheritance-tax-deduction-2026-2027/")),
        ("parental-leave-benefit-2026-2027", ("/tools/parental_leave/", "/tools/take_home/")),
        ("health-insurance-dependent-voluntary-2026", ("/tools/health_insurance/", "/tools/take_home/")),
        ("capital-gains-deduction-2028", ("/tools/capital_gains/",)),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("jeonse-loan-bultimmok-vs-bank-2026", "/tools/jeonse_loan/"),
        ("mortgage-refinance-prepayment-fee-2027", "/tools/refinance/"),
        ("car-tax-prepayment-january-2027", "/tools/cartax/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")


def check_cycle96_blocks():
    """96차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편을 본다.

    B-2736: year-end-tax-deduction-limits-2026·dual-income-couple-deduction-allocation-2026·
    dependent-deduction-card-mistakes-2026·card-discount-vs-spending-requirement-2026의
    판단 표 절(H2)과 그 안의 표·링크.
    '10초 미니 계산' 확대: year-end-tax-deduction-limits-2026·
    dual-income-couple-deduction-allocation-2026·dependent-deduction-card-mistakes-2026의
    미니 계산 H3와 계산기 직결 링크.
    """
    judgment = [
        ("year-end-tax-deduction-limits-2026", ("/tools/card/", "/tools/pension/")),
        ("dual-income-couple-deduction-allocation-2026", ("/tools/card/", "/salary-take-home-2026-2027/")),
        ("dependent-deduction-card-mistakes-2026", ("/tools/card/", "/dual-income-couple-deduction-allocation-2026/")),
        ("card-discount-vs-spending-requirement-2026", ("/tools/card/", "/tax-payment-card-fee-2026/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("year-end-tax-deduction-limits-2026", "/tools/card/"),
        ("dual-income-couple-deduction-allocation-2026", "/tools/card/"),
        ("dependent-deduction-card-mistakes-2026", "/tools/card/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")


def check_cycle97_blocks():
    """97차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편을 본다.

    B-2737: buy-vs-jeonse-vs-rent-2026·temporary-two-home-capital-gains-2026·
    yellow-umbrella-vs-irp-tax-2026·sme-employment-income-tax-credit-2026의
    판단 표 절(H2)과 그 안의 표·링크.
    '10초 미니 계산' 확대: buy-vs-jeonse-vs-rent-2026·yellow-umbrella-vs-irp-tax-2026·
    temporary-two-home-capital-gains-2026의 미니 계산 H3와 계산기 직결 링크.
    """
    judgment = [
        ("buy-vs-jeonse-vs-rent-2026", ("/tools/buy_vs_rent/", "/tools/dsr_limit/")),
        ("temporary-two-home-capital-gains-2026", ("/tools/capital_gains/", "/tools/buy_vs_rent/")),
        ("yellow-umbrella-vs-irp-tax-2026", ("/tools/pension/", "/tools/irp/")),
        ("sme-employment-income-tax-credit-2026", ("/tools/take_home/", "/year-end-tax-schedule-2027/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("buy-vs-jeonse-vs-rent-2026", "/tools/buy_vs_rent/"),
        ("yellow-umbrella-vs-irp-tax-2026", "/tools/pension/"),
        ("temporary-two-home-capital-gains-2026", "/tools/capital_gains/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")


def check_cycle98_blocks():
    """98차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편을 본다.

    B-2738: jeonse-loan-bultimmok-vs-bank-2026·mortgage-refinance-prepayment-fee-2027·
    donation-tax-credit-2026·car-tax-prepayment-january-2027의 판단 표 절(H2)과 그 안의 표·링크.
    '10초 미니 계산' 확대: donation-tax-credit-2026·card-discount-vs-spending-requirement-2026·
    mid-year-resignation-tax-refund-2026의 미니 계산 H3와 계산기 직결 링크.
    """
    judgment = [
        ("jeonse-loan-bultimmok-vs-bank-2026", ("/tools/jeonse_loan/", "/tools/jeonse_vs_rent/")),
        ("mortgage-refinance-prepayment-fee-2027", ("/tools/refinance/", "/tools/jeonse_vs_rent/")),
        ("donation-tax-credit-2026", ("/tools/hometown/", "/hometown-donation-2026-2027-tax-credit/")),
        ("car-tax-prepayment-january-2027", ("/tools/cartax/",)),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("donation-tax-credit-2026", "/tools/hometown/"),
        ("card-discount-vs-spending-requirement-2026", "/tools/card/"),
        ("mid-year-resignation-tax-refund-2026", "/tools/severance_tax/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")


def check_cycle99_blocks():
    """99차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편을 본다.

    B-2739: insurance-premium-tax-credit-2026·housing-subscription-dream-2026-2027·
    jeonse-guarantee-hug-hf-sgi-2026·one-home-jeonse-loan-2027의 판단 표 절(H2)과 그 안의 표·링크.
    '10초 미니 계산' 확대: parental-leave-benefit-2026-2027·wage-total-report-2027-four-insurances·
    jeonse-loan-vs-rent-credit-2026의 미니 계산 H3와 계산기 직결 링크.
    """
    judgment = [
        ("insurance-premium-tax-credit-2026", ("/insurance-renewal-checklist-2026/", "/year-end-tax-deduction-limits-2026/")),
        ("housing-subscription-dream-2026-2027", ("/tools/buy_vs_rent/", "/housing-deduction-2026-comparison/")),
        ("jeonse-guarantee-hug-hf-sgi-2026", ("/tools/jeonse_vs_rent/", "/tools/jeonse_loan/", "/one-home-jeonse-loan-2027/")),
        ("one-home-jeonse-loan-2027", ("/tools/dsr_limit/", "/tools/jeonse_loan/", "/tools/buy_vs_rent/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("parental-leave-benefit-2026-2027", "/tools/parental_leave/"),
        ("wage-total-report-2027-four-insurances", "/tools/take_home/"),
        ("jeonse-loan-vs-rent-credit-2026", "/tools/jeonse_vs_rent/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")


def check_cycle100_blocks():
    """100차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편, 1세대 1주택 양도세 정정을 본다.

    B-2740: national-pension-first-premium-2027·newborn-jeonse-loan-vs-guarantee-2026·
    year-end-tax-2026-bulk-service-guide·year-end-tax-schedule-2027의 판단 표 절(H2)과 그 안의 표·링크.
    '10초 미니 계산' 확대: capital-gains-deduction-2028·credit-score-dsr-loan-rate-2026·
    year-end-tax-schedule-2027의 미니 계산 H3와 계산기 직결 링크.
    one-house-capital-gains-first-home-2026의 거주 2년 미만 예시를 계산기 출력(4,390만 1,000원)으로 정정.
    """
    judgment = [
        ("national-pension-first-premium-2027", ("/national-pension-premium-10-percent-2027/", "/tools/take_home/")),
        ("newborn-jeonse-loan-vs-guarantee-2026", ("/tools/jeonse_loan/", "/jeonse-guarantee-hug-hf-sgi-2026/")),
        ("year-end-tax-2026-bulk-service-guide", ("/year-end-tax-schedule-2027/", "/missing-receipts-year-end-tax-2026/")),
        ("year-end-tax-schedule-2027", ("/tools/pension/", "/tools/card/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("capital-gains-deduction-2028", "/tools/capital_gains/"),
        ("credit-score-dsr-loan-rate-2026", "/tools/dsr_limit/"),
        ("year-end-tax-schedule-2027", "/tools/pension/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")
    # 1세대 1주택 양도세: 거주 2년 미만 예시의 세금을 계산기 출력으로 정정
    p = DIST / "one-house-capital-gains-first-home-2026" / "index.html"
    if p.exists():
        html = p.read_text(encoding="utf-8").replace("\u00a0", " ")
        if "4,390만 1,000원" not in html:
            errors.append("/one-house-capital-gains-first-home-2026/: 정정한 4,390만 1,000원 없음")
        if "4,365만 3,500원" in html or "3,885만" in html:
            errors.append("/one-house-capital-gains-first-home-2026/: 옛 오류 숫자(4,365만 3,500원·3,885만)가 남아 있다")
    # /about/ 정정 표에 이번 정정 기록과 자동 테스트 건수
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        if "4,390만 1,000원" not in ahtml:
            errors.append("/about/: 정정 표에 4,390만 1,000원 정정 기록 없음")


def check_cycle101_blocks():
    """101차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편, /about/ 정정 표 390px 한 줄 처리를 본다.

    B-2741: eitc-2027-application-half-year-vs-regular·food-voucher-2027-application·
    livelihood-benefit-2027-criteria·national-scholarship-2027-first-semester의 판단 표 절(H2)과 그 안의 표·링크.
    '10초 미니 계산' 확대: one-home-jeonse-loan-2027·health-insurance-dependent-voluntary-2026·
    2027-changes-summary의 미니 계산 H3와 계산기 직결 링크.
    /about/ 정정 기록 표: 첫 열(날짜)이 390px에서 두 줄로 쪼개지지 않게 fixes-table 클래스·CSS nowrap.
    """
    judgment = [
        ("eitc-2027-application-half-year-vs-regular", ("/earned-child-tax-credit-2026/", "/tools/take_home/")),
        ("food-voucher-2027-application", ("/livelihood-benefit-2027-criteria/", "/december-2026-benefit-deadlines/")),
        ("livelihood-benefit-2027-criteria", ("/food-voucher-2027-application/", "/basic-pension-2027-january-amount/")),
        ("national-scholarship-2027-first-semester", ("/january-2027-calendar-benefit-tax/", "/youth-support-2026-2027-comparison/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("one-home-jeonse-loan-2027", "/tools/dsr_limit/"),
        ("health-insurance-dependent-voluntary-2026", "/tools/health_insurance/"),
        ("2027-changes-summary", "/tools/take_home/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if 'class="fixes-table"' not in ahtml:
            errors.append("/about/: 정정 기록 표에 fixes-table 클래스 없음")
    css = (ROOT / "assets" / "style.css").read_text(encoding="utf-8")
    if "table.fixes-table" not in css or "white-space: nowrap" not in css:
        errors.append("style.css: .fixes-table 첫 열 white-space: nowrap 규칙 없음")


def check_cycle102_blocks():
    """102차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 3편을 본다.

    B-2742: vat-tax-return-january-2027·small-business-stability-voucher-2026·
    regional-voucher-onnuri-voucher-2027·telecom-subscription-cost-checklist의 판단 표 절(H2)과 그 안의 표·링크.
    '10초 미니 계산' 확대: one-house-capital-gains-first-home-2026·
    childbirth-parental-allowance-2026-2027·tax-changes-2027-household의 미니 계산 H3와 계산기 직결 링크.
    """
    judgment = [
        ("vat-tax-return-january-2027", ("/tools/health_insurance/", "/january-2027-calendar-benefit-tax/")),
        ("small-business-stability-voucher-2026", ("/energy-cashback-2026-winter/", "/december-2026-benefit-deadlines/")),
        ("regional-voucher-onnuri-voucher-2027", ("/december-2026-benefit-deadlines/", "/january-2027-calendar-benefit-tax/")),
        ("telecom-subscription-cost-checklist", ("/december-2026-benefit-deadlines/", "/insurance-renewal-checklist-2026/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("one-house-capital-gains-first-home-2026", "/tools/capital_gains/"),
        ("childbirth-parental-allowance-2026-2027", "/tools/parental_leave/"),
        ("tax-changes-2027-household", "/tools/pension/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")


def check_cycle103_blocks():
    """103차 신설 --- '내 경우 이렇게 갈립니다' 판단 표 4편과 '10초 미니 계산' 2편, 투잡 건보료 정합을 본다.

    B-2743: energy-cashback-2026-winter·hidden-money-official-channels·
    missing-receipts-year-end-tax-2026·december-2026-benefit-deadlines의 판단 표 절(H2)과 그 안의 표·링크.
    '10초 미니 계산' 확대: side-job-freelancer-tax-health-2026·jeonse-guarantee-hug-hf-sgi-2026의 미니 계산 H3와 링크.
    투잡 글의 지역가입자 장기요양보험료 2만 3,610원·월 20만 3,360원 정합(노인장기요양보험법 제9조 제1항 13.14% 반올림·10원 미만 절사).
    """
    judgment = [
        ("energy-cashback-2026-winter", ("/telecom-subscription-cost-checklist/", "/december-2026-benefit-deadlines/")),
        ("hidden-money-official-channels", ("/expiring-points-miles-december-2026/", "/tax-payment-card-fee-2026/")),
        ("missing-receipts-year-end-tax-2026", ("/education-medical-tax-credit-2026/", "/year-end-tax-2026-december-checklist/")),
        ("december-2026-benefit-deadlines", ("/tools/hometown/", "/january-2027-calendar-benefit-tax/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
    mini = [
        ("side-job-freelancer-tax-health-2026", "/tools/health_insurance/"),
        ("jeonse-guarantee-hug-hf-sgi-2026", "/tools/jeonse_loan/"),
    ]
    for slug, tool in mini:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
            continue
        if f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")
    side = DIST / "side-job-freelancer-tax-health-2026" / "index.html"
    if side.exists():
        html = side.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("2만 3,610원", "20만 3,360원", "13.14%"):
            if marker not in html:
                errors.append(f"side-job: '{marker}' 없음")
        for stale in ("2만 3,620원", "20만 3,370원"):
            if stale in html:
                errors.append(f"side-job: 고치기 전 '{stale}'가 남아 있다")


def check_cycle104_blocks():
    """104차 신설 --- 월별 달력 5편의 '내 경우 이렇게 갈립니다' 판단 표(77/77편 완결)와
    장기요양보험법 시행령 국무회의 의결(12-22) 정합을 본다.

    B-2744: january-2027-calendar-benefit-tax·february-march-2027-calendar-tax-benefit·
    april-may-2027-calendar-tax-benefit·june-july-2027-calendar-tax-benefit·
    august-december-2027-calendar-tax-benefit의 판단 표 절(H2)과 그 안의 표·링크, updated 2026-12-23(117차 표 재배치 3편은 12-24).
    장기요양 시행령: 6편(2027-changes-summary·january-2027-calendar-benefit-tax·
    health-insurance-premium-cut-2026·salary-take-home-2026-2027·
    wage-total-report-2027-four-insurances·health-insurance-dependent-voluntary-2026)에
    국무회의 의결 표현이 있고 낡은 '시행령 공포 전' 표현이 없다.
    """
    judgment = [
        ("january-2027-calendar-benefit-tax", ("/2027-changes-summary/", "/tools/cartax/")),
        ("february-march-2027-calendar-tax-benefit", ("/year-end-tax-refund-timing-2027/", "/tools/cartax/")),
        ("april-may-2027-calendar-tax-benefit", ("/eitc-2027-application-half-year-vs-regular/", "/tools/health_insurance/")),
        ("june-july-2027-calendar-tax-benefit", ("/tools/cartax/", "/eitc-2027-application-half-year-vs-regular/")),
        ("august-december-2027-calendar-tax-benefit", ("/tools/pension/", "/tools/hometown/")),
    ]
    for slug, tools in judgment:
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append(f"/{slug}/: 판단 표 절(data-judge) 없음")
            continue
        block = m.group(0)
        if "<table" not in block:
            errors.append(f"/{slug}/: 판단 표 절에 표가 없다")
        if block.count("<tr") < 12:
            errors.append(f"/{slug}/: 판단 표 행이 12개 미만")
        for tool in tools:
            if f'href="{tool}"' not in block:
                errors.append(f"/{slug}/: 판단 표 절에 {tool} 링크 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            head = src.read_text(encoding="utf-8").split("---")[1] if "---" in src.read_text(encoding="utf-8")[:200] else ""
            if "updated: 2026-12-23" not in head and "updated: 2026-12-24" not in head and "updated: 2026-12-26" not in head and "updated: 2026-12-29" not in head and "updated: 2027-01-01" not in head:
                errors.append(f"/{slug}/: updated 2026-12-23~26 아님")
    # 150차: 노인장기요양보험법 시행령 일부개정령이 2026-12-29 대통령령 제37003호로 공포([시행 2027. 1. 1.], 제4조 100만분의 9,994)
    # — '국무회의 의결·공포 전' 문구를 시행령 공포 표현으로 갱신한다.
    longterm = {
        "2027-changes-summary": "대통령령 제37003호로 공포",
        "january-2027-calendar-benefit-tax": "대통령령 제37003호로 공포",
        "health-insurance-premium-cut-2026": "대통령령 제37003호로 공포",
        "salary-take-home-2026-2027": "대통령령 제37003호로 공포",
        "wage-total-report-2027-four-insurances": "시행령 공포(12-29)",
        "health-insurance-dependent-voluntary-2026": "대통령령 제37003호로 공포",
    }
    for slug, marker in longterm.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        if marker not in html:
            errors.append(f"/{slug}/: 장기요양 시행령 공포 표현 '{marker}' 없음")
        if "장기요양" not in html:
            errors.append(f"/{slug}/: 장기요양 언급 없음")


def check_cycle110_blocks():
    """110차 신설 --- E-E-A-T 4차(근로장려금 3월 반기 신청 화면·서식 칸)와 계산기 문서 가이드,
    390px 숫자 토큰 쪼개짐 재배치를 본다.

    B-2749:
    - eitc-2027-application-half-year-vs-regular에 '3월 달력 앞에서 누르는 순서'·
      '서면 반기 신청서에는 어떤 칸이 있나'(별지 제64호의16서식)·'3월에 넘기거나 6월 정산에서 환수되는
      흔한 실수 다섯 가지' 절과 판단 표 행(6개 추가 → 데이터 행 20개 이상), updated 2026-12-23.
    - /tools/card/·/tools/take_home/에 '어느 서류에서 보고 넣나'(calc-doc-guide) 가이드·
      /tools/ 허브에 tools-doc-guide 절.
    - 390px 4열 표 재배치 표식(checklist: 자녀 수 축·44,000원·2,505,000원, childbirth: 개편·기본·
      4,992,000원·110만원 → 50만원).
    """
    # 1) eitc 글
    page = DIST / "eitc-2027-application-half-year-vs-regular" / "index.html"
    if not page.exists():
        errors.append("/eitc-2027-application-half-year-vs-regular/ 없음")
    else:
        html = page.read_text(encoding="utf-8")
        for marker in (
            "3월 달력 앞에서 누르는 순서",
            "서면 반기 신청서에는 어떤 칸이 있나 — 별지 제64호의16서식",
            "3월에 넘기거나 6월 정산에서 환수되는 흔한 실수 다섯 가지",
            "별지 제64호의16서식",
            "개별인증번호 8자리",
            "직접입력신청",
            "가족관계등록부상 배우자",
            "요구불예금",
        ):
            if marker not in html.replace("\u00a0", " "):
                errors.append(f"eitc-2027: '{marker}' 없음")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", html)
        if not m:
            errors.append("eitc-2027: 판단 표 절(data-judge) 없음")
        elif m.group(0).count("<tr") < 20:
            errors.append(f"eitc-2027: 판단 표 행이 20개 미만({m.group(0).count('<tr')})")
        src = ROOT / "posts" / "eitc-2027-application-half-year-vs-regular.md"
        if src.exists() and "updated: 2026-12-23" not in src.read_text(encoding="utf-8")[:600] \
                and "updated: 2026-12-24" not in src.read_text(encoding="utf-8")[:600]:
            errors.append("eitc-2027: updated 2026-12-23~24 아님")

    # 2) 계산기 문서 가이드
    for slug, markers in (
        ("card", ("calc-doc-guide", "어느 서류에서 보고 넣나", "원천징수영수증", "연말정산 간소화")),
        ("take_home", ("calc-doc-guide", "어느 서류에서 보고 넣나", "근로계약서", "공제신고서")),
    ):
        page = DIST / "tools" / slug / "index.html"
        if not page.exists():
            errors.append(f"/tools/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        for marker in markers:
            if marker not in html:
                errors.append(f"/tools/{slug}/: '{marker}' 없음")
    hub = DIST / "tools" / "index.html"
    if hub.exists():
        hh = hub.read_text(encoding="utf-8")
        for marker in ('class="tools-note tools-doc-guide"', 'id="tools-doc-guide-title"',
                       '어느 서류에서 어떤 숫자를 보고 넣나'):
            if marker not in hh:
                errors.append(f"/tools/ 허브: '{marker}' 없음")
        hm = re.search(r'<section class="tools-note tools-doc-guide"[\s\S]*?</section>', hh)
        if not hm:
            errors.append("/tools/ 허브: tools-doc-guide 절 없음")
        else:
            for link in ('/tools/card/', '/tools/take_home/', '/tools/pension/', '/tools/capital_gains/', '/tools/dsr_limit/', '/tools/parental_leave/'):
                if f'href="{link}"' not in hm.group(0):
                    errors.append(f"/tools/ 허브 doc-guide에 {link} 링크 없음")
    else:
        errors.append("/tools/index.html 없음")

    # 3) 390px 표 재배치 표식
    chk = DIST / "year-end-tax-2026-december-checklist" / "index.html"
    if chk.exists():
        h = chk.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("2026년 10월 28일부터 12월 18일까지", ">자녀 수<", "44,000원", "2,505,000원",
                       "110분의 100", "250만, 275만, 300만원", "300만원 납입"):
            if marker not in h:
                errors.append(f"checklist: 재배치 표식 '{marker}' 없음")
    cb = DIST / "childbirth-parental-allowance-2026-2027" / "index.html"
    if cb.exists():
        h = cb.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("개편·기본", "4,992,000원", "13,188,000원", "0세 (만원)", "110 → 50", "10만~12만원 (지역별)", "10만 5,000원, 11만~12만원"):
            if marker not in h:
                errors.append(f"childbirth: 재배치 표식 '{marker}' 없음")


def check_cycle111_blocks():
    """111차 신설 --- eitc 390px 표 토큰 쪼개짐 재배치 + 계산기 서류 가이드 4종 확대.

    B-2750/B-2751:
    - eitc-2027-application-half-year-vs-regular의 소득·재산 기준 표를 3열로 재배치하고('총소득 기준 (만원 미만)' 단위 머리글),
      판단 표의 재산 행을 '1.7억~2.4억'·'2.4억'으로 재배치(390px 숫자 토큰 쪼개짐 0).
    - /tools/capital_gains/·/tools/dsr_limit/·/tools/irp/·/tools/parental_leave/에
      '어느 서류에서 보고 넣나'(calc-doc-guide) 가이드, /tools/ 허브 doc-guide에 IRP 항목 추가(7종).
    - national-scholarship-2027-first-semester에 신청서 6단계·가구원 동의 화면 경로·서류 상태값·흔한 실수 5가지 절.
    """
    page = DIST / "eitc-2027-application-half-year-vs-regular" / "index.html"
    if page.exists():
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("총소득 기준 (만원 미만)", "최대 지급액 (만원)", ">2,200<", ">165<",
                       "단독 — 배우자, 18세 미만 부양자녀", "재산 1.7억 ~ 2.4억", "2.4억을 넘는다"):
            if marker not in h:
                errors.append(f"eitc-2027: 재배치 표식 '{marker}' 없음")
    for slug, markers in (
        ("capital_gains", ("calc-doc-guide", "어느 서류에서 보고 넣나", "매매계약서", "등기부등본")),
        ("dsr_limit", ("calc-doc-guide", "어느 서류에서 보고 넣나", "소득금액증명원", "내 신용정보")),
        ("irp", ("calc-doc-guide", "어느 서류에서 보고 넣나", "연금수령연차", "원천징수영수증")),
        ("parental_leave", ("calc-doc-guide", "어느 서류에서 보고 넣나", "급여명세서", "인사팀")),
    ):
        p = DIST / "tools" / slug / "index.html"
        if not p.exists():
            errors.append(f"/tools/{slug}/ 없음")
            continue
        t = p.read_text(encoding="utf-8")
        for marker in markers:
            if marker not in t:
                errors.append(f"/tools/{slug}/: '{marker}' 없음")
    hub = DIST / "tools" / "index.html"
    if hub.exists():
        hh = hub.read_text(encoding="utf-8")
        hm = re.search(r'<section class="tools-note tools-doc-guide"[\s\S]*?</section>', hh)
        if not hm:
            errors.append("/tools/ 허브: tools-doc-guide 절 없음")
        else:
            for link in ('/tools/irp/', '/tools/capital_gains/', '/tools/dsr_limit/', '/tools/parental_leave/'):
                if f'href="{link}"' not in hm.group(0):
                    errors.append(f"/tools/ 허브 doc-guide에 {link} 링크 없음")
    # 3) 국가장학금 E-E-A-T 보강(B-2751): 신청서 6단계·가구원 동의·서류 상태값·흔한 실수
    sch = DIST / "national-scholarship-2027-first-semester" / "index.html"
    if sch.exists():
        h = sch.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("신청서에서 누르는 순서 — 여섯 단계", "가구원 동의는 부모 두 분 각각",
                       "심사에서 걸리는 흔한 실수 다섯 가지", "01 신청동의 및 서약",
                       "행정정보 확인중", "필수서류완료(가구원동의 미완료)"):
            if marker not in h:
                errors.append(f"national-scholarship: '{marker}' 없음")
    else:
        errors.append("/national-scholarship-2027-first-semester/ 없음")


def check_cycle112_blocks():
    """112차 신설 --- B-2752: food-voucher-2027-application E-E-A-T 보강 + 계산기 서류 가이드 5종 확대.

    - food-voucher-2027-application: 신청 화면 다섯 단계·방문 일곱 단계, 별지 제1호서식 신청서 칸,
      가구원 확인·준비서류, 온라인·전화로 끝나지 않는 경우, 카드 수령·활성화·재발급, 흔한 실수 다섯 가지.
    - /tools/pension/·/tools/hometown/·/tools/gift_tax/·/tools/unemployment/·/tools/severance_tax/에
      '어느 서류에서 보고 넣나'(calc-doc-guide) 가이드, /tools/ 허브 doc-guide 목록에 4종 추가(11종).
    """
    fv = DIST / "food-voucher-2027-application" / "index.html"
    if fv.exists():
        h = fv.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("신청 화면에서 누르는 순서 — 온라인 다섯 단계, 방문 일곱 단계",
                       "약관동의 → 본인인증 → 바우처신청 → 정보입력 → 완료",
                       "신청서에는 어떤 칸이 있나 — 별지 제1호서식",
                       "농식품이용권 지급 신청서", "가구원 확인과 준비서류",
                       "온라인·전화로 끝나지 않는 경우 — 방문으로 가야 하는 다섯 가지",
                       "카드는 어떻게 오고, 언제부터 쓰나", "다음 날 자동으로 활성화",
                       "반려·지연을 부르는 흔한 실수 다섯 가지", "별지 제2호서식"):
            if marker not in h:
                errors.append(f"food-voucher: '{marker}' 없음")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", h)
        if not m:
            errors.append("food-voucher: 판단 표 절(data-judge) 없음")
        elif m.group(0).count("<tr") < 20:
            errors.append(f"food-voucher: 판단 표 행이 20개 미만({m.group(0).count('<tr')})")
        src = ROOT / "posts" / "food-voucher-2027-application.md"
        if src.exists() and "updated: 2026-12-23" not in src.read_text(encoding="utf-8")[:700] \
                and "updated: 2026-12-24" not in src.read_text(encoding="utf-8")[:700]:
            errors.append("food-voucher: updated 2026-12-23~24 아님")
    else:
        errors.append("/food-voucher-2027-application/ 없음")
    for slug, markers in (
        ("pension", ("calc-doc-guide", "어느 서류에서 보고 넣나", "연말정산 간소화", "DC형 부담금")),
        ("hometown", ("calc-doc-guide", "어느 서류에서 보고 넣나", "고향사랑e음", "기부금 영수증")),
        ("gift_tax", ("calc-doc-guide", "어느 서류에서 보고 넣나", "증여세 과세표준 신고서", "적정이자율 4.6%")),
        ("unemployment", ("calc-doc-guide", "어느 서류에서 보고 넣나", "이직확인서", "토탈서비스")),
        ("severance_tax", ("calc-doc-guide", "어느 서류에서 보고 넣나", "퇴직금 계산서", "원천징수영수증")),
    ):
        p = DIST / "tools" / slug / "index.html"
        if not p.exists():
            errors.append(f"/tools/{slug}/ 없음")
            continue
        t = p.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in t:
                errors.append(f"/tools/{slug}/: '{marker}' 없음")
    hub = DIST / "tools" / "index.html"
    if hub.exists():
        hh = hub.read_text(encoding="utf-8")
        hm = re.search(r'<section class="tools-note tools-doc-guide"[\s\S]*?</section>', hh)
        if not hm:
            errors.append("/tools/ 허브: tools-doc-guide 절 없음")
        else:
            for link in ('/tools/pension/', '/tools/hometown/', '/tools/gift_tax/',
                         '/tools/unemployment/', '/tools/severance_tax/'):
                if f'href="{link}"' not in hm.group(0):
                    errors.append(f"/tools/ 허브 doc-guide에 {link} 링크 없음")
    else:
        errors.append("/tools/index.html 없음")


def check_cycle113_blocks():
    """113차 신설 --- B-2753: car-tax-prepayment-january-2027 E-E-A-T 보강 + 계산기 서류 가이드 6종 완결(17/17).

    - car-tax-prepayment-january-2027: 위택스 실제 화면 일곱 단계(로그인·신청·연세액 납부·선택납부),
      서울 이택스·STAX 경로, 신청·납부 가능 시간(00:30~23:30·ARS 1422-11 07:00~23:30),
      전년도 연납자 납부서(시행령 제125조 제2항), 별지 제72호서식 일할계산·승계 동의,
      환급 신청 경로, 자주 틀리는 실수 다섯 가지, 판단 표 24행 이상, updated 2026-12-23, FAQ 8개.
    - /tools/cartax/·jeonse_vs_rent/·buy_vs_rent/·refinance/·jeonse_loan/·health_insurance/에
      '어느 서류에서 보고 넣나'(calc-doc-guide) 가이드, /tools/ 허브 doc-guide에 17개 계산기 링크 전부(17/17).
    """
    page = DIST / "car-tax-prepayment-january-2027" / "index.html"
    if not page.exists():
        errors.append("/car-tax-prepayment-january-2027/ 없음")
    else:
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "위택스에서 실제로 누르는 순서 — 로그인부터 선택납부까지",
            "신청 → 연세액 납부 → 자동차세 → 연세액납부 신청",
            "서울 등록 차량은 이택스·STAX — 경로가 다릅니다",
            "신고납부 → 자동차세 연납",
            "세금납부 → 자동차세 연납 신고납부",
            "언제 열리고 몇 시까지 되나 — 신청과 납부 가능 시간",
            "00:30~23:30",
            "1422-11",
            "작년에 연납했다면 — 납부서가 먼저 오는 경우와 다시 신청해야 하는 경우",
            "연세액 납부서를 송달할 수 있다",
            "114만 건",
            "일할계산 신청서·연세액 납부승계 동의서 — 별지 제72호서식",
            "기납부세액 환급신청",
            "환급은 어디서 신청하나 — 위택스·이택스·환급계좌",
            "1월 연납에서 자주 틀리는 실수 다섯 가지",
            "선택납부",
        ):
            if marker not in h:
                errors.append(f"car-tax-2027: '{marker}' 없음")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", h)
        if not m:
            errors.append("car-tax-2027: 판단 표 절(data-judge) 없음")
        elif m.group(0).count("<tr") < 24:
            errors.append(f"car-tax-2027: 판단 표 행이 24개 미만({m.group(0).count('<tr')})")
        src = ROOT / "posts" / "car-tax-prepayment-january-2027.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-23" not in st[:700] and "updated: 2026-12-24" not in st[:700]:
                errors.append("car-tax-2027: updated 2026-12-23 아님")
            if "확인일: 2026년 12월 23일" not in st:
                errors.append("car-tax-2027: 확인일 2026년 12월 23일 아님")
            if st.count("\n  - q:") < 8:
                errors.append(f"car-tax-2027: FAQ가 8개 미만({st.count(chr(10) + '  - q:')})")

    for slug, markers in (
        ("cartax", ("calc-doc-guide", "어느 서류에서 보고 넣나", "자동차세 납세고지서", "자동차등록증")),
        ("jeonse_vs_rent", ("calc-doc-guide", "어느 서류에서 보고 넣나", "임대차계약서", "보증보험증권")),
        ("buy_vs_rent", ("calc-doc-guide", "어느 서류에서 보고 넣나", "매매계약서", "재산세 과세통지서")),
        ("refinance", ("calc-doc-guide", "어느 서류에서 보고 넣나", "대출 약정서", "중도상환수수료")),
        ("jeonse_loan", ("calc-doc-guide", "어느 서류에서 보고 넣나", "임대차계약서", "소득금액증명원")),
        ("health_insurance", ("calc-doc-guide", "어느 서류에서 보고 넣나", "소득금액증명원", "자격득실확인서")),
    ):
        p = DIST / "tools" / slug / "index.html"
        if not p.exists():
            errors.append(f"/tools/{slug}/ 없음")
            continue
        t = p.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in t:
                errors.append(f"/tools/{slug}/: '{marker}' 없음")
    hub = DIST / "tools" / "index.html"
    if hub.exists():
        hh = hub.read_text(encoding="utf-8")
        hm = re.search(r'<section class="tools-note tools-doc-guide"[\s\S]*?</section>', hh)
        if not hm:
            errors.append("/tools/ 허브: tools-doc-guide 절 없음")
        else:
            for slug in ('card', 'pension', 'hometown', 'cartax', 'gift_tax', 'capital_gains',
                         'jeonse_vs_rent', 'buy_vs_rent', 'refinance', 'jeonse_loan', 'dsr_limit',
                         'take_home', 'unemployment', 'health_insurance', 'severance_tax', 'irp',
                         'parental_leave'):
                if f'href="/tools/{slug}/"' not in hm.group(0):
                    errors.append(f"/tools/ 허브 doc-guide에 /tools/{slug}/ 링크 없음(17/17 미완결)")
    else:
        errors.append("/tools/index.html 없음")


def check_cycle114_blocks():
    """114차 신설 --- B-2754: livelihood-benefit-2027-criteria E-E-A-T 심화 + 부양의무자 기준 정정.

    - livelihood-benefit-2027-criteria: 소득평가액·재산의 소득환산액(기본재산액·소득환산율·생활준비금·부채·공제 순서),
      전세 6,000만·예금 800만 1인 가구 계산 사고(229,400원 → 646,140원), 계산 함정 다섯 가지,
      2021년 10월 폐지된 생계급여 부양의무자 기준(연 소득 1.3억·일반재산 12억 초과 예외),
      복지로 온라인 신청 다섯 단계, 주민센터 방문 일곱 단계, 사회보장급여 신청(변경)서 4쪽 칸 표,
      흔한 탈락·지연 실수 다섯 가지, 판단 표 24행 이상, updated 2026-12-23, FAQ 8개.
    - /about/: 공개 정정 기록 20건·공식 출처 링크 540개, 부양의무자 기준 정정 행.
    """
    page = DIST / "livelihood-benefit-2027-criteria" / "index.html"
    if not page.exists():
        errors.append("/livelihood-benefit-2027-criteria/ 없음")
    else:
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "소득평가액 — 실제소득에서 지출비용과 근로소득공제를 뺍니다",
            "재산의 소득환산액 — 기본재산액·소득환산율·부채",
            "주거용재산(사는 집, 전·월세 보증금)",
            "일반재산(그 밖의 부동산·임차보증금)",
            "금융재산 (예금, 적금, 보험 등)",
            "1억 7,200만원",
            "9,900만원",
            "5,300만원",
            "적용률 0.95",
            "41,600원",
            "187,800원",
            "229,400원",
            "646,140원",
            "생활준비금 가구당 500만원",
            "소득인정액 계산에서 걸려 넘어지는 다섯 가지",
            "부양의무자 기준 — 2021년 10월 폐지, 고소득·고재산만 봅니다",
            "연 소득이 1억 3,000만원(월 1,084만원)을 넘거나 일반재산이 12억원을 넘으면",
            "복지로에서 실제로 누르는 순서 — 온라인 신청 다섯 단계",
            "간편인증",
            "주민센터에서 실제로 받는 순서 — 방문 신청 일곱 단계",
            "사회보장급여 신청(변경)서 — 4쪽에서 무엇을 적나",
            "별지 제1호서식",
            "별지 제1호의2서식",
            "별지 제1호의3서식",
            "2027년 1월 21일부터 개정 서식",
            "흔한 탈락·지연 실수 다섯 가지",
            "사회보장급여법 제5조 제1항 단서",
            "2027년 하반기부터 중증장애인이 포함된 가구",
        ):
            if marker not in h:
                errors.append(f"livelihood-2027: '{marker}' 없음")
        for banned in ("부양능력 판정을 받게 됩니다", "부양의무자도 봅니다"):
            if banned in h:
                errors.append(f"livelihood-2027: 옛 문구 '{banned}' 남아 있다")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", h)
        if not m:
            errors.append("livelihood-2027: 판단 표 절(data-judge) 없음")
        elif m.group(0).count("<tr") < 24:
            errors.append(f"livelihood-2027: 판단 표 행이 24개 미만({m.group(0).count('<tr')})")
        src = ROOT / "posts" / "livelihood-benefit-2027-criteria.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-23" not in st[:700] and "updated: 2026-12-24" not in st[:700]:
                errors.append("livelihood-2027: updated 2026-12-23~24 아님")
            if "확인일: 2026년 12월 23일" not in st:
                errors.append("livelihood-2027: 확인일 2026년 12월 23일 아님")
            if st.count("\n  - q:") < 8:
                errors.append(f"livelihood-2027: FAQ가 8개 미만({st.count(chr(10) + '  - q:')})")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if "부양의무자 기준은 2021년 10월 1일부터 폐지돼" not in ahtml:
            errors.append("/about/: 부양의무자 기준 정정 기록 없음")
        if "20건" not in ahtml and "22건" not in ahtml and "25건" not in ahtml and "26건" not in ahtml and "27건" not in ahtml and "28건" not in ahtml and "29건" not in ahtml and "32건" not in ahtml:
            errors.append("/about/: 공개 정정 기록 20건·22건 아님")
        if "542개" not in ahtml and "544개" not in ahtml and "550개" not in ahtml and "552개" not in ahtml and "557개" not in ahtml and "568개" not in ahtml and "576개" not in ahtml and "578개" not in ahtml and "584개" not in ahtml and "598개" not in ahtml and "605개" not in ahtml and "611개" not in ahtml and "622개" not in ahtml and "638개" not in ahtml and "805개" not in ahtml:
            errors.append("/about/: 공식 출처 링크 557개 아님")


def check_cycle115_blocks():
    """115차 신설 --- B-2755: basic-pension-2027-january-amount E-E-A-T 심화(신청 순서·대리 신청·받는 계좌·
    부부·국민연금 연계 감액 함정 5·흔한 실수 5·1차 근거 조문) + 390px 표 숫자 토큰 정리(3편).

    - basic-pension-2027-january-amount: 복지로 온라인 여섯 단계, 주민센터·공단 지사 방문 순서,
      찾아뵙는 서비스·공무원 대리 신청, 위임장 별지 제1호서식, 대리수령 별지 제2호서식·네 가지 사유,
      매월 25일·16일 기준 주소 변경, 감액 계산(52만 4,550원·87만 4,250원·32만 4,550원·26만 2,275원·
      25만 9,640원·3만 4,970원·6만 9,940원), 흔한 실수 다섯 가지, 1차 근거 조문, 12월 23일 자동 산회·29일 본회의,
      판단 표 20행 이상, updated 2026-12-24, FAQ 8개, 확인일 2026년 12월 24일.
    - 390px 토큰 정리: earned-child·tax-payment-card-fee·isa-tax-free 표 재배치 문구.
    - /about/: 공식 출처 링크 542개.
    """
    page = DIST / "basic-pension-2027-january-amount" / "index.html"
    if not page.exists():
        errors.append("/basic-pension-2027-january-amount/ 없음")
    else:
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "부부 감액·국민연금 연계 감액 — 숫자가 어긋나는 다섯 가지 함정",
            "52만 4,550원",
            "87만 4,250원",
            "32만 4,550원",
            "17만 4,850원",
            "26만 2,275원",
            "25만 9,640원",
            "3만 4,970원",
            "6만 9,940원",
            "복지로에서 실제로 누르는 순서 — 온라인 신청 여섯 단계",
            "주민센터·국민연금공단 지사에서 받는 순서",
            "거동이 불편하면 — 찾아뵙는 서비스와 공무원 대리 신청",
            "대리 신청 — 누가 할 수 있고, 위임장에 무엇을 적나",
            "기초연금관련 위임장",
            "별지 제1호서식",
            "별지 제2호서식",
            "받는 계좌와 지급일 — 매월 25일, 원칙은 본인 명의",
            "16일 이후",
            "흔한 탈락·지연 실수 다섯 가지",
            "1차 근거 조문 — 어느 조항을 보고 적었나",
            "12월 23일 본회의는 여야 합의 없이 자정에 자동 산회",
            "12월 29일",
            "시행규칙 제6조",
            "시행규칙 제9조",
            "시행령 제11조",
            "2027년 고시는 1월 1일 현재까지",
        ):
            if marker not in h:
                errors.append(f"basic-pension-2027: '{marker}' 없음")
        for banned in ("본회의 의결만 남았습니다", "온라인 신청은 2026년 10월 30일부터 절차가 가벼워졌습니다"):
            if banned in h:
                errors.append(f"basic-pension-2027: 옛 문구 '{banned}' 남아 있다")
        m = re.search(r"<h2[^>]*data-judge[^>]*>([^<]*)</h2>([\s\S]*?)(?=<h2|</article>)", h)
        if not m:
            errors.append("basic-pension-2027: 판단 표 절(data-judge) 없음")
        elif m.group(0).count("<tr") < 21:
            errors.append(f"basic-pension-2027: 판단 표 행이 20개 미만({m.group(0).count('<tr')})")
        src = ROOT / "posts" / "basic-pension-2027-january-amount.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if ("updated: 2026-12-24" not in st[:700] and "updated: 2026-12-25" not in st[:700]
                    and "updated: 2026-12-29" not in st[:700] and "updated: 2026-12-31" not in st[:700]
                    and "updated: 2027-01-01" not in st[:700]):
                errors.append("basic-pension-2027: updated 2026-12-24·12-25·12-29·12-31 아님")
            if "확인일: 2026년 12월 24일" not in st:
                errors.append("basic-pension-2027: 확인일 2026년 12월 24일 아님")
            if st.count("\n  - q:") < 8:
                errors.append(f"basic-pension-2027: FAQ가 8개 미만({st.count(chr(10) + '  - q:')})")
    ec = DIST / "earned-child-tax-credit-2026" / "index.html"
    if ec.exists():
        eh = ec.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("총소득 기준, 최대 지급액 (만원)", "총급여액 등 (구간)", "배우자도 자녀도 없다", "재산이 1.7억원 넘는다"):
            if marker not in eh:
                errors.append(f"earned-child 390px: '{marker}' 없음")
    tp = DIST / "tax-payment-card-fee-2026" / "index.html"
    if tp.exists():
        th = tp.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("체크·영세 신용 0.4%", "표의 영세 0.4%는 영세 사업자의 신용카드 요율입니다"):
            if marker not in th:
                errors.append(f"tax-payment 390px: '{marker}' 없음")
    isa = DIST / "isa-tax-free-2026-2027" / "index.html"
    if isa.exists():
        ih = isa.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("순이익 200만원, 서민형 400만원", "서민형·농어민형", "총급여 5,500만원 넘으면", "300만원 × 16.5%"):
            if marker not in ih:
                errors.append(f"isa 390px: '{marker}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if "542개" not in ahtml and "544개" not in ahtml and "550개" not in ahtml and "552개" not in ahtml and "557개" not in ahtml and "568개" not in ahtml and "576개" not in ahtml and "578개" not in ahtml and "584개" not in ahtml and "598개" not in ahtml and "605개" not in ahtml and "611개" not in ahtml and "622개" not in ahtml and "638개" not in ahtml and "805개" not in ahtml:
            errors.append("/about/: 공식 출처 링크 557개 아님")


def check_cycle119_blocks():
    """119차 신설 --- B-2759: 390px 표 잔여 상위 6편을 모두 0·0·0으로 정리.

    - credit-score-dsr-loan-rate-2026: 옛 등급 기준 표 3→2열(NICE · KCB), 금리 표 3열(0.14%p 높음),
      스트레스 금리 표 4→3열(주담대 한도 (줄어든 금액)), 시행일 '2027년 6월 30일까지', 판단 표 토큰 정리.
    - yellow-umbrella-vs-irp-tax-2026: 비교 표 머리글 '연금저축, IRP', 절세액 '원 ~ 원', 납입 조합 표 4→2열,
      소득금액 표 머리글·본문 보충, 판단 표 토큰 정리.
    - didimdol-vs-newborn-special-loan-2026: 상품 비교 표 4→3열(디딤돌 (일반, 신혼부부전용) | 신생아 특례),
      판단 표 머리글 '판단 기준'·토큰 정리.
    - capital-gains-deduction-2028: 시점별 4열 표 3개를 2열로 병합(연도 라벨을 값에 병기), 판단 표 괄호 앞 공백.
    - education-medical-tax-credit-2026: 표 머리글 '최대 공제액 (15%)', '초중고 학생', 토큰 정리.
    - retirement-pension-withdrawal-tax-2027: 퇴직연금 3종 표·받는 방식 표를 2열로 병합, 판단 표 토큰 정리.
    - 6편 모두 updated 2026-12-24.
    """
    blocks = {
        "credit-score-dsr-loan-rate-2026": (
            "NICE · KCB (2026. 4. 1.~)",
            "NICE 889점 이하, KCB 875점 이하",
            "0.14%p 높음",
            "주담대 한도 (줄어든 금액)",
            "2027년 6월 30일까지",
            "이자 차이 415만원 (1억 2,000만원 기준)",
        ),
        "yellow-umbrella-vs-irp-tax-2026": (
            "연금저축, IRP",
            "39만 6,000원 ~ 99만원",
            "세액공제 대상 → 환급액 (16.5% / 13.2%)",
            "구간 한도까지만 (최대 600만원)",
            "노란우산, 주택자금, 청약, 카드 합산",
        ),
        "didimdol-vs-newborn-special-loan-2026": (
            "디딤돌 (일반, 신혼부부전용)",
            "판단 기준",
            "3.40% 적용 시",
            "접수분, 상환분까지",
            "LTV 80%는 수도권, 규제지역 밖만",
        ),
        "capital-gains-deduction-2028": (
            "2027년까지 → 2028년 양도분 → 2029년 이후",
            "2027년 2,209만 3,500원, 2028년 3,441만 3,500원, 2029년 4,724만 5,000원",
            "2027년 2억 4,020만 7,000원, 2028년 4억 4,102만 8,500원, 2029년 9억 3,602만 8,500원",
            "공제율 48% (9,600만원)",
        ),
        "education-medical-tax-credit-2026": (
            "최대 공제액 (15%)",
            "취학 전 아동, 초중고 학생",
            "대학생 (배우자, 자녀, 형제자매)",
            "급식을 하는 학교, 유치원, 어린이집 (취학 전 아동은 학원, 체육시설 급식비 포함)",
            "미숙아, 선천성이상아",
        ),
        "retirement-pension-withdrawal-tax-2027": (
            "DB형 (확정급여형) · DC형 (확정기여형) · IRP (개인형퇴직연금)",
            "퇴직소득세 → 지방소득세 포함 (일시금보다)",
            "1억 2,000만원 (계좌 잔액까지)",
            "연금 첫해 (2027년 1월 1일 평가액 기준)",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 390px 119차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        # 161차 E-E-A-T 조문 원문 절 2편(hometown-donation·housing-subscription)로 updated 12-31 — 함께 허용
        if src.exists() and "updated: 2026-12-24" not in src.read_text(encoding="utf-8")[:700] and "updated: 2026-12-26" not in src.read_text(encoding="utf-8")[:700] and "updated: 2026-12-28" not in src.read_text(encoding="utf-8")[:700] and "updated: 2026-12-30" not in src.read_text(encoding="utf-8")[:700] and "updated: 2026-12-31" not in src.read_text(encoding="utf-8")[:700] and "updated: 2027-01-01" not in src.read_text(encoding="utf-8")[:700]:
            errors.append(f"{slug}: updated 2026-12-24 아님")


def check_cycle120_blocks():
    """120차 신설 --- B-2760: 390px 표 잔여 상위 6편을 모두 0·0·0으로 정리.

    - year-end-tax-deduction-limits-2026: 소득공제·세액공제 표 3→2열(한도와 공제 방식·공제율),
      '·' 나열을 comma·공백으로, 판단 표 괄호 앞 공백.
    - youth-support-2026-2027-comparison: 제도 표·상황별 표(제도 — 이유)·판단 표(이렇게 갑니다 — 숫자로 보는 근거)를 2열로 병합,
      '(확정 예산)' 앞 공백·% 뒤 괄호 앞 공백·'·' comma.
    - health-insurance-premium-cut-2026: 보험료 정산 표 3→2열(월 보험료 — 근로자 몫 (12개월)),
      '보수월액 (연 보수총액 ÷ 근무월수)', 판단 표 괄호·연산자 공백.
    - insurance-renewal-checklist-2026: 보험다모아 메뉴 표 2열(메뉴 — 용도), 실손 세대 표 4→3열(세대와 가입 시기),
      '~' 좌우 공백·· comma.
    - mid-year-resignation-tax-refund-2026: 세금 확정 시점 표 4→3열(상황 — 세금이 확정되는 곳), 계산 표·판단 표 토큰 정리.
    - eitc-2027-application-half-year-vs-regular: 가구 유형 표 4→3열(가구 유형 — 총소득 기준), 판단 표 토큰 정리.
    - 6편 모두 updated 2026-12-24.
    """
    blocks = {
        "year-end-tax-deduction-limits-2026": (
            "한도와 공제 방식",
            "한도와 공제율",
            "경로 100만원, 장애인 200만원, 부녀자 50만원, 한부모 100만원",
            "600만원 ~ 2,000만원 (조건별)",
            "카드 기본한도 (총급여 7,000만원 이하)",
            "정치자금, 고향사랑, 우리사주 기부금",
        ),
        "youth-support-2026-2027-comparison": (
            "2026년 상태 · 다음 신청",
            "제도 — 이유",
            "이렇게 갑니다 — 숫자로 보는 근거",
            "2027년 3차 (확정 예산)",
            "2027년 (확정 예산)",
            "기준중위소득 60% (1인 월 154만원)",
        ),
        "health-insurance-premium-cut-2026": (
            "월 보험료 — 근로자 몫 (12개월)",
            "이미 낸 것 (300만원 × 7.19%)",
            "보수월액 (연 보수총액 ÷ 근무월수)",
            "급여대장, 원천징수영수증, 회사 인사팀",
            "장기요양 13.14% → 13.90% (시행령 공포 12.29)",
        ),
        "insurance-renewal-checklist-2026": (
            "메뉴 — 용도",
            "개인용자동차보험(조회) — 내 차의 실제 갱신 보험료",
            "세대와 가입 시기",
            "2009년 10월 ~ 2017년 3월",
            "100만 ~ 150만원 100%, 150만 ~ 300만원 200% 할증",
        ),
        "mid-year-resignation-tax-refund-2026": (
            "상황 — 세금이 확정되는 곳",
            "근로소득금액 (총급여 − 근로소득공제 1,215만원)",
            "264만원 (기본공제 150 + 국민연금 114)",
            "79만원 (근로소득 세액공제 66 + 표준 13)",
            "ARS 1544-9944 신고",
        ),
        "eitc-2027-application-half-year-vs-regular": (
            "가구 유형 — 총소득 기준",
            "홑벌이 — 3,200만원 → 3,700만원",
            "재산 1.7억 ~ 2.4억",
            "자녀장려금 (부부합산 7,000만원 미만)",
            "하반기분까지 신청한 것으로 본다. 조세특례제한법 제100조의6",
            "법정 9월 말까지 (최근엔 8월 하순 조기 지급)",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 390px 120차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        head = src.read_text(encoding="utf-8")[:700] if src.exists() else ""
        if slug in ("insurance-renewal-checklist-2026", "health-insurance-premium-cut-2026", "mid-year-resignation-tax-refund-2026"):
            # 131차(보험다모아·5세대 전환)·133차(건강보험25시 소득 조정 신청)·136차(중도퇴사 홈택스 신고 순서) E-E-A-T 심화로 updated 12-26 — 12-24 또는 12-26 허용
            # 148차 자동차손해배상 보장법 제6조·제8조 원문 절(insurance-renewal)로 updated 12-28 — 함께 허용
            if "updated: 2026-12-24" not in head and "updated: 2026-12-26" not in head and "updated: 2026-12-28" not in head and "updated: 2026-12-29" not in head:
                errors.append(f"{slug}: updated 2026-12-24·12-26 아님")
        elif slug == "year-end-tax-deduction-limits-2026":
            # 138차 E-E-A-T 심화(2027년 1월 1일 시행 한도: 월세 1,400만원·기본공제 300만원·자녀 10세)로 updated 12-27 — 12-24 또는 12-27 허용
            if "updated: 2026-12-24" not in head and "updated: 2026-12-27" not in head:
                errors.append(f"{slug}: updated 2026-12-24·12-27 아님")
        elif slug == "monthly-rent-tax-credit-vs-cash-receipt":
            # 141차 E-E-A-T 심화(조세특례제한법 제95조의2·시행령 제95조 원문)로 updated 12-27 — 12-24 또는 12-27 허용
            if "updated: 2026-12-24" not in head and "updated: 2026-12-27" not in head:
                errors.append(f"{slug}: updated 2026-12-24·12-27 아님")
        elif slug == "year-end-tax-2026-december-checklist":
            # 142차 카드 소득공제 추가한도 문장 정정(300·200만원)으로 updated 12-27 — 12-24 또는 12-27 허용
            if "updated: 2026-12-24" not in head and "updated: 2026-12-27" not in head:
                errors.append(f"{slug}: updated 2026-12-24·12-27 아님")
        elif slug in ("hometown-donation-2026-2027-tax-credit", "tax-changes-2027-household"):
            # 143차 고향사랑 2027년 권역별 공제율을 조세특례제한법 제58조 원문대로 고치고 계산기 반영 문장 갱신 — 12-24 또는 12-28 허용
            # 149차 tax-changes 시행령 문장 E-E-A-T(조문 원문 절)로 updated 12-29 — 함께 허용
            # 161차 hometown E-E-A-T 조문 원문 절(고향사랑 기부금에 관한 법률·조세특례제한법 제58조)로 updated 12-31 — 함께 허용
            if "updated: 2026-12-24" not in head and "updated: 2026-12-28" not in head and "updated: 2026-12-29" not in head and "updated: 2026-12-31" not in head:
                errors.append(f"{slug}: updated 2026-12-24·12-28 아님")
        elif slug == "youth-support-2026-2027-comparison":
            # 155차 E-E-A-T 심화(조세특례제한법 제91조의25·제91조의22, 구직자취업촉진법 원문 절)로 updated 12-30 — 12-24 또는 12-30 허용
            if "updated: 2026-12-24" not in head and "updated: 2026-12-30" not in head and "updated: 2026-12-31" not in head:
                errors.append(f"{slug}: updated 2026-12-24·12-30 아님")
        elif head and "updated: 2026-12-24" not in head and "updated: 2026-12-31" not in head and "updated: 2027-01-01" not in head:
            errors.append(f"{slug}: updated 2026-12-24 아님")


def check_cycle121_blocks():
    """121차 신설 --- B-2761: 390px 표 잔여 상위 6편을 모두 0·0·0으로 정리.

    - monthly-rent-tax-credit-vs-cash-receipt: 소득공제·세액공제 비교표 라벨 축약, '~' 좌우 공백,
      청년 공제율 괄호 앞 공백, 주택 유형 코드 '·'→comma, 판단 표 토큰 정리.
    - hometown-donation-2026-2027-tax-credit: 기부액별 표 4→2열(세액공제 + 답례품 = 돌려받는 합계),
      '2027년 이후 (4권역, 12월 22일 공포)', '16.5%만'→'16.5% 적용', '2,000만원 기부 (한도)'.
    - tax-changes-2027-household: 시점 표·제도 표 '·'→comma 및 괄호 앞 공백, 판단 표 토큰 정리.
    - car-tax-prepayment-january-2027: 연세액 머리글 괄호·연산자 공백, 서류 칸 '·'→comma, 판단 표 '52만원·1월'→comma.
    - national-pension-first-premium-2027: 계산 예시 표 4→2열(하한액과 받는 금액 (10%)), 출산 크레딧·복무기간 괄호 공백.
    - national-scholarship-2027-first-semester: 구간 표 4→2열(2027년 구간 (기존 구간, 기준 중위소득 비율)),
      금액 표 4→2열(Ⅰ유형, 다자녀, 셋째 이상 한 칸), 판단 표 '·'→comma 및 괄호·'~' 공백.
    - 6편 모두 updated 2026-12-24.
    """
    blocks = {
        "monthly-rent-tax-credit-vs-cash-receipt": (
            "5,500만원 초과 ~ 8,000만원 15%",
            "세액공제 (17% / 15%)",
            "현금영수증 (30% × 16.5%)",
            "청년 공제율 (정부안 15~34세)",
            "단독주택 1, 다가구 2, 다세대 3, 연립 4, 아파트 5",
            "최대 170만원 (17%), 150만원 (15%)",
            "현금영수증 공제로 이미 올렸다",
            "지금 1,000만원 규정으로 계산",
        ),
        "hometown-donation-2026-2027-tax-credit": (
            "세액공제 + 답례품 = 돌려받는 합계",
            "14만 4,000원 + 6만원 = 20만 4,000원",
            "2027년 이후 (4권역, 12월 22일 공포)",
            "2026년 귀속 (2027년 1 ~ 2월)",
            "20만원을 넘는 10만원에 16.5% 적용",
            "2,000만원 기부 (한도)",
        ),
        "tax-changes-2027-household": (
            "월세 세액공제 한도, 청년 17%",
            "청년 IRP 15% (지방세 포함 16.5%)",
            "고향사랑 기부금",
            "소득세 3% → 2% (지방소득세 포함 3.3% → 2.2%)",
            "소득요건 100만 → 300만원 (총급여 500만 → 750만원)",
            "한도 1,400만원, 17% 적용",
            "2026년에 아이를 출산하거나 입양했다",
            "첫째 30만원, 둘째 50만원, 셋째 이상 70만원",
            "10만원 초과 20만원까지 3·4권역 55%, 20만원 초과분 4권역 27.5% (지방소득세 포함)",
        ),
        "car-tax-prepayment-january-2027": (
            "서울은 이택스와 STAX",
            "연세액 (자동차세 + 지방교육세)",
            "연세액 (자동차세 + 교육세)",
            "배기량 (적재정량, 승차인원, 총중량)",
            "연세액 52만원, 1월 연납",
            "자동차세 + 지방교육세",
            "예금 3%에 두고 6월, 12월에 나눠 냄",
            "1월 31일(일) 다음 날, 2월 1일(월) 납부",
        ),
        "national-pension-first-premium-2027": (
            "하한액과 받는 금액 (10%)",
            "410,000원 × 10% → 4만 1,000원",
            "420,000원 × 10% → 4만 2,000원",
            "출산 크레딧 (둘째)",
            "복무기간 전체 (18개월) 인정",
        ),
        "national-scholarship-2027-first-semester": (
            "2027년 구간 (기존 구간, 기준 중위소득 비율)",
            "2026년 기준 경곗값 (월 소득인정액)",
            "Ⅰ유형 600만원, 다자녀 610만원, 셋째 이상 등록금 전액",
            "Ⅰ유형 100만원, 다자녀 135만원, 셋째 이상 200만원",
            "다자녀 첫째, 둘째는 135만원",
            "신입, 편입, 재입학생",
            "자립준비청년, 가정밖청소년",
            "서류 제출 대상이 아닐 때 (필수서류완료)",
            "신청하고 1 ~ 3일 (휴일 제외) 뒤",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 390px 121차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists() and "updated: 2026-12-24" not in src.read_text(encoding="utf-8")[:700]:
            # 141차 E-E-A-T 심화(조세특례제한법 제95조의2·시행령 제95조 원문)로 monthly-rent만 updated 12-27 허용
            # 143차 고향사랑 2027년 권역별 공제율 정정으로 hometown-donation·tax-changes updated 12-28 허용
            # 149차 tax-changes 시행령 문장 E-E-A-T·jeonse-guarantee 주택도시기금법 원문 절로 updated 12-29 허용
            if not (slug == "monthly-rent-tax-credit-vs-cash-receipt"
                    and "updated: 2026-12-27" in src.read_text(encoding="utf-8")[:700]) \
                    and not (slug in ("hometown-donation-2026-2027-tax-credit", "tax-changes-2027-household")
                             and "updated: 2026-12-28" in src.read_text(encoding="utf-8")[:700]) \
                    and not (slug == "hometown-donation-2026-2027-tax-credit"
                             and "updated: 2026-12-31" in src.read_text(encoding="utf-8")[:700]) \
                    and not (slug in ("tax-changes-2027-household", "jeonse-guarantee-hug-hf-sgi-2026")
                             and "updated: 2026-12-29" in src.read_text(encoding="utf-8")[:700]) \
                    and not (slug == "national-scholarship-2027-first-semester"
                             and "updated: 2026-12-31" in src.read_text(encoding="utf-8")[:700]):
                errors.append(f"{slug}: updated 2026-12-24 아님")


def check_cycle122_blocks():
    """122차 신설 --- B-2762: 390px 표 잔여 상위 6편을 모두 0·0·0으로 정리.

    - mortgage-refinance-prepayment-fee-2027: 수수료율 표 4→3열(고정금리형, 변동금리형 한 칸),
      '법정, 통상 금액', 판단 표 토큰 정리(괄호·'~'·'·'→comma).
    - jeonse-loan-vs-rent-credit-2026: 공제 비교 표 4→3열(주담대 열은 본문 문단으로), '~'·괄호 공백, 판단 표 comma.
    - jeonse-guarantee-hug-hf-sgi-2026: 기관 비교 표 4→2열(HUG·HF·SGI 한 칸), 시행 표 날짜·'·' 정리,
      판단 표 '만원까지'→'이하', '60% 초과면'.
    - donation-tax-credit-2026: 낸 사람 표·공제율 표·판단 표 '·'→comma, '초과 ~' 좌우 공백, '100/110 (9만 909원)'.
    - unemployment-benefit-2027-limits-guide: 2027년 숫자 표 4→3열(근거는 표 아래 문단), 괄호 앞 공백,
      조기재취업 기준·총액과 일수 문구 정리.
    - 2027-changes-summary: 판단 표 연산자·'·'→comma, 괄호 앞 공백.
    - 6편 모두 updated 2026-12-24.
    """
    blocks = {
        "mortgage-refinance-prepayment-fee-2027": (
            "고정금리형, 변동금리형",
            "고정 0.75%, 변동 0.55%",
            "변동형 0.22%p 인상",
            "법정, 통상 금액",
            "3억원, 0.5%p, 부대비용 120만원",
            "0.3%p도 2년 이상, 낮은 부대비용일 때만",
            "KB국민 150만원, 신한 138만원, 하나 156만원, 우리 190만원, NH농협 186만원",
            "카카오뱅크 0% (2027년 6월 30일까지)",
            "부대비용 (3억원)",
            "인지세 15만원 (절반 7만 5,000원), 근저당 설정 72만원",
            "0원 ~ 100만원 넘게 갈림",
            "5대 은행 신규 주담대 평균 (2026년 11월)",
        ),
        "jeonse-loan-vs-rent-credit-2026": (
            "연 400만원 (청약과 합산)",
            "연 1,000만원 (2027년 1,400만원)",
            "주택담보대출 이자도 소득공제입니다",
            "전세 (2억, 대출 40%)",
            "목돈 기회비용 (세후)",
            "전세 2억, 대출 40%, 금리 4.6%",
            "1,516만 2,240원 (보증금 2,000만원)",
            "170만원 (17%), 150만원 (15%)",
            "238만원 (17%), 68만원 늘어난다",
            "계좌이체 내역, 임대차계약서, 전입신고가 필요하다",
        ),
        "jeonse-guarantee-hug-hf-sgi-2026": (
            "HUG 임차인 누구나, HF 전세자금보증 이용자나 동시 신청자, SGI 임차인 (심사)",
            "HUG·HF 수도권 7억원, 그 외 5억원, SGI 아파트 제한 없음, 그 외 10억원",
            "HUG·HF 주택가격×90% − 선순위채권, SGI 주택가격 − 선순위채권",
            "HUG 0.097~0.211%, HF 0.04~0.18%, SGI 아파트 0.229%, 기타 0.260%",
            "세 기관 모두 계약기간 1/2 경과 전",
            "2026년 9월 21일~",
            "아파트, 주거용 오피스텔, 연립, 다세대는 이사 전에",
            "서울 아파트 시세 4억원, 보증금 3억원, HUG",
            "보증금과 선순위채권 합계 1억 2,600만원 이하",
            "주택가액의 60% 초과면 가입 불가",
            "단독, 다가구, 다중주택은 80% 이내",
        ),
        "donation-tax-credit-2026": (
            "정치자금, 고향사랑, 특례, 우리사주조합, 일반기부금 모두",
            "배우자, 직계존비속, 형제자매",
            "100/110 (9만 909원)",
            "10만원 초과 ~ 3,000만원 이하",
            "10만원 초과 ~ 20만원 이하",
            "20만원 초과 ~ 2,000만원 이하",
            "특례, 우리사주조합, 일반기부금",
            "고향사랑 10만원 초과 ~ 20만원",
            "배우자, 자녀, 부모가 낸 기부금",
            "특례기부금, 일반기부금만 합칠 수 있다",
            "정치자금, 고향사랑, 우리사주는 본인 것만",
        ),
        "unemployment-benefit-2027-limits-guide": (
            "2027년 이직 (시행 시행령)",
            "최저임금 (시간급)",
            "최저기초일액 (8시간)",
            "근거는 최저임금이 고용노동부 고시 제2026-60호",
            "하루 68,480원 (2026년 66,048원)",
            "1.8% → 2.0% (노동자·사업주 각 0.1%p)",
            "주 7일 → 주 6일 (무급휴일 제외)",
            "법률 개정 필요, 총액과 일수는 유지",
            "조기재취업 기준",
            "조기재취업수당 월 574만원 → 300만원 이상",
            "최저임금×8시간×1.374배의 60%, 70,568원",
        ),
        "2027-changes-summary": (
            "확인할 숫자, 날짜",
            "4.75% → 5%, 월 14만 2,500원 → 15만원 (7,500원 증가)",
            "Ⅰ유형 가 600만원, 나 440만원, 다 360만원, 라 100만원",
            "2026년 귀속은 현행 법 (월세 1,000만원, 부양가족 100만원)",
            "대학생, 학부모",
            "사업자 (일반, 간이과세)",
            "생계급여 수급 가구 (임산부, 영유아, 아동, 청년)",
            "1인 5만원, 4인 12만 5,000원, 10인 이상 23만 3,000원",
            "부양가족 300만원, 월세 1,400만원, 근로장려금 360만원 (12월 22일 공포)",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 390px 122차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        # 148차 고용보험법 제45조·제46조·제50조 원문 절(unemployment-benefit)로 updated 12-28 — 함께 허용
        # 149차 jeonse-guarantee 주택도시기금법 제26조·시행령 제21조 원문 절로 updated 12-29 — 함께 허용
        # 157차 jeonse-loan-vs-rent-credit 소득세법 제52조·조세특례제한법 제95조의2 원문 절로 updated 12-30 — 함께 허용
        # 161차 E-E-A-T 조문 원문 절 2편(hometown-donation·housing-subscription)로 updated 12-31 — 함께 허용
        if src.exists() and "updated: 2026-12-24" not in src.read_text(encoding="utf-8")[:700] and "updated: 2026-12-28" not in src.read_text(encoding="utf-8")[:700] and "updated: 2026-12-29" not in src.read_text(encoding="utf-8")[:700] and "updated: 2026-12-30" not in src.read_text(encoding="utf-8")[:700] and "updated: 2026-12-31" not in src.read_text(encoding="utf-8")[:700] and "updated: 2027-01-01" not in src.read_text(encoding="utf-8")[:700]:
            errors.append(f"{slug}: updated 2026-12-24 아님")


def check_cycle123_blocks():
    """123차 신설 --- B-2763: 390px 표 잔여 상위 6편을 모두 0·0·0으로 정리.

    - housing-subscription-dream-2026-2027: 괄호 앞 공백('4.5% (2년 이상·무주택 기간)'·'디딤돌대출 (2.4~4.15%)'),
      전환 표 '가입기간, 납입인정회차, 납입원금 승계'·'무주택 확인서', 판단 표 '납입 (연 …)'·'(지방세 포함 …)'·
      '120만원 (한도)'·'세대주, 배우자'·'청년 주택드림 청약통장만'·'가입기간, 납입 회차, 납입원금 승계'.
    - year-end-tax-2026-december-checklist: 메뉴 경로·지출 목록·사용분 '·'→comma, '고향사랑 기부금'·'의료비, 교육비, 기부금',
      '납입 (소득세법 …)'·'봅니다 (조세특례제한법 …)', 판단 표 '체크·현금 30%, 전통시장, 대중교통 40%로 결제'·
      '기본한도 300만원 (자녀 1명 350만, 2명 이상 400만원)'·'공제율 13.2%로 내려간다'.
    - childbirth-parental-allowance-2026-2027: 세 급여 비교 표 4→2열(제도 라벨을 값 안에),
      신청서 표 '(' 앞 공백·'[국외출생, 복수국적 여부]'·'동의함, 동의하지 않음', 판단 표 '출생, 수도권, 가정양육' 등 '·'→comma.
    - freelancer-income-tax-2027-refund-expense-rate: 경비율·장부 표 3→2열(경비율, 장부)·'3,600만원 ~ 7,500만원 미만',
      '기타소득금액 300만원 이하 (원천징수됨)'·'환급액 57만 2,000원'·'직전연도 (2025년)'·'갈림 (시행령 …)'.
    - food-voucher-2027-application: '신청 기간 (온라인은 …)'·'알림서비스 수신, 점자카드, 꾸러미'·'각각 예, 아니오'·
      서류 목록 '·'→comma, 판단 표 임산부·급여 종류·미시행 지역 목록 '·'→comma.
    - vat-tax-return-january-2027: '과세기간 개시일 ~ 폐업일'·업종 '전문·과학·기술 서비스업'·'사업시설관리·사업지원·임대 서비스업',
      판단 표 '기한은 2027년 1월 25일(월)'·'폐업한 사업자 (12월)'·'매출 6,000만원, 매입 2,500만원'·'0.5% (10만원)'·
      '간이과세자, 음식점 6,000만원'·'7월 1일 개업, 12월까지 2,400만원'·'카드, 현금영수증 매출'.
    - 6편 모두 updated 2026-12-24.
    """
    blocks = {
        "housing-subscription-dream-2026-2027": (
            "최대 연 4.5% (2년 이상·무주택 기간)",
            "청년 주택드림 디딤돌대출 (2.4~4.15%)",
            "가입기간, 납입인정회차, 납입원금 승계",
            "무주택 확인서",
            "월 10만원 납입 (연 120만원)",
            "소득세 7만 2,000원 (지방세 포함 7만 9,200원)",
            "공제 인정액 120만원 (한도), 소득세 18만원",
            "무주택 세대주, 배우자",
            "청년 주택드림 청약통장만",
            "가입기간, 납입 회차, 납입원금 승계",
        ),
        "year-end-tax-2026-december-checklist": (
            "홈택스 → 장려금, 연말정산, 기부금 → 편리한 연말정산",
            "공제 대상 지출, 납입, 기부, 혼인신고 마감",
            "체크카드, 현금영수증, 기명식 선불카드",
            "도서, 신문, 공연, 박물관, 미술관, 영화관, 수영장, 체력단련장",
            "고향사랑 기부금",
            "의료비, 교육비, 기부금",
            "납입 (소득세법 시행령 제118조의2 제3항)",
            "봅니다 (조세특례제한법 제91조의18 제11항)",
            "체크·현금 30%, 전통시장, 대중교통 40%로 결제",
            "기본한도 300만원 (자녀 1명 350만, 2명 이상 400만원)",
            "공제율 13.2%로 내려간다",
            "의료비, 교육비, 월세, 기부금",
        ),
        "childbirth-parental-allowance-2026-2027": (
            "부모급여, 아동수당, 첫만남이용권",
            "부모급여는 만 2세 미만 (0~23개월), 아동수당은 2026년 만 9세 미만, 첫만남이용권은 2024년 1월 1일 이후 출생아",
            "부모급여는 0세 월 100만원, 1세 월 50만원",
            "부모급여와 아동수당은 현금, 매월 25일, 첫만남이용권은 국민행복카드 포인트",
            "휴대전화, 집전화, 도로명주소",
            "□ 부모급여 (현금) [국외출생, 복수국적 여부]",
            "동의함, 동의하지 않음",
            "2026년 출생, 수도권, 가정양육",
            "2027년 7월 이후 출생, 기본지역 가정양육",
            "신청 없이 아동수당, 첫만남이용권 지급",
            "사는 지역이 비수도권, 인구감소지역",
            "출생일 포함 60일째가 토, 일, 공휴일",
            "부모급여 (현금), 보육료, 종일제 아이돌봄 중복 불가",
        ),
        "freelancer-income-tax-2027-refund-expense-rate": (
            "기타소득금액 300만원 이하 (원천징수됨)",
            "경비율, 장부",
            "3,600만원 ~ 7,500만원 미만",
            "기준경비율, 복식부기 (추계 시 기준경비율의 1/2)",
            "수입 3,000만원 (경비율 60% 가정)",
            "환급액 57만 2,000원",
            "단순경비율, 간편장부",
            "직전연도 (2025년) 수입 3,600만원 미만",
            "갈림 (시행령 제143조 제4항)",
        ),
        "food-voucher-2027-application": (
            "2027년 사업 신청 기간 (온라인은 21일 오전 9시 개시)",
            "알림서비스 수신, 점자카드, 꾸러미",
            "각각 예, 아니오",
            "가족관계증명서, 주민등록등본, 가정위탁보호 확인서, 후견 등기사항증명서 등",
            "임산부, 영유아, 아동, 청년이 있다",
            "임산부, 영유아, 아동, 청년 중 1명 이상",
            "주거급여, 의료급여, 교육급여만 받는다",
            "인천 미추홀구, 남동구, 서해구, 경기 안양, 부천, 안산, 하남시",
            "서울 송파구, 중랑구, 인천 부평구, 계양구, 검단구, 경기 수원시",
            "주민등록등본, 가족관계증명서 지참",
        ),
        "vat-tax-return-january-2027": (
            "과세기간 개시일 ~ 폐업일",
            "전문·과학·기술 서비스업",
            "사업시설관리·사업지원·임대 서비스업",
            "기한은 2027년 1월 25일(월), 4월·10월 예정고지 차감",
            "폐업한 사업자 (12월)",
            "매출 6,000만원, 매입 2,500만원",
            "0.5% (10만원)",
            "간이과세자, 음식점 6,000만원",
            "간이과세자, 공급대가 4,800만원 미만",
            "7월 1일 개업, 12월까지 2,400만원",
            "카드, 현금영수증 매출",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 390px 123차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if slug == "freelancer-income-tax-2027-refund-expense-rate":
            # 140차 E-E-A-T 심화(2027년 1월 1일 지급분부터 원천징수 3.3%→ 2.2%, 소득세법 제129조 제1항 제3호)로 updated 12-27 — 12-24 또는 12-27 허용
            if src.exists() and "updated: 2026-12-24" not in src.read_text(encoding="utf-8")[:700] \
                    and "updated: 2026-12-27" not in src.read_text(encoding="utf-8")[:700]:
                errors.append(f"{slug}: updated 2026-12-24·12-27 아님")
        elif slug == "year-end-tax-2026-december-checklist":
            # 142차 카드 소득공제 추가한도 문장 정정으로 updated 12-27 — 12-24 또는 12-27 허용
            if src.exists() and "updated: 2026-12-24" not in src.read_text(encoding="utf-8")[:700] \
                    and "updated: 2026-12-27" not in src.read_text(encoding="utf-8")[:700]:
                errors.append(f"{slug}: updated 2026-12-24·12-27 아님")
        elif src.exists() and "updated: 2026-12-24" not in src.read_text(encoding="utf-8")[:700] and "updated: 2026-12-31" not in src.read_text(encoding="utf-8")[:700] and "updated: 2027-01-01" not in src.read_text(encoding="utf-8")[:700]:
            errors.append(f"{slug}: updated 2026-12-24 아님")


def check_cycle124_blocks():
    """124차 신설 --- B-2764: 390px 표 잔여 상위 6편을 모두 0·0·0으로 정리.

    - temporary-two-home-capital-gains-2026: 요건 표 괄호 앞 공백·'③ 종전주택 비과세 요건',
      판단 표 '취득, 계약금'·'계약, 계약금이면'·'신규주택 (85㎡ 초과)'·'취득세, 지방교육세, 농특세'·
      '양도가액 15억원 (양도차익 4억원)'·'양도차익의 20%, 8,000만원만 과세'.
    - hidden-money-official-channels: 공식 창구 표 4→2열(창구·주소·인증을 한 칸에), 판단 표
      '오전 9시 ~ 오후 10시'·'1332, 경찰 112'·'차단, 신고'.
    - one-house-capital-gains-first-home-2026: 괄호 앞 공백·'·'→comma, 판단 표
      '일시적 2주택, 둘 다 조정대상지역, …'·'처분기한 2년 (2026년 10월 1일 시행)'·
      '2028년 보유 2%, 거주 6% · 2029년 거주 8%, 한도 10억원'.
    - sme-employment-income-tax-credit-2026: 대상 표 4→2열('요건과 감면 (기간, 율)', 378px 넘침 해소),
      '경력단절 근로자'·'결혼, 임신, 출산, 육아, 자녀교육, 가족돌봄으로'·'통관업, 가상자산 매매·중개업, …'·
      '임원, 최대주주, 특수관계인, 일용근로자'.
    - buy-vs-jeonse-vs-rent-2026: 항목 표 4→2열(매매·전세·월세를 값 앞 라벨로), '그 밖 (변동금리, 거치식 등)',
      '2년, 5년 순비용', 중개보수 표 '5,000만원 ~ 2억원' 등 '~' 좌우 공백.
    - one-home-jeonse-loan-2027: 한 표 4→3열(적용 대상을 구분 라벨로, 392px 넘침 해소),
      '민간건설임대 주택'·'1주택자, 수도권, 규제지역'·'12월 31일 목요일까지 계약금 납부나 전산 접수'.
    - 6편 모두 updated 2026-12-24.
    """
    blocks = {
        "temporary-two-home-capital-gains-2026": (
            "초일은 산입하지 않음 (국세청 해석)",
            "취득일은 잔금일 (잔금 전 등기 시 등기접수일)",
            "③ 종전주택 비과세 요건",
            "취득세는 8월 26일 이전 계약, 계약금이면 3년",
            "종전주택 2년 미보유 (조정대상지역 주택은 거주 2년 미달)",
            "취득세, 지방교육세, 농특세 합계 3,500만원",
            "양도가액 15억원 (양도차익 4억원)",
            "양도차익의 20%, 8,000만원만 과세",
        ),
        "hidden-money-official-channels": (
            "공식 창구, 주소, 본인 인증",
            "내보험찾아줌, cont.insure.or.kr, 휴대폰, 공동인증서",
            "어카운트인포 / 파인, payinfo.or.kr, fine.fss.or.kr, 간편인증",
            "휴면예금, 휴면보험금",
            "공동인증서, 간편인증",
            "영업일 오전 9시 ~ 오후 10시, 증권사는 오후 4시까지",
            "금융감독원 1332, 경찰 112에 신고",
            "응하지 말고 차단, 신고",
        ),
        "one-house-capital-gains-first-home-2026": (
            "양도일 현재 세대 전체가 국내에 주택 1채만 보유 (일시적 2주택 등 특례 포함)",
            "양도가액 12억원 이하, 2년 보유 (조정대상지역은 2년 거주)",
            "일시적 2주택, 둘 다 조정대상지역, 2026년 8월 4일 이후 취득, 10월 1일 이후 양도",
            "처분기한 2년 (2026년 10월 1일 시행)",
            "한 채라도 조정대상지역이 아님 / 8월 3일까지 취득, 계약금",
            "12억원 이하, 본인과 배우자 무주택",
            "2028년 보유 2%, 거주 6% · 2029년 거주 8%, 한도 10억원",
            "2026~2027년 양도분은 보유 4%, 거주 4% 그대로",
        ),
        "sme-employment-income-tax-credit-2026": (
            "요건과 감면 (기간, 율)",
            "근로계약 체결일 현재 15~34세 이하 (군복무기간 최대 6년은 빼고 계산) · 5년, 90%",
            "경력단절 근로자",
            "결혼, 임신, 출산, 육아, 자녀교육, 가족돌봄으로 퇴직하고",
            "통관업, 가상자산 매매·중개업, 수의업, 부동산 임대업은 제외",
            "임원, 최대주주, 특수관계인, 일용근로자",
        ),
        "buy-vs-jeonse-vs-rent-2026": (
            "매매 취득세 + 지방교육세 · 전세, 월세 없음 (보증금은 돌려받음)",
            "매매 주담대 이자 · 전세 전세대출 이자 + 보증료 · 월세 월세",
            "매매 재산세 (보유세) · 전세, 월세 없음",
            "그 밖 (변동금리, 거치식 등)",
            "이 가정에서 매매의 2년, 5년 순비용",
            "5,000만원 ~ 2억원",
            "12억원 ~ 15억원",
        ),
        "one-home-jeonse-loan-2027": (
            "보증 제한 대상 (3조건 모두 해당)",
            "1주택자 전세대출 DSR (2025년 10월 29일부터 시행)",
            "경과조치 (신규, 만기연장)",
            "은행 40%, 비은행 50% (+ 스트레스 DSR)",
            "다주택자, 투기지역, 투기과열지역 아파트 (3억원 초과) 취득자",
            "준공 후 미분양 주택을 최초로 매입한 경우 (지자체 확인 날인 주택 한정)",
            "민간건설임대 주택",
            "1주택자, 수도권, 규제지역",
            "12월 31일 목요일까지 계약금 납부나 전산 접수",
            "계약금 납부 사실은 송금 내역, 영수증으로 증빙",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 390px 124차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        head = src.read_text(encoding="utf-8")[:700] if src.exists() else ""
        if slug == "sme-employment-income-tax-credit-2026":
            # 129차 미니 계산 추가로 updated 12-25, 139차 계산기 정정으로 12-27, 154차 조문 원문 절로 12-29 — 넷 다 허용
            if "updated: 2026-12-24" not in head and "updated: 2026-12-25" not in head and "updated: 2026-12-27" not in head and "updated: 2026-12-29" not in head:
                errors.append(f"{slug}: updated 2026-12-24·12-25·12-27·12-29 아님")
        elif slug == "one-house-capital-gains-first-home-2026":
            # 153차 지방세특례제한법 개정안(2224184) 12-29 본회의 의결 반영으로 updated 12-29, 166차 12-31 이송·임시국무회의 반영으로 12-31 — 셋 다 허용
            if "updated: 2026-12-24" not in head and "updated: 2026-12-29" not in head and "updated: 2026-12-31" not in head and "updated: 2027-01-01" not in head:
                errors.append(f"{slug}: updated 2026-12-24·12-29·12-31 아님")
        elif slug == "hidden-money-official-channels":
            # 160차 E-E-A-T 조문 원문 절(국세기본법 제51조·제52조·제54조, 지방세기본법 제60조·제62조·제64조, 상법 제64조·제662조, 서민금융법 제2조·제40조·제44조·제45조, 여신전문금융업법 제2조·제68조) 추가로 updated 12-30 — 12-24 또는 12-30 허용
            if "updated: 2026-12-24" not in head and "updated: 2026-12-30" not in head and "updated: 2026-12-31" not in head:
                errors.append(f"{slug}: updated 2026-12-24·12-30 아님")
        elif head and "updated: 2026-12-24" not in head and "updated: 2026-12-31" not in head and "updated: 2027-01-01" not in head:
            errors.append(f"{slug}: updated 2026-12-24 아님")


def check_cycle125_blocks():
    """125차 신설 --- B-2765: 390px 표 잔여 상위 6편을 모두 0·0·0으로 정리.

    - telecom-subscription-cost-checklist: 요금제 표 4→3열(데이터를 요금제 괄호로, 384px 넘침 해소),
      OTT 요금 표 4→2열(가장 싼 요금제·광고 없는 기본·최고 요금제를 한 칸에, 378px 넘침 해소),
      '인터넷 약정 종료일, 예상 위약금 확인'·'위약금 12만원, 월 3만원 절약'·'500M 인터넷, 알뜰폰 결합'.
    - year-end-tax-2026-bulk-service-guide: '근로자, 부양가족'·'원천징수 의무자 (회사)',
      서면 신청서 표 '개인정보 수집, 활용 동의'·'보유, 이용기간 (5년) — 동의함, 동의하지 않음'·
      '보유, 이용기간 (영구)'·'세무서에서 별지 제38호 서식 (서면)으로 동의'·'동의, 조회, 취소에서 취소'·
      '부양가족 소득 100만원 (총급여 500만원) 초과'.
    - minimum-wage-2027-hourly-monthly: 최저임금 비교 표 4→3열('구분 | 2026년 → 2027년 | 차이', 392px 넘침 해소),
      '10,320원 → 10,700원'·'+380원 (3.7%)'·'주 40시간 주급 (주휴 포함)',
      '수습 3개월 (1년 이상 계약, 단순노무 아님)'·'월 1,985,609원 (식대 20만원 비과세면 201만 3,000원)'·
      '하한 68,480원, 상한 70,568원 (상한이 2,088원 높음)'.
    - parental-leave-benefit-2026-2027: '1년 총액 (상한 기준)'·'1,800만원 (150만원 × 12)'·
      '납부예외 신청 가능 (복직 후 추가 납부 없음)'·'250만원, 200만원, 160만원 유지 (하한 70만원)'·
      '2027년도 고용노동부 예산안 (2026.9.4)'·'남녀고용평등법 제19조 제6항, 제7항'·
      '250 + 250 + 300 + 350 + 400 + 450만원 = 각 2,000만원'.
    - regional-voucher-onnuri-voucher-2027: '온누리상품권 (디지털)'·'온누리 설·추석 전통시장'·'지역사랑 상품권'·
      판단 표 '디지털 온누리, 전통시장 평시'·'디지털 온누리, 전통시장 설·추석'·'디지털 온누리, 비수도권 골목'·
      '디지털 온누리, 수도권 골목'·'공무원 복지카드, 법인 구매 대상'.
    - small-business-stability-voucher-2026: '전기 (한전, 구역전기사업자), 가스 (도시가스, LPG), 수도 (상수도, 하수도)'·
      '사업용 차량, 선박 등 운송수단의 휘발유, 경유, 가스, 전기 등'·'예: 매출 4억, 1억, 5억이면 1억원인 곳'·
      '공과금, 4대보험료, 차량연료비'·'지금은 공과금, 4대보험료, 차량연료비만'·'법인카드, 가족카드'·
      '등록이 끝나면 카드, 카드사 변경 불가'.
    - 6편 모두 updated 2026-12-25.
    """
    blocks = {
        "telecom-subscription-cost-checklist": (
            "요금제 (데이터)",
            "3사 정가 (SKT 라이트 69, 110GB)",
            "알뜰폰 KT망 100GB+",
            "가장 싼 요금제, 광고 없는 기본, 최고 요금제",
            "광고형 스탠다드 7,000원, 스탠다드 13,500원, 프리미엄 17,000원",
            "7,890원, 프리미엄 패스 추가 3,900원 (웹)",
            "인터넷 약정 종료일, 예상 위약금 확인",
            "위약금 12만원, 월 3만원 절약",
            "500M 인터넷, 알뜰폰 결합",
        ),
        "year-end-tax-2026-bulk-service-guide": (
            "근로자, 부양가족",
            "원천징수 의무자 (회사)",
            "개인정보 수집, 활용 동의",
            "보유, 이용기간 (영구) — 동의함, 동의하지 않음",
            "보유, 이용기간 (5년) — 동의함, 동의하지 않음",
            "세무서에서 별지 제38호 서식 (서면)으로 동의",
            "동의, 조회, 취소에서 취소",
            "부양가족 소득 100만원 (총급여 500만원) 초과",
        ),
        "minimum-wage-2027-hourly-monthly": (
            "2026년 → 2027년",
            "10,320원 → 10,700원",
            "+380원 (3.7%)",
            "주 40시간 주급 (주휴 포함)",
            "수습 3개월 (1년 이상 계약, 단순노무 아님)",
            "월 1,985,609원 (식대 20만원 비과세면 201만 3,000원)",
            "하한 68,480원, 상한 70,568원 (상한이 2,088원 높음)",
        ),
        "parental-leave-benefit-2026-2027": (
            "1년 총액 (상한 기준)",
            "1,800만원 (150만원 × 12)",
            "납부예외 신청 가능 (복직 후 추가 납부 없음)",
            "250만원, 200만원, 160만원 유지 (하한 70만원)",
            "2027년도 고용노동부 예산안 (2026.9.4)",
            "남녀고용평등법 제19조 제6항, 제7항",
            "250 + 250 + 300 + 350 + 400 + 450만원 = 각 2,000만원",
        ),
        "regional-voucher-onnuri-voucher-2027": (
            "온누리상품권 (디지털)",
            "온누리 설·추석 전통시장",
            "지역사랑 상품권",
            "디지털 온누리, 전통시장 평시",
            "디지털 온누리, 전통시장 설·추석",
            "디지털 온누리, 비수도권 골목",
            "디지털 온누리, 수도권 골목",
            "공무원 복지카드, 법인 구매 대상",
        ),
        "small-business-stability-voucher-2026": (
            "전기 (한전, 구역전기사업자), 가스 (도시가스, LPG), 수도 (상수도, 하수도)",
            "사업용 차량, 선박 등 운송수단의 휘발유, 경유, 가스, 전기 등",
            "예: 매출 4억, 1억, 5억이면 1억원인 곳",
            "공과금, 4대보험료, 차량연료비",
            "지금은 공과금, 4대보험료, 차량연료비만",
            "법인카드, 가족카드",
            "등록이 끝나면 카드, 카드사 변경 불가",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 390px 125차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if slug == "side-job-freelancer-tax-health-2026":
            # 144차 2027년 1월 1일 지급분 2.2% 원천징수 단락 추가로 updated 12-28 — 12-25 또는 12-28 허용
            head = src.read_text(encoding="utf-8")[:700] if src.exists() else ""
            if head and "updated: 2026-12-25" not in head and "updated: 2026-12-28" not in head:
                errors.append(f"{slug}: updated 2026-12-25·12-28 아님")
        elif slug == "card-discount-vs-spending-requirement-2026":
            # 151차 E-E-A-T 심화(조세특례제한법 제126조의2·시행령 제121조의2 원문 절)로 updated 12-29 — 12-25 또는 12-29 허용
            head = src.read_text(encoding="utf-8")[:700] if src.exists() else ""
            if head and "updated: 2026-12-25" not in head and "updated: 2026-12-29" not in head:
                errors.append(f"{slug}: updated 2026-12-25·12-29 아님")
        elif slug == "parental-leave-benefit-2026-2027":
            # 152차 고용보험 시행령 국무회의 의결(12-29) 반영으로 updated 12-29 — 12-25 또는 12-29 허용
            # 160차 E-E-A-T 조문 원문 절(고용보험법 제70조·시행령 제95조·제95조의3, 남녀고용평등법 제19조·제19조의4·제18조의2, 소득세법 제12조) 추가로 updated 12-30 — 함께 허용
            head = src.read_text(encoding="utf-8")[:700] if src.exists() else ""
            # 162차 고용보험법·보험료징수법 시행령 공포(12-31) 반영으로 updated 12-31 — 함께 허용
            if head and all(f"updated: 2026-{d}" not in head for d in ("12-25", "12-29", "12-30", "12-31")):
                errors.append(f"{slug}: updated 2026-12-25·12-29·12-30·12-31 아님")
        elif slug == "telecom-subscription-cost-checklist":
            # 156차 E-E-A-T 심화(전기통신사업법 제32조의11·제32조의15·제32조의21·제38조·제50조 원문 절)로 updated 12-30 — 12-25 또는 12-30 허용
            head = src.read_text(encoding="utf-8")[:700] if src.exists() else ""
            if head and "updated: 2026-12-25" not in head and "updated: 2026-12-30" not in head:
                errors.append(f"{slug}: updated 2026-12-25·12-30 아님")
        elif slug == "small-business-stability-voucher-2026":
            # 156차 E-E-A-T 심화(소상공인기본법·소상공인 보호 및 지원에 관한 법률·보조금 관리에 관한 법률 원문 절)로 updated 12-30 — 12-25 또는 12-30 허용
            head = src.read_text(encoding="utf-8")[:700] if src.exists() else ""
            if head and "updated: 2026-12-25" not in head and "updated: 2026-12-30" not in head:
                errors.append(f"{slug}: updated 2026-12-25·12-30 아님")
        elif slug == "minimum-wage-2027-hourly-monthly":
            # 162차 고용보험 1.0%·실업급여 상한 70,568원 반영으로 updated 12-31 — 12-25 또는 12-31 허용
            head = src.read_text(encoding="utf-8")[:700] if src.exists() else ""
            if head and "updated: 2026-12-25" not in head and "updated: 2026-12-31" not in head:
                errors.append(f"{slug}: updated 2026-12-25·12-31 아님")
        elif src.exists() and "updated: 2026-12-25" not in src.read_text(encoding="utf-8")[:700]:
            errors.append(f"{slug}: updated 2026-12-25 아님")


def check_cycle126_blocks():
    """126차 신설 --- B-2766: 390px 표 잔여 상위 6편을 모두 0·0·0으로 정리.

    - pension-savings-irp-tax-credit-2026: 납입액 표 머리글 '납입액'(2026년 제거, 364→356px 넘침 해소),
      '공제율 (지방소득세 포함)'·'세액공제액 (5,500만원 이하)'·'148만 5,000원 (차이 49만 5,000원)'·
      '16만 5,000원 (13.2% 구간 13만 2,000원)'·'82만 5,000원 (13.2% 구간 66만원)'.
    - dependent-deduction-card-mistakes-2026: '소득금액 100만원 이하 (근로소득만 총급여 500만원 이하)',
      '전통시장, 대중교통 사용분'·'추가한도 300만원 (7,000만원 초과 200만원)'·
      '4인 가구 (배우자, 72세 어머니, 초등학생 자녀)'·'소득요건 300만원, 총급여 750만원'·
      '2026년 귀속은 100만원, 500만원'.
    - card-discount-vs-spending-requirement-2026: 실효 할인율 표 4→3열('혜택, 실효 할인율' — 42px 좁은 열 해소),
      '1만원, 3.0%'·'0원, 0%'·'1만원, 1.7% (총 60만원 기준)'·'4대보험료, 관리비'·'국세, 지방세'·
      '통신 8만, 관리비 15만, 보험 7만, 구독 3만원, 세 항목 모두 실적 인정'·
      '총급여 25% 문턱부터, 국세, 지방세는 공제에서도 빠짐'.
    - side-job-freelancer-tax-health-2026: '최종 세율 (부업 소득분)'·'신고 대상 (근로소득과 합산)'·
      '국민연금 등 공적연금 (연금소득공제 전 금액)'·'사업소득 (평가율 100%) 외 소득 없음'·
      '프리랜서 단독, 수입 3,000만원 (단순경비율 60%)'·'소득금액 3,000만원, 재산 과표 1억원 이하면 월 20만 3,360원'·
      '장기요양 2만 3,610원 (건보료의 13.14%)'.
    - earned-child-tax-credit-2026: '총소득 기준, 최대 지급액 (만원)'·'총급여액 등 (구간)'·
      '예시 (맞벌이 3,000만원, 자녀 1명, 합계 2,657,000원)'·'자녀 세액공제를 받은 경우'·
      '산정액 절반만 받는다'·'연말정산에서 자녀 세액공제를 받았다'.
    - year-end-tax-schedule-2027: '카드, 연금저축, IRP, 기부, 월세 요건 확인'·'원천징수 영수증의 차감징수세액 확인'·
      '12월 31일 목요일까지 입금, 결제해야 2026년 귀속'·'1월 19일 화요일까지 홈택스에서 동의'·
      '2027년 3월 10일 수요일'·'3월 2일 화요일로 밀림'.
    - 6편 모두 updated 2026-12-25.
    """
    blocks = {
        "pension-savings-irp-tax-credit-2026": (
            "공제율 (지방소득세 포함)",
            "세액공제액 (5,500만원 이하)",
            "148만 5,000원 (차이 49만 5,000원)",
            "16만 5,000원 (13.2% 구간 13만 2,000원)",
            "82만 5,000원 (13.2% 구간 66만원)",
            "<th scope=\"col\">납입액</th>",
        ),
        "dependent-deduction-card-mistakes-2026": (
            "소득금액 100만원 이하 (근로소득만 총급여 500만원 이하)",
            "전통시장, 대중교통 사용분",
            "추가한도 300만원 (7,000만원 초과 200만원)",
            "4인 가구 (배우자, 72세 어머니, 초등학생 자녀)",
            "소득요건 300만원, 총급여 750만원",
            "2026년 귀속은 100만원, 500만원",
        ),
        "card-discount-vs-spending-requirement-2026": (
            "혜택, 실효 할인율",
            "1만원, 3.0%",
            "0원, 0%",
            "1만원, 1.7% (총 60만원 기준)",
            "4대보험료, 관리비",
            "국세, 지방세",
            "통신 8만, 관리비 15만, 보험 7만, 구독 3만원, 세 항목 모두 실적 인정",
            "총급여 25% 문턱부터, 국세, 지방세는 공제에서도 빠짐",
        ),
        "side-job-freelancer-tax-health-2026": (
            "최종 세율 (부업 소득분)",
            "신고 대상 (근로소득과 합산)",
            "국민연금 등 공적연금 (연금소득공제 전 금액)",
            "사업소득 (평가율 100%) 외 소득 없음",
            "프리랜서 단독, 수입 3,000만원 (단순경비율 60%)",
            "소득금액 3,000만원, 재산 과표 1억원 이하면 월 20만 3,360원",
            "장기요양 2만 3,610원 (건보료의 13.14%)",
        ),
        "earned-child-tax-credit-2026": (
            "총소득 기준, 최대 지급액 (만원)",
            "총급여액 등 (구간)",
            "예시 (맞벌이 3,000만원, 자녀 1명, 합계 2,657,000원)",
            "자녀 세액공제를 받은 경우",
            "산정액 절반만 받는다",
            "연말정산에서 자녀 세액공제를 받았다",
        ),
        "year-end-tax-schedule-2027": (
            "카드, 연금저축, IRP, 기부, 월세 요건 확인",
            "원천징수 영수증의 차감징수세액 확인",
            "12월 31일 목요일까지 입금, 결제해야 2026년 귀속",
            "1월 19일 화요일까지 홈택스에서 동의",
            "2027년 3월 10일 수요일",
            "3월 2일 화요일로 밀림",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 390px 126차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        head = src.read_text(encoding="utf-8")[:700] if src.exists() else ""
        if slug == "pension-savings-irp-tax-credit-2026":
            # 137차 E-E-A-T 심화(2027년 개정 반영)로 updated 12-27, 144차 납입한도 서술 보충으로 12-28 — 12-25·12-27·12-28 허용
            if head and "updated: 2026-12-25" not in head and "updated: 2026-12-27" not in head \
                    and "updated: 2026-12-28" not in head and "updated: 2026-12-30" not in head:
                errors.append(f"{slug}: updated 2026-12-25·12-27·12-28 아님")
        elif slug == "side-job-freelancer-tax-health-2026":
            # 144차 2027년 1월 1일 지급분 2.2% 원천징수 단락 추가로 updated 12-28 — 12-25 또는 12-28 허용
            if head and "updated: 2026-12-25" not in head and "updated: 2026-12-28" not in head:
                errors.append(f"{slug}: updated 2026-12-25·12-28 아님")
        elif slug == "earned-child-tax-credit-2026":
            # 146차 E-E-A-T 조문 원문 절 추가로 updated 12-28 — 12-25 또는 12-28 허용
            if head and "updated: 2026-12-25" not in head and "updated: 2026-12-28" not in head:
                errors.append(f"{slug}: updated 2026-12-25·12-28 아님")
        elif slug == "dependent-deduction-card-mistakes-2026":
            # 147차 E-E-A-T 조문 원문 절(소득세법 제50·51·53조, 조특법 제126조의2) 추가로 updated 12-28 — 12-25 또는 12-28 허용
            if head and "updated: 2026-12-25" not in head and "updated: 2026-12-28" not in head:
                errors.append(f"{slug}: updated 2026-12-25·12-28 아님")
        elif slug == "card-discount-vs-spending-requirement-2026":
            # 151차 E-E-A-T 심화(조세특례제한법 제126조의2·시행령 제121조의2 원문 절)로 updated 12-29 — 12-25 또는 12-29 허용
            if head and "updated: 2026-12-25" not in head and "updated: 2026-12-29" not in head:
                errors.append(f"{slug}: updated 2026-12-25·12-29 아님")
        elif head and "updated: 2026-12-25" not in head:
            errors.append(f"{slug}: updated 2026-12-25 아님")


def check_cycle127_blocks():
    """127차 신설 --- B-2767: 390px 표 잔여 상위 7편을 모두 0·0·0으로 정리.

    - tax-payment-card-fee-2026: 지방세·국세 표 3→2열('카드 수수료, 부담 주체' — 46px 첫 열 '지방세' 쪼개짐 해소),
      '지방세 — 재산세, 자동차세, 취득세, 주민세, 지방소득세'·'0원 (지방자치단체)'·'신용 0.7%, 체크 0.4% (납세자)',
      '소득공제, 전월 실적'·'전기요금, 도시가스'·'재산세, 자동차세, 취득세 등 지방세'·'납부 후 취소, 변경이 필요할 수 있다'.
    - energy-cashback-2026-winter: '2026년 12월 ~ 2027년 3월 사업 진행'·'주택난방용 도시가스 (개별, 중앙난방)'·
      'K-가스캐시백 누리집'(긴 URL 토큰 제거)·'기존 기준 (2024년 1월분~)'·'취사용, 지역난방, 업무용 도시가스'.
    - housing-deduction-2026-comparison: '국민주택규모 이하 (전용 85㎡, 수도권 외 읍·면 100㎡)'·
      '그 밖의 대출 (변동금리, 거치식 등)'·'15년 이상 고정금리, 비거치식이면 전액'·'1,420만원 (2,000만원 한도 안, 15% 구간 약 234만 3,000원)'·
      '360만원 (15% 구간 약 59만 4,000원)'·'주담대 15년 이상 고정금리, 비거치식'.
    - health-insurance-dependent-voluntary-2026: '건강보험료 × 13.14% (2026) / 13.90% (2027)',
      지역가입자·임의계속가입 표 4→3열(머리글 '보수월액'·'지역가입자'·'임의계속' — 461→356px 넘침 해소),
      '12만 2,020원 (임의계속, 월 7만 9,210원 유리)'·'24만 4,040원 (지역, 월 4만 2,810원 유리)'·
      '국내 원천징수 이자, 배당은 1,000만원 이하 미합산'·'지역 26만 3,990원, 임의계속 18만 4,250원'.
    - missing-receipts-year-end-tax-2026: '총급여 5,500만원 이하 17%, 5,500만 ~ 8,000만원 15%'·
      '안경, 콘택트렌즈'·'80만원 (1인 50만원 한도)', 서류별 공제 표 4→3열('낸 금액 → 공제 대상' — 366→356px 넘침 해소),
      '90만원 → 80만원 (1인 50만원 한도)'·'122만 4,000원'·'158만 4,000원 + 의료비 몫'·'월세 연 960만원 (월 80만원)'.
    - national-pension-premium-10-percent-2027: '지역가입자, 프리랜서, 기준소득월액 300만원'·
      '2033년 13% (직장인 본인 6.5%)'·'소득과 가입기간이 그대로다'·'13.90% (건강보험료 기준)'.
    - year-end-tax-refund-timing-2027: '2027년 2월분 급여 지급일 (늦어도 2월 말일)'·'소득세법 제134조, 제137조'·
      '신고, 납부하고'·'소득세법 제128조, 제164조'.
    - 7편 모두 updated 2026-12-25.
    """
    blocks = {
        "tax-payment-card-fee-2026": (
            "카드 수수료, 부담 주체",
            "지방세 — 재산세, 자동차세, 취득세, 주민세, 지방소득세",
            "0원 (지방자치단체)",
            "신용 0.7%, 체크 0.4% (납세자)",
            "소득공제, 전월 실적",
            "전기요금, 도시가스",
            "재산세, 자동차세, 취득세 등 지방세",
            "납부 후 취소, 변경이 필요할 수 있다",
        ),
        "energy-cashback-2026-winter": (
            "2026년 12월 ~ 2027년 3월 사업 진행",
            "주택난방용 도시가스 (개별, 중앙난방)",
            "K-가스캐시백 누리집",
            "기존 기준 (2024년 1월분~)",
            "취사용, 지역난방, 업무용 도시가스",
        ),
        "housing-deduction-2026-comparison": (
            "국민주택규모 이하 (전용 85㎡, 수도권 외 읍·면 100㎡)",
            "그 밖의 대출 (변동금리, 거치식 등)",
            "15년 이상 고정금리, 비거치식이면 전액",
            "1,420만원 (2,000만원 한도 안, 15% 구간 약 234만 3,000원)",
            "360만원 (15% 구간 약 59만 4,000원)",
            "주담대 15년 이상 고정금리, 비거치식",
        ),
        "health-insurance-dependent-voluntary-2026": (
            "건강보험료 × 13.14% (2026) / 13.90% (2027)",
            "<th scope=\"col\">보수월액</th>",
            "<th scope=\"col\" class=\"num\">지역가입자</th>",
            "<th scope=\"col\">임의계속</th>",
            "12만 2,020원 (임의계속, 월 7만 9,210원 유리)",
            "24만 4,040원 (지역, 월 4만 2,810원 유리)",
            "국내 원천징수 이자, 배당은 1,000만원 이하 미합산",
            "지역 26만 3,990원, 임의계속 18만 4,250원",
        ),
        "missing-receipts-year-end-tax-2026": (
            "총급여 5,500만원 이하 17%, 5,500만 ~ 8,000만원 15%",
            "안경, 콘택트렌즈",
            "80만원 (1인 50만원 한도)",
            "낸 금액 → 공제 대상",
            "90만원 → 80만원 (1인 50만원 한도)",
            "122만 4,000원",
            "158만 4,000원 + 의료비 몫",
            "월세 연 960만원 (월 80만원)",
        ),
        "national-pension-premium-10-percent-2027": (
            "지역가입자, 프리랜서, 기준소득월액 300만원",
            "2033년 13% (직장인 본인 6.5%)",
            "소득과 가입기간이 그대로다",
            "13.90% (건강보험료 기준)",
        ),
        "year-end-tax-refund-timing-2027": (
            "2027년 2월분 급여 지급일 (늦어도 2월 말일)",
            "소득세법 제134조, 제137조",
            "신고, 납부하고",
            "소득세법 제128조, 제164조",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 390px 127차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            u = src.read_text(encoding="utf-8")[:700]
            if slug == "tax-payment-card-fee-2026":
                # 138차 E-E-A-T 심화(조특법 시행령 제121조의2·국세기본법 제51조·제52조)로 updated 12-27 — 12-25 또는 12-27 허용
                if "updated: 2026-12-25" not in u and "updated: 2026-12-27" not in u:
                    errors.append(f"{slug}: updated 2026-12-25·12-27 아님")
            elif slug == "year-end-tax-refund-timing-2027":
                # 145차 E-E-A-T 심화(소득세법 제137조·제134조·제143조·제164조 조문 원문·조문 링크)로 updated 12-28 — 12-25 또는 12-28 허용
                if "updated: 2026-12-25" not in u and "updated: 2026-12-28" not in u:
                    errors.append(f"{slug}: updated 2026-12-25·12-28 아님")
            elif slug in ("health-insurance-dependent-voluntary-2026", "missing-receipts-year-end-tax-2026"):
                # 150차: 장기요양 시행령 공포(12-29) 반영·missing-receipts 조문 원문 절 추가 — 12-25 또는 12-29 허용
                # 171차: health-insurance-dependent-voluntary-2026에 E-E-A-T 조문 원문 절(국민건강보험법·시행령·시행규칙) 추가로 updated 2027-01-01 — 함께 허용
                if "updated: 2026-12-25" not in u and "updated: 2026-12-29" not in u and "updated: 2027-01-01" not in u:
                    errors.append(f"{slug}: updated 2026-12-25·12-29·2027-01-01 아님")
            elif slug == "energy-cashback-2026-winter":
                # 157차 E-E-A-T 심화(에너지이용 합리화법 제9조·시행령 제16조·수요관리 투자사업 운영규정 원문)로 updated 12-30 — 12-25 또는 12-30 허용
                if "updated: 2026-12-25" not in u and "updated: 2026-12-30" not in u:
                    errors.append(f"{slug}: updated 2026-12-25·12-30 아님")
            elif slug == "national-pension-premium-10-percent-2027":
                # 162차 고용보험 2.0% 반영(실수령 재계산)으로 updated 12-31 — 12-25 또는 12-31 허용
                if "updated: 2026-12-25" not in u and "updated: 2026-12-31" not in u:
                    errors.append(f"{slug}: updated 2026-12-25·12-31 아님")
            elif "updated: 2026-12-25" not in u:
                errors.append(f"{slug}: updated 2026-12-25 아님")


def check_cycle128_blocks():
    """128차 신설 --- B-2768: 390px 표 잔여 마지막 3편을 0·0·0으로 정리(77/77 완결).

    - gift-tax-family-loan-2026-2027: '2억 2,000만원 차용'(첫 열 '2,000만원을' 쪼개짐 해소),
      '2억 1,739만원'(119px 열에서 '1,304원' 쪼개짐 — 만원 단위로 정리, 정확한 값은 본문·목록에 유지),
      '기본 5,000만원과 합쳐 1억 5,000만원'(123px 열 '5,000만원까지' 쪼개짐 해소).
    - insurance-premium-tax-credit-2026: '저축성보험, 연금보험'·'건강보험료, 고용보험료'('·'→comma),
      '나이, 소득 요건을 모두 채운 기본공제 대상자여야 함'·'… 기본공제 대상자여야 한다'(공백 분리).
    - basic-pension-2027-january-amount: '본인, 대리인 신분증'·'후견 심판, 압류, 치매, 거동 불가'('·'→comma).
    - 3편 모두 updated 2026-12-25.
    """
    blocks = {
        "gift-tax-family-loan-2026-2027": (
            "2억 2,000만원 차용",
            "2억 1,739만원",
            "기본 5,000만원과 합쳐 1억 5,000만원",
        ),
        "insurance-premium-tax-credit-2026": (
            "저축성보험, 연금보험",
            "건강보험료, 고용보험료",
            "나이, 소득 요건을 모두 채운 기본공제 대상자여야 함",
            "나이, 소득 요건을 모두 채운 기본공제 대상자여야 한다",
        ),
        "basic-pension-2027-january-amount": (
            "본인, 대리인 신분증",
            "후견 심판, 압류, 치매, 거동 불가",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 390px 128차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            head = src.read_text(encoding="utf-8")[:700]
            if slug == "insurance-premium-tax-credit-2026":
                # 147차 E-E-A-T 조문 원문 절(소득세법 제59조의4·시행령 제118조의4·시행규칙 제61조의3) 추가로 updated 12-28 — 12-25 또는 12-28 허용
                if "updated: 2026-12-25" not in head and "updated: 2026-12-28" not in head:
                    errors.append(f"{slug}: updated 2026-12-25·12-28 아님")
            elif slug == "basic-pension-2027-january-amount":
                # 153차 12-29 본회의 결과(기초연금법 미상정·계류) 반영으로 updated 12-29 — 12-25·12-29·12-31 허용(166차 12-31 본회의·고시 관측 포함)
                if "updated: 2026-12-25" not in head and "updated: 2026-12-29" not in head and "updated: 2026-12-31" not in head and "updated: 2027-01-01" not in head:
                    errors.append(f"{slug}: updated 2026-12-25·12-29·12-31 아님")
            elif slug == "gift-tax-family-loan-2026-2027":
                # 159차 E-E-A-T 조문 원문 절(상증세법 제41조의4·시행령 제31조의4·제53조) 추가로 updated 12-30 — 12-25 또는 12-30 허용
                if "updated: 2026-12-25" not in head and "updated: 2026-12-30" not in head:
                    errors.append(f"{slug}: updated 2026-12-25·12-30 아님")
            elif "updated: 2026-12-25" not in head:
                errors.append(f"{slug}: updated 2026-12-25 아님")


def check_cycle129_blocks():
    """129차 신설 --- B-2769: '10초 미니 계산' 미적용 계산기 직결 3편에 미니 계산 추가.

    - sme-employment-income-tax-credit-2026: 총급여 3,000만원 청년 → 산출세액 133만 8,750원의
      90%인 120만 4,875원 감면, 4,000만원 → 산출세액 254만 2,500원·한도 200만원,
      월 실수령 221만 2,871원·285만 975원(/tools/take_home/). (139차: 근로소득세액공제 한도를
      소득세법 제59조 제2항의 차등 축소식으로 고쳐 4,000만원 실수령을 285만 975원으로 정정)
    - housing-deduction-2026-comparison: 보증금 2억원·소득 5,000만원·자녀 1명 버팀목 2.90%·
      대출 1억 2,000만원·연 이자 348만원 → 전세대출 공제 139만 2,000원 → 청약과 합쳐
      259만 2,000원 → 15% 구간 42만 7,680원(/tools/jeonse_loan/).
    - earned-child-tax-credit-2026: 홑벌이 1,500만원·자녀 2명 469만 2,000원, 맞벌이 3,000만원·
      자녀 1명 265만 7,000원·재산 1.7억 초과 132만 8,500원, 월 실수령 112만 8,533원
      (/tools/take_home/).
    - 3편 모두 updated 2026-12-25.
    """
    blocks = {
        "sme-employment-income-tax-credit-2026": (
            "/tools/take_home/",
            (
                "10초 미니 계산 — 연봉 3,000만원 청년이면 산출세액 133만 8,750원의 90%인 120만 4,875원, 4,000만원이면 200만원 한도",
                "133만 8,750원",
                "120만 4,875원",
                "254만 2,500원",
                "228만 8,250원",
                "221만 2,871원",
                "285만 975원",
            ),
        ),
        "housing-deduction-2026-comparison": (
            "/tools/jeonse_loan/",
            (
                "10초 미니 계산 — 전세대출 1억 2,000만원의 연 이자 348만원이면 전세 공제 139만 2,000원, 청약과 합쳐 259만 2,000원",
                "348만원",
                "139만 2,000원",
                "259만 2,000원",
                "42만 7,680원",
                "버팀목 일반 2.90%",
            ),
        ),
        "earned-child-tax-credit-2026": (
            "/tools/take_home/",
            (
                "10초 미니 계산 — 홑벌이 총급여 1,500만원·자녀 2명이면 469만 2,000원, 맞벌이 3,000만원·자녀 1명이면 265만 7,000원",
                "469만 2,000원",
                "265만 7,000원",
                "132만 8,500원",
                "112만 8,533원",
                "94만 5,000원",
            ),
        ),
    }
    for slug, (tool, markers) in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 10초 미니 계산 129차: '{marker}' 없음")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", h)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
        elif f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            head_txt = src.read_text(encoding="utf-8")[:700]
            if slug == "sme-employment-income-tax-credit-2026":
                # 139차 연봉 실수령 계산기 근로소득세액공제 한도 정정 반영(2026-12-27), 154차 조문 원문 절(12-29)
                if "updated: 2026-12-25" not in head_txt and "updated: 2026-12-27" not in head_txt and "updated: 2026-12-29" not in head_txt:
                    errors.append(f"{slug}: updated 2026-12-25·12-27·12-29 아님")
            elif slug == "earned-child-tax-credit-2026":
                # 146차 E-E-A-T 조문 원문 절 추가로 updated 12-28 — 12-25 또는 12-28 허용
                if "updated: 2026-12-25" not in head_txt and "updated: 2026-12-28" not in head_txt:
                    errors.append(f"{slug}: updated 2026-12-25·12-28 아님")
            elif "updated: 2026-12-25" not in head_txt:
                errors.append(f"{slug}: updated 2026-12-25 아님")


def check_cycle130_blocks():
    """130차 신설 --- B-2770: '10초 미니 계산' 잔여 계산기 직결 후보 3편에 미니 계산 추가.

    - inheritance-tax-deduction-2026-2027: 성인 자녀 1억원 증여 → 과세표준 5,000만원·
      산출세액 500만원·신고세액공제 15만원 → 증여세 485만원, 혼인·출산 공제를 더하면
      1억 5,000만원까지 0원, 2억원이면 1,940만원(/tools/gift_tax/).
    - newborn-jeonse-loan-vs-guarantee-2026: 소득 5,000만원·보증금 3억원·자녀 1명
      신혼부부전용 버팀목 연 2.60%·2억 4,000만원, 2년 이자 1,248만원 vs 시중은행
      2,222만 4,000원 → 974만 4,000원 차이, 특례 2.20%는 0.40%포인트 낮음
      (/tools/jeonse_loan/).
    - year-end-tax-2026-bulk-service-guide: 총급여 4,000만원·신용카드 1,500만원 → 최저사용
      1,000만원·소득공제 75만원 → 15% 구간 11만 2,500원·12만 3,750원, 체크카드 섞으면
      240만원(/tools/card/).
    - 3편 모두 updated 2026-12-25.
    """
    blocks = {
        "inheritance-tax-deduction-2026-2027": (
            "/tools/gift_tax/",
            (
                "10초 미니 계산 — 성인 자녀에게 1억원 증여하면 485만원, 혼인·출산 공제를 더하면 1억 5,000만원까지 0원",
                "485만원",
                "500만원",
                "15만원",
                "1,940만원",
            ),
        ),
        "newborn-jeonse-loan-vs-guarantee-2026": (
            "/tools/jeonse_loan/",
            (
                "10초 미니 계산 — 소득 5,000만원·보증금 3억원·자녀 1명이면 신혼부부전용 버팀목 연 2.60%·2억 4,000만원, 시중은행보다 2년 이자 974만 4,000원 적음",
                "2.60%",
                "2억 4,000만원",
                "2,222만 4,000원",
                "1,248만원",
                "974만 4,000원",
                "2.20%",
                "0.40%포인트",
            ),
        ),
        "year-end-tax-2026-bulk-service-guide": (
            "/tools/card/",
            (
                "10초 미니 계산 — 총급여 4,000만원·신용카드 1,500만원이면 소득공제 75만원, 15% 구간이면 12만 3,750원",
                "75만원",
                "1,000만원",
                "11만 2,500원",
                "12만 3,750원",
                "240만원",
            ),
        ),
    }
    for slug, (tool, markers) in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 10초 미니 계산 130차: '{marker}' 없음")
        m = re.search(r"<h3[^>]*>10초 미니 계산([\s\S]*?)(?=<h2|<h3|</article>)", h)
        if not m:
            errors.append(f"/{slug}/: '10초 미니 계산' 블록 없음")
        elif f'href="{tool}"' not in m.group(0):
            errors.append(f"/{slug}/: 미니 계산 블록에 {tool} 링크 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            head = src.read_text(encoding="utf-8")[:700]
            # 155차 E-E-A-T 심화(주택도시기금법 제9·26·34조 원문 절)로 newborn updated 12-30 — 12-25·12-26·12-30 허용
            if "updated: 2026-12-25" not in head and "updated: 2026-12-26" not in head and "updated: 2026-12-30" not in head:
                errors.append(f"{slug}: updated 2026-12-25·2026-12-26·12-30 아님")


def check_cycle131_blocks():
    """131차 신설 --- B-2771: 색인 유지 20 안에서 깊이가 얕은 2편 E-E-A-T 심화.

    - kpass-climate-pass-comparison-2026: 모두의카드 가입 순서(카드 발급 → 앱·누리집 →
      회원가입 유효성체크·약관동의·본인인증·주소지·저소득·다자녀 검증 → 카드 등록 → 이용),
      환급 기준(카드 발급·회원가입 및 카드 등록·월 15회 이상), 플러스형 기준금액 표
      (수도권 일반 100,000원 … 특별 지원지역 일반 85,000원), 흔한 실수 다섯 가지,
      FAQ '모두의카드 회원가입은 어디서 하고', 공식 출처 molit.go.kr「모두의카드 안내문」·korea-pass.kr.
    - insurance-renewal-checklist-2026: 보험다모아 화면 순서('개인용 자동차보험료 비교'·
      '실손의료보험(5세대) 비교'·고객센터 1833-5775), 5세대 실손 전환(별도 심사 없이·6개월 안
      철회·3개월 뒤는 보험사고가 없을 때만·재가입 제한)·무사고 할인 10%·선택형 할인 특약·
      계약전환 할인 3년간 50% 예시, 흔한 실수 다섯 가지, FAQ '5세대 실손으로 전환했다가'.
    - 2편 모두 updated 2026-12-26, FAQ 6개 이상.
    """
    blocks = {
        "kpass-climate-pass-comparison-2026": (
            "모두의카드, 카드 발급부터 환급까지 실제로 거치는 순서",
            "카드 발급, 앱·누리집 접속, 회원가입, 카드 등록 뒤 이용 네 단계입니다",
            "모두의카드 유효성체크 → 약관동의 → 본인인증 → 주소지·저소득·다자녀 검증 → 회원정보 입력",
            "031-427-4415",
            "054-459-7441",
            "정액형 플러스형 기준금액은 이렇게 다릅니다",
            "수도권, 일반 100,000원",
            "특별 지원지역, 일반 85,000원",
            "환급이 0원이 되거나 줄어드는 흔한 실수 다섯 가지",
            "모두의카드 발급, 회원가입 및 카드 등록, 월 15회 이상 이용 세 가지",
            "모두의카드 회원가입은 어디서 하고",
            "molit.go.kr/mtc/USR/WPGE0201/m_37187/DTL.jsp",
            "korea-pass.kr",
        ),
        "insurance-renewal-checklist-2026": (
            "보험다모아 자동차보험 조회, 화면에서 누르는 순서",
            "개인용 자동차보험료 비교",
            "실손의료보험(5세대) 비교",
            "1833-5775",
            "5세대 실손 전환, 별도 심사 없이 6개월 안에 되돌릴 수 있습니다",
            "전환은 별도 심사 없이 이뤄집니다",
            "전환 후 3개월 안에는 조건 없이 철회할 수 있지만",
            "상급·종합병원 입원 연간 자기부담 상한 500만원",
            "직전 2년간 특약2 보험금을 받지 않으면 다음 해 보험료 10% 할인",
            "선택형 할인 특약",
            "3년간 50% 할인",
            "갱신에서 돈을 더 내게 되는 흔한 실수 다섯 가지",
            "5세대 실손으로 전환했다가 마음이 바뀌면",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} E-E-A-T 131차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            # 148차 자동차손해배상 보장법 제6조·제8조 원문 절(insurance-renewal)로 updated 12-28 — 12-26 또는 12-28 허용
            if "updated: 2026-12-26" not in st[:700] and "updated: 2026-12-28" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-26 아님")
            if st.count("\n  - q:") < 6:
                errors.append(f"{slug}: FAQ가 6개 미만({st.count(chr(10) + '  - q:')})")


def check_cycle132_blocks():
    """132차 신설 --- B-2772: 색인 유지 20 안에서 깊이가 얕은 2편 E-E-A-T 심화.

    - education-medical-tax-credit-2026: 홈택스 연말정산 간소화 조회·회사 제출 순서
      (열람 전 확인사항 동의, 장려금·연말정산·기부금 → 연말정산간소화 → 소득·세액공제 자료 조회,
      부양가족 자료제공동의 신청/조회/취소, 미성년자녀 신청, 팩스 1544-7020),
      조회되지 않는 의료비 신고센터, 흔한 실수 다섯 가지('소득초과 Y' 표시),
      FAQ '가족의 교육비·의료비가 간소화 화면에 안 보이는데',
      공식 출처 nts.go.kr 보도참고자료(2026. 1. 14.)·call.nts.go.kr Q&A.
    - april-may-2027-calendar-tax-benefit: 부가세 예정고지·예정신고 화면 순서
      (예정고지(부과) 세액 조회, 나의 홈택스 → 납부체납 → 고지내역, 5번 부가세 예정고지 조회,
      부가가치세 과세신고(일반·간이·대리납부), 이대로 신고하기(무실적 신고 포함),
      부가가치세 간편신고, 전자신고세액공제 5,000원), 5월 종합소득세 모두채움·'소득세 신고하기'·
      ARS 1544-9944 06:00~24:00·조기환급 6월 5일, 흔한 실수 다섯 가지,
      FAQ '부가세 예정고지서를 못 받았는데',
      공식 출처 nts.go.kr 보도참고자료(2026. 4. 2.)·부가가치세 신고안내 매뉴얼·보도자료(2026. 4. 29.)·
      call.nts.go.kr 모두채움 신고 안내.
    - 2편 모두 updated 2026-12-26, FAQ 6개 이상, /about/ 공식 출처 링크 550개.
    """
    blocks = {
        "education-medical-tax-credit-2026": (
            "홈택스 연말정산 간소화, 교육비·의료비 자료를 확인해 회사에 내는 순서",
            "연말정산 간소화 자료 열람 전 확인사항",
            "장려금·연말정산·기부금 → 연말정산간소화 → 소득·세액공제 자료 조회",
            "부양가족 자료제공동의 신청/조회/취소",
            "미성년자녀 신청",
            "1544-7020",
            "조회되지 않는 의료비 신고센터",
            "간소화 자료를 그대로 옮겼다가 공제가 줄어드는 흔한 실수 다섯 가지",
            "소득초과 Y",
            "가족의 교육비·의료비가 간소화 화면에 안 보이는데",
            "nts.go.kr/nts/na/ntt/selectNttInfo.do?mi=2201",
            "call.nts.go.kr/call/qna/selectHomeQnaInfo.do?ctgId=CTG11609",
        ),
        "april-may-2027-calendar-tax-benefit": (
            "부가세 예정신고·예정고지, 홈택스에서 실제로 누르는 순서",
            "예정고지(부과) 세액 조회",
            "나의 홈택스 → 납부체납 → 고지내역",
            "5번 부가세 예정고지 조회",
            "부가가치세 과세신고(일반·간이·대리납부)",
            "이대로 신고하기(무실적 신고 포함)",
            "부가가치세 간편신고 → 무실적신고",
            "5,000원의 전자신고세액공제",
            "5월 종합소득세, 모두채움 안내문을 받았다면 화면에서 이렇게",
            "소득세 신고하기",
            "ARS 1544-9944는 06:00~24:00",
            "6월 5일부터 환급금이 들어옵니다",
            "4~5월에 날짜를 놓치기 쉬운 흔한 실수 다섯 가지",
            "부가세 예정고지서를 못 받았는데 4월에 낼 세금이 없나요?",
            "nts.go.kr/nts/na/ntt/selectNttInfo.do?mi=2163",
            "nts.go.kr/comm/nttFileDownload.do?fileKey=46d636c4ff6b4f035a82ab518eabc553",
            "call.nts.go.kr/call/cm/cntnts/cntntsView.do?cntntsId=7053",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} E-E-A-T 132차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-26" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-26 아님")
            if st.count("\n  - q:") < 6:
                errors.append(f"{slug}: FAQ가 6개 미만({st.count(chr(10) + '  - q:')})")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if "552개" not in ahtml and "557개" not in ahtml and "568개" not in ahtml and "576개" not in ahtml and "578개" not in ahtml and "584개" not in ahtml and "598개" not in ahtml and "605개" not in ahtml and "611개" not in ahtml and "622개" not in ahtml and "638개" not in ahtml and "805개" not in ahtml:
            errors.append("/about/: 공식 출처 링크 552개·557개 아님")


def check_cycle133_blocks():
    """133차 신설 --- B-2773: 색인 유지 20 안에서 깊이가 얕은 2편 E-E-A-T 심화.

    - didimdol-vs-newborn-special-loan-2026: 기금e든든 온라인 신청과 이용절차 5단계
      (대출 조건 확인 → 대출 상담·금액 산정 → 자격·소득·자산·담보물 심사 → 대출 승인 → 대출금 수령),
      이용 은행 7곳(부산은행·iM뱅크는 부산울산경남·대구경북), 신청시기(등기 전 원칙, 등기 뒤
      3개월 이내, 1주택 대환대출 제한 없음), 준비서류 다섯 묶음(신분증, 주민등록등본,
      건강보험자격득실 확인서, 소득금액증명원 등, 등기사항전부증명서·매매계약서·인감증명서),
      콜센터 1566-9009·자산심사 상담 1551-3119, 되돌리기 어려운 실수 다섯 가지(등기 후 신청,
      온라인 신청으로 끝났다는 착각, 실거주 의무 1개월·2년, 1주택 유지 의무 6개월 내 처분,
      대출계약 철회 14일), FAQ '디딤돌대출은 언제까지, 어디서 신청하나요?',
      공식 출처 주택도시기금 이용절차 및 제출서류(FP05030102.jsp).
    - health-insurance-premium-cut-2026: 건강보험25시 앱·누리집에서 소득 조정 신청 순서
      (민원서비스 → 서비스찾기, 통합검색창에 '소득 조정', '신청하기'·본인인증, 증빙서류 없이
      접수·실시간 소득 RTI, 신청·접수·검토·처리), 12월 조정 신청에서 막히는 흔한 실수 다섯 가지
      (12월 납부마감일, 소득이 늘어난 경우, 조정은 확정이 아님, 소득금액증명은 7~10월만,
      취소 90일), FAQ '소득 조정을 온라인으로 신청하면 증빙서류를 안 내도 되나요?',
      공식 출처 국민건강보험 「소득 조정·정산 신청 및 조회」·장기요양 시행령 12월 29일 공포(대통령령 제37003호).
    - 2편 모두 updated 2026-12-26(150차 12-29 허용), FAQ 6개 이상, /about/ 공식 출처 링크 552개.
    """
    blocks = {
        "didimdol-vs-newborn-special-loan-2026": (
            "기금e든든으로 디딤돌·신생아 특례 신청, 실제로 거치는 순서",
            "기금e든든 홈페이지(enhuf.molit.go.kr)에서 합니다",
            "기금포털이나 은행 상담으로 소득·순자산·주택가격",
            "부산은행과 iM뱅크는 주민등록상 주소지와 취급 지점이 부산울산경남, 대구경북에 있어야 합니다",
            "자격심사, 소득심사, 자산심사, 담보물심사를 차례로 거칩니다",
            "이전등기 접수일로부터 3개월 이내까지 신청할 수 있습니다",
            "1566-9009",
            "1551-3119",
            "준비서류는 다섯 묶음입니다",
            "건강보험자격득실 확인서",
            "등기사항전부증명서, 매매계약서(또는 분양계약서), 인감증명서",
            "심사 과정에서 서류를 더 요청받을 수 있습니다",
            "디딤돌대출 신청에서 되돌리기 어려운 실수 다섯 가지",
            "입주 시기와 실거주 의무를 놓친다",
            "1주택 유지 의무가 있어 추가주택 취득이 확인되면 6개월 이내에 처분해야 합니다",
            "대출계약을 되돌릴 기한 14일을 지난다",
            "디딤돌대출은 언제까지, 어디서 신청하나요?",
            "FP05030102.jsp",
        ),
        "health-insurance-premium-cut-2026": (
            "건강보험25시 앱·누리집에서 소득 조정 신청, 실제로 누르는 순서",
            "민원서비스 → 서비스찾기에서 '소득 조정·정산 신청 및 조회'를 엽니다",
            "통합검색창에 '소득 조정'을 입력해",
            "'신청하기'를 누르고 본인인증을 거쳐 조정 사유를 고릅니다",
            "증빙서류 없이 신청할 수 있습니다",
            "실시간 소득(RTI)",
            "신청, 접수, 검토, 처리 순서로 진행되고",
            "12월 조정 신청에서 막히는 흔한 실수 다섯 가지",
            "12월 납부마감일을 넘겨 신청한다",
            "소득금액증명으로 12월에 신청한다",
            "90일이 지나 취소를 시도한다",
            "소득 조정을 온라인으로 신청하면 증빙서류를 안 내도 되나요?",
            "nhis.or.kr/nhis/minwon/minwonServiceBoard.do?articleNo=10945804",
            "2026년 12월 29일 대통령령 제37003호로 공포돼 2027년 1월 1일부터 시행됩니다",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} E-E-A-T 133차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-26" not in st[:700] and "updated: 2026-12-29" not in st[:700] and "updated: 2026-12-30" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-26 아님")
            if st.count("\n  - q:") < 6:
                errors.append(f"{slug}: FAQ가 6개 미만({st.count(chr(10) + '  - q:')})")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if "552개" not in ahtml and "557개" not in ahtml and "568개" not in ahtml and "576개" not in ahtml and "578개" not in ahtml and "584개" not in ahtml and "598개" not in ahtml and "605개" not in ahtml and "611개" not in ahtml and "622개" not in ahtml and "638개" not in ahtml and "805개" not in ahtml:
            errors.append("/about/: 공식 출처 링크 552개·557개 아님")


def check_cycle134_blocks():
    """134차 신설 --- B-2774: 색인 유지 20 안에서 깊이가 얕은 2편 E-E-A-T 심화 + 사실 정정 2건.

    - retirement-pension-withdrawal-tax-2027: IRP 중도인출(근로자퇴직급여 보장법 시행령 제18조
      제2항, 7가지)과 세법상 '연금수령' 인정(소득세법 시행령 제20조의2, 3개월 이상 요양·
      15일 이상 입원·천재지변·사망·해외이주·파산·개인회생)을 나눠 적음. 주택 구입·전세보증금
      인출은 연금외수령(퇴직소득세 100%·기타소득세 16.5%)으로 정정. 요양 인출 한도(시행규칙
      제11조의2: 150만원×휴직월수+200만원), 국세청 연금계좌 인출순서(과세제외 금액 →
      이연퇴직소득 → 과세금액), 계좌 이체 예외, 배우자 승계(사망일이 속한 달의 말일부터 6개월),
      흔한 실수 5, FAQ 'IRP에서 주택 구입이나 전세보증금으로 중도인출하면 세금이 어떻게 붙나요?',
      공식 출처 소득세법 시행령·근로자퇴직급여 보장법 시행령·금융감독원 통합연금포털.
    - isa-tax-free-2026-2027: 3년 전 중도해지 추징의 예외(사망·해외이주, 해지일 전 6개월 이내
      천재지변·퇴직·사업장 폐업·3개월 이상 입원치료나 요양·금융회사 영업정지), 특별해지사유신고서
      (시행규칙 별지 제58호의3서식)와 증빙, 납입금 합계 초과 인출의 중도해지 간주, 만기 전환
      60일·연 1,800만원 납입한도·3년 경과 후 만기 간주, 흔한 실수 5,
      FAQ 'ISA를 3년 안에 깨면 세금은 얼마나 추징되나요?', 시행령 조문 번호 제93조의4로 정정.
    - 2편 모두 updated 2026-12-26, FAQ 6개 이상, /about/ 공식 출처 링크 557개·공개 정정 22건.
    """
    blocks = {
        "retirement-pension-withdrawal-tax-2027": (
            "IRP 중도인출과 세법상 '연금수령' 인정은 사유가 다릅니다",
            "근로자퇴직급여 보장법 시행령 제18조 제2항",
            "1,000분의 125",
            "소득세법 시행령 제20조의2",
            "15일 이상 입원 치료가 필요한 피해",
            "의료비연금계좌로 지정할 수 있습니다",
            "소득세법 시행규칙 제11조의2",
            "연금외수령으로 봅니다",
            "IRP에서 돈을 꺼낼 때 빠지는 순서와 계좌 이체",
            "과세제외 금액",
            "배우자가 연금계좌를 승계할 때 — 사망일이 속한 달의 말일부터 6개월",
            "연금계좌에서 꺼낼 때 되돌리기 어려운 실수 다섯 가지",
            "IRP에서 주택 구입이나 전세보증금으로 중도인출하면 세금이 어떻게 붙나요?",
            "fss.or.kr/fss/main/contents.do?menuNo=201003",
        ),
        "isa-tax-free-2026-2027": (
            "ISA를 3년 못 채우고 깨야 할 때 — 추징을 피하는 부득이한 사유",
            "해지일 전 6개월 이내에 생긴 사유",
            "특별해지사유신고서와 준비서류",
            "별지 제58호의3서식",
            "자연재해 피해사실확인서",
            "3년 전이라도 깨지는 경우 — 이익을 꺼내면 그날이 해지일",
            "투자원금부터 꺼낸 것으로 봅니다",
            "만기 전환이 막히는 지점 — 60일, 전환금액은 1,800만원 한도와 별도",
            "제40조의2 제2항 제1호 나목",
            "전환금액은 1,800만원 한도와 별도로 더해집니다",
            "ISA에서 되돌리기 어려운 실수 다섯 가지",
            "ISA를 3년 안에 깨면 세금은 얼마나 추징되나요?",
            "제93조의4",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} E-E-A-T 134차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-26" not in st[:700] and "updated: 2026-12-28" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-26 아님")
            if st.count("\n  - q:") < 6:
                errors.append(f"{slug}: FAQ가 6개 미만({st.count(chr(10) + '  - q:')})")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if "557개" not in ahtml and "568개" not in ahtml and "576개" not in ahtml and "578개" not in ahtml and "584개" not in ahtml and "598개" not in ahtml and "605개" not in ahtml and "611개" not in ahtml and "622개" not in ahtml and "638개" not in ahtml and "805개" not in ahtml:
            errors.append("/about/: 공식 출처 링크 557개 아님")
        if "22건" not in ahtml and "25건" not in ahtml and "26건" not in ahtml and "27건" not in ahtml and "28건" not in ahtml and "29건" not in ahtml and "32건" not in ahtml:
            errors.append("/about/: 공개 정정 기록 22건 아님")
        if "소득세법 시행령 제20조의2" not in ahtml:
            errors.append("/about/: 정정 기록(퇴직연금 IRP 중도인출·연금수령 구분) 없음")
        if "시행령 제18조)일 뿐 세법상 연금수령으로 인정되는" not in ahtml:
            errors.append("/about/: 정정 기록(IRP 중도인출 문구) 없음")


def check_cycle135_blocks():
    """135차 신설 --- B-2775: 색인 유지 20 안에서 깊이가 얕은 2편 E-E-A-T 심화 + 사실 정정 3건.

    - inheritance-tax-deduction-2026-2027: 홈택스 상속세 전자신고 순서(세금신고→상속세 신고→
      일반신고, 맞춤신고 찾기, 다섯 단계 입력, 필수 제출서류 부표1~4·부표3의2, 신고 관할),
      분납(1천만원 초과·시행령 제66조 제2항: 2천만원 이하 1천만원 초과분·초과 50% 이하)·
      연부연납(제71조: 2천만원 초과·담보, 일반 10년·가업 20년, 가산금)·물납(제73조: 3요건),
      흔한 실수 5, FAQ '상속세를 한 번에 다 낼 돈이 없으면 어떻게 하나요?'.
      정정: 분납 '2억원 초과~10억원 2개월·50% 6개월' → 1천만원 초과·기한 후 2개월.
      정정: 배우자상속재산분할기한 6개월 → 9개월(제19조 제2항).
    - june-july-2027-calendar-tax-benefit: 홈택스 성실신고 종합소득세 경로(세금신고→종합소득세
      신고→신고서 선택, 정기신고 작성→신고서 작성 및 제출→지방소득세 신고하기), 해외금융계좌·
      해외신탁 경로(증명·등록·신청·사업장현황→소득·법인세 관련 신청·신고→해외금융계좌 신고),
      신고기준일(매월 말일 잔액 합계가 가장 큰 날), 별지 제45호·제51호의2, 흔한 실수 5,
      FAQ '해외금융계좌 신고, 작년에 했으면 올해는 안 해도 되나요?'.
      정정: 해외신탁 '2026년 보유분부터' → 2025년 보유분부터 신고 대상.
    - 2편 모두 updated 2026-12-26, FAQ 6개 이상, /about/ 공식 출처 링크 568개·공개 정정 25건.
    """
    blocks = {
        "inheritance-tax-deduction-2026-2027": (
            "상속세 신고, 홈택스에서 실제로 누르는 순서",
            "세금신고 → 상속세 신고 → 일반신고",
            "상속세 정기 신고하기",
            "상속세 과세가액 계산명세서(부표1)",
            "배우자 상속공제 명세서(부표3의2)",
            "신고기한 만료 14일 전까지",
            "상속세를 한 번에 내기 어려울 때 — 분납·연부연납·물납",
            "납부기한이 지난 날부터 2개월 안에 일부를 나눠 낼 수 있습니다",
            "허가일부터 20년",
            "연부연납 가산금",
            "금융재산 가액을 초과하는 세 요건",
            "상속세 신고에서 되돌리기 어려운 실수 다섯 가지",
            "배우자상속재산분할기한",
            "상속세 및 증여세법 제19조 제2항",
            "상속세를 한 번에 다 낼 돈이 없으면 어떻게 하나요?",
            "selectNttInfo.do?nttSn=1346289",
            "cntntsId=7722",
        ),
        "june-july-2027-calendar-tax-benefit": (
            "6월에 홈택스에서 실제로 누르는 순서 — 성실신고 종소세와 해외금융계좌",
            "세금신고 → 종합소득세 신고 → 신고서 선택, 정기신고 작성",
            "신고도움 서비스에서 내 신고유형",
            "해외금융계좌·해외신탁 신고 — 홈택스 경로와 신고기준일",
            "증명·등록·신청·사업장현황",
            "소득·법인세 관련 신청·신고",
            "해외신탁명세서 → 신청하기",
            "별지 제51호의2",
            "6~7월에 되돌리기 어려운 실수 다섯 가지",
            "매월 말일 잔액 합계가 가장 큰 날",
            "2025년 보유분부터 해외금융계좌와 함께 신고 대상",
            "제81조의2",
            "해외금융계좌 신고, 작년에 했으면 올해는 안 해도 되나요?",
            "selectNttInfo.do?nttSn=1352026",
            "cntntsId=238910",
            "cntntsId=7672",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} E-E-A-T 135차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-26" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-26 아님")
            if st.count("\n  - q:") < 6:
                errors.append(f"{slug}: FAQ가 6개 미만({st.count(chr(10) + '  - q:')})")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if "568개" not in ahtml and "576개" not in ahtml and "578개" not in ahtml and "584개" not in ahtml and "598개" not in ahtml and "605개" not in ahtml and "611개" not in ahtml and "622개" not in ahtml and "638개" not in ahtml and "805개" not in ahtml:
            errors.append("/about/: 공식 출처 링크 568개·576개·578개 아님")
        if "25건" not in ahtml and "26건" not in ahtml and "27건" not in ahtml and "28건" not in ahtml and "29건" not in ahtml and "32건" not in ahtml:
            errors.append("/about/: 공개 정정 기록 25건 아님")
        if "배우자상속재산분할기한은 신고기한 다음 날부터 9개월" not in ahtml:
            errors.append("/about/: 정정 기록(배우자상속재산분할기한 9개월) 없음")
        if "제70조 제2항과 시행령 제66조 제2항의 분납" not in ahtml:
            errors.append("/about/: 정정 기록(상속세 분납 요건) 없음")
        if "해외신탁 신고는 2025년 보유분부터 시작됐고" not in ahtml:
            errors.append("/about/: 정정 기록(해외신탁 2025년 보유분부터) 없음")


def check_cycle136_blocks():
    """136차 신설 --- B-2776: 색인 유지 20 안에서 깊이가 얕은 2편 E-E-A-T 심화(공식 원문 대조).

    - credit-score-dsr-loan-rate-2026: 신용정보법 제38조 원문으로 열람·정정청구 절차(본인 확인 후
      열람 청구, 사실과 다른 정보 정정 청구, 제공·이용 중단 후 조사·삭제·정정, 최근 6개월 이내
      제공받은 자에 통지, 7일 이내 처리결과 통지, 이의 시 금융위 시정 요청, 제38조의2 신용조회사실
      통지 요청·제38조의3 삭제 요구). 은행연합회 스트레스금리 공시(공시일 2026. 6. 30.)의 대출유형별
      실제 적용값(변동형·혼합형 2.40~1.20%·주기형 1.20~0.60%, 신용대출 만기 5년 이상 고정 미적용·
      3~5년 고정 0.90%, 오피스텔 주담대 준용)과 산출근거(5.64%−4.46%=1.18% → 하한 1.5%).
      흔한 실수 5, FAQ '신용점수가 사실과 다른데 어디에 정정을 요청하나요?'.
    - mid-year-resignation-tax-refund-2026: 국세청 「근로소득 신고」 전자신고 안내의 홈택스 경로·
      버튼(세금신고 → 종합소득세 신고 → 근로소득 신고 → 정기신고, 연말정산 불러오기, 근무처별
      소득명세자료, 문답형 인적공제, 계산하기·불러오기·적용하기, 위택스 통보 동의·지방소득세 신고
      이동). 소득세법 제137조·제138조·제140조·제143조·제70조·제73조 조문 링크, 국세상담센터
      중도퇴사자 안내. 흔한 실수 5(공제신고서 미제출, 전 직장 원천징수영수증 미제출, 제45조의2
      제5항 기산점, 위택스 지방소득세 누락, 분할 원천징수는 다음 연도 2~4월 급여 있는 경우),
      FAQ '전 직장 원천징수영수증을 잃어버렸는데 5월에 신고할 수 있나요?'.
    - 2편 모두 updated 2026-12-26, FAQ 6개 이상, /about/ 공식 출처 링크 576개·공개 정정 25건.
    """
    blocks = {
        "credit-score-dsr-loan-rate-2026": (
            "신용점수가 사실과 다르면 — 열람·정정청구 절차와 7일 통지",
            "신용정보의 이용 및 보호에 관한 법률 제38조",
            "처리결과를 7일 이내에 알려야 하고",
            "제38조의2",
            "신용조회사실을 통지해 달라",
            "스트레스 금리, 대출 유형별로 실제 적용되는 값 — 은행연합회 공시",
            "고정금리기간이 대출만기의 30% 미만이면 수도권 2.40%",
            "만기 3년 이상~5년 미만 고정금리는 산출 금리의 60%(0.90%)",
            "5.64%(2022년 12월)",
            "신용점수·DSR에서 되돌리기 어려운 실수 다섯 가지",
            "신용점수가 사실과 다른데 어디에 정정을 요청하나요?",
        ),
        "mid-year-resignation-tax-refund-2026": (
            "5월 종합소득세 신고, 홈택스에서 실제로 누르는 순서 — 중도퇴사자",
            "종합소득세신고(모두채움·일반·근로·분리과세·종교인포함 및 중간예납·토지등매매차익)",
            "귀속연도 아래 [연말정산 불러오기]",
            "근무처별 소득명세자료",
            "문답형 팝업",
            "[개인정보 지방자치단체(위택스) 통보 제공동의]",
            "중도퇴사 정산에서 되돌리기 어려운 실수 다섯 가지",
            "다음 연도 2~4월분 급여가 있을 때 이야기",
            "전 직장 원천징수영수증을 잃어버렸는데 5월에 신고할 수 있나요?",
            "nttFileDownload.do?fileKey=05c9f95e8ba7a0317f6285d756964a4e",
            "cntntsId=7054",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} E-E-A-T 136차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            # 164차 스트레스 금리 2027년 상반기 공시 반영(credit-score)으로 updated 12-31 허용
            if "updated: 2026-12-26" not in st[:700] and "updated: 2026-12-31" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-26 아님")
            if st.count("\n  - q:") < 6:
                errors.append(f"{slug}: FAQ가 6개 미만({st.count(chr(10) + '  - q:')})")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if "576개" not in ahtml and "578개" not in ahtml and "584개" not in ahtml and "598개" not in ahtml and "605개" not in ahtml and "611개" not in ahtml and "622개" not in ahtml and "638개" not in ahtml and "805개" not in ahtml:
            errors.append("/about/: 공식 출처 링크 576개·578개·584개 아님")
        if "25건" not in ahtml and "26건" not in ahtml and "27건" not in ahtml and "28건" not in ahtml and "29건" not in ahtml and "32건" not in ahtml:
            errors.append("/about/: 공개 정정 기록 25건 아님")


def check_cycle137_blocks():
    """137차 신설 --- B-2778: E-E-A-T 심화 — 연금저축·IRP 세액공제 글에 2027년 1월 1일 시행
    소득세법 개정(법률 제22151호, 2026-12-22 공포)을 공식 조문으로 반영.

    - pension-savings-irp-tax-credit-2026: 새 H2 '2027년 1월 1일부터 — 청년 퇴직연금 15%,
      ISA 전환 3년 합산 300만원'과 H3 '12월에 넣을까, 1월로 넘길까'.
      '청년 퇴직연금계좌 15%'(부칙 제10조 제1항 — 시행 이후 퇴직연금계좌 납입분부터)·
      '연금저축계좌 납입액은 그대로'·'청년 기준은 아직 시행령 전'·
      '생산적금융 ISA도 연금계좌 전환 대상'(조특법 제91조의29)·
      'ISA 전환 추가 한도는 직전 2개 과세기간 합산 300만원'(제59조의3 제4항)·
      '2026년 한도가 남아 있다면 12월 31일 먼저'·'만기일부터 60일 이내(시행령 제118조의2 제3항)'.
      FAQ '2027년부터 청년 퇴직연금계좌의 세액공제율이 16.5%'(5→6개),
      공식 링크 3개(소득세법 제59조의3 조문, 시행령 제118조의2·제118조의3, 조세특례제한법 제91조의29),
      확인일 2026년 12월 27일.
    - updated 2026-12-27, FAQ 6개, /about/ 공식 출처 링크 578개·공개 정정 25건.
    """
    slug = "pension-savings-irp-tax-credit-2026"
    markers = (
        "2027년 1월 1일부터 — 청년 퇴직연금 15%, ISA 전환 3년 합산 300만원",
        "청년 퇴직연금계좌 15%",
        "부칙 제10조",
        "연금저축계좌 납입액은 그대로",
        "청년 기준은 아직 시행령 전",
        "생산적금융 ISA도 연금계좌 전환 대상",
        "ISA 전환 추가 한도는 직전 2개 과세기간 합산 300만원",
        "12월에 넣을까, 1월로 넘길까",
        "2026년 한도가 남아 있다면 12월 31일 먼저",
        "만기일부터 60일 이내(시행령 제118조의2 제3항)",
        "2027년부터 청년 퇴직연금계좌의 세액공제율이 16.5%",
        "제91조의29",
        "2026년 12월 27일",
    )
    page = DIST / slug / "index.html"
    if not page.exists():
        errors.append(f"/{slug}/ 없음")
        return
    h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
    for marker in markers:
        if marker not in h:
            errors.append(f"{slug} E-E-A-T 137차: '{marker}' 없음")
    src = ROOT / "posts" / f"{slug}.md"
    if src.exists():
        st = src.read_text(encoding="utf-8")
        if "updated: 2026-12-27" not in st[:700] and "updated: 2026-12-28" not in st[:700] and "updated: 2026-12-30" not in st[:700]:
            errors.append(f"{slug}: updated 2026-12-27·12-28 아님")
        if st.count("\n  - q:") < 6:
            errors.append(f"{slug}: FAQ가 6개 미만({st.count(chr(10) + '  - q:')})")
        sources = st.split("## 확인한 자료", 1)[-1]
        for link in ("law.go.kr/법령/소득세법/제59조의3", "law.go.kr/법령/소득세법시행령/제118조의2", "law.go.kr/법령/조세특례제한법/제91조의29"):
            if link not in sources:
                errors.append(f"{slug} E-E-A-T 137차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if "578개" not in ahtml and "584개" not in ahtml and "598개" not in ahtml and "605개" not in ahtml and "611개" not in ahtml and "622개" not in ahtml and "638개" not in ahtml and "805개" not in ahtml:
            errors.append("/about/: 공식 출처 링크 578개·584개 아님")
        if "25건" not in ahtml and "26건" not in ahtml and "27건" not in ahtml and "28건" not in ahtml and "29건" not in ahtml and "32건" not in ahtml:
            errors.append("/about/: 공개 정정 기록 25건 아님")


def check_cycle138_blocks():
    """138차 신설 --- B-2778: 노출 상위 2편 E-E-A-T 심화(공식 조문 대조).

    - tax-payment-card-fee-2026(노출 20, 최다):
      새 H2 '세금·공과금이 소득공제에서 빠지는 근거 — 조세특례제한법 시행령 제121조의2'
      (제126조의2·시행령 제121조의2 제6항 제1호 보험료와 연금보험료, 제3호 국세·지방세와 공과금,
      그 밖의 제외 항목 제4호·제5호·제9호·제10호의2·제11호·제12호)와
      새 H2 '카드로 낸 세금을 잘못 냈다면 — 취소가 아니라 국세환급금'
      (국세기본법 제51조 즉시 결정·먼저 충당·30일 안 지급·20만원 이하, 제52조 국세환급가산금 연 3.1%,
      정부24 미환급금 조회). FAQ 1 추가(6→7), 공식 링크 4개(조특법 시행령 제121조의2,
      국세기본법 제51조·제52조, 정부24 미환급금 조회), 확인일 2026년 12월 27일, updated 12-27.
    - year-end-tax-deduction-limits-2026:
      새 H2 '2027년 1월 1일부터 오르는 한도 — 2028년 초 연말정산에 처음'
      (조특법 제95조의2 월세 한도 1,400만원·청년 17%(2027-01-01~2029-12-31 지급분),
      소득세법 제50조 기본공제 소득 요건 300만원·총급여 750만원, 제59조의3 청년 퇴직연금 15%,
      부칙(법률 제21548호) 제2조 자녀세액공제 나이 2027년 10세 이상). FAQ 1 추가(5→6),
      공식 링크 2개(소득세법 제50조·제59조의2 조문), 확인일 2026년 12월 27일 추가, updated 12-27.
    - /about/: 공식 출처 링크 584개·공개 정정 25건.
    """
    blocks = {
        "tax-payment-card-fee-2026": (
            "세금·공과금이 소득공제에서 빠지는 근거 — 조세특례제한법 시행령 제121조의2",
            "포함하지 않는 금액",
            "제1호 — 보험료와 연금보험료",
            "제3호 — 국세·지방세와 공과금",
            "그 밖의 제외 항목",
            "카드로 낸 세금을 잘못 냈다면 — 취소가 아니라 국세환급금",
            "즉시 결정",
            "먼저 충당",
            "30일 안 지급",
            "국세환급가산금",
            "연 3.1%",
            "20만원 이하",
            "정부24 '미환급금 조회'",
            "카드로 낸 국세를 취소하고 다른 카드로 다시 낼 수 있나요?",
            "2026년 12월 27일",
        ),
        "year-end-tax-deduction-limits-2026": (
            "2027년 1월 1일부터 오르는 한도 — 2028년 초 연말정산에 처음",
            "월세 세액공제 한도 1,400만원",
            "2027년 1월 1일부터 2029년 12월 31일까지",
            "부양가족 기본공제 소득 요건 300만원",
            "청년 퇴직연금계좌 세액공제율 15%",
            "자녀세액공제 나이 2027년은 10세 이상",
            "2027년에 내는 월세부터 한도가 오른다는데",
            "12월 27일 추가 확인",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} E-E-A-T 138차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-27" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-27 아님")
            if st.count("\n  - q:") < 6:
                errors.append(f"{slug}: FAQ가 6개 미만({st.count(chr(10) + '  - q:')})")
            sources = st.split("## 확인한 자료", 1)[-1]
            links = {
                "tax-payment-card-fee-2026": (
                    "law.go.kr/법령/조세특례제한법%20시행령/제121조의2",
                    "law.go.kr/법령/국세기본법/제51조",
                    "law.go.kr/법령/국세기본법/제52조",
                    "gov.kr/portal/service/serviceInfo/174100000054",
                ),
                "year-end-tax-deduction-limits-2026": (
                    "law.go.kr/법령/소득세법/제50조",
                    "law.go.kr/법령/소득세법/제59조의2",
                ),
            }[slug]
            for link in links:
                if link not in sources:
                    errors.append(f"{slug} E-E-A-T 138차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if "584개" not in ahtml and "598개" not in ahtml and "605개" not in ahtml and "611개" not in ahtml and "622개" not in ahtml and "638개" not in ahtml and "805개" not in ahtml:
            errors.append("/about/: 공식 출처 링크 584개 아님")
        if "25건" not in ahtml and "26건" not in ahtml and "27건" not in ahtml and "28건" not in ahtml and "29건" not in ahtml and "32건" not in ahtml:
            errors.append("/about/: 공개 정정 기록 25건 아님")


def check_cycle139_blocks():
    """139차 신설 --- B-2779: 근로소득세액공제 한도 사실 정정(소득세법 제59조 제2항 차등 축소) + E-E-A-T 조문 절.

    - 138차까지 연봉 실수령 글·계산기·차트가 '총급여 7,000만원을 1원이라도 넘기면 한도가 66만원에서
      50만원으로 떨어진다(실수령 −17만 6,000원)'고 적었다. 소득세법 제59조 제2항(2022.12.31 개정)은
      3,300만원 초과 7,000만원 이하 74만원 − (총급여 − 3,300만원)×0.008(최소 66만원),
      7,000만원 초과 1억 2,000만원 이하 66만원 − (총급여 − 7,000만원)×0.5(최소 50만원),
      1억 2,000만원 초과 50만원 − (총급여 − 1억 2,000만원)×0.5(최소 20만원)의 차등 축소다.
      (계산기 wcLimit, 미니 계산 3편 — four-insurances 3,600만·wage-total 3,900만·sme 4,000만, 차트 2종,
      /about/ 공개 정정 26건, 식대 비과세 근거를 시행령 제17조의2→소득세법 제12조 제3호 러목)
    - salary-take-home-2026-2027: 새 H2 '숫자의 근거 — 소득세법 제47조·제59조와 4대보험료율 조문',
      차트 alt 285만 1,000원, 표 4,000만원 285만 975원·284만 3,106원, updated 12-27.
    - /about/: 공식 출처 링크 598개·공개 정정 26건·자동 테스트 1,779건.
    """
    pages = {
        "salary-take-home-2026-2027": (
            "숫자의 근거 — 소득세법 제47조·제59조와 4대보험료율 조문",
            "근로소득세액공제 한도는 2023년부터 경계에서 단번에 떨어지지 않고 1원마다 0.5원씩 줄어드는 구조입니다",
            "7,032만원에 50만원",
            "1억 2,060만원에 20만원",
            "4,000만원이면 한도가 68만 4,000원입니다",
            "285만 975원",
            "283만 9,772원",
            "소득세법 제12조 제3호 러목",
            "제47조 제1항",
            "제59조 제2항 제3호·제4호",
            "국민연금법 제88조 제3항",
            "국민건강보험법 제73조 제1항·제76조 제1항",
            "노인장기요양보험법 제9조",
            "지방세법 제103조의15 제1항",
            "2026년 12월 27일 재확인·정정",
        ),
        "four-insurances-rates-2027": ("259만 7,104원", "258만 7,021원", "월 1만 82원 감소"),
        "wage-total-report-2027-four-insurances": ("278만 7,507원", "277만 6,585원"),
        "sme-employment-income-tax-credit-2026": ("285만 975원",),
    }
    for slug, markers in pages.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 139차 정정: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            head = src.read_text(encoding="utf-8")[:700]
            if slug == "wage-total-report-2027-four-insurances":
                # 146차 E-E-A-T 조문 원문 절·가산금 정정으로 updated 12-28, 150차 장기요양 시행령 공포 반영으로 12-29 — 12-27·12-28·12-29 허용
                # 162차 고용보험 2.0% 반영으로 updated 12-31 — 함께 허용
                if all(f"updated: 2026-{d}" not in head for d in ("12-27", "12-28", "12-29", "12-31")):
                    errors.append(f"{slug}: updated 2026-12-27·12-28·12-31 아님")
            elif slug in ("salary-take-home-2026-2027", "four-insurances-rates-2027", "sme-employment-income-tax-credit-2026"):
                # 150차 장기요양 시행령 공포(12-29) 반영으로 updated 12-29, 154차 sme 조문 원문 절(12-29) — 12-27 또는 12-29 허용
                if "updated: 2026-12-27" not in head and "updated: 2026-12-29" not in head and "updated: 2026-12-31" not in head:
                    errors.append(f"{slug}: updated 2026-12-27 아님")
            elif "updated: 2026-12-27" not in head:
                errors.append(f"{slug}: updated 2026-12-27 아님")
    chart = ROOT / "assets" / "charts" / "takehome-by-salary-2026.svg"
    if chart.exists() and "285.1만원" not in chart.read_text(encoding="utf-8"):
        errors.append("139차 차트 takehome-by-salary-2026.svg: 4,000만원 285.1만원 아님")
    chart2 = ROOT / "assets" / "charts" / "salary-marginal-keep.svg"
    if chart2.exists():
        c2 = chart2.read_text(encoding="utf-8")
        if "32만원에 걸쳐" not in c2:
            errors.append("139차 차트 salary-marginal-keep.svg: '32만원에 걸쳐' 없음")
        if "1원이라도 넘기면" in c2:
            errors.append("139차 차트 salary-marginal-keep.svg: 옛 문구 '1원이라도 넘기면' 남음")
    sal = DIST / "salary-take-home-2026-2027" / "index.html"
    if sal.exists():
        h = sal.read_text(encoding="utf-8").replace("\u00a0", " ")
        for gone in ("1원이라도 넘기면", "284만 8,775원", "284만 906원", "69,999,999원", "소득세법 시행령 제17조의2"):  # 옛 서술·옛 숫자
            if gone in h:
                errors.append(f"salary-take-home-2026-2027 139차 정정: 옛 문구 '{gone}' 남음")
    tool = DIST / "tools" / "take_home" / "index.html"
    if tool.exists():
        h = tool.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("1원당 0.5원씩", "7,000만~7,032만원", "1억 2,000만~1억 2,060만원", "제12조 제3호 러목"):
            if marker not in h:
                errors.append(f"/tools/take_home/: 139차 정정 '{marker}' 없음")
        for gone in ("1원이라도 넘기면", "시행령 제17조의2"):
            if gone in h:
                errors.append(f"/tools/take_home/: 139차 정정 옛 문구 '{gone}' 남음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if "598개" not in ahtml and "605개" not in ahtml and "611개" not in ahtml and "622개" not in ahtml and "638개" not in ahtml and "805개" not in ahtml:
            errors.append("/about/: 공식 출처 링크 598개 아님")
        if "28건" not in ahtml and "29건" not in ahtml and "32건" not in ahtml:
            errors.append("/about/: 공개 정정 기록 28건·29건 아님")
        if "1,851건" not in ahtml:
            errors.append("/about/: 자동 테스트 1,851건 아님")
        if "7,032만원에 50만원" not in ahtml:
            errors.append("/about/: 12-27 정정 행 없음")


def check_cycle140_blocks():
    """140차 신설 --- B-2780: E-E-A-T 심화 2편 — 공식 조문·보도자료 원문 대조.

    - expiring-points-miles-december-2026(노출 15, 12-31 시즌): 새 H2
      '카드포인트 소멸, 약관만의 문제가 아닙니다 — 여신전문금융업법 제68조·표준약관'
      (제2조 제5호의4 정의, 상법 제64조 5년, 표준약관 제15조 소멸 6개월 전부터 매월 통지·해지 시 유지,
      제68조 제2·3항 기부금관리재단 기부·1개월 전 통지, 시행령 제23조의2 5만원·30일 이의로 동의 간주)와
      새 H2 '2025년 11월 금융감독원 개선안 — 지금 카드사에서 이렇게 적용됩니다'
      (전업 8개사 자동사용·65세 이상 기본 적용 2026년 1월 안내→2월부터 순차·명세서 원스톱·소멸 1개월·1주 전 등
      문자·알림톡 안내·고령층 소멸액 2020년 108억→2024년 150억원·수수료·CVC·비밀번호 불필요). FAQ 1 추가(7→8),
      공식 링크 6개(여전법 제2조·제68조, 시행령 제23조의2, 상법 제64조, 금융위 2021-01-05, 금감원 2025-11-17), updated 12-27.
    - freelancer-income-tax-2027-refund-expense-rate(노출 4): 새 H2
      '2027년 1월 1일 지급분부터 원천징수 3.3% → 2.2% — 5월 신고와 섞지 마세요'
      (소득세법 제129조 제1항 제3호 [시행 2027. 1. 1.] 법률 제22151호·부칙 제16조 지급일 기준·예외 3%·20%·
      300만원 9만 9,000원→6만 6,000원·2028년 5월 신고부터 반영). FAQ 1 추가(5→6), 공식 링크 1개(소득세법 제129조),
      updated 12-27.
    - /about/: 공식 출처 링크 605개·공개 정정 26건·자동 테스트 1,779건.
    """
    blocks = {
        "expiring-points-miles-december-2026": (
            "카드포인트 소멸, 약관만의 문제가 아닙니다 — 여신전문금융업법 제68조·표준약관",
            "제2조 제5호의4",
            "상법 제64조",
            "6개월 전부터 매월 이용대금명세서",
            "기부금관리재단",
            "시행령 제23조의2 제1항",
            "그 대통령령 금액은 5만원입니다",
            "30일 안에 이의를 제기하지 않으면 실제로 동의한 것으로 봅니다",
            "2025년 11월 금융감독원 개선안 — 지금 카드사에서 이렇게 적용됩니다",
            "전업 카드사 8개사",
            "2026년 2월부터 순차적으로 시행됩니다",
            "2024년 150억원",
            "카드 검증값(CVC)",
            "유효기한을 넘겨 소멸하면 그 돈은 어디로 가나요",
            "2026년 12월 27일 추가 확인",
        ),
        "freelancer-income-tax-2027-refund-expense-rate": (
            "2027년 1월 1일 지급분부터 원천징수 3.3% → 2.2% — 5월 신고와 섞지 마세요",
            "제129조 제1항 제3호",
            "부칙 제16조",
            "9만 9,000원에서 6만 6,000원",
            "프로스포츠구단과 계약한 외국인 직업운동가",
            "2028년 5월 신고부터 나타납니다",
            "원천징수가 2.2%로 내려간다는데",
            "2026년 12월 27일 추가 확인",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} E-E-A-T 140차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if not src.exists():
            errors.append(f"{slug}.md 없음")
            continue
        st = src.read_text(encoding="utf-8")
        if "updated: 2026-12-27" not in st[:700]:
            errors.append(f"{slug}: updated 2026-12-27 아님")
        need_faq = 8 if slug == "expiring-points-miles-december-2026" else 6
        if st.count("\n  - q:") < need_faq:
            errors.append(f"{slug}: FAQ가 {need_faq}개 미만({st.count(chr(10) + '  - q:')})")
        sources = st.split("## 확인한 자료", 1)[-1]
        links = {
            "expiring-points-miles-december-2026": (
                "law.go.kr/법령/여신전문금융업법/제2조",
                "law.go.kr/법령/여신전문금융업법/제68조",
                "law.go.kr/법령/여신전문금융업법%20시행령/제23조의2",
                "law.go.kr/법령/상법/제64조",
                "fsc.go.kr/no010101/75079",
                "fss.or.kr/fss/bbs/B0000188/view.do?menuNo=200218&nttId=207410",
            ),
            "freelancer-income-tax-2027-refund-expense-rate": (
                "law.go.kr/법령/소득세법/제129조",
            ),
        }[slug]
        for link in links:
            if link not in sources:
                errors.append(f"{slug} E-E-A-T 140차: 공식 링크 '{link}' 없음")
    ep = DIST / "expiring-points-miles-december-2026" / "index.html"
    if ep.exists():
        h = ep.read_text(encoding="utf-8").replace("\u00a0", " ")
        if "금융감독원 개선안으로 2026년부터는" in h:
            errors.append("expiring-points 140차: 옛 문구 '금융감독원 개선안으로 2026년부터는' 남음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if "605개" not in ahtml and "611개" not in ahtml and "622개" not in ahtml and "638개" not in ahtml and "805개" not in ahtml:
            errors.append("/about/: 공식 출처 링크 605개 아님")
        if "28건" not in ahtml and "29건" not in ahtml and "32건" not in ahtml:
            errors.append("/about/: 공개 정정 기록 28건·29건 아님")
        if "1,851건" not in ahtml:
            errors.append("/about/: 자동 테스트 1,851건 아님")


def check_cycle141_blocks():
    """141차 신설 --- B-2781: E-E-A-T 심화 2편 — 조문 원문 대조(자녀세액공제·월세 세액공제).

    - child-tax-credit-childcare-allowance-2026(노출 5): 새 H2 '숫자의 근거 — 소득세법 제59조의2·제12조 원문과 부칙의 나이 기준'
      (제59조의2 제1항 13세 본칙·부칙 제2조 제2항 2026년 9세~2029년 12세·2017년 출생 제외, 제3항 삭제 [시행 2027.1.1.]
      법률 제22151호, 제12조 제3호 머목 1) 출산지원금 임신기간·출생일부터 2년, 머목 2) 보육수당 6세 이하 자녀 1명당 월 20만원·
      위탁아동, 제50조·제53조 제5항·제61조 제2항). 보육수당 근거를 시행령 제17조의2→소득세법 제12조 제3호 머목 2)로 인용 정정,
      FAQ 1 추가(5→6), 공식 링크 4개(제59조의2·제12조·시행령 제17조의2·제50조·제53조·제61조, 일반 시행령 링크 교체 포함),
      updated 12-27.
    - monthly-rent-tax-credit-vs-cash-receipt(노출 4): 새 H2 '숫자의 근거 — 조세특례제한법 제95조의2와 시행령 제95조 원문'
      (제95조의2 제1항 15%·17%·한도 1,000만원, 제2항 배우자 추가 공제 2025. 12. 23. 신설, 시행령 제95조 제2항 대상 주택·
      제3항 월세액 일할 계산·제5항 배우자 주소지 요건, 시행령 제121조의2 제6항 제11호 중복 배제, 2027. 1. 1. 법률 제22152호
      한도 1,400만원·청년 17%는 시행령 나이 기준·정부안 15~34세). FAQ 1 추가(3→4), 공식 링크 2개(시행령 제95조·제121조의2),
      updated 12-27.
    - /about/: 공식 출처 링크 611개·공개 정정 26건·자동 테스트 1,779건.
    """
    blocks = {
        "child-tax-credit-childcare-allowance-2026": (
            "숫자의 근거 — 소득세법 제59조의2·제12조 원문과 부칙의 나이 기준",
            "소득세법 제59조의2 제1항",
            "부칙 제2조 제2항",
            "2017년에 태어난 자녀에게는 이 단계 기준을 적용하지 않습니다",
            "제59조의2 제3항은 삭제됐습니다",
            "제12조 제3호 머목 2)",
            "위탁아동이 괄호로 들어갑니다",
            "제53조 제5항",
            "제61조 제2항",
            "임신 중에 회사에서 받은 출산지원금도 비과세인가요",
            "2026년 12월 27일 추가 확인",
        ),
        "monthly-rent-tax-credit-vs-cash-receipt": (
            "숫자의 근거 — 조세특례제한법 제95조의2와 시행령 제95조 원문",
            "조세특례제한법 제95조의2 제1항",
            "제95조의2 제2항(2025. 12. 23. 신설)",
            "시행령 제95조 제2항",
            "시행령 제95조 제3항",
            "제121조의2 제6항 제11호",
            "정부안은 만 15~34세입니다",
            "맞벌이 배우자도 각자 월세 세액공제를 받을 수 있나요",
            "2026년 12월 27일 추가 확인",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} E-E-A-T 141차: '{marker}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if not src.exists():
            errors.append(f"{slug}.md 없음")
            continue
        st = src.read_text(encoding="utf-8")
        if "updated: 2026-12-27" not in st[:700]:
            errors.append(f"{slug}: updated 2026-12-27 아님")
        need_faq = 6 if slug == "child-tax-credit-childcare-allowance-2026" else 4
        if st.count("\n  - q:") < need_faq:
            errors.append(f"{slug}: FAQ가 {need_faq}개 미만({st.count(chr(10) + '  - q:')})")
        sources = st.split("## 확인한 자료", 1)[-1]
        links = {
            "child-tax-credit-childcare-allowance-2026": (
                "law.go.kr/법령/소득세법/제59조의2",
                "law.go.kr/법령/소득세법/제12조",
                "law.go.kr/법령/소득세법%20시행령/제17조의2",
                "law.go.kr/법령/소득세법/제50조",
                "law.go.kr/법령/소득세법/제53조",
                "law.go.kr/법령/소득세법/제61조",
            ),
            "monthly-rent-tax-credit-vs-cash-receipt": (
                "law.go.kr/법령/조세특례제한법/제95조의2",
                "law.go.kr/법령/조세특례제한법%20시행령/제95조",
                "law.go.kr/법령/조세특례제한법%20시행령/제121조의2",
            ),
        }[slug]
        for link in links:
            if link not in sources:
                errors.append(f"{slug} E-E-A-T 141차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8")
        if "805개" not in ahtml:
            errors.append("/about/: 공식 출처 링크 763개 아님")
        if "32건" not in ahtml:
            errors.append("/about/: 공개 정정 기록 31건 아님")
        if "1,851건" not in ahtml:
            errors.append("/about/: 자동 테스트 1,851건 아님")
    # 141차 인용 정정: 보육수당 근거는 소득세법 제12조 제3호 머목 2) — 시행령 제17조의2를 보육수당 근거로 적은 옛 문장 부재
    ct = DIST / "child-tax-credit-childcare-allowance-2026" / "index.html"
    if ct.exists():
        h = ct.read_text(encoding="utf-8")
        if "머목, 시행령 제17조의2" in h:
            errors.append("child-tax 141차: 옛 인용 '머목, 시행령 제17조의2' 남음")
    mr = DIST / "monthly-rent-tax-credit-vs-cash-receipt" / "index.html"
    if mr.exists():
        h = mr.read_text(encoding="utf-8")
        if "조특법 제95조의2 조문을 한 번 더 확인하시기 바랍니다" in h:
            errors.append("monthly-rent 141차: 옛 문구 '조문을 한 번 더 확인하시기 바랍니다' 남음")


def check_cycle142_blocks():
    """142차 신설 --- B-2782: 계산기 하드코딩 상수 vs 조문 대조(P0) — 카드 소득공제 계산기 한도 구조 정정 + 2027년 개정 반영.

    - 조세특례제한법 제126조의2 제10항·제11항(현행)과 국세청 연말정산 안내 산식: 한도 적용 전 공제액(= 공제율 적용액 − 최저사용금액 차감액)이
      기본한도를 넘으면, '한도를 초과하는 금액'과 '전통시장·대중교통(+총급여 7,000만원 이하 문화체육) 공제액' 중 작은 금액을 연간 한도까지 추가한다.
      총급여 7,000만원 이하 추가한도는 300만원(초과 200만원). 이전 계산기는 기본한도를 '일반' 부분에만, 추가한도를 200만원 고정으로 따로 적용했다.
    - 2027년 1월 1일 시행 개정(법률 제22152호, 2026. 12. 22. 공포): 제2항 제2호 대중교통 40% 삭제, 추가공제는 전통시장(40%)·문화체육(30%),
      한도 200만원(총급여 7,000만원 초과 100만원), 문화체육 30%의 총급여 7,000만원 이하 조건 폐지. 계산기에 '적용 연도' 선택과 문화체육 칸을 넣었다.
    - 글 3편 문장 정정: child-tax-credit-childcare-allowance-2026(10초 미니 계산 분해), year-end-tax-deduction-limits-2026(한도 적용 전 공제액),
      year-end-tax-2026-december-checklist(추가한도 300·200만원).
    - /about/: 공개 정정 27건(12-27 카드 계산기 행 추가)·자동 테스트 1,803건(계산 로직 309·마감 31·계산 예시 1,463)·공식 출처 링크 611개.
    """
    tc = DIST / "tools" / "card" / "index.html"
    if not tc.exists():
        errors.append("/tools/card/ 없음")
    else:
        h = tc.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "적용 연도 (사용한 해)",
            'name="year"',
            'name="culture"',
            "2026년 사용분",
            "2027년 사용분",
            "2027년 사용분부터",
            "제2항 제2호 대중교통 40%가 삭제되어",
            "전통시장(40%)·문화체육(30%)",
            "200만원(총급여 7,000만원 초과 100만원)",
            "한도 적용 전 공제액",
            "한도 적용 전 공제액이 기본한도를 넘으면",
            "2026년 12월 22일 공포된 조세특례제한법 제126조의2 개정",
            "2027년 사용분부터 카드 소득공제는 어떻게 바뀌나요",
            "문화체육 사용분은 어떻게 넣나요",
        ):
            if marker not in h:
                errors.append(f"/tools/card/: 142차 마커 '{marker}' 없음")
        for gone in (
            "문화체육 사용분은 왜 따로 입력하지 않나요",
            "전통시장·대중교통 추가한도(200만원 이내)",
            "기본한도와 별도로 연 200만원까지 더 인정됩니다",
        ):
            if gone in h:
                errors.append(f"/tools/card/: 142차 옛 문구 '{gone}' 남음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "32건",
            "1,851건",
            "805개",
            "카드 소득공제 계산기가 기본한도와 추가한도를 따로 적용해",
            "기본한도 300만원 + 추가공제 300만원 = 600만원",
            "312만 5,000원으로 보여 줬습니다",
            "2027년 사용분 계산(대중교통 40% 폐지",
        ):
            if marker not in ahtml:
                errors.append(f"/about/: 142차 마커 '{marker}' 없음")
    posts = {
        "child-tax-credit-childcare-allowance-2026": (
            ("한도 적용 전 공제액 370만 5,000원", "기본한도 350만원을 넘는 20만 5,000원만 대중교통 공제액에서 더해",
             "한도 적용 전 415만 5,000원이 기본한도 300만원에 걸림"),
            ("기본한도 350만원 + 대중교통 48만원", "기본한도 300만원 + 대중교통 48만원"),
        ),
        "year-end-tax-deduction-limits-2026": (
            ("한도 적용 전 공제액 250만 5,000원 → 기본한도 300만원 안이어서 그대로 소득공제",),
            ("기본한도 300만원 안에서 202만 5,000원 + 대중교통 추가한도 48만원",),
        ),
        "year-end-tax-2026-december-checklist": (
            ("한도를 넘는 금액과 전통시장·대중교통(총급여 7,000만원 이하라면 문화체육 포함) 공제액 중 작은 금액을 더하는데, 총급여 7,000만원 이하 연 300만원, 초과 연 200만원입니다.",),
            ("전통시장과 대중교통 공제액 합계로 연 200만원",),
        ),
    }
    for slug, (need, gone) in posts.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for m in need:
            if m not in h:
                errors.append(f"{slug} 142차: '{m}' 없음")
        for m in gone:
            if m in h:
                errors.append(f"{slug} 142차: 옛 문구 '{m}' 남음")
    # about 정정 행과 글의 updated 날짜
    for slug in ("child-tax-credit-childcare-allowance-2026", "year-end-tax-deduction-limits-2026", "year-end-tax-2026-december-checklist"):
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists() and "updated: 2026-12-27" not in src.read_text(encoding="utf-8")[:700]:
            errors.append(f"{slug}: updated 2026-12-27 아님")


def check_cycle143_blocks():
    """143차 신설 --- B-2783: 계산기 상수 대조 2종(연금저축·IRP, 고향사랑기부) — 2027년 1월 1일 시행 개정을 조문 원문대로 반영.

    - 소득세법 제59조의3 [시행 2027.1.1.] 법률 제22151호: 종합소득이 있는 대통령령으로 정하는 청년의 퇴직연금계좌 납입액 15%(지방소득세 포함 16.5%),
      연금저축계좌 납입액은 종전 공제율, ISA 전환 추가 인정(전환액의 10%·최대 300만원)은 직전 2개 과세기간에 받은 금액 합계를 300만원에서 차감.
      /tools/pension/에 적용 연도(2026·2027년 귀속)·청년 여부·ISA 만기 전환금액·이미 받은 금액 칸을 넣었다.
    - 조세특례제한법 제58조 [시행 2027.1.1.] 법률 제22152호: 2027년 기부분부터 지방우대권역별 10만원 초과분 공제율 —
      1·2권역 40%·15%(지방소득세 포함 44%·16.5%), 3권역 10~20만원 50%·20만원 초과 15%(55%·16.5%), 4권역 50%·25%(55%·27.5%).
      /tools/hometown/에 적용 연도·기부 지역(권역) 칸을 넣었다.
    - 글 2편 정정: hometown-donation-2026-2027-tax-credit(권역별 공제율 문단·차트 설명·시점 표), tax-changes-2027-household
      (제도 표·판단 표의 고향사랑 공제율, 계산기 반영 문장 2곳).
    - /about/: 공개 정정 29건(12-28 고향사랑 2027년 공제율 행 + 144차 연금저축·IRP 납입한도 행 추가)·자동 테스트 1,851건(계산 로직 332·마감 31·계산 예시 1,486)·공식 출처 링크 611개.
    """
    tp = DIST / "tools" / "pension" / "index.html"
    if not tp.exists():
        errors.append("/tools/pension/ 없음")
    else:
        h = tp.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "적용 연도 (납입한 해)",
            "2026년 귀속",
            "2027년 귀속",
            'name="youth"',
            "청년 여부 (2027년 귀속)",
            'name="isa"',
            'name="isa_used"',
            "ISA 만기 전환금액",
            "전환 추가 인정으로 이미 받은 금액",
            "2027년 1월 1일 시행 개정",
            "소득세법 제59조의3, 2026. 12. 22. 공포 법률 제22151호",
            "퇴직연금계좌(IRP, DC형 본인 추가납입)에 납입한 금액은 소득 수준과 관계없이 15%(지방소득세 포함 16.5%)입니다",
            "연금저축계좌 납입액은 청년이어도 종전 공제율(16.5%·13.2%) 그대로입니다",
            "직전 2개 과세기간에 전환금액으로 공제받은 금액 합계를 300만원에서 뺍니다",
            "'청년'의 나이·소득 기준은 대통령령에서 정할 사항으로 2026년 12월 28일 현재 공포 전입니다",
            "2027년 귀속부터 청년의 IRP 세액공제는 어떻게 달라지나요",
            "내가 청년인지는 계산기에 어떻게 넣나요",
        ):
            if marker not in h:
                errors.append(f"/tools/pension/: 143차 마커 '{marker}' 없음")
        if "ISA 만기 후 60일 안에 연금계좌로 옮긴 금액은 전환액의 10%, 최대 300만원이 한 번 더 인정됩니다." in h:
            errors.append("/tools/pension/: 143차 옛 문구 'ISA 만기 후 60일…한 번 더 인정됩니다.' 남음")
    th = DIST / "tools" / "hometown" / "index.html"
    if not th.exists():
        errors.append("/tools/hometown/ 없음")
    else:
        h = th.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "적용 연도 (기부한 해)",
            "2026년 기부분",
            "2027년 기부분",
            'name="region"',
            "기부 지역 (2027년 기부분)",
            "1·2권역 (지방우대지수)",
            "3권역",
            "4권역",
            "2027년 기부분 권역별 공제율",
            "1·2권역은 지금과 같습니다 — 10만원 초과 20만원까지 44%, 20만원 초과분 16.5%",
            "3권역은 10만원 초과 20만원까지 55%, 20만원 초과분 16.5%",
            "4권역은 10만원 초과 20만원까지 55%, 20만원 초과분 27.5%",
            "조세특례제한법 제58조 [시행 2027.1.1.](2026. 12. 22. 공포 법률 제22152호)",
            "2027년 기부부터 권역별 공제율은 어떻게 다른가요",
            "같은 해에 여러 지자체에 기부하면 합계액을 기준으로 계산합니다(제58조 제4항)",
        ):
            if marker not in h:
                errors.append(f"/tools/hometown/: 143차 마커 '{marker}' 없음")
        if "2027년 1월 1일 이후 기부분은 기부 지역(지방우대지수)에 따라 10만원 초과분 공제율이 55%·27.5%로 달라집니다" in h:
            errors.append("/tools/hometown/: 143차 옛 문구 '55%·27.5%로 달라집니다' 남음")
    articles = {
        "hometown-donation-2026-2027-tax-credit": {
            "need": (
                "권역별 2027년 기부분 공제율(지방소득세 포함)은 1·2권역 44%·16.5%, 3권역 55%·16.5%, 4권역 55%·27.5%입니다",
                "조세특례제한법 제58조 [시행 2027. 1. 1.] (2026년 12월 22일 공포 법률 제22152호)의 구간별 계산식에서 나온 값이고, 지자체별 권역 지정만 시행령으로 남아 있습니다",
                "권역별 공제율은 2026년 12월 22일 공포된 조세특례제한법 제58조에 명시되고, 지자체별 권역 지정은 시행령으로 정해집니다",
                "2027년 기부분 공제율은 법에 명시, 지자체별 권역은 시행령",
                "4권역이면 최대 공제 341만 1,000원→560만원",
                "12월 28일 국가법령정보센터 조세특례제한법 제58조 [시행 2027. 1. 1.] 원문으로 지방우대권역별 공제율을 다시 대조했습니다",
            ),
            "gone": (
                "권역별 최종 공제율과 지자체 명단은 시행령으로 정해집니다",
                "권역별. 최종 수치는 시행령 확인 필요",
            ),
        },
        "tax-changes-2027-household": {
            "need": (
                "10만원 초과 20만원까지 3·4권역 55%(1·2권역 44%), 20만원 초과분 4권역 27.5%(3권역·1·2권역 16.5%), 지방소득세 포함",
                "10만원 초과 20만원까지 3·4권역 55%, 20만원 초과분 4권역 27.5% (지방소득세 포함)",
                "적용 연도를 2027년 기부분으로 바꾸고 지방우대권역(1·2권역·3권역·4권역)을 고르면 2027년 기부분의 공제율로도 계산합니다",
                "각 계산기에서 적용 연도를 2027년으로 바꿔 계산합니다",
                "12월 28일 조세특례제한법 제58조 [시행 2027. 1. 1.] 원문으로 고향사랑기부 권역별 공제율을 다시 대조했습니다",
            ),
            "gone": (
                "2027년 기부분의 지방우대 공제율은 아직 계산기에 넣지 않았습니다",
                "2027년 개정된 대중교통·청년 IRP·지방우대 공제율은 아직 계산기에 반영되지 않았으므로",
                "차등(3권역 55%, 4권역 27.5%, 지방소득세 포함)",
            ),
        },
    }
    for slug, spec in articles.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for m in spec["need"]:
            if m not in h:
                errors.append(f"{slug} 143차: '{m[:44]}' 없음")
        for m in spec["gone"]:
            if m in h:
                errors.append(f"{slug} 143차: 옛 문구 '{m[:44]}' 남음")
    for slug in ("hometown-donation-2026-2027-tax-credit", "tax-changes-2027-household", "isa-tax-free-2026-2027"):
        src = ROOT / "posts" / f"{slug}.md"
        st149 = src.read_text(encoding="utf-8")[:700] if src.exists() else ""
        # 161차 hometown E-E-A-T 조문 원문 절(고향사랑 기부금에 관한 법률·조세특례제한법 제58조)로 updated 12-31 — 함께 허용
        if not src.exists() or ("updated: 2026-12-28" not in st149 and not (slug == "tax-changes-2027-household" and "updated: 2026-12-29" in st149) and not (slug == "hometown-donation-2026-2027-tax-credit" and "updated: 2026-12-31" in st149)):
            errors.append(f"{slug}: updated 2026-12-28 아님")
    isa_page = DIST / "isa-tax-free-2026-2027" / "index.html"
    if isa_page.exists():
        ih = isa_page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "전환금액은 1,800만원 한도와 별도로 더해집니다",
            "가. 연간 1,800만원, 나. 전환금액, 다. 주택차액, 라. 연금부동산 양도차액",
            "2026년 12월 28일 시행령 원문 확인",
        ):
            if marker not in ih:
                errors.append(f"isa-tax-free 143차: '{marker[:40]}' 없음")
        for gone in (
            "연금계좌의 연간 납입한도 1,800만원 안에서 셉니다",
            "만기 전환이 막히는 지점 — 60일과 1,800만원",
        ):
            if gone in ih:
                errors.append(f"isa-tax-free 143차: 옛 문구 '{gone[:40]}' 남음")
    else:
        errors.append("/isa-tax-free-2026-2027/ 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "32건",
            "1,851건",
            "계산 로직 336",
            "1,484",
            "805개",
            "2027년 공제율을 '3권역 55%·4권역 27.5%'로만 적어",
            "10만원 초과 20만원까지는 3·4권역 50%(지방소득세 포함 55%)·1·2권역 40%(44%)",
            "20만원 초과분은 4권역 25%(27.5%)·3권역과 1·2권역 15%(16.5%)",
            "2027년 귀속 청년 퇴직연금계좌 15%(지방소득세 포함 16.5%)와 ISA 전환 추가 인정(직전 2개 과세기간 합산)",
            "소득세법 시행령 제40조의2 제2항 제1호는 납입한도를 '가. 연간 1,800만원, 나. 전환금액, 다. 주택차액, 라. 연금부동산 양도차액'을 합한 금액 이내로 정해 전환금액이 1,800만원 한도와 별도로 더해진다고 고쳤습니다",
            "2026년 12월 28일 기준으로 사이트에 올라가 있는 것",
        ):
            if marker not in ahtml:
                errors.append(f"/about/: 143차 마커 '{marker[:44]}' 없음")


def check_cycle144_blocks():
    """144차 신설 --- B-2784: 잔여 대조 2건 + 스트레스 DSR 계산기 고시 전 안내.

    - side-job-freelancer-tax-health-2026: 2027년 1월 1일 지급분부터 원천징수 3.3% → 2.2%
      (소득세법 제129조 제1항 제3호 [시행 2027. 1. 1.] 법률 제22151호, 부칙 제16조 지급일 기준).
      '2027년 1월 1일 지급분부터는 3.3%가 2.2%로 내려갑니다'·'97만 8,000원'·'부칙 제16조'·
      '외국인 직업운동가는 20%'·FAQ '2027년에 받은 부업 대금은 원천징수가 2.2%로 내려간다는데, 3.3%인가요?'·
      판단 표 '2027년 1월 1일 이후 지급받은 100만원'·확인일 '2026년 12월 28일', updated 2026-12-28, FAQ 7개.
    - pension-savings-irp-tax-credit-2026: 납입한도 서술 보충 — 소득세법 시행령 제40조의2 제2항 제1호
      '가. 연간 1,800만원, 나. 전환금액, 다. 주택차액, 라. 연금부동산 양도차액' 합산(전환금액은 1,800만원과 별도).
      옛 문장 '연금저축과 IRP를 합친 연간 납입한도는 1,800만원입니다' 부재, updated 2026-12-28.
    - tools/dsr_limit: 144차에는 '고시 전' 안내를 넣었고, 164차에 2026-12-31 은행연합회 공시(1.50% 확정)로
      마커를 '2027년 상반기(1월 1일~6월 30일) 스트레스 금리는 12월 31일 은행연합회 공시로 1.50%로 확정됐습니다'·
      '이 계산기도 같은 값으로 계산합니다'로 교체했다(옛 마커 '고시가 나기 전까지 이 계산기는 2026년 하반기 값'은 부재 확인).
    - /about/: 공개 정정 29건·자동 테스트 1,851건·공식 출처 링크 611개·12-28 연금저축·IRP 납입한도 행.
    """
    side = DIST / "side-job-freelancer-tax-health-2026" / "index.html"
    if not side.exists():
        errors.append("/side-job-freelancer-tax-health-2026/ 없음")
    else:
        h = side.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "2027년 1월 1일 지급분부터는 3.3%가 2.2%로 내려갑니다",
            "97만 8,000원",
            "부칙 제16조",
            "외국인 직업운동가는 20%",
            "2027년에 받은 부업 대금은 원천징수가 2.2%로 내려간다는데, 3.3%인가요?",
            "2027년 1월 1일 이후 지급받은 100만원",
            "2026년 12월 28일",
        ):
            if marker not in h:
                errors.append(f"side-job 144차: '{marker[:40]}' 없음")
        src = ROOT / "posts" / "side-job-freelancer-tax-health-2026.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-28" not in st[:700]:
                errors.append("side-job: updated 2026-12-28 아님")
            if st.count("\n  - q:") < 6:
                errors.append(f"side-job: FAQ가 6개 미만({st.count(chr(10) + '  - q:')})")
    pen = DIST / "pension-savings-irp-tax-credit-2026" / "index.html"
    if not pen.exists():
        errors.append("/pension-savings-irp-tax-credit-2026/ 없음")
    else:
        h = pen.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "가. 연간 1,800만원, 나. 전환금액, 다. 주택차액, 라. 연금부동산 양도차액",
            "1,800만원과 별도로 더해집니다",
            "시행령 제40조의2 제2항 제1호",
            "연금계좌의 기본 납입한도는 연 1,800만원",
        ):
            if marker not in h:
                errors.append(f"pension-savings 144차: '{marker[:40]}' 없음")
        for gone in ("연금저축과 IRP를 합친 연간 납입한도는 1,800만원입니다",):
            if gone in h:
                errors.append(f"pension-savings 144차: 옛 문구 '{gone[:40]}' 남음")
        src = ROOT / "posts" / "pension-savings-irp-tax-credit-2026.md"
        if src.exists() and "updated: 2026-12-28" not in src.read_text(encoding="utf-8")[:700] and "updated: 2026-12-30" not in src.read_text(encoding="utf-8")[:700]:
            errors.append("pension-savings: updated 2026-12-28·12-30 아님")
    dsr = DIST / "tools" / "dsr_limit" / "index.html"
    if dsr.exists():
        h = dsr.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("2027년 상반기(1월 1일~6월 30일) 스트레스 금리는 12월 31일 은행연합회 공시로 1.50%로 확정됐습니다", "이 계산기도 같은 값으로 계산합니다"):
            if marker not in h:
                errors.append(f"/tools/dsr_limit/ 144차: '{marker[:40]}' 없음")
        if "고시가 나기 전까지 이 계산기는 2026년 하반기 값" in h:
            errors.append("/tools/dsr_limit/ 144차: 옛 '고시 전' 문구 남음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "32건",
            "1,851건",
            "805개",
            "연금저축·IRP 세액공제 글에 '연금저축과 IRP를 합친 연간 납입한도는 1,800만원'이라고만 적어",
        ):
            if marker not in ahtml:
                errors.append(f"/about/: 144차 마커 '{marker[:44]}' 없음")


def check_cycle145_blocks():
    """145차 신설 --- B-2785: E-E-A-T 심화 2편 — 조문 원문 대조(ISA 조세특례제한법 제91조의18·제91조의29, 연말정산 환급 소득세법 제137조·제134조·제143조·제164조).

    - isa-tax-free-2026-2027(노출 9, 색인 20 유지): 새 H2 '숫자의 근거 — 조세특례제한법 제91조의18·제91조의29 원문'
      (제91조의18 제1항 100분의 9 분리과세·19세·15세 가입 자격, 제2항 400만원·200만원, 제3항 1명당 1계좌·3년·총납입한도 1억원,
      제5항·제6항 손익통산·해지일 원천징수, 제7항·제8항 추징·초과 인출, 제11항 3년 뒤 연금계좌 납입.
      제91조의29(2026. 12. 22. 법률 제22152호 신설, [시행 2027. 1. 1.]) 제1항 전액 비과세, 제2항 3년·총납입한도 2억원·
      운용 재산(예탁금 포함), 제3항·제4항 청년 10%·연 200만원, 제7항·제8항 추징, 제15항 기존 ISA·청년도약계좌·청년미래적금
      만기 잔액 납입 기한). 공식 링크 +6(제91조의18·제91조의29·시행령 제93조의4·소득세법 제59조의3·시행령 제118조의2·제40조의2).
    - year-end-tax-refund-timing-2027(발견됨 20): 새 H2 '숫자의 근거 — 소득세법 제137조·제134조·제143조·제164조 원문'
      (제137조 제1항·제2항·제3항·제4항, 제134조 제2항 제1호, 제140조 제1항, 제143조 제1항, 제164조 제1항, 제128조 제1항).
      일반 소득세법 링크 1개를 조문 단위 링크 6개로 교체. updated 12-28.
    - /about/: 공식 출처 링크 611→622개·공개 정정 29건·자동 테스트 1,851건 유지.
    """
    isa = DIST / "isa-tax-free-2026-2027" / "index.html"
    if not isa.exists():
        errors.append("/isa-tax-free-2026-2027/ 없음")
    else:
        h = isa.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "숫자의 근거 — 조세특례제한법 제91조의18·제91조의29 원문",
            "제91조의18 제1항",
            "100분의 9",
            "비과세 한도 — 제2항",
            "400만원",
            "200만원",
            "제7항·제8항",
            "제11항 3년 뒤 연금계좌 납입",
            "제91조의29 제1항",
            "총납입한도 2억원",
            "국민성장집합투자기구(제91조의28)",
            "100분의 10(연 200만원 한도)",
            "1,000분의 24",
            "제15항",
            "청년미래적금(제91조의25)",
            "2026년 12월 28일 추가 대조",
        ):
            if marker not in h:
                errors.append(f"isa-tax-free 145차: '{marker[:40]}' 없음")
        src = ROOT / "posts" / "isa-tax-free-2026-2027.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-28" not in st[:700]:
                errors.append("isa-tax-free: updated 2026-12-28 아님")
            if st.count("\n  - q:") < 6:
                errors.append(f"isa-tax-free: FAQ가 6개 미만({st.count(chr(10) + '  - q:')})")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in (
                "law.go.kr/법령/조세특례제한법/제91조의18",
                "law.go.kr/법령/조세특례제한법/제91조의29",
                "law.go.kr/법령/조세특례제한법%20시행령/제93조의4",
                "law.go.kr/법령/소득세법/제59조의3",
                "law.go.kr/법령/소득세법%20시행령/제118조의2",
                "law.go.kr/법령/소득세법%20시행령/제40조의2",
            ):
                if link not in sources:
                    errors.append(f"isa-tax-free 145차: 공식 링크 '{link}' 없음")
    ref = DIST / "year-end-tax-refund-timing-2027" / "index.html"
    if not ref.exists():
        errors.append("/year-end-tax-refund-timing-2027/ 없음")
    else:
        h = ref.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "숫자의 근거 — 소득세법 제137조·제134조·제143조·제164조 원문",
            "환급하여야 합니다",
            "제137조 제2항",
            "제134조 제2항 제1호",
            "제137조 제4항",
            "제143조 제1항, 제164조 제1항",
            "제128조 제1항",
            "2026년 12월 28일 추가 확인",
        ):
            if marker not in h:
                errors.append(f"year-end-tax-refund 145차: '{marker[:40]}' 없음")
        src = ROOT / "posts" / "year-end-tax-refund-timing-2027.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-28" not in st[:700]:
                errors.append("year-end-tax-refund: updated 2026-12-28 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in (
                "law.go.kr/법령/소득세법/제137조",
                "law.go.kr/법령/소득세법/제134조",
                "law.go.kr/법령/소득세법/제140조",
                "law.go.kr/법령/소득세법/제143조",
                "law.go.kr/법령/소득세법/제164조",
                "law.go.kr/법령/소득세법/제128조",
            ):
                if link not in sources:
                    errors.append(f"year-end-tax-refund 145차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "32건",
            "1,851건",
            "805개",
        ):
            if marker not in ahtml:
                errors.append(f"/about/: 145차 마커 '{marker[:44]}' 없음")


def check_cycle146_blocks():
    """146차 신설 --- B-2786: E-E-A-T 심화 2편(조문 원문 대조·조문 단위 링크) — 저링크 글 2편.

    - wage-total-report-2027-four-insurances(공식 링크 3개): 새 H2 '숫자의 근거 — 고용산재보험료징수법 제16조의10·부칙 제2조,
      국민건강보험법 시행령 제35조 원문' — 2027. 1. 1. 시행 법률 제21472호 제16조의10(월 보수 등의 신고)·제16조의11(수정신고),
      부칙 제2조(보수총액 신고에 관한 특례)·제3조·제4조·제7조·제8조, 제24조(가산금)·제25조(연체금)·제50조(과태료),
      시행령 제32조(가산금 징수의 예외), 국민건강보험법 시행령 제33조·제35조·제39조 제4항.
      P1 정정: '기한 안에 수정신고서를 내면 가산금의 50%를 경감받습니다' → 제24조 제3항의 경감은 제19조 제5항의 확정보험료
      수정신고서(건설업·벌목업)에 대한 것이고(공단의 조사계획 통지 전), 제24조 제1항 가산금도 문언상 확정보험료 대상이며
      근로복지공단 안내문은 보수총액 미신고·거짓 신고에도 10% 가산금을 징수한다고 적고 있음을 나눠 적음. updated 12-28.
    - earned-child-tax-credit-2026(공식 링크 4개): 새 H2 '숫자의 근거 — 조세특례제한법 제100조의3·제100조의5·제100조의28 원문'
      — 제100조의3 제1항(총소득기준금액 표 2,200·3,200·4,400만원, 재산 2억4천만원 미만)·제5항(가구 구분),
      제100조의5 제1항·제2항(반기 신청 상반기분 100분의 35)·제4항(재산 1억7천만원 이상 100분의 50)·제5항(시행령 산정표),
      제100조의28·제100조의29·제100조의30 제2항(자녀세액공제와 중복 불가)·제100조의31 제2항(3만원 미만이면 3만원 결정),
      [시행 2027. 1. 1.] [법률 제22152호] 개정. 조문 링크 6개 추가, updated 12-28.
    - /about/: 공식 출처 링크 622→638개·공개 정정 29→31건(12-28 보수총액 가산금·수정신고 행 추가)·자동 테스트 1,851건 유지.
    """
    wage = DIST / "wage-total-report-2027-four-insurances" / "index.html"
    if not wage.exists():
        errors.append("/wage-total-report-2027-four-insurances/ 없음")
    else:
        h = wage.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "숫자의 근거 — 고용산재보험료징수법 제16조의10·부칙 제2조, 국민건강보험법 시행령 제35조 원문",
            "제16조의10(월 보수 등의 신고)",
            "제16조의11(수정신고)",
            "부칙 &lt;법률 제21472호, 2026. 3. 17.&gt; 제2조",
            "2026년에 근로자에게 지급한 보수총액을 2027년 3월 15일까지 공단에 신고하여야 한다",
            "부칙 제8조",
            "제24조(가산금의 징수)",
            "100분의 10에 상당하는 가산금",
            "100분의 50을 경감",
            "제19조의 확정보험료(건설업·벌목업)",
            "제32조(가산금 징수의 예외)",
            "제25조 제1항",
            "1천500분의 1",
            "국민건강보험법 시행령 제35조 제1항·제3항",
            "제33조 제1항·제39조 제4항",
            "2026년 12월 28일 조문 대조",
        ):
            if marker not in h:
                errors.append(f"wage-total 146차: '{marker[:40]}' 없음")
        for gone in (
            "기한 안에 수정신고서를 내면 가산금의 50%를 경감받습니다",
            "기한 내 수정신고 시 50% 경감",
        ):
            if gone in h:
                errors.append(f"wage-total 146차: 옛 문구 '{gone[:30]}' 남음")
        src = ROOT / "posts" / "wage-total-report-2027-four-insurances.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            # 162차 고용보험 2.0% 반영으로 updated 12-31 — 함께 허용
            if all(f"updated: 2026-{d}" not in st[:700] for d in ("12-28", "12-29", "12-31")):
                errors.append("wage-total: updated 2026-12-28·12-31 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in (
                "law.go.kr/법령/고용보험및산업재해보상보험의보험료징수등에관한법률/제16조의10",
                "law.go.kr/법령/고용보험및산업재해보상보험의보험료징수등에관한법률/제16조의11",
                "law.go.kr/법령/고용보험및산업재해보상보험의보험료징수등에관한법률/제24조",
                "law.go.kr/법령/고용보험및산업재해보상보험의보험료징수등에관한법률/제25조",
                "law.go.kr/법령/고용보험및산업재해보상보험의보험료징수등에관한법률/제50조",
                "law.go.kr/법령/고용보험및산업재해보상보험의보험료징수등에관한법률시행령/제32조",
                "law.go.kr/법령/국민건강보험법시행령/제33조",
                "law.go.kr/법령/국민건강보험법시행령/제35조",
                "law.go.kr/법령/국민건강보험법시행령/제39조",
            ):
                if link not in sources:
                    errors.append(f"wage-total 146차: 공식 링크 '{link}' 없음")
    ec = DIST / "earned-child-tax-credit-2026" / "index.html"
    if not ec.exists():
        errors.append("/earned-child-tax-credit-2026/ 없음")
    else:
        h = ec.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "숫자의 근거 — 조세특례제한법 제100조의3·제100조의5·제100조의28 원문",
            "제100조의3 제1항",
            "총소득기준금액은 단독가구 2,200만원, 홑벌이 가구 3,200만원, 맞벌이 가구 4,400만원",
            "2억4천만원 미만",
            "제100조의3 제5항",
            "제100조의5",
            "100분의 35",
            "100분의 50",
            "근로장려금산정표(시행령 별표 11)",
            "제100조의28·제100조의29·제100조의30",
            "자녀세액공제와 중복하여 적용할 수 없다",
            "제100조의31 제2항",
            "1만5천원 미만",
            "법률 제22152호, 2026. 12. 22.",
            "2026년 12월 28일 조문 대조",
        ):
            if marker not in h:
                errors.append(f"earned-child 146차: '{marker[:40]}' 없음")
        src = ROOT / "posts" / "earned-child-tax-credit-2026.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-28" not in st[:700]:
                errors.append("earned-child: updated 2026-12-28 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in (
                "law.go.kr/법령/조세특례제한법/제100조의3",
                "law.go.kr/법령/조세특례제한법/제100조의5",
                "law.go.kr/법령/조세특례제한법/제100조의28",
                "law.go.kr/법령/조세특례제한법/제100조의29",
                "law.go.kr/법령/조세특례제한법/제100조의30",
                "law.go.kr/법령/조세특례제한법/제100조의31",
            ):
                if link not in sources:
                    errors.append(f"earned-child 146차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "32건",
            "1,851건",
            "805개",
            "보수총액 신고 글에 '기한 안에 수정신고서를 내면 가산금의 50%를 경감받습니다'라고 적었는데",
        ):
            if marker not in ahtml:
                errors.append(f"/about/: 146차 마커 '{marker[:44]}' 없음")


def check_cycle147_blocks():
    """147차 신설 --- B-2787: E-E-A-T 심화 2편(조문 원문 대조·조문 단위 링크) — 저링크 글 2편.

    - insurance-premium-tax-credit-2026(공식 링크 7개): 새 H2 '숫자의 근거 — 소득세법 제59조의4·시행령 제118조의4·
      시행규칙 제61조의3 원문' — 제59조의4 제1항(12%·장애인전용 15%, 보험료별 각각 연 100만원 한도)·제5항(혼인·이혼·별거·취업
      등 사유 발생일까지)·제6항(신청), 제50조 제1항(기본공제대상자), 시행령 제118조의4 제1항·제2항(장애인전용 표시, 대상 보험·공제
      6가지), 제118조의5 제1항(실손의료보험금 제외), 시행규칙 제61조의3(공제대상 표시). 일반 법령 링크 4개를 조문 링크 5개로
      바꿔 7→8개, updated 12-28. 본문 숫자와 어긋나는 곳 없음(정정 0건).
    - dependent-deduction-card-mistakes-2026(공식 링크 4개): 새 H2 '숫자의 근거 — 소득세법 제50조·제51조·제53조,
      조세특례제한법 제126조의2 원문' — 제50조 제1항(1명당 연 150만원, 소득금액 100만원·총급여 500만원, 나이 요건,
      2027년 개정 300만원·750만원), 제51조 제1항(경로 100만·장애인 200만·부녀자 50만·한부모 100만, 제3호·제6호 중복 시 제6호),
      제53조(동거·생계, 직계비속 예외, 직계존속 별거, 종료일 판정, 나이 제5항), 제126조의2 제1항·제2항(25% 문턱·공제율)·
      제3항(합산 가족)·제10항·제11항(한도 250·300·350·400만원, 추가한도 200·300만원). 일반 법령 링크 2개를 조문 링크 5개로
      바꿔 4→7개, updated 12-28.
    - /about/: 공식 출처 링크 638→763개·공개 정정 31건·자동 테스트 1,851건 유지.
    """
    ins = DIST / "insurance-premium-tax-credit-2026" / "index.html"
    if not ins.exists():
        errors.append("/insurance-premium-tax-credit-2026/ 없음")
    else:
        h = ins.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "숫자의 근거 — 소득세법 제59조의4·시행령 제118조의4·시행규칙 제61조의3 원문",
            "공제율과 한도 — 소득세법 제59조의4 제1항.",
            "100분의 12(제1호는 100분의 15)",
            "보험료별로 합계액이 각각 연 100만원을 초과하면",
            "제59조의4 제1항 제1호·제2호",
            "시행령 제118조의4 제1항.",
            "장애인전용 보험·공제로 표시된",
            "①생명보험 ②상해보험",
            "보증대상 임차보증금이 3억원을 초과하는 경우는 제외",
            "시행규칙 제61조의3.",
            "보험료 공제대상임이 표시된 보험의 보험료",
            "소득세법 제50조 제1항.",
            "제59조의4 제5항.",
            "제118조의5 제1항.",
            "실손의료보험금을 제외한다고 정합니다",
            "제59조의4 제6항.",
            "2026년 12월 28일 조문 대조",
        ):
            if marker not in h:
                errors.append(f"insurance-premium 147차: '{marker[:40]}' 없음")
        src = ROOT / "posts" / "insurance-premium-tax-credit-2026.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-28" not in st[:700]:
                errors.append("insurance-premium: updated 2026-12-28 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in (
                "law.go.kr/법령/소득세법/제59조의4",
                "law.go.kr/법령/소득세법/제50조",
                "law.go.kr/법령/소득세법시행령/제118조의4",
                "law.go.kr/법령/소득세법시행령/제118조의5",
                "law.go.kr/법령/소득세법시행규칙/제61조의3",
            ):
                if link not in sources:
                    errors.append(f"insurance-premium 147차: 공식 링크 '{link}' 없음")
    dep = DIST / "dependent-deduction-card-mistakes-2026" / "index.html"
    if not dep.exists():
        errors.append("/dependent-deduction-card-mistakes-2026/ 없음")
    else:
        h = dep.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "숫자의 근거 — 소득세법 제50조·제51조·제53조, 조세특례제한법 제126조의2 원문",
            "기본공제 — 소득세법 제50조 제1항.",
            "1명당 연 150만원",
            "100만원 이하(총급여 500만원 이하의 근로소득만 있는 배우자 포함)",
            "제51조 제1항.",
            "70세 이상 경로우대자는 1명당 연 100만원",
            "한부모공제(제6호)만 적용합니다",
            "생계 요건과 판정 시점 — 제53조.",
            "과세기간 중 그 나이에 해당되는 날이 하루라도 있으면",
            "조세특례제한법 제126조의2 제1항.",
            "총급여액의 100분의 25를 초과하면",
            "제126조의2 제10항·제11항.",
            "자녀등이 1명이면 350만원",
            "제126조의2 제3항.",
            "형제자매는 이 조문에 없습니다",
            "법률 제22151호",
            "2026년 12월 28일 조문 대조",
        ):
            if marker not in h:
                errors.append(f"dependent-deduction 147차: '{marker[:40]}' 없음")
        src = ROOT / "posts" / "dependent-deduction-card-mistakes-2026.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-28" not in st[:700]:
                errors.append("dependent-deduction: updated 2026-12-28 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in (
                "law.go.kr/법령/소득세법/제50조",
                "law.go.kr/법령/소득세법/제51조",
                "law.go.kr/법령/소득세법/제53조",
                "law.go.kr/법령/조세특례제한법/제126조의2",
                "law.go.kr/법령/조세특례제한법시행령/제121조의2",
            ):
                if link not in sources:
                    errors.append(f"dependent-deduction 147차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "805개",
            "32건",
            "1,851건",
        ):
            if marker not in ahtml:
                errors.append(f"/about/: 147차 마커 '{marker[:44]}' 없음")


def check_cycle148_blocks():
    """148차 신설 --- B-2788: E-E-A-T 심화 2편(조문 원문 대조·조문 단위 링크) — 남은 저링크 글 2편.

    - unemployment-benefit-2027-limits-guide(공식 링크 4개): 새 H2 '숫자의 근거 — 고용보험법 제45조·제46조·제50조,
      시행령 제68조 원문' — 제45조 제1항(평균임금)·제4항(최저기초일액, 1일 소정근로시간은 고용노동부령)·제5항(대통령령 상한),
      제46조 제1항(100분의 60·100분의 80)·제2항(최저구직급여일액 우선), 제48조 제1항(이직일 다음 날부터 12개월)·제2항(가산, 4년),
      제49조 제1항(7일 대기, 건설일용 예외), 제50조 제1항·별표 1(120~240일·120~270일), 제40조 제1항 제1호(180일)·제41조 제1항
      (보수 지급의 기초가 된 날), 제58조(중대한 귀책사유·자기 사정), 제64조 제1항·제3항(조기재취업 수당), 시행령 제68조 제1항
      (11만3500원)·제2항. 일반 고용보험법 링크 1개를 조문 링크 9개와 별표 1 링크 1개로 바꿔 4→13개, updated 12-28.
      숫자·기간은 조문과 어긋나는 곳 없음(정정 0건).
    - insurance-renewal-checklist-2026(공식 링크 4개): 새 H2 '숫자의 근거 — 자동차손해배상 보장법 제6조·제8조 원문' —
      제6조 제1항(계약 종료일 75~30일 전·30~10일 전 각각 안내, 1개월 이내·재계약 시 생략), 제2항~제4항(미가입자 통보, 10~15일
      가입 명령, 번호판 영치), 제8조(미가입 자동차 도로 운행 금지), 5세대 실손 숫자는 금융위 보도자료 출처임을 명시.
      일반 법령 링크 1개를 조문 링크 2개로 바꿔 4→5개, updated 12-28.
    - /about/: 공식 출처 링크 642→763개·공개 정정 31건·자동 테스트 1,851건 유지.
    """
    unb = DIST / "unemployment-benefit-2027-limits-guide" / "index.html"
    if not unb.exists():
        errors.append("/unemployment-benefit-2027-limits-guide/ 없음")
    else:
        h = unb.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "숫자의 근거 — 고용보험법 제45조·제46조·제50조, 시행령 제68조 원문",
            "기초일액과 최저기초일액 — 고용보험법 제45조 제1항·제4항.",
            "최저기초일액을 기초일액으로 하며",
            "상한 — 제45조 제5항, 시행령 제68조.",
            "최저임금액에 8시간을 곱한 금액의 1.374배에 해당하는 금액",
            "구직급여일액 60%와 하한 80% — 제46조.",
            "100분의 60을 곱한 금액",
            "100분의 80을 곱한 금액(최저구직급여일액)",
            "이직일 다음 날부터 12개월 — 제48조.",
            "4년을 넘을 때에는 4년",
            "7일 대기기간 — 제49조 제1항.",
            "7일간은 대기기간으로 보아",
            "소정급여일수 — 제50조 제1항, 별표 1.",
            "50세 이상과 장애인을 120일에서 270일까지",
            "수급 요건 — 제40조 제1항, 제41조 제1항.",
            "피보험 단위기간이 합산하여 180일 이상이어야",
            "수급자격 제한 — 제58조.",
            "고용노동부령이 정하는 정당한 사유에 해당하면",
            "조기재취업 수당 — 제64조 제1항·제3항.",
            "2026년 12월 31일 상태",
            "2026년 12월 28일 조문 대조",
        ):
            if marker not in h:
                errors.append(f"unemployment 148차: '{marker[:40]}' 없음")
        src = ROOT / "posts" / "unemployment-benefit-2027-limits-guide.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            # 152차 고용보험법 시행령 국무회의 의결(12-29) 반영으로 updated 12-29 — 12-28 또는 12-29 허용
            # 162차 고용보험법 시행령 공포(12-31)·상한 70,568원 반영으로 updated 12-31 — 함께 허용
            if all(f"updated: 2026-{d}" not in st[:700] for d in ("12-28", "12-29", "12-31")):
                errors.append("unemployment: updated 2026-12-28·12-29·12-31 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in (
                "law.go.kr/법령/고용보험법/제45조",
                "law.go.kr/법령/고용보험법/제46조",
                "law.go.kr/법령/고용보험법/제48조",
                "law.go.kr/법령/고용보험법/제49조",
                "law.go.kr/법령/고용보험법/제50조",
                "law.go.kr/법령/고용보험법/별표1",
                "law.go.kr/법령/고용보험법/제40조",
                "law.go.kr/법령/고용보험법/제41조",
                "law.go.kr/법령/고용보험법/제58조",
                "law.go.kr/법령/고용보험법/제64조",
            ):
                if link not in sources:
                    errors.append(f"unemployment 148차: 공식 링크 '{link}' 없음")
    ins = DIST / "insurance-renewal-checklist-2026" / "index.html"
    if not ins.exists():
        errors.append("/insurance-renewal-checklist-2026/ 없음")
    else:
        h = ins.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "숫자의 근거 — 자동차손해배상 보장법 제6조·제8조 원문",
            "만기 안내 두 번 — 제6조 제1항.",
            "75일 전부터 30일 전까지의 기간 및 30일 전부터 10일 전까지의 기간",
            "통지를 생략할 수 있습니다",
            "미가입자 통보와 가입 명령 — 제6조 제2항부터 제4항까지.",
            "10일 이상 15일 이하의 기간을 정하여",
            "등록번호판을 영치할 수 있습니다",
            "무보험 운행 금지 — 제8조.",
            "도로에서 운행하여서는 아니 됩니다",
            "5세대 실손 숫자의 출처.",
            "2026년 12월 28일 조문 대조",
        ):
            if marker not in h:
                errors.append(f"insurance-renewal 148차: '{marker[:40]}' 없음")
        src = ROOT / "posts" / "insurance-renewal-checklist-2026.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-28" not in st[:700]:
                errors.append("insurance-renewal: updated 2026-12-28 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in (
                "law.go.kr/법령/자동차손해배상보장법/제6조",
                "law.go.kr/법령/자동차손해배상보장법/제8조",
            ):
                if link not in sources:
                    errors.append(f"insurance-renewal 148차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "805개",
            "32건",
            "1,851건",
        ):
            if marker not in ahtml:
                errors.append(f"/about/: 148차 마커 '{marker[:44]}' 없음")


def check_cycle149_blocks():
    """149차 신설 --- B-2789: E-E-A-T 심화 2편(조문 원문 대조·조문 단위 링크) — 남은 저링크 글과 2027 세제개편 허브.

    - jeonse-guarantee-hug-hf-sgi-2026(공식 링크 2개): 새 H2 '숫자의 근거 — 주택도시기금법 제26조·시행령 제21조 원문' —
      제26조 제1항 제2호(보증업무), 제3항(질권 등 담보권·업무협약·정관 제한), 시행령 제21조 제1항 제3호의2(정의),
      제3항(보증료 승인)·제4항(약관), 제27조 제2항 제2호(상습 채무불이행자 공개 대상), 주거기본법 제15조 제3항(주거비 보조).
      요율·한도·126% 룰은 HUG 약관·상품 안내 값임을 명시. 공식 링크 2→6개, updated 12-29. 정정 0건.
    - tax-changes-2027-household(공식 링크 7개): 새 H2 '숫자의 근거 — 12월 22일 공포된 법률 조문과 시행령에 남은 것' —
      소득세법 제50조 제1항 제2·3호(300만·750만원), 제59조의3 제1항(100분의 12·청년 퇴직연금 100분의 15)·제5항,
      조세특례제한법 제95조의2 제1항(1,400만원·제2호 청년 2027~2029)·제2항, 제126조의2 제2항(대중교통 40% 삭제·직불 30·신용 15)·
      제10항(250·300·350·400만원)·제11항(100·200만원), 제100조의3 제1항, 제58조 제1항·제4항. 최신 시행령 [시행 2026. 12. 3.]
      대통령령 제36878호·제36902호로 청년 나이·지방우대권역 개정 시행령 공포 전. 공식 링크 7→15개, updated 12-29. 정정 0건.
    - /about/: 공식 출처 링크 652→763개·공개 정정 31건·자동 테스트 1,851건 유지.
    """
    je = DIST / "jeonse-guarantee-hug-hf-sgi-2026" / "index.html"
    if not je.exists():
        errors.append("/jeonse-guarantee-hug-hf-sgi-2026/ 없음")
    else:
        h = je.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "숫자의 근거 — 주택도시기금법 제26조·시행령 제21조 원문",
            "보증업무의 근거 — 주택도시기금법 제26조 제1항 제2호.",
            "임대차계약 또는 전세계약의 종료에 따른 보증금의 반환을 책임지는 보증",
            "2024년 4월 9일 대통령령 제34398호로 신설",
            "전세대출 담보권이 설정된 집 — 법 제26조 제3항.",
            "질권 등 금융기관의 담보권이 설정되어 있으면",
            "담보인정비율 등 정관으로 정하는 보증 가입 제한 사유",
            "보증료와 약관 — 시행령 제21조 제3항·제4항.",
            "국토교통부장관의 승인을 받아야",
            "약관·상품 안내의 값이므로 약관이 바뀌면 함께 바뀝니다",
            "상습 채무불이행자 공개 — 시행령 제27조 제2항 제2호.",
            "보증료 지원의 근거 — 주거기본법 제15조 제3항.",
            "예산의 범위에서 주거비의 전부 또는 일부를 보조할 수 있습니다",
            "HF·SGI는 이 법의 보증이 아닙니다.",
            "2026년 12월 29일 추가 확인",
        ):
            if marker not in h:
                errors.append(f"jeonse-guarantee 149차: '{marker[:40]}' 없음")
        src = ROOT / "posts" / "jeonse-guarantee-hug-hf-sgi-2026.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-29" not in st[:700]:
                errors.append("jeonse-guarantee: updated 2026-12-29 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in (
                "law.go.kr/법령/주택도시기금법/제26조",
                "law.go.kr/법령/주택도시기금법시행령/제21조",
                "law.go.kr/법령/주택도시기금법시행령/제27조",
                "law.go.kr/법령/주거기본법/제15조",
            ):
                if link not in sources:
                    errors.append(f"jeonse-guarantee 149차: 공식 링크 '{link}' 없음")
    tc = DIST / "tax-changes-2027-household" / "index.html"
    if not tc.exists():
        errors.append("/tax-changes-2027-household/ 없음")
    else:
        h = tc.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "숫자의 근거 — 12월 22일 공포된 법률 조문과 시행령에 남은 것",
            "부양가족 소득요건 300만원 — 소득세법 제50조 제1항 제2호·제3호.",
            "총급여액 750만원 이하의 근로소득만 있는 경우를 포함합니다",
            "청년 퇴직연금계좌 우대율 — 소득세법 제59조의3 제1항.",
            "100분의 12",
            "제5항은 계산방법·신청 절차를 대통령령에 맡깁니다",
            "월세 세액공제 한도 1,400만원 — 조세특례제한법 제95조의2 제1항.",
            "2027년 1월 1일부터 2029년 12월 31일까지 지급하는 월세액",
            "대중교통 40% 삭제와 추가한도 200만원 — 조세특례제한법 제126조의2.",
            "제2항 제2호(대중교통 40%)가 삭제",
            "제11항 제1호는 그 합계액 중 연 100만원(총급여 7,000만원 이하 연 200만원)",
            "근로장려금 — 조세특례제한법 제100조의3 제1항.",
            "고향사랑기부 권역별 공제율 — 조세특례제한법 제58조 제1항.",
            "제4항(신설)은 둘 이상 지자체에 기부할 때 적용순서·계산을 대통령령에 맡깁니다",
            "시행령에 남은 것 — 12월 29일 현재 공포 전.",
            "대통령령 제36973호",
            "대통령령 제36902호",
            "2026년 12월 29일 추가 확인",
        ):
            if marker not in h:
                errors.append(f"tax-changes 149차: '{marker[:40]}' 없음")
        for gone in (
            "15~34세 청년은 이 소득요건을",
            "개정 후에는 <strong>15~34세 청년이면",
        ):
            if gone in h:
                errors.append(f"tax-changes 149차: 옛 문구 '{gone[:40]}' 남음")
        src = ROOT / "posts" / "tax-changes-2027-household.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-29" not in st[:700]:
                errors.append("tax-changes: updated 2026-12-29 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in (
                "law.go.kr/법령/소득세법/제50조",
                "law.go.kr/법령/소득세법/제59조의3",
                "law.go.kr/법령/조세특례제한법/제95조의2",
                "law.go.kr/법령/조세특례제한법/제126조의2",
                "law.go.kr/법령/조세특례제한법/제100조의3",
                "law.go.kr/법령/조세특례제한법/제58조",
                "law.go.kr/법령/조세특례제한법시행령/제95조",
                "law.go.kr/법령/소득세법시행령/제118조의2",
            ):
                if link not in sources:
                    errors.append(f"tax-changes 149차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "805개",
            "32건",
            "1,851건",
        ):
            if marker not in ahtml:
                errors.append(f"/about/: 149차 마커 '{marker[:44]}' 없음")


def check_cycle150_blocks():
    """150차 신설 --- B-2790: 노인장기요양보험법 시행령 공포(2026-12-29, 대통령령 제37003호, [시행 2027. 1. 1.], 제4조 100만분의 9,994) 반영
    + 소득세법 시행령 12-29 개정(제36973호, 2027 세제개편과 별개) 문구 갱신 + missing-receipts E-E-A-T 조문 원문 절.

    - 7편(2027-changes-summary·four-insurances-rates-2027·health-insurance-dependent-voluntary-2026·health-insurance-premium-cut-2026·
      january-2027-calendar-benefit-tax·salary-take-home-2026-2027·wage-total-report-2027-four-insurances)에
      '대통령령 제37003호로 공포'(wage-total은 '시행령 공포(12-29)')가 있고, 장기요양 시행령을 '의결·공포 전'으로 말하던
      옛 문구가 없다. 7편 모두 updated 2026-12-29.
    - tax-changes-2027-household: 최신 시행령 문장이 '대통령령 제36973호'·'대통령령 제36902호'를 말하고 옛 '제36878호'가 없다.
    - missing-receipts-year-end-tax-2026: 새 H2 '숫자의 근거 — 소득세법 시행령 제216조의3·제118조의5·제118조의6 원문',
      조문 링크 6개(소득세법 제59조의4, 소득세법 시행령 제118조의5·제118조의6·제216조의3, 조세특례제한법 제95조의2·시행령 제95조),
      updated 2026-12-29.
    - /about/: 공식 출처 링크 664→763개·공개 정정 31건·자동 테스트 1,851건 유지.
    """
    longterm = {
        "2027-changes-summary": "대통령령 제37003호로 공포",
        "four-insurances-rates-2027": "대통령령 제37003호로 공포",
        "health-insurance-dependent-voluntary-2026": "대통령령 제37003호로 공포",
        "health-insurance-premium-cut-2026": "대통령령 제37003호로 공포",
        "january-2027-calendar-benefit-tax": "대통령령 제37003호로 공포",
        "salary-take-home-2026-2027": "대통령령 제37003호로 공포",
        "wage-total-report-2027-four-insurances": "시행령 공포(12-29)",
    }
    gone = (
        "국무회의 의결, 공포 전",
        "국무회의 의결·공포 전",
        "의결·공포 전",
        "국무회의에서 의결돼 공포 전",
        "12월 26일 현재 공포 전입니다",
        "의결(12.22)·공포 전",
        "국무회의 12.22 의결 (공포 전)",
    )
    for slug, marker in longterm.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        if marker not in h:
            errors.append(f"/{slug}/: 150차 장기요양 시행령 공포 마커 '{marker}' 없음")
        for g in gone:
            if g in h:
                errors.append(f"/{slug}/: 150차 옛 문구 '{g}' 남음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists() and "updated: 2026-12-29" not in src.read_text(encoding="utf-8")[:700] and "updated: 2026-12-31" not in src.read_text(encoding="utf-8")[:700] and "updated: 2027-01-01" not in src.read_text(encoding="utf-8")[:700]:
            errors.append(f"{slug}: updated 2026-12-29 아님")
    tc = DIST / "tax-changes-2027-household" / "index.html"
    if tc.exists():
        h = tc.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "대통령령 제36973호",
            "대통령령 제36902호",
            "2027년 1월 1일 시행 개정 시행령은 아직 공표되지 않았습니다",
        ):
            if marker not in h:
                errors.append(f"tax-changes 150차: '{marker[:40]}' 없음")
        if "대통령령 제36878호" in h:
            errors.append("tax-changes 150차: 옛 '대통령령 제36878호' 남음")
    mr = DIST / "missing-receipts-year-end-tax-2026" / "index.html"
    if not mr.exists():
        errors.append("/missing-receipts-year-end-tax-2026/ 없음")
    else:
        h = mr.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "숫자의 근거 — 소득세법 시행령 제216조의3·제118조의5·제118조의6 원문",
            "시력보정용 안경·콘택트렌즈)와 제5호(보청기)를 뺍니다(제3호)",
            "학원·체육시설은 목록에 없습니다",
            "출산 1회당 200만원 이내로 정합니다",
            "총급여액의 100분의 3을 곱한 금액을 초과하는 의료비(연 700만원 한도)",
            "교복구입비는 중·고등학교 학생만 학생 1명당 연 50만원이고",
            "증명자료를 제출해야 합니다",
            "한도가 1,400만원으로 오르고 청년은 100분의 17입니다",
            "2026년 12월 29일 추가 확인",
        ):
            if marker not in h:
                errors.append(f"missing-receipts 150차: '{marker[:40]}' 없음")
        src = ROOT / "posts" / "missing-receipts-year-end-tax-2026.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-29" not in st[:700]:
                errors.append("missing-receipts: updated 2026-12-29 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in (
                "law.go.kr/법령/소득세법/제59조의4",
                "law.go.kr/법령/소득세법시행령/제118조의5",
                "law.go.kr/법령/소득세법시행령/제118조의6",
                "law.go.kr/법령/소득세법시행령/제216조의3",
                "law.go.kr/법령/조세특례제한법/제95조의2",
                "law.go.kr/법령/조세특례제한법시행령/제95조",
            ):
                if link not in sources:
                    errors.append(f"missing-receipts 150차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 150차 마커 '{marker[:44]}' 없음")


def check_cycle151_blocks():
    """151차 신설 --- B-2791: card-discount-vs-spending-requirement-2026(저링크 3개) E-E-A-T 심화.

    새 H2 '숫자의 근거 — 조세특례제한법 제126조의2·시행령 제121조의2 원문'(2026년 귀속 [시행 2026. 1. 1.]
    조문 원문 절, 번호 목록 9개). 확인한 자료의 일반 조세특례제한법 링크를 조문 링크 2개
    (조세특례제한법 제126조의2, 조세특례제한법 시행령 제121조의2)로 바꿔 공식 링크 3→4개,
    전체 669→763개. updated 2026-12-29, 원문 대조 정정 0건.
    """
    page = DIST / "card-discount-vs-spending-requirement-2026" / "index.html"
    if not page.exists():
        errors.append("/card-discount-vs-spending-requirement-2026/ 없음")
        return
    h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
    for marker in (
        "숫자의 근거 — 조세특례제한법 제126조의2·시행령 제121조의2 원문",
        "총급여액의 100분의 25를 넘으면",
        "전통시장 사용분 100분의 40, 대중교통 이용분 100분의 40, 문화체육 사용분 100분의 30",
        "신용 1,000만원+체크 1,000만원 225만원이 이 계산입니다",
        "총급여 7,000만원 초과는 1명 275만원, 2명 이상 300만원",
        "같은 조 제11항(2025년 12월 23일 신설, 2026년 1월 1일 시행)",
        "2024년 과세연도 계산에만 쓰입니다",
        "중고자동차는 구입금액의 100분의 10만 포함",
        "아파트관리비, 텔레비전시청료, 도로통행료는 신용카드등사용금액에서 뺍니다",
        "상품권 등 유가증권 구입비도 빠집니다",
        "연간소득금액 합계액이 100만원 이하(총급여 500만원 이하 근로소득만 있는 경우 포함)",
        "카드사 상품설명서·약관이 정하는 전월실적 제외 항목입니다",
        "2026년 12월 29일 추가 확인",
    ):
        if marker not in h:
            errors.append(f"card-discount 151차: '{marker[:44]}' 없음")
    src = ROOT / "posts" / "card-discount-vs-spending-requirement-2026.md"
    if src.exists():
        st = src.read_text(encoding="utf-8")
        if "updated: 2026-12-29" not in st[:700]:
            errors.append("card-discount: updated 2026-12-29 아님")
        sources = st.split("## 확인한 자료", 1)[-1]
        for link in (
            "law.go.kr/법령/조세특례제한법/제126조의2",
            "law.go.kr/법령/조세특례제한법시행령/제121조의2",
        ):
            if link not in sources:
                errors.append(f"card-discount 151차: 공식 링크 '{link}' 없음")
        if "law.go.kr/%EB%B2%95%EB%A0%B9/%EC%A1%B0%EC%84%B8%ED%8A%B9%EB%A1%80%EC%A0%9C%ED%95%9C%EB%B2%95)" in sources:
            errors.append("card-discount 151차: 옛 일반 조세특례제한법 링크 남음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 151차 마커 '{marker[:44]}' 없음")


def check_cycle152_blocks():
    """152차 신설(162차 갱신) --- 2026-12-29 국무회의 의결 → 2026-12-31 공포 반영.

    - 162차: 고용보험법 시행령 [시행 2027. 1. 1.] 대통령령 제37052호(2026. 12. 31. 공포) —
      제68조 제1항 상한 = 최저임금×8시간×1.374배(2027년 117,614원, 하루 상한 70,568원),
      제3조 제1항 적용 제외 "1개월간 보수가 80만원 미만인 근로자", 제3조의3 보수 합산 신청 신설,
      부칙 제2조 시행 전 이직자는 종전 상한(68,100원).
    - 고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률 시행령 [시행 2027. 1. 1.]
      대통령령 제37053호(2026. 12. 31. 공포) — 제12조 제1항 제2호 실업급여 보험료율 1천분의 20(노사 각 1.0%).
    - 6편(four-insurances-rates-2027·unemployment-benefit-2027-limits-guide·2027-changes-summary·
      salary-take-home-2026-2027·wage-total-report-2027-four-insurances·parental-leave-benefit-2026-2027)을
      공포 상태로 전환, 모두 updated 2026-12-31. 공식 링크 763개·공개 정정 31건·자동 테스트 1,851건 유지.
    """
    pages = {
        "four-insurances-rates-2027": (
            "시행령 공포(12.31, 제37053호)",
            "고용보험 실업급여 2.0%",
            "고용보험 실업급여 요율 1.8%→2.0%는 12월 29일 국무회의 의결을 거쳐 12월 31일 대통령령 제37053호로 공포",
            "가입 기준을 '월 60시간 이상 근로'에서 '월 보수 80만원 이상'으로 바꿉니다",
            "대통령령 제37059호가 아니라",
        ),
        "unemployment-benefit-2027-limits-guide": (
            "대통령령 제37052호(2026. 12. 31. 공포, 2027. 1. 1. 시행)",
            "시행령 공포(12.31, 대통령령 제37052호)",
            "시행령 공포(12.31, 대통령령 제37053호), 2027.1.1 시행",
            "1개월간 보수가 80만원 미만인 근로자",
            "최저임금×8시간×1.374배의 60%, 70,568원",
            "2026년 12월 31일 상태",
        ),
        "2027-changes-summary": (
            "확정 · 시행령 공포(12.31, 제37052호)",
            "확정 · 시행령 공포(12.31, 제37053호)",
            "대통령령 제37052호)과 보험료징수법 시행령(대통령령 제37053호)이 2027년 1월 1일",
            "고용보험료율 2.0%·가입 기준 월 보수 80만원",
        ),
        "salary-take-home-2026-2027": (
            "1.8% → 2.0%(12.31 공포), 근로자 0.9% → 1.0%",
            "대통령령 제37053호로 공포돼 2027년 1월 1일부터 실업급여 보험료율이 1.8%에서 2.0%",
            "대통령령 제37053호로 공포된 개정령이 2027년 1월 1일부터 1,000분의 20(2.0%)으로 올립니다",
        ),
        "wage-total-report-2027-four-insurances": (
            "시행령 공포(12-31, 대통령령 제37053호)",
            "대통령령 제37052호)은 가입 기준을 월 보수 80만원 이상으로, 구직급여 상한을 하루 70,568원으로",
        ),
        "parental-leave-benefit-2026-2027": (
            "대통령령 제37053호)으로 공포돼 2027년 1월 1일부터 시행됩니다",
            "고용보험료가 0.9%에서 1.0%로 올랐는지",
            "2026년 12월 31일 재확인",
        ),
    }
    gone_map = {
        "four-insurances-rates-2027": ("국무회의 의결(12.29) — 공포 전", "1.8% (개정안 2.0%)"),
        "unemployment-benefit-2027-limits-guide": ("12.29 국무회의 의결, 공포 전", "상한 68,100원보다 380원 높음"),
        "2027-changes-summary": ("상한 연동 시행령 12.29 의결, 공포 전", "고용보험 실업급여 보험료율 2.0%**: 고용보험 및"),
        "salary-take-home-2026-2027": ("2.0% 개정 시행령 12.29 의결, 공포 전", "1.8% → 1.8% (2.0%"),
        "wage-total-report-2027-four-insurances": ("고용보험 2.0%는 12.29 국무회의 의결 뒤 공포 전",),
        "parental-leave-benefit-2026-2027": ("그 요율 인상은 2026년 12월 29일 국무회의에서 의결된",),
    }
    for slug, markers in pages.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if slug == "four-insurances-rates-2027" and marker == "대통령령 제37059호가 아니라":
                continue
            if marker not in h:
                errors.append(f"{slug} 162차: '{marker[:44]}' 없음")
        for gone in gone_map.get(slug, ()):
            if gone in h:
                errors.append(f"{slug} 162차: 옛 문구 '{gone[:40]}' 남음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            head = src.read_text(encoding="utf-8")[:700]
            if "updated: 2026-12-31" not in head and "updated: 2027-01-01" not in head:
                errors.append(f"{slug}: updated 2026-12-31 아님")
    tool = DIST / "tools" / "unemployment" / "index.html"
    if tool.exists():
        th = tool.read_text(encoding="utf-8").replace("\u00a0", " ")
        if "대통령령 제37052호로 공포" not in th:
            errors.append("/tools/unemployment/: 162차 대통령령 제37052호 공포 문구 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 152차 마커 '{marker[:44]}' 없음")


def check_cycle153_blocks():
    """153차 신설 --- 2026-12-29 14:30 본회의 결과 반영.

    - 지방세특례제한법 일부개정법률안 대안(의안 2224184)이 12-29 제440회 국회(임시회) 제3차 본회의에서 원안가결.
      의안정보시스템 의결일자 2026-12-29·원안가결, 의안 원문 부칙 제1조 2027-01-01 시행·
      부칙 제3조 시행 이후 납세의무 성립분부터 적용. 생애최초 취득세 감면에 오피스텔 포함·40세 미만 300만원 한도.
      one-house-capital-gains-first-home-2026에 반영(updated 2026-12-29, 공식 링크 추가 없음).
    - 같은 날 본회의는 파병연장 동의안 4건과 일몰법 3건(청년고용촉진특별법·예금자보호법·지방세특례제한법)만 처리하고
      나머지 일몰법 5건은 필리버스터에 들어가 기초연금법·아동수당법 개정안은 안건에 오르지 않아 계류 중 —
      basic-pension-2027-january-amount·2027-changes-summary의 12-29 상태 갱신(updated 2026-12-29).
    - 고용보험법 시행령·보험료징수법 시행령은 12-29 17:20 국가법령정보센터에 공포 전(제36588호·제35935호) — 6편 현행 수치 유지.
    - 공식 링크 763개·공개 정정 31건·자동 테스트 1,851건 유지.
    """
    pages = {
        "one-house-capital-gains-first-home-2026": (
            "12월 29일 국회 본회의를 통과한 뒤, 12월 31일 필리버스터 종결과 함께 본회의가 산회해 정부로 이송됐고, 정부는 같은 날 오후 9시 40분께 한성숙 국무총리 주재 제57회 임시국무회의에서 이를 의결·공포했습니다",
            "이 대안은 2026년 12월 29일 국회 본회의에서 원안가결됐고, 사흘간의 필리버스터가 12월 31일 오후 7시 59분께 종결되면서 본회의가 산회해 같은 날 정부로 이송됐습니다",
            "법 시행일인 2027년 1월 1일 이후 납세의무가 성립하는 취득분부터 40세 미만 청년은 300만원 한도 대상",
            "전용 60㎡ 이하이면서 취득당시가액 3억원(수도권 6억원) 이하인 주거용 오피스텔을 300만원 한도에",
            "부칙 제1조는 2027년 1월 1일 시행, 부칙 제4조(지방세 감면에 관한 적용례)는 제36조의3 제1항부터 제4항까지의 개정규정을 이 법 시행 이후 납세의무가 성립하는 경우부터 적용",
            "2026년 12월 29일 제440회 국회(임시회) 제3차 본회의 원안가결, 2026년 12월 31일 본회의 산회 뒤 정부 이송, 같은 날 제57회 임시국무회의에서 의결·공포(법률 제22178호, 2026년 12월 31일 공포·2027년 1월 1일 시행 — 법제처 국민참여입법센터 법령목록에서 2027년 1월 1일 확인)",
        ),
        "basic-pension-2027-january-amount": (
            "2027년 고시는 1월 1일 현재까지 없고, 38만원 개정안은 12월 31일 본회의에서도 안건에 오르지 않아 계류 중입니다",
            "12월 29일 본회의는 파병연장 동의안 4건과 일몰법 3건(청년고용촉진특별법·예금자보호법·지방세특례제한법)을 처리하고 나머지 일몰법 5건은 필리버스터에 들어가, 기초연금법 개정안은 안건에 오르지 않았습니다",
            "12월 23일 본회의는 여야 합의 없이 자정에 자동 산회",
            "12월 29일 본회의는 파병연장 동의안 4건과 일몰법 3건(청년고용촉진특별법·예금자보호법·지방세특례제한법)을 처리",
        ),
        "2027-changes-summary": (
            "2027년 값은 2027년 1월 1일 13시 현재 발표 전입니다",
            "12월 29일 본회의 안건에는 오르지 않아 계류 중이고 정부 계획은 2027년 4월 시행입니다",
            "12월 29일 본회의는 파병연장 동의안 4건과 일몰법 3건(청년고용촉진특별법·예금자보호법·지방세특례제한법)을 처리",
        ),
    }
    gone_map = {
        "one-house-capital-gains-first-home-2026": (
            "본회의를 기다리고 있습니다",
            "다만 국회 본회의 의결 전이라 아직 시행되지 않았습니다",
        ),
        "basic-pension-2027-january-amount": (
            "2027년 고시는 12월 24일 현재",
            "다음 본회의는 12월 29일 열릴 것으로 보도됐습니다",
        ),
        "2027-changes-summary": ("이제 본회의 의결만 남아 있고",),
    }
    for slug, markers in pages.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 153차: '{marker[:44]}' 없음")
        for gone in gone_map.get(slug, ()):
            if gone in h:
                errors.append(f"{slug} 153차: 옛 문구 '{gone[:40]}' 남음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 153차 마커 '{marker[:44]}' 없음")


def check_cycle154_blocks():
    """154차 신설 --- 2026-12-29 저녁: 원문 대조 P1 정정(기부금 세액공제 글) + E-E-A-T 심화(중소기업 취업자 소득세 감면 글).

    - donation-tax-credit-2026: 공제율(1,000만원 이하 100분의 15, 초과분 100분의 30)의 근거를 소득세법
      제59조의4 제8항(2024년 한시 10% 추가공제)으로 잘못 적었고, '기부금 세액공제에는 금액 한도가
      따로 없다'고 했는데 제59조의4 제4항 제2호는 일반기부금 한도액(소득금액의 100분의 30, 종교단체
      기부가 있으면 100분의 10 + min(소득금액 100분의 20, 종교단체 외 기부금))을 두고, 한도·산출세액
      초과분은 제61조 제2항으로 10년 이월. 본문·FAQ·차트 각주 고침 + '숫자의 근거' 절 신설
      (제59조의4 제4항·제6항·제8항, 제61조 제2항, 제34조). 확인한 자료 소득세법 일반 링크 1개를
      조문 링크 3개로(공식 링크 7→9개, 전체 670→763개).
    - sme-employment-income-tax-credit-2026: '숫자의 근거 — 조세특례제한법 제30조·시행령 제27조 원문' 절
      신설(현행·[시행 2027. 1. 1.] 개정본, 권역별 5·6·7·10년·그 외 70·75·80·90%, 제10조 제1항 제1호 나목
      권역, 시행령 제27조 1~7항). 확인한 자료에 조세특례제한법 제10조 링크 추가(7→8개, 전체 763개).
    - /about/: 공개 정정 30→31건(12-29 행), 공식 출처 링크 670→763개, 자동 테스트 1,851건 유지.
    """
    pages = {
        "donation-tax-credit-2026": (
            "숫자의 근거 — 소득세법 제59조의4 제4항·제61조 제2항 원문",
            "일반기부금은 소득금액(총급여에서 근로소득공제를 뺀 금액)의 30%까지 세액공제 대상에 들어갑니다",
            "종교단체에 낸 금액이 있으면 소득금액의 10%에 소득금액의 20%와 종교단체 외 기부금 중 적은 금액을 더한 금액이 한도입니다(소득세법 제59조의4 제4항 제2호)",
            "한도를 넘거나 그해 산출세액을 넘는 금액은 다음 과세기간부터 10년 안에 이월해 공제받습니다(제61조 제2항)",
            "100분의 15(그 금액이 1천만원을 초과하면 그 초과분은 100분의 30)",
            "2024년 한시 추가공제 — 제59조의4 제8항",
            "제2항 산출세액·한도액 초과 기부금의 10년 이월",
        ),
        "sme-employment-income-tax-credit-2026": (
            "숫자의 근거 — 조세특례제한법 제30조·시행령 제27조 원문",
            "청년은 1권역 5년·2권역 6년·3권역 7년·4권역 10년 동안 90%, 청년이 아닌 대상자는 3년 동안 1권역 70%·2권역 75%·3권역 80%·4권역 90%를 감면받습니다",
            "2027년 1월 1일부터 시행되는 개정법에서는",
            "까지로 늘어납니다",
            "제10조 제1항 제1호 나목",
            "감면 대상 업종 — 시행령 제27조 제3항",
            "청년 나이와 병역 — 시행령 제27조 제1항 제1호",
        ),
    }
    gone_map = {
        "donation-tax-credit-2026": (
            "금액 한도는 따로 없습니다",
            "기부금 세액공제에는 금액 한도가 따로 없습니다",
            "자료: 소득세법 제59조의4 제8항(1,000만원 이하 15%·초과분 30%)",
            "제59조의4 제4항·제8항(특별세액공제와 기부금 공제율)",
        ),
    }
    for slug, markers in pages.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 154차: '{marker[:44]}' 없음")
        for gone in gone_map.get(slug, ()):
            if gone in h:
                errors.append(f"{slug} 154차: 옛 문구 '{gone[:40]}' 남음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-29" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-29 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            if slug == "donation-tax-credit-2026":
                for link in (
                    "law.go.kr/법령/소득세법/제59조의4",
                    "law.go.kr/법령/소득세법/제61조",
                    "law.go.kr/법령/소득세법/제34조",
                ):
                    if link not in sources:
                        errors.append(f"donation 154차: 공식 링크 '{link}' 없음")
                if "law.go.kr/법령/소득세법)" in sources:
                    errors.append("donation 154차: 옛 일반 소득세법 링크 남음")
            else:
                for link in (
                    "law.go.kr/법령/조세특례제한법/제30조",
                    "law.go.kr/법령/조세특례제한법/제10조",
                    "law.go.kr/법령/조세특례제한법시행령/제27조",
                ):
                    if link not in sources:
                        errors.append(f"sme 154차: 공식 링크 '{link}' 없음")
                if "lsJoLnkSeq=1031949761" in sources:
                    errors.append("sme 154차: 옛 조세특례제한법 제30조 링크 남음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건", "제59조의4 제8항으로 적었는데"):
            if marker not in ahtml:
                errors.append(f"/about/: 154차 마커 '{marker[:44]}' 없음")


def check_cycle155_blocks():
    """155차 신설 --- 2026-12-30 새벽: E-E-A-T 조문 원문 절 2편(정정 0건, 공식 링크 673→763개).

    - youth-support-2026-2027-comparison: '숫자의 근거 — 조세특례제한법 제91조의25·제91조의22,
      구직자취업촉진법 제18조~제20조 원문' 절 신설. 제91조의25(현행·[시행 2027. 1. 1.] 개정본,
      소득 요건 1~4호 삭제·2028년 12월 31일 가입·연 600만원·3년), 제91조의22(2025년 12월 31일
      가입·연 840만원·제3항 제2호 갈아타기 추징 제외), 제91조의29 제15항(2027년 ISA 잔액 납입),
      구직자취업촉진법 제7조·제6조(기준 중위 60%·120%, 재산 6억원, 2년 안 취업)·제18·19조(금전
      지급, 고용정책심의회 심의 월 단위)·제20조(6개월, 최대 1년, 1개월 주기)·제21·23조(소득 신고,
      압류 금지). 2027년 소득 요건 폐지를 법 개정으로 밝히고 시행령 공포 전(제36902호) 명시.
      조문 링크 8개 추가(3→11개).
    - newborn-jeonse-loan-vs-guarantee-2026: '숫자의 근거 — 주택도시기금법 제9조·제26조·제34조
      원문' 절 신설. 제9조 제1항 제1호 나목(국민주택규모 이하 주택의 구입·임차·개량에 출자·융자),
      제10조(운용·관리·공사·금융기관 위탁), 제11조(전자시스템), 제26조(제1항 제2호 전세보증금반환
      보증, 제3항 질권·업무협약·정관 제한), 제34조(본인·배우자 금융·신용·보험정보 동의서면),
      제34조의5(상습 채무불이행자 공개 요건), 제34조의7(임대인 정보 제공). 조문 링크 7개 추가(2→9개).
    - /about/: 공식 출처 링크 673→763개, 공개 정정 31건·자동 테스트 1,851건 유지(정정 0건).
    """
    pages = {
        "youth-support-2026-2027-comparison": (
            "숫자의 근거 — 조세특례제한법 제91조의25·제91조의22, 구직자취업촉진법 제18조~제20조 원문",
            "제91조의25 제1항 [시행 2027. 1. 1.] 개정본(법률 제22152호)",
            "1~4호 소득 요건이 모두 삭제되고 '대통령령으로 정하는 청년'이 2028년 12월 31일까지 가입하면 비과세됩니다",
            "제91조의25 제2항: 청년미래적금은 1명당 1개 계좌, 납입한도 연 600만원 이하(월 50만원), 계약기간 3년이어야 합니다",
            "제91조의22 제3항 제2호",
            "제91조의29 제15항(2027년 1월 1일 시행)",
            "구직촉진수당은 가구 월평균 총소득이 기준 중위소득의 60% 이내 범위에서",
            "지급액은 고용노동부장관이 고용정책심의회의 심의를 거쳐 월 단위로 정합니다",
            "수급자격 인정 통지일부터 6개월",
            "2026년 12월 30일 조문 대조",
            "2027년 1월 1일 시행 개정법은 조세특례제한법 제91조의25 제1항의 소득 요건 1~4호를 모두 삭제",
        ),
        "newborn-jeonse-loan-vs-guarantee-2026": (
            "숫자의 근거 — 주택도시기금법 제9조·제26조·제34조 원문",
            "제9조 제1항 제1호 나목: 기금의 주택계정은 국민주택규모 이하 주택의 구입·임차 또는 개량에 출자·융자합니다",
            "제10조 제1항~제3항",
            "제11조 제1항: 국토교통부장관은 기금의 운용·관리 업무를 전자적으로 처리하는 전자시스템",
            "제26조 제1항 제2호: 주택도시보증공사의 업무에 전세보증금반환보증이 들어갑니다",
            "제34조 제1항·제2항",
            "제34조의5 제1항",
            "제34조의7 제1항",
            "2026년 12월 30일 조문 대조",
        ),
    }
    links_map = {
        "youth-support-2026-2027-comparison": (
            "law.go.kr/법령/조세특례제한법/제91조의25",
            "law.go.kr/법령/조세특례제한법/제91조의22",
            "law.go.kr/법령/조세특례제한법/제91조의29",
            "law.go.kr/법령/구직자취업촉진및생활안정지원에관한법률/제6조",
            "law.go.kr/법령/구직자취업촉진및생활안정지원에관한법률/제7조",
            "law.go.kr/법령/구직자취업촉진및생활안정지원에관한법률/제18조",
            "law.go.kr/법령/구직자취업촉진및생활안정지원에관한법률/제19조",
            "law.go.kr/법령/구직자취업촉진및생활안정지원에관한법률/제20조",
        ),
        "newborn-jeonse-loan-vs-guarantee-2026": (
            "law.go.kr/법령/주택도시기금법/제9조",
            "law.go.kr/법령/주택도시기금법/제10조",
            "law.go.kr/법령/주택도시기금법/제11조",
            "law.go.kr/법령/주택도시기금법/제26조",
            "law.go.kr/법령/주택도시기금법/제34조",
            "law.go.kr/법령/주택도시기금법/제34조의5",
            "law.go.kr/법령/주택도시기금법/제34조의7",
        ),
    }
    for slug, markers in pages.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 155차: '{marker[:44]}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-30" not in st[:700] and "updated: 2026-12-31" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-30·12-31 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in links_map[slug]:
                if link not in sources:
                    errors.append(f"{slug} 155차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 155차 마커 '{marker[:44]}' 없음")


def check_cycle156_blocks():
    """156차 신설 --- 2026-12-30 05:12: E-E-A-T 조문 원문 절 2편(정정 0건, 공식 링크 688→763개).

    - telecom-subscription-cost-checklist: '숫자의 근거 — 전기통신사업법 제32조의11·제32조의15·
      제32조의21, 제38조·제50조 원문' 절 신설. 제32조의11(2025. 1. 21. 신설, 지원금을 받지 않은
      이용자에게 요금할인 등 혜택 제공 의무), 제32조의15(구입비용 구분 고지, 요금할인액을 지원금으로
      설명·광고 금지), 제32조의12·시행령 제37조의19(차별 지급 금지·우대 지원금 예외), 제32조의21·
      시행령 제37조의30(최적요금제 고지, 2026. 3. 31. 신설), 제38조·제38조의2(도매제공, 알뜰폰 근거),
      제50조 제1항 제5호·제5호의2(금지행위), 제32조의4(부정이용 방지), 제28조(이용약관 신고),
      제2조 제27호(지원금 정의). 본문의 '과도한 현금 페이백은 전기통신사업법 위반' 단정을 조문에 맞게
      표현 보정. 조문 링크 13개 추가(3→16개).
    - small-business-stability-voucher-2026: '숫자의 근거 — 소상공인기본법 제2조·소상공인 보호 및
      지원에 관한 법률 제9조, 보조금 관리에 관한 법률 제30조·제31조 원문' 절 신설. 소상공인보호법
      제2조 제1호·제9조, 소상공인기본법 제2조(소기업 중 상시 근로자 10명 미만 등)·시행령 제3조
      (업종별 10명·5명 미만), 보조금 관리에 관한 법률 제30조(교부 결정 취소)·제31조(보조금·이자 반환),
      부가가치세법 제61조 제2항(12개월 환산·1개월 미만 끝수). 조문 링크 7개 추가(3→10개).
    - /about/: 공식 출처 링크 688→763개, 공개 정정 31건·자동 테스트 1,851건 유지(정정 0건).
    """
    pages = {
        "telecom-subscription-cost-checklist": (
            "숫자의 근거 — 전기통신사업법 제32조의11·제32조의15·제32조의21, 제38조·제50조 원문",
            "제32조의11(지원금을 받지 아니한 이용자에 대한 혜택 제공, 2025년 1월 21일 신설)",
            "요금할인 등 혜택을 제공하여야 합니다",
            "제32조의15(이동통신단말장치 구입비용 구분 고지 등, 2025년 1월 21일 신설)",
            "제32조의12·시행령 제37조의19(지원금의 차별 지급 금지)",
            "제32조의21·시행령 제37조의30(최적요금제의 고지, 2026년 3월 31일 신설)",
            "제38조 제1항·제5항·제38조의2(도매제공)",
            "제50조 제1항 제5호·제5호의2(금지행위)",
            "제32조의4 제1항 제1호·제2항(부정이용 방지)",
            "제28조(이용약관의 신고)",
            "약정의 요금할인은 지원금이 아니라 지원금을 받지 않은 이용자에게 주는 요금 혜택입니다",
            "2026년 12월 30일 조문 대조",
        ),
        "small-business-stability-voucher-2026": (
            "숫자의 근거 — 소상공인기본법 제2조·소상공인 보호 및 지원에 관한 법률 제9조, 보조금 관리에 관한 법률 제30조·제31조 원문",
            "소상공인 보호 및 지원에 관한 법률 제2조 제1호",
            "소상공인기본법 제2조 제1항: 소상공인은 「중소기업기본법」 제2조 제2항에 따른 소기업 중",
            "소상공인기본법 시행령 제3조 제1항",
            "소상공인 보호 및 지원에 관한 법률 제9조(소상공인의 경영안정 등 지원)",
            "보조금 관리에 관한 법률 제30조 제1항",
            "같은 법 제31조 제1항",
            "부가가치세법 제61조 제2항",
            "2026년 12월 30일 조문 대조",
        ),
    }
    gone_map = {
        "telecom-subscription-cost-checklist": (
            "과도한 현금 페이백을 약속하거나 타인 명의로 개통하는 것은 전기통신사업법 위반이고",
        ),
    }
    links_map = {
        "telecom-subscription-cost-checklist": (
            "law.go.kr/법령/전기통신사업법/제32조의11",
            "law.go.kr/법령/전기통신사업법/제32조의15",
            "law.go.kr/법령/전기통신사업법/제32조의12",
            "law.go.kr/법령/전기통신사업법/제32조의21",
            "law.go.kr/법령/전기통신사업법/제38조",
            "law.go.kr/법령/전기통신사업법/제38조의2",
            "law.go.kr/법령/전기통신사업법/제50조",
            "law.go.kr/법령/전기통신사업법/제32조의4",
            "law.go.kr/법령/전기통신사업법/제28조",
            "law.go.kr/법령/전기통신사업법/제2조",
            "law.go.kr/법령/전기통신사업법시행령/제37조의19",
            "law.go.kr/법령/전기통신사업법시행령/제37조의30",
            "law.go.kr/법령/전기통신사업법시행령/제37조의21",
        ),
        "small-business-stability-voucher-2026": (
            "law.go.kr/법령/소상공인보호및지원에관한법률/제2조",
            "law.go.kr/법령/소상공인보호및지원에관한법률/제9조",
            "law.go.kr/법령/소상공인기본법/제2조",
            "law.go.kr/법령/소상공인기본법시행령/제3조",
            "law.go.kr/법령/보조금관리에관한법률/제30조",
            "law.go.kr/법령/보조금관리에관한법률/제31조",
            "law.go.kr/법령/부가가치세법/제61조",
        ),
    }
    for slug, markers in pages.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 156차: '{marker[:44]}' 없음")
        for gone in gone_map.get(slug, ()):
            if gone in h:
                errors.append(f"{slug} 156차: 옛 문구 '{gone[:40]}' 남음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-30" not in st[:700] and "updated: 2026-12-31" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-30·12-31 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in links_map[slug]:
                if link not in sources:
                    errors.append(f"{slug} 156차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 156차 마커 '{marker[:44]}' 없음")


def check_cycle157_blocks():
    """157차 신설 --- 2026-12-30 09:12: E-E-A-T 조문 원문 절 2편(정정 0건, 공식 링크 708→763개).

    - energy-cashback-2026-winter: '숫자의 근거 — 에너지이용 합리화법 제9조·시행령 제16조,
      수요관리 투자사업 운영규정 원문' 절 신설. 법 제9조(에너지공급자의 수요관리투자계획,
      효율향상·수요절감·온실가스 감축 연차별 계획), 시행령 제16조(대상: 한국전력공사·한국가스공사·
      한국지역난방공사 등, 제출 시기 개시 2개월 전·다음 연도 2월 말일), 운영규정(기후에너지환경부고시
      제2025-57호) 제4조·별표 1(효율향상사업 추진 수단 '캐쉬백사업'), 제9조의2·별표 4(2026년 목표:
      한전 0.30%·가스공사 0.03%·지역난방 0.20%, 2031년까지 1.0%·0.08%·0.4%). 2027년 1월 검침분
      기준 문장을 '2026년 12월 30일 현재까지 발표된 것이 없습니다'로 갱신. 조문 링크 3개 추가(1→4개).
    - jeonse-loan-vs-rent-credit-2026: '숫자의 근거 — 소득세법 제52조·조세특례제한법 제95조의2
      원문' 절 신설. 소득세법 제52조 제4항(100분의 40·연 400만원 한도)·제7항(배우자 추가공제,
      2026. 12. 22. 신설), 시행령 제112조(세대·주택·차입금 요건), 조세특례제한법 제95조의2
      제1항(100분의 15·100분의 17, 1,400만원 초과분 없음·청년 2027~2029년)·제2항(배우자
      추가공제), 시행령 제95조(주택·월세액 산정·배우자 주소 요건). 조문 링크 교체·추가(4→6개).
    - /about/: 공식 출처 링크 708→763개, 공개 정정 31건·자동 테스트 1,851건 유지(정정 0건).
    """
    blocks = {
        "energy-cashback-2026-winter": (
            "숫자의 근거 — 에너지이용 합리화법 제9조·시행령 제16조, 수요관리 투자사업 운영규정 원문",
            "제9조(에너지공급자의 수요관리투자계획) 제1항",
            "연차별 수요관리투자계획을 수립·시행하고",
            "시행령 제16조 제1항(대상 공급자)",
            "한국전력공사(한국전력공사법), 한국가스공사(한국가스공사법), 한국지역난방공사(집단에너지사업법)",
            "운영규정 제4조·별표 1(수요관리 투자사업의 구분)",
            "효율향상사업의 추진 수단으로 캐쉬백사업이 명시돼 있습니다",
            "운영규정 제9조의2·별표 4(에너지공급자별 에너지절감 의무 목표)",
            "2026년 한국전력공사 0.30%, 한국가스공사 0.03%, 한국지역난방공사 0.20%",
            "2026년 12월 30일 현재까지 발표된 것이 없습니다",
            "2026년 12월 30일 조문 대조",
        ),
        "jeonse-loan-vs-rent-credit-2026": (
            "숫자의 근거 — 소득세법 제52조·조세특례제한법 제95조의2 원문",
            "소득세법 제52조 제4항(주택임차차입금 원리금 상환액)",
            "제52조 제7항(2026년 12월 22일 신설, 2027년 1월 1일 시행)",
            "소득세법 시행령 제112조 제1항~제3항(세대·주택)",
            "조세특례제한법 제95조의2 제1항(월세액에 대한 세액공제, 2027년 1월 1일 시행 개정분)",
            "2호는 대통령령으로 정하는 청년이 2027년 1월 1일부터 2029년 12월 31일까지 지급하는 월세액입니다",
            "조세특례제한법 시행령 제95조(대상 세대·주택·월세액)",
            "2026년 12월 30일 조문 대조",
        ),
    }
    gone_map = {
        "energy-cashback-2026-winter": (
            "2026년 12월 15일 현재 발표된 것이 없습니다",
        ),
    }
    links_map = {
        "energy-cashback-2026-winter": (
            "law.go.kr/법령/에너지이용합리화법/제9조",
            "law.go.kr/법령/에너지이용합리화법시행령/제16조",
            "law.go.kr/LSW/admRulLsInfoP.do?admRulSeq=2100000269388",
        ),
        "jeonse-loan-vs-rent-credit-2026": (
            "law.go.kr/법령/소득세법/제52조",
            "law.go.kr/법령/소득세법시행령/제112조",
            "law.go.kr/법령/조세특례제한법/제95조의2",
            "law.go.kr/법령/조세특례제한법시행령/제95조",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 157차: '{marker[:44]}' 없음")
        for gone in gone_map.get(slug, ()):
            if gone in h:
                errors.append(f"{slug} 157차: 옛 문구 '{gone[:40]}' 남음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-30" not in st[:700] and "updated: 2026-12-31" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-30·12-31 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in links_map[slug]:
                if link not in sources:
                    errors.append(f"{slug} 157차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 157차 마커 '{marker[:44]}' 없음")


def check_cycle158_blocks():
    """158차 신설 --- 2026-12-30 13:12: E-E-A-T 조문 원문 절 2편(정정 0건, 공식 링크 713→763개).

    - didimdol-vs-newborn-special-loan-2026: '숫자의 근거 — 주택도시기금법 제9조·주택법 제2조
      원문' 절 신설. 제9조 제1항 제1호 나목(국민주택규모 이하 주택의 구입·임차 또는 개량에
      출자·융자), 주택법 제2조 제6호(국민주택규모 85㎡·읍면 100㎡), 주택도시기금법 제5조
      제1항(재원), 제10조 제1항~제3항(운용·관리·위탁), 제11조 제1항(전자시스템), 제16조·제26조
      제1항 제1호(주택도시보증공사), 제34조 제1항·제2항(본인 및 배우자 동의서면).
      조문 링크 8개 추가(4→12개).
    - pension-savings-irp-tax-credit-2026: '숫자의 근거 — 소득세법 제59조의3·시행령 제118조의2·
      제118조의3 원문' 절 신설. 제59조의3 제1항(100분의 12·15, 4,500만원·5,500만원 구간)·단서
      (600만·900만원)·제3항(전환금액)·제4항(직전 2개 과세기간 300만원)·제1항 [시행 2027. 1. 1.]
      청년 퇴직연금 15%·제5항, 시행령 제118조의2(제출)·제118조의3(납입연도 전환)·제40조의2
      제2항 제1호(1,800만원 등), 조세특례제한법 제91조의29(생산적금융 ISA) 제3항·제15항.
      조문 링크 2개 추가(4→6개).
    - /about/: 공식 출처 링크 713→763개, 공개 정정 31건·자동 테스트 1,851건 유지(정정 0건).
    """
    blocks = {
        "didimdol-vs-newborn-special-loan-2026": (
            "숫자의 근거 — 주택도시기금법 제9조·주택법 제2조 원문",
            "기금의 주택계정은 국민주택규모 이하 주택의 구입·임차 또는 개량에 출자하거나 융자합니다",
            "주택법 제2조 제6호(국민주택규모)",
            "수도권 밖 도시지역이 아닌 읍·면 지역은 100제곱미터 이하입니다",
            "주택도시기금법 제5조 제1항(기금의 재원)",
            "제10조 제1항~제3항(운용·관리)",
            "제11조 제1항(전자화)",
            "제16조·제26조 제1항 제1호(공사)",
            "제34조 제1항·제2항(동의서면)",
            "2026년 12월 30일 조문 대조",
        ),
        "pension-savings-irp-tax-credit-2026": (
            "숫자의 근거 — 소득세법 제59조의3·시행령 제118조의2·제118조의3 원문",
            "소득세법 제59조의3 제1항",
            "연금저축계좌 납입액이 연 600만원을 넘으면 초과분은 없는 것으로 하고",
            "같은 조 제3항(전환금액)",
            "같은 조 제4항(전환금액 추가 한도)",
            "직전 2개 과세기간에 이 한도로 공제받은 금액 합계를 뺍니다",
            "[시행 2027. 1. 1.] 개정분(법률 제22151호)",
            "시행령 제118조의3 제1항(납입연도 전환 특례)",
            "시행령 제40조의2 제2항 제1호(납입한도)",
            "조세특례제한법 제91조의29(생산적금융 ISA, 2026년 12월 22일 신설·2027년 1월 1일 시행)",
            "2026년 12월 30일",
        ),
    }
    gone_map = {
        "didimdol-vs-newborn-special-loan-2026": ("updated: 2026-12-26",),
        "pension-savings-irp-tax-credit-2026": ("updated: 2026-12-28",),
    }
    links_map = {
        "didimdol-vs-newborn-special-loan-2026": (
            "law.go.kr/법령/주택도시기금법/제9조",
            "law.go.kr/법령/주택도시기금법/제5조",
            "law.go.kr/법령/주택도시기금법/제10조",
            "law.go.kr/법령/주택도시기금법/제11조",
            "law.go.kr/법령/주택도시기금법/제16조",
            "law.go.kr/법령/주택도시기금법/제26조",
            "law.go.kr/법령/주택도시기금법/제34조",
            "law.go.kr/법령/주택법/제2조",
        ),
        "pension-savings-irp-tax-credit-2026": (
            "law.go.kr/법령/소득세법시행령/제118조의3",
            "law.go.kr/법령/소득세법시행령/제40조의2",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 158차: '{marker[:44]}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-30" not in st[:700] and "updated: 2026-12-31" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-30·12-31 아님")
            for gone in gone_map.get(slug, ()):
                if gone in st[:700]:
                    errors.append(f"{slug} 158차: 옛 updated '{gone}' 남음")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in links_map[slug]:
                if link not in sources:
                    errors.append(f"{slug} 158차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 158차 마커 '{marker[:44]}' 없음")


def check_cycle159_blocks():
    """159차 신설 --- 2026-12-30 17:12: E-E-A-T 조문 원문 절 2편(정정 0건, 공식 링크 723→763개).

    - capital-gains-deduction-2028: '숫자의 근거 — 소득세법 제95조·시행령 제159조의4·제160조 원문'
      절 신설. 2028년 1월 1일 시행 개정 소득세법(법률 제22151호) 제95조 제1항~제10항(장기거주·장기보유
      소득공제, 표 1·표 2 공제율, 20억·10억원 한도, 부득이한 사유 4년, 임대·어린이집·공사기간 합산),
      현행 제95조 표 1·표 2, 제89조·제103조·제104조·제55조·제98조, 시행령 제159조의4·제160조.
      조문 링크 3개(일반 법령 링크)를 8개 조문 링크로 교체(5→10개).
    - gift-tax-family-loan-2026-2027: '숫자의 근거 — 상속세 및 증여세법 제41조의4·시행령 제31조의4·
      제53조 원문' 절 신설. 제41조의4 제1항~제4항, 시행령 제31조의4(적정이자율·기준금액 1,000만원),
      시행규칙 제10조의5·법인세법 시행규칙 제43조 제2항(1,000분의 46), 제53조·제53조의2·제55조·제56조·
      제68조·제69조, 소득세법 제16조·제127조·제129조, 지방세법 제103조의13, 조세특례제한법 제92조.
      일반 시행령·시행규칙 링크 2개를 조문 링크로 교체하고 조문 링크 12개 추가(5→16개).
    - /about/: 공식 출처 링크 723→763개, 공개 정정 31건·자동 테스트 1,851건 유지(정정 0건).
    """
    blocks = {
        "capital-gains-deduction-2028": (
            "숫자의 근거 — 소득세법 제95조·시행령 제159조의4·제160조 원문",
            "장기거주 소득공제액 또는 장기보유 소득공제액을 공제한 금액입니다",
            "표 1은 2년 이상 3년 미만 100분의 4",
            "표 2(2029년 1월 1일 이후 양도분)",
            "2028년 양도분 경과 규정",
            "제95조 제5항: 장기거주 소득공제액은 납세자별 연간 한도액과 양도 주택별 한도액",
            "2028년 과세기간에는 각각 20억원",
            "합산 한도는 1세대 1주택 100분의 80, 그 외 주택 100분의 30입니다",
            "제103조는 양도소득금액에서 연 250만원의 양도소득 기본공제를",
            "2026년 12월 30일 조문 대조",
        ),
        "gift-tax-family-loan-2026-2027": (
            "숫자의 근거 — 상속세 및 증여세법 제41조의4·시행령 제31조의4·제53조 원문",
            "제41조의4 제1항: 타인으로부터 금전을 무상으로",
            "제41조의4 제2항: 대출기간이 정해지지 않았으면 1년으로 보고",
            "시행령 제31조의4 제2항·제3항: 대통령령으로 정하는 기준금액은 1천만원",
            "당좌대출이자율을 연간 1,000분의 46으로 정합니다",
            "제53조의2: 직계존속으로부터 혼인일 전후 2년 이내이거나",
            "100분의 3을 신고세액공제로 뺍니다",
            "지방세법 제103조의13 제1항은 원천징수한 소득세의 100분의 10",
            "2026년 12월 30일 조문 대조",
        ),
    }
    gone_map = {
        "capital-gains-deduction-2028": ("updated: 2026-12-24",),
        "gift-tax-family-loan-2026-2027": ("updated: 2026-12-25",),
    }
    links_map = {
        "capital-gains-deduction-2028": (
            "law.go.kr/법령/소득세법/제89조",
            "law.go.kr/법령/소득세법/제95조",
            "law.go.kr/법령/소득세법/제103조",
            "law.go.kr/법령/소득세법/제104조",
            "law.go.kr/법령/소득세법/제55조",
            "law.go.kr/법령/소득세법/제98조",
            "law.go.kr/법령/소득세법시행령/제159조의4",
            "law.go.kr/법령/소득세법시행령/제160조",
        ),
        "gift-tax-family-loan-2026-2027": (
            "law.go.kr/법령/상속세및증여세법/제41조의4",
            "law.go.kr/법령/상속세및증여세법시행령/제31조의4",
            "law.go.kr/법령/상속세및증여세법시행규칙/제10조의5",
            "law.go.kr/법령/법인세법시행규칙/제43조",
            "law.go.kr/법령/상속세및증여세법/제53조",
            "law.go.kr/법령/상속세및증여세법/제53조의2",
            "law.go.kr/법령/상속세및증여세법/제55조",
            "law.go.kr/법령/상속세및증여세법/제68조",
            "law.go.kr/법령/상속세및증여세법/제69조",
            "law.go.kr/법령/소득세법/제16조",
            "law.go.kr/법령/소득세법/제127조",
            "law.go.kr/법령/소득세법/제129조",
            "law.go.kr/법령/지방세법/제103조의13",
            "law.go.kr/법령/조세특례제한법/제92조",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 159차: '{marker[:44]}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-30" not in st[:700] and "updated: 2026-12-31" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-30·12-31 아님")
            for gone in gone_map.get(slug, ()):
                if gone in st[:700]:
                    errors.append(f"{slug} 159차: 옛 updated '{gone}' 남음")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in links_map[slug]:
                if link not in sources:
                    errors.append(f"{slug} 159차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 159차 마커 '{marker[:44]}' 없음")


def check_cycle160_blocks():
    """160차 신설 --- 2026-12-30 21:12: E-E-A-T 조문 원문 절 2편(정정 0건, 공식 링크 739→763개).

    - hidden-money-official-channels: '숫자의 근거 — 국세기본법 제51조·제54조, 지방세기본법
      제60조·제64조, 상법 제64조·제662조, 서민금융법 제45조 원문' 절 신설. 국세기본법
      제51조·제52조·제54조(결정·충당·30일 지급, 20만원 이하 1년 미충당, 5년 소멸시효),
      지방세기본법 제60조·제62조·제64조(지체 없이 환급, 10만원 이하 6개월, 5년·안내로 시효
      중단 안 됨), 상법 제64조·제662조와 부칙(5년·3년, 2015.3.12.), 서민의 금융생활 지원에
      관한 법률 제2조·제40조·제44조·제45조(휴면예금등·출연 후 지급청구), 여신전문금융업법
      제2조·제68조(신용카드포인트·기부). 조문 링크 14개 추가(5→19개).
    - parental-leave-benefit-2026-2027: '숫자의 근거 — 고용보험법 제70조·시행령 제95조·
      제95조의3, 남녀고용평등법 제18조의2·제19조·소득세법 제12조 원문' 절 신설. 고용보험법
      제70조 제1항·제2항·제4항, 시행령 제95조 제1항~제4항(250만·200만·160만·하한 70만원,
      사후지급금 삭제), 제95조의3 제1항~제3항(6+6 250~450만원, 한부모 300만원), 남녀고용평등법
      제19조·제19조의4·제18조의2, 소득세법 제12조 제3호 마목. 조문 링크 3개 추가·일반
      소득세법 링크를 제12조 조문 링크로 교체(5→8개).
    - /about/: 공식 출처 링크 739→763개, 공개 정정 31건·자동 테스트 1,851건 유지(정정 0건).
    """
    blocks = {
        "hidden-money-official-channels": (
            "숫자의 근거 — 국세기본법 제51조·제54조, 지방세기본법 제60조·제64조, 상법 제64조·제662조, 서민금융법 제45조 원문",
            "국세기본법 제51조 제1항: 세무서장은 잘못 납부하거나",
            "제8항은 남은 금액이 20만원 이하이고 1년 안에 환급되지 않으면",
            "국세환급금과 국세환급가산금에 관한 권리는 행사할 수 있는 때부터 5년간",
            "제6항은 남은 금액이 10만원 이하이고 6개월 안에 환급되지 않으면",
            "상법 제64조: 상행위로 인한 채권은 다른 규정이 없으면 5년간",
            "2015년 3월 12일 이후 청구 사유가 생긴 보험금이 3년",
            "출연된 뒤에도 원권리자가 지급을 청구하면 관리위원회는",
            "여신전문금융업법 제2조 제5호의4·제68조 제2항",
            "2026년 12월 30일 조문 대조",
        ),
        "parental-leave-benefit-2026-2027": (
            "숫자의 근거 — 고용보험법 제70조·시행령 제95조·제95조의3, 남녀고용평등법 제18조의2·제19조·소득세법 제12조 원문",
            "고용보험법 제70조 제1항: 고용노동부장관은",
            "7개월부터 종료일까지는 월 통상임금의 100분의 80(상한 160만원, 하한 70만원)을 월별 지급액으로",
            "종전 제4항(사후지급금)은 2024년 12월 24일 개정으로 삭제됐습니다",
            "6개월 450만원으로 오르고",
            "한부모는 첫 3개월 상한이 300만원입니다",
            "같은 자녀에 대해 부모가 모두 3개월 이상 사용한 경우",
            "육아휴직은 3회에 한정해 나누어 쓸 수 있습니다",
            "배우자 출산전후휴가는 20일의 유급 휴가이고",
            "소득세법 제12조 제3호 마목: 고용보험법에 따라 받는 실업급여",
            "2026년 12월 30일 조문 대조",
        ),
    }
    gone_map = {
        "hidden-money-official-channels": ("updated: 2026-12-24",),
        "parental-leave-benefit-2026-2027": ("updated: 2026-12-29",),
    }
    links_map = {
        "hidden-money-official-channels": (
            "law.go.kr/법령/국세기본법/제51조",
            "law.go.kr/법령/국세기본법/제52조",
            "law.go.kr/법령/국세기본법/제54조",
            "law.go.kr/법령/지방세기본법/제60조",
            "law.go.kr/법령/지방세기본법/제62조",
            "law.go.kr/법령/지방세기본법/제64조",
            "law.go.kr/법령/상법/제64조",
            "law.go.kr/법령/상법/제662조",
            "law.go.kr/법령/서민의금융생활지원에관한법률/제2조",
            "law.go.kr/법령/서민의금융생활지원에관한법률/제40조",
            "law.go.kr/법령/서민의금융생활지원에관한법률/제44조",
            "law.go.kr/법령/서민의금융생활지원에관한법률/제45조",
            "law.go.kr/법령/여신전문금융업법/제2조",
            "law.go.kr/법령/여신전문금융업법/제68조",
        ),
        "parental-leave-benefit-2026-2027": (
            "law.go.kr/법령/고용보험법/제70조",
            "law.go.kr/법령/고용보험법시행령/제95조",
            "law.go.kr/법령/고용보험법시행령/제95조의3",
            "law.go.kr/법령/남녀고용평등과일ㆍ가정양립지원에관한법률/제19조",
            "law.go.kr/법령/남녀고용평등과일ㆍ가정양립지원에관한법률/제19조의4",
            "law.go.kr/법령/남녀고용평등과일ㆍ가정양립지원에관한법률/제18조의2",
            "law.go.kr/법령/소득세법/제12조",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 160차: '{marker[:44]}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-30" not in st[:700] and "updated: 2026-12-31" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-30·12-31 아님")
            for gone in gone_map.get(slug, ()):
                if gone in st[:700]:
                    errors.append(f"{slug} 160차: 옛 updated '{gone}' 남음")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in links_map[slug]:
                if link not in sources:
                    errors.append(f"{slug} 160차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 160차 마커 '{marker[:44]}' 없음")


def check_cycle161_blocks():
    """161차 신설 --- 2026-12-31 01:12: E-E-A-T 조문 원문 절 2편(정정 0건, 공식 링크 756→763개).

    - hometown-donation-2026-2027-tax-credit: '숫자의 근거 — 고향사랑 기부금에 관한 법률
      제4조·제8조·제9조·제11조, 조세특례제한법 제58조·시행령 제53조의2 원문' 절 신설.
      고향사랑 기부금에 관한 법률 제2조·제4조·제5조·제8조(연 2천만원 상한)·제9조(답례품)·
      제11조(기금), 조세특례제한법 제58조 제1항 제1호~제3호(2027년 권역별 40%·50%·15%·25%,
      특별재난지역 30%)·제2항·제4항(2026. 12. 22. 신설), 시행령 제53조의2(3개월).
      조문 링크 6개 추가(제58조 일반 링크를 조문 링크로 교체, 5→11개). updated 12-28→12-31.
    - housing-subscription-dream-2026-2027: '숫자의 근거 — 조세특례제한법 제87조·주택법
      제56조 원문' 절 신설. 조세특례제한법 제87조 제2항(총급여 7천만원 이하·연 300만원의
      40%)·제3항(비과세 500만원·연 600만원, 총급여 3,600만원 이하)·제4항(무주택 확인서)·
      제5항(연 400만원·800만원 합산 한도)·제7항(6% 추징), 주택법 제56조(입주자저축·한 사람
      한 계좌). 조문 링크 1개 추가(5→6개). updated 12-24→12-31.
    - /about/: 공식 출처 링크 756→763개, 공개 정정 31건·자동 테스트 1,851건 유지(정정 0건).
    """
    blocks = {
        "hometown-donation-2026-2027-tax-credit": (
            "숫자의 근거 — 고향사랑 기부금에 관한 법률 제4조·제8조·제9조·제11조, 조세특례제한법 제58조·시행령 제53조의2 원문",
            "고향사랑 기부금은 지방자치단체가 주민복리 증진 등의 재원을 마련하기 위하여",
            "개인별 연간 상한액은 2천만원입니다",
            "지방우대권역 1·2권역) 또는 100분의 50(3·4권역)입니다",
            "특별재난지역으로 선포된 지방자치단체에 선포일부터 시행령이 정한 기간 안에 기부하면 초과분에 100분의 30을 적용합니다",
            "“대통령령으로 정하는 기간”은 3개월입니다",
            "2026년 12월 31일 고향사랑 기부금에 관한 법률 제2조·제4조·제5조·제8조·제9조·제11조와 조세특례제한법 제58조·시행령 제53조의2 원문을 직접 열어",
        ),
        "housing-subscription-dream-2026-2027": (
            "숫자의 근거 — 조세특례제한법 제87조·주택법 제56조 원문",
            "총급여액이 7천만원 이하이고 해당 과세기간 중 주택을 소유하지 않은 세대의 세대주",
            "비과세를 적용받을 수 있는 납입금액은 모든 금융회사 합산 연 600만원 한도입니다",
            "직전 과세기간 총급여 3,600만원 이하(종합소득금액 2,600만원 이하)",
            "누계액의 100분의 6을 해당 저축에서 추징합니다",
            "입주자저축은 한 사람이 한 계좌만 가입할 수 있습니다",
            "고시로 7,000만원까지 넓어진 가입 소득 기준과 다릅니다",
            "2026년 12월 31일 조문 대조",
        ),
    }
    gone_map = {
        "hometown-donation-2026-2027-tax-credit": ("updated: 2026-12-28",),
        "housing-subscription-dream-2026-2027": ("updated: 2026-12-24",),
    }
    links_map = {
        "hometown-donation-2026-2027-tax-credit": (
            "law.go.kr/법령/조세특례제한법/제58조",
            "law.go.kr/법령/조세특례제한법시행령/제53조의2",
            "law.go.kr/법령/고향사랑기부금에관한법률/제4조",
            "law.go.kr/법령/고향사랑기부금에관한법률/제5조",
            "law.go.kr/법령/고향사랑기부금에관한법률/제8조",
            "law.go.kr/법령/고향사랑기부금에관한법률/제9조",
            "law.go.kr/법령/고향사랑기부금에관한법률/제11조",
        ),
        "housing-subscription-dream-2026-2027": (
            "law.go.kr/법령/조세특례제한법/제87조",
            "law.go.kr/법령/주택법/제56조",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 161차: '{marker[:44]}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-31" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-31 아님")
            for gone in gone_map.get(slug, ()):
                if gone in st[:700]:
                    errors.append(f"{slug} 161차: 옛 updated '{gone}' 남음")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in links_map[slug]:
                if link not in sources:
                    errors.append(f"{slug} 161차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 161차 마커 '{marker[:44]}' 없음")



def check_cycle162_blocks():
    """162차 신설 --- 2026-12-31: 고용보험법·보험료징수법 시행령 공포(대통령령 제37052호·제37053호) 반영.

    - 고용보험법 시행령 [시행 2027. 1. 1.] 대통령령 제37052호(2026. 12. 31. 공포):
      제68조 제1항 기초일액 상한 = 최저임금×8시간×1.374배(10,700→117,614원), 하루 상한 70,568원·
      하한 68,480원, 부칙 제2조 시행 전 이직자는 종전 상한 68,100원.
      제3조 제1항 적용 제외 "1개월간 보수가 80만원 미만인 근로자"(종전 월 60시간 미만),
      제3조의3(보수 합산 신청) 본조신설.
    - 보험료징수법 시행령 [시행 2027. 1. 1.] 대통령령 제37053호(2026. 12. 31. 공포):
      제12조 제1항 제2호 실업급여 보험료율 1천분의 18 → 1천분의 20(근로자 몫 0.9% → 1.0%).
    - 계산기 2종(실업급여·연봉 실수령)과 차트 2종(job-seeker-daily-2027·four-insurances-by-wage-2027)에 반영.
      구직급여: 2027년 하한 68,480원·상한 70,568원, 2026년 이직 66,048원·68,100원.
      연봉 실수령 2027년: 3,000만 220만 4,159원, 3,600만 258만 7,021원, 4,000만 283만 9,772원,
      5,000만 346만 9,908원(월 1만 4,003원 감소), 1억 640만 9,513원. 고용보험 1.0%.
    - 글 8편 갱신(4대보험 요율표·실업급여 2027·2027년 달라지는 것·연봉 실수령·보수총액 신고·
      육아휴직급여·국민연금 10%·최저임금), 모두 updated 2026-12-31.
    - 공식 출처 링크 763개·공개 정정 31건 유지(새 링크 0개, 정정 0건 — 상태 전환), 자동 테스트 1,851건(계산 로직 336).
    """
    pages = {
        "four-insurances-rates-2027": (
            "302,841원", "686,129원", "1만 1,320원", "310,341원", "고용보험 2.0%(근로자 1.0%) 기준",
            "2026년 12월 31일 재확인",
        ),
        "unemployment-benefit-2027-limits-guide": (
            "70,568원", "117,614원", "68,480원", "1개월간 보수가 80만원 미만인 근로자",
            "제3조의3", "2026년 12월 31일 재확인",
        ),
        "2027-changes-summary": (
            "하한 68,480원 · 상한 70,568원", "1.8% → 2.0%, 근로자 0.9% → 1.0%",
            "220만 4,159원", "8,711원", "2027년 1월 1일 13시 현재 발표 전",
        ),
        "salary-take-home-2026-2027": (
            "346만 9,908원", "220만 4,159원", "640만 9,513원", "351만 9,798원", "198만 3,373원",
            "2026년 12월 31일 재확인",
        ),
        "wage-total-report-2027-four-insurances": (
            "277만 6,585원", "393만 6,935원", "1만 922원", "2026년 12월 31일 재확인",
        ),
        "parental-leave-benefit-2026-2027": (
            "대통령령 제37053호", "고용보험료가 0.9%에서 1.0%로 올랐는지", "2026년 12월 31일 재확인",
        ),
        "national-pension-premium-10-percent-2027": (
            "346만 9,908원", "504만 7,353원", "1만 4,003원",
        ),
        "minimum-wage-2027-hourly-monthly": (
            "198만 3,373원", "201만 982원", "225,748원", "22,363원", "70,568원", "상한이 2,088원 높음",
        ),
    }
    for slug, markers in pages.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 162차: '{marker[:44]}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-31" not in st[:700] and "updated: 2027-01-01" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-31 아님")
            for gone in ("상한 연동 시행령 12.29 의결, 공포 전", "1.8% → 1.8% (2.0% 개정 시행령",
                         "하한 68,480원이 상한 68,100원보다 높", "198만 5,610원", "347만 4,075원"):
                if gone in st:
                    errors.append(f"{slug} 162차: 옛 문구 '{gone[:36]}' 남음")
    tool = DIST / "tools" / "unemployment" / "index.html"
    if tool.exists():
        th = tool.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("70,568원", "117,614원", "대통령령 제37052호", "68,480원 / 70,568원"):
            if marker not in th:
                errors.append(f"/tools/unemployment/: 162차 마커 '{marker[:44]}' 없음")
        for gone in ("68,480원이 상한액 68,100원보다 380원 높기", "68,100원 / 68,100원", "공포되면 임금이 높은"):
            if gone in th:
                errors.append(f"/tools/unemployment/: 162차 옛 문구 '{gone[:36]}' 남음")
    take = DIST / "tools" / "take_home" / "index.html"
    if take.exists():
        kh = take.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("346만 9,908원", "1만 4,003원", "고용보험 2.0%"):
            if marker not in kh:
                errors.append(f"/tools/take_home/: 162차 마커 '{marker[:44]}' 없음")
    for chart, marker in (
        ("assets/charts/job-seeker-daily-2027.svg", "70,568"),
        ("assets/charts/four-insurances-by-wage-2027.svg", "302,841"),
    ):
        f = ROOT / chart
        if not f.exists() or marker not in f.read_text(encoding="utf-8"):
            errors.append(f"{chart}: 162차 수치 '{marker}' 없음")
    facts = (ROOT / "tools" / "calc-facts.json").read_text(encoding="utf-8")
    for marker in ("117614", "상한 70,568원·하한 68,480원", "70568"):
        if marker not in facts:
            errors.append(f"calc-facts.json: 162차 마커 '{marker[:44]}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 162차 마커 '{marker[:44]}' 없음")


def check_cycle163_blocks():
    """163차 신설 --- 2026-12-31 09:12: 2027년 산재보험료율 고시(12-31, 고용노동부) 반영.

    - 고용노동부가 2026. 12. 31. 고시한 2027년 산재보험료율: 평균 1.47% 동결
      (사업종류별 평균 1.41% + 출퇴근재해 요율 0.06%, 2024년부터 4년째),
      28개 사업종류 요율 2026년과 동일(석탄광업 및 채석업 18.5% ~ 금융 및 보험업 0.5%,
      건설업 3.5%, 선박건조 및 수리업 2.4%). 노무제공자 20개 직종 중 5개 조정:
      가전제품설치기사 0.7%→0.8%, 골프장캐디 0.5%→0.6%, 퀵서비스기사 1.7%→1.8% 인상,
      학습지·교육교구 방문강사 0.7%→0.6% 인하, 교통사고조사원 0.5% 신설.
    - 산업재해보상보험법 시행령 [시행 2027. 1. 1.] 대통령령 제37056호(2026. 12. 31. 공포):
      제83조의5 제19호 신설(교통사고조사원) — 당연 적용 노무제공자 직종 19→20개.
    - four-insurances-rates-2027: '산재보험료율 2027 — 평균 1.47% 동결, 노무제공자 5개
      직종만 조정' 절 신설, 요율표·확정 표 갱신, 조문 링크 1개 추가(공식 출처 링크
      763→764개, 공개 정정 31건·자동 테스트 1,851건 유지).
    - salary-take-home-2026-2027: '아직 고시 전인 산재보험료율' 문구를 고시 확정으로 교체.
    """
    markers = (
        "산재보험료율 2027 — 평균 1.47% 동결, 노무제공자 5개 직종만 조정",
        "사업종류별 요율 평균 1.41%에 모든 업종에 붙는 출퇴근재해 요율 0.06%",
        "2024년부터 4년째 같은 수준입니다",
        "석탄광업 및 채석업 18.5%",
        "금융 및 보험업 0.5%",
        "가전제품설치기사 0.7%→0.8%",
        "골프장캐디 0.5%→0.6%",
        "퀵서비스기사 1.7%→1.8%",
        "학습지·교육교구 방문강사는 0.7%→0.6%",
        "교통사고조사원은 0.5%로 새로 들어갔습니다",
        "대통령령 제37056호",
        "제83조의5에 제19호를 신설",
        "19개에서 20개로 늘었습니다",
        "월 25,800원",
        "월 142,400원",
        "고시(12.31) — 사업종류별 1.41% + 출퇴근재해 0.06%",
        "산재보험, 노무제공자 직종별(20개)",
        "2026년 12월 31일 9시 재확인",
        "2026년 12월 31일 재확인",
    )
    gone = (
        "산재보험료율만 고시를 기다리고 있습니다",
        "2026년 12월 18일 행정예고 단계로, 12월 31일 현재 고시 전입니다",
        "| 산재보험 | 업종별(2026년 평균 1.47%) | 고시 전 | 사업주만 | 12월 18일 행정예고 |",
        "단계라 고시 전입니다",
        "고시 전 — 12월 18일 행정예고, 12월 말 고시 확인",
        "네 요율이 모두 확정됐고",
    )
    slug = "four-insurances-rates-2027"
    page = DIST / slug / "index.html"
    if not page.exists():
        errors.append(f"/{slug}/ 없음")
    else:
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 163차: '{marker[:44]}' 없음")
    src = ROOT / "posts" / f"{slug}.md"
    if src.exists():
        st = src.read_text(encoding="utf-8")
        if "updated: 2026-12-31" not in st[:700]:
            errors.append(f"{slug}: updated 2026-12-31 아님")
        for g in gone:
            if g in st:
                errors.append(f"{slug} 163차: 옛 문구 '{g[:36]}' 남음")
        sources = st.split("## 확인한 자료", 1)[-1]
        for link in ("law.go.kr/법령/산업재해보상보험법시행령/제83조의5",):
            if link not in sources:
                errors.append(f"{slug} 163차: 공식 링크 '{link}' 없음")
    salary = ROOT / "posts" / "salary-take-home-2026-2027.md"
    if salary.exists():
        st = salary.read_text(encoding="utf-8")
        if "산재보험료율(12월 31일 고시, 평균 1.47%)" not in st:
            errors.append("salary-take-home 163차: 산재보험료율 고시 문구 없음")
        if "아직 고시 전인 산재보험료율" in st:
            errors.append("salary-take-home 163차: 옛 '고시 전' 문구 남음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 163차 마커 '{marker[:44]}' 없음")


def check_cycle164_blocks():
    """164차 신설 --- 2026-12-31 13:12: 스트레스 금리 2027년 상반기 공시(12-31) 반영
    + 산재보험료율 고시 원문(고용노동부 고시 번호·링크) 보강.

    - 은행연합회 스트레스금리 공시 2026. 12. 31.(적용 2027. 1. 1.~6. 30.): 1.50%(하한),
      수도권·규제지역 3.0%, 지방 0.75%(2027. 6. 30.까지), 산출 5.64%−5.11%=0.53% → 하한 1.5%.
      대출유형별 실제 적용값(혼합형·주기형·신용대출·오피스텔)은 2026년 하반기와 같다.
    - credit-score-dsr-loan-rate-2026: '고시 전' 문구 → 12월 31일 공시 1.50% 확정으로 교체, 산출근거 5.11%,
      updated 2026-12-31.
    - 2027-changes-summary: 스트레스 금리 항목을 확정 항목으로 옮김(1.50%), 출처 공시일 12. 31.
    - tools/dsr_limit: 2027년 상반기 1.50% 확정 문구로 교체.
    - four-insurances-rates-2027: 고용노동부고시 제2026-88호(사업종류별)·제2026-103호(노무제공자 직종별)
      원문 링크 2개 추가(공식 출처 링크 764→766개, 공개 정정 31건·자동 테스트 1,851건 유지).
    """
    cred = DIST / "credit-score-dsr-loan-rate-2026" / "index.html"
    if not cred.exists():
        errors.append("/credit-score-dsr-loan-rate-2026/ 없음")
    else:
        h = cred.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "2027년 상반기(1. 1.~6. 30.)에 적용할 스트레스 금리는 12월 31일 은행연합회 공시로 1.50%로 정해졌습니다",
            "2026년 11월 가계대출 금리 5.11%를 뺀 0.53%",
            "12월 31일 공시한 2027년 상반기(1. 1.~6. 30.) 적용값은 이렇습니다",
            "5.11%(2026년 11월, 12월 발표)",
            "다음 공시는 2027년 6월 말입니다",
            "2026년 12월 31일 13시 재확인",
        ):
            if marker not in h:
                errors.append(f"credit-score 164차: '{marker[:44]}' 없음")
        for gone in (
            "2027년 상반기에 적용할 스트레스 금리 자체는 아직 정해지지 않았습니다",
            "12월 26일 현재 아직 공시 전",
        ):
            if gone in h:
                errors.append(f"credit-score 164차: 옛 문구 '{gone[:36]}' 남음")
    csrc = ROOT / "posts" / "credit-score-dsr-loan-rate-2026.md"
    if csrc.exists():
        st = csrc.read_text(encoding="utf-8")
        if "updated: 2026-12-31" not in st[:700]:
            errors.append("credit-score: updated 2026-12-31 아님")
        if "공시일 2026. 12. 31., 적용기간 2027. 1. 1.~6. 30." not in st:
            errors.append("credit-score 164차: 스트레스금리 공시 출처 갱신 없음")
    chg = DIST / "2027-changes-summary" / "index.html"
    if chg.exists():
        h = chg.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "2027년 상반기 스트레스 금리 1.50% 확정",
            "12월 31일 은행연합회 공시로 1.50%로 확정됐습니다",
            "산출 5.64%−5.11%=0.53% → 하한 1.5%",
        ):
            if marker not in h:
                errors.append(f"2027-changes-summary 164차: '{marker[:44]}' 없음")
        for gone in ("2027년 상반기 스트레스 금리는 12월 말 은행연합회 공시 예정입니다",):
            if gone in h:
                errors.append(f"2027-changes-summary 164차: 옛 문구 '{gone[:36]}' 남음")
    dsr = DIST / "tools" / "dsr_limit" / "index.html"
    if dsr.exists():
        h = dsr.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "0.53%p(5.64%−5.11%)",
            "은행연합회 스트레스금리 공시(2026.12.31, 적용 2027.1.1~6.30)",
        ):
            if marker not in h:
                errors.append(f"/tools/dsr_limit/ 164차: '{marker[:44]}' 없음")
    fi = DIST / "four-insurances-rates-2027" / "index.html"
    if fi.exists():
        h = fi.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in (
            "고용노동부고시 제2026-88호",
            "고용노동부고시 제2026-103호",
            "bbs_seq=20261201873",
            "bbs_seq=20261201874",
            "출퇴근재해 요율 0.6/1,000",
            "천분율: 가전제품설치기사 8·골프장캐디 6·퀵서비스기사 18로 인상",
            "2026년 12월 31일 13시 재확인",
        ):
            if marker not in h:
                errors.append(f"four-insurances 164차: '{marker[:44]}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 164차 마커 '{marker[:44]}' 없음")


def check_cycle165_blocks():
    """165차 신설 --- 2026-12-31 17:12: 변동 없는 회차 — E-E-A-T 조문 원문 절 2편
    (정정 0건, 공식 출처 링크 766→782개, 공개 정정 31건·자동 테스트 1,851건 유지).

    - national-scholarship-2027-first-semester(공식 링크 6개): 새 H2 '숫자의 근거 —
      한국장학재단 설립 등에 관한 법률 제49조의4·제50조 원문' — 제2조 제1호 가목(학자금
      지원 정의: 학자금대출·신용보증·학자금 무상지급), 제4조(등록금과 생활비), 제16조(사업),
      제36조·제38조(장학금계정), 제49조의4 제1항(생계·의료급여 수급자, 셋 이상 자녀),
      제50조(신청·열네 가지 자료 동의 서면), 제50조의2(열다섯 가지 자료 요청),
      제51조 제1항 제2호(소득인정액 산정 위탁). 조문 링크 9개 추가(6→15개).
    - one-home-jeonse-loan-2027(공식 링크 5개): 새 H2 '숫자의 근거 — 한국주택금융공사법
      제2조·제22조·제55조 원문' — 제2조 제8호 가목(임차(전세 포함) 자금 보전 대출의 신용보증),
      제22조 제1항 제7호·제8호·제2항, 제37조(보증관계 성립·60일), 제38조(보증채무 이행),
      제43조(한도), 제55조(주택금융신용보증기금), 시행령 제28조 제1항(총신용보증재원의 30배).
      보증비율·시행일·경과조치는 금융위 행정지도 사항임을 나눠 적음. 조문 링크 7개 추가(5→12개).
    - /about/: 공식 출처 링크 766→782개, 공개 정정 31건·자동 테스트 1,851건 유지.
    """
    blocks = {
        "national-scholarship-2027-first-semester": (
            "숫자의 근거 — 한국장학재단 설립 등에 관한 법률 제49조의4·제50조 원문",
            "약칭 장학재단법, [시행 2026. 1. 2.] 법률 제21065호",
            "국가장학금은 이 가운데 학자금 무상지급에 해당하고",
            "제49조의4 제1항",
            "생계급여·의료급여 수급자, 출산 또는 입양으로 셋 이상의 자녀를 양육하는 가정의 모든 자녀",
            "열네 가지 자료·정보의 제공에 동의한다는 서면",
            "열다섯 가지 항목",
            "제51조 제1항 제2호",
            "장학금계정이 설치되어 있고(제36조)",
            "법이 아닌 것 — 금액·성적 기준·일정",
            "2026년 12월 31일 조문 대조",
        ),
        "one-home-jeonse-loan-2027": (
            "숫자의 근거 — 한국주택금융공사법 제2조·제22조·제55조 원문",
            "시행 2026. 1. 2. 법률 제21065호",
            "주택수요자가 주택을 건축·구입·임차(전세를 포함한다) 또는 개량",
            "제22조 제1항 제7호·제8호",
            "제37조",
            "통지일부터 60일 안에 대출계약이 성립하지 않으면 보증관계도 성립하지 않습니다",
            "제38조",
            "총신용보증재원의 30배",
            "제55조",
            "법이 아닌 것 — 보증비율·시행일·경과조치",
            "이 절은 주택금융공사(주금공) 보증의 조문입니다",
            "2026년 12월 31일 조문 대조",
        ),
    }
    links_map = {
        "national-scholarship-2027-first-semester": (
            "law.go.kr/법령/한국장학재단설립등에관한법률/제2조",
            "law.go.kr/법령/한국장학재단설립등에관한법률/제4조",
            "law.go.kr/법령/한국장학재단설립등에관한법률/제16조",
            "law.go.kr/법령/한국장학재단설립등에관한법률/제36조",
            "law.go.kr/법령/한국장학재단설립등에관한법률/제38조",
            "law.go.kr/법령/한국장학재단설립등에관한법률/제49조의4",
            "law.go.kr/법령/한국장학재단설립등에관한법률/제50조",
            "law.go.kr/법령/한국장학재단설립등에관한법률/제50조의2",
            "law.go.kr/법령/한국장학재단설립등에관한법률/제51조",
        ),
        "one-home-jeonse-loan-2027": (
            "law.go.kr/법령/한국주택금융공사법/제2조",
            "law.go.kr/법령/한국주택금융공사법/제22조",
            "law.go.kr/법령/한국주택금융공사법/제37조",
            "law.go.kr/법령/한국주택금융공사법/제38조",
            "law.go.kr/법령/한국주택금융공사법/제43조",
            "law.go.kr/법령/한국주택금융공사법/제55조",
            "law.go.kr/법령/한국주택금융공사법시행령/제28조",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 165차: '{marker[:44]}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2026-12-31" not in st[:700]:
                errors.append(f"{slug}: updated 2026-12-31 아님")
            sources = st.split("## 확인한 자료", 1)[-1]
            for link in links_map[slug]:
                if link not in sources:
                    errors.append(f"{slug} 165차: 공식 링크 '{link}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 165차 마커 '{marker[:44]}' 없음")


def check_cycle167_blocks():
    """167차 신설 --- 2027-01-01 01:12: 12-31 21:40 임시국무회의 의결·공포(일몰법 5건) 반영.

    - 12-31 오후 9시 40분께 한성숙 국무총리 주재 제57회 임시국무회의에서 법률공포안 5건
      (청년고용촉진특별법·예금자보호법·지방세특례제한법·지방세기본법·지방세법)을 의결·공포
      (연합뉴스·뉴시스·뉴스1 12-31 보도). 2027-01-01 1시 현재 law.go.kr 연혁에는 새 법률 번호
      등재 전 — '공포 전' 문구를 '의결·공포(법률 번호 등재 전)'로 전환.
    - one-house-capital-gains-first-home-2026: 지특법 대안(의안 2224184) 의결·공포 반영(updated 2027-01-01).
    - buy-vs-jeonse-vs-rent-2026: 지방세법 대안(의안 2224180) 의결·공포·특례세율 6월 1일 과세기준일 적용 반영.
    - basic-pension-2027-january-amount·2027-changes-summary: 기초연금법 개정안 계류 지속,
      2027년 고시 2027-01-01 1시 현재까지 미발표(법정 기한 12-31 경과).
    - august-december-2027-calendar-tax-benefit: 지방세법 대안(2224180) 공포 전 → 의결·공포 반영.
    - 2027-01-01 날짜 경계: 마감일이 지난 글의 /posts/ data-deadline은 비워진다(2026-12-31 마감).
    - 공식 링크 782개·공개 정정 31건·자동 테스트 1,851건 유지.
    """
    blocks = {
        "one-house-capital-gains-first-home-2026": (
            "정부는 같은 날 오후 9시 40분께 한성숙 국무총리 주재 제57회 임시국무회의에서 이를 의결·공포했습니다",
            "정부는 12월 31일 오후 9시 40분께 임시국무회의에서 일몰법 5건을 의결·공포했고, 그중 지방세특례제한법 일부개정법률은",
            "법률 제22178호",
            "2027년 1월 1일 13시 현재 국가법령정보센터 연혁에 이 번호가 등재돼 부칙까지 확인됩니다",
            "정부는 이날 오후 9시 40분께 한성숙 국무총리 주재 제57회 임시국무회의에서 일몰법 5건(청년고용촉진특별법·예금자보호법·지방세특례제한법·지방세기본법·지방세법)을 의결·공포했습니다",
            "2026년 12월 31일 본회의 산회 뒤 정부 이송, 같은 날 제57회 임시국무회의에서 의결·공포(법률 제22178호, 2026년 12월 31일 공포·2027년 1월 1일 시행 — 법제처 국민참여입법센터 법령목록에서 2027년 1월 1일 확인)",
            "지방자치단체 기금관리기본법·세종특별자치시 설치 등에 관한 특별법·지방교육재정교부금법",
            "2027년 1월 1일 1시 재확인 — 12월 31일 오후 9시 40분께 한성숙 국무총리 주재 제57회 임시국무회의에서 일몰법 5건",
        ),
        "buy-vs-jeonse-vs-rent-2026": (
            "지방세법 개정안(대안, 의안 2224180)",
            "정부는 같은 날 오후 9시 40분께 한성숙 국무총리 주재 제57회 임시국무회의에서 이 개정안을 의결·공포했습니다. 이 개정은",
            "법률 제22177호",
            "부칙 제2조(법률 제17769호 부칙, 2026년 12월 31일 개정)는 제111조의2·제112조·제113조의 개정규정을 2029년 12월 31일까지 성립한 납세의무에 한정해 적용하도록 했고",
            "기한을 2029년 12월 31일까지 늘린 법률 제22177호(2026년 12월 31일 공포·2027년 1월 1일 시행)가 2027년 1월 1일 13시 국가법령정보센터 연혁에 등재됐고",
            "2027년 1월 1일 5시 재확인 — 12월 31일 오후 9시 40분께 한성숙 국무총리 주재 제57회 임시국무회의에서 이 개정안을 의결·공포",
        ),
        "basic-pension-2027-january-amount": (
            "2027년 고시는 1월 1일 현재까지 없고, 38만원 개정안은 12월 31일 본회의에서도 안건에 오르지 않아 계류 중입니다",
            "12월 31일 본회의는 일몰법 5건(청년고용촉진특별법·예금자보호법·지방세특례제한법·지방세기본법·지방세법)만 처리하고 산회해 기초연금법 개정안은 이날도 안건에 오르지 않아 계류 중이고, 그 5건은 같은 날 오후 9시 40분께 임시국무회의에서 의결·공포됐습니다",
            "2027년 선정기준액·기준연금액 고시는 2027년 1월 1일 13시 현재까지 나오지 않았습니다",
            "공포번호는 청년고용촉진특별법 제22179호, 예금자보호법 제22180호, 지방세특례제한법 제22178호, 지방세기본법 제22176호, 지방세법 제22177호입니다",
            "2027년 고시는 5시 현재까지 나오지 않았습니다",
        ),
        "2027-changes-summary": (
            "2027년 값은 2027년 1월 1일 13시 현재 발표 전입니다",
            "그 5건은 같은 날 오후 9시 40분께 임시국무회의에서 의결·공포됐고, 공포번호는 청년고용촉진특별법 제22179호·예금자보호법 제22180호·지방세특례제한법 제22178호·지방세기본법 제22176호·지방세법 제22177호입니다(법제처 국민참여입법센터 법령목록)",
            "12월 31일 오후 9시 40분께 제57회 임시국무회의에서 일몰법 5건",
        ),
        "august-december-2027-calendar-tax-benefit": (
            "같은 날 행정안전위원회와 법제사법위원회를 통과한 대안(의안 2224180)은 2026년 12월 31일 국회 본회의에서 가결돼 같은 날 오후 9시 40분께 임시국무회의에서 의결·공포됐습니다",
            "2026년 12월 31일 본회의 가결·같은 날 임시국무회의 의결·공포(법률 제22177호, 2026년 12월 31일 공포·2027년 1월 1일 시행 — 법제처 국민참여입법센터 법령목록에서 2027년 1월 1일 확인)",
            "2027년 1월 1일 재확인: 지방세법 대안(의안 2224180)이 12월 31일 본회의 가결·같은 날 임시국무회의 의결·공포",
        ),
    }
    gone_map = {
        "one-house-capital-gains-first-home-2026": (
            "12월 31일 21시 45분 현재 국가법령정보센터에는 아직 공포 전입니다",
            "의결해 연내 공포할 예정이고",
            "임시국무회의 의결 대상",
        ),
        "buy-vs-jeonse-vs-rent-2026": (
            "12월 31일 21시 45분 현재 국가법령정보센터에는 아직 공포 전이라",
            "같은 날 오후 9시 임시국무회의를 열어 의결·공포를 추진합니다",
        ),
        "basic-pension-2027-january-amount": (
            "12월 31일 21시 40분 현재까지 나오지 않았습니다",
            "12월 31일 현재 없습니다",
        ),
        "2027-changes-summary": (
            "2026년 12월 31일 21시 40분 현재 발표 전입니다",
        ),
        "august-december-2027-calendar-tax-benefit": (
            "본회의 의결을 기다리고 있습니다(공포 전)",
            "본회의 의결 전(공포 전)",
        ),
    }
    for slug, markers in blocks.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 167차: '{marker[:44]}' 없음")
        for gone in gone_map.get(slug, ()):
            if gone in h:
                errors.append(f"{slug} 167차: 옛 문구 '{gone[:40]}' 남음")
    for slug in blocks:
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2027-01-01" not in st[:700]:
                errors.append(f"{slug}: updated 2027-01-01 아님")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 167차 마커 '{marker[:44]}' 없음")


def check_cycle168_blocks():
    """168차 신설 --- 2027-01-01 05:12: 일몰법 5건 공포번호 확인(법제처 국민참여입법센터 법령목록).

    - 12-31 공포된 일몰법 5건의 공포번호가 법제처 국민참여입법센터 법령목록에 올라왔다
      (공포 2026. 12. 31.): 청년고용촉진특별법 제22179호·예금자보호법 제22180호·
      지방세특례제한법 제22178호·지방세기본법 제22176호·지방세법 제22177호.
      국가법령정보센터 연혁 페이지(lsHstListR)에는 05:20 현재 새 번호 등재 전이라
      '등재 전'을 그대로 두고 번호만 공식 법령목록 기준으로 더했다.
    - 5편에 공포번호 반영(updated 2027-01-01 유지·공식 링크 782개 유지·공개 정정 31건 유지).
    - 기초연금 2027 고시는 5시 현재까지 미발표(제2026-156호 그대로), 산재보험료율 2027 고시
      law.go.kr 미등재, 에너지캐시백 1월 검침분 연장 공지 없음.
    - '1월 1일 1시 현재' 문구 → '1월 1일 5시 현재'로 시각 갱신.
    - 공식 링크 782개·공개 정정 31건·자동 테스트 1,851건 유지.
    """
    pages = {
        "one-house-capital-gains-first-home-2026": (
            "법률 제22178호",
            "2027년 1월 1일 13시 현재 국가법령정보센터 연혁에 이 번호가 등재돼 부칙까지 확인됩니다",
            "법제처 국민참여입법센터 법령목록",
        ),
        "buy-vs-jeonse-vs-rent-2026": (
            "법률 제22177호",
            "2027년 1월 1일 13시 현재 국가법령정보센터 지방세법 연혁에 [시행 2027. 1. 1.] [법률 제22177호, 2026. 12. 31., 일부개정]이 등재돼 부칙까지 확인됩니다",
            "법제처 국민참여입법센터 법령목록",
        ),
        "basic-pension-2027-january-amount": (
            "청년고용촉진특별법 제22179호, 예금자보호법 제22180호, 지방세특례제한법 제22178호, 지방세기본법 제22176호, 지방세법 제22177호",
            "2027년 선정기준액·기준연금액 고시는 2027년 1월 1일 13시 현재까지 나오지 않았습니다",
            "법제처 국민참여입법센터 법령목록",
        ),
        "2027-changes-summary": (
            "공포번호는 청년고용촉진특별법 제22179호·예금자보호법 제22180호·지방세특례제한법 제22178호·지방세기본법 제22176호·지방세법 제22177호입니다",
            "2027년 값은 2027년 1월 1일 13시 현재 발표 전입니다",
            "법제처 국민참여입법센터 법령목록",
        ),
        "august-december-2027-calendar-tax-benefit": (
            "법률 제22177호",
            "지방세법 개정 2224180, 법률 제22177호(12. 31. 공포)",
            "법제처 국민참여입법센터 법령목록",
        ),
    }
    gone_map = {
        "one-house-capital-gains-first-home-2026": (
            "2027년 1월 1일 1시 현재 국가법령정보센터",
        ),
        "buy-vs-jeonse-vs-rent-2026": (
            "2027년 1월 1일 1시 현재 국가법령정보센터",
            "2027년 1월 1일 1시 재확인",
        ),
        "basic-pension-2027-january-amount": (
            "2027년 1월 1일 1시 현재",
        ),
        "2027-changes-summary": (
            "2027년 1월 1일 1시 현재 발표 전",
            "2027년 1월 1일 1시 재확인",
        ),
        "august-december-2027-calendar-tax-benefit": (
            "2027년 1월 1일 1시 현재 국가법령정보센터",
            "2224180 본회의 전",
        ),
    }
    for slug, markers in pages.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 168차: '{marker[:44]}' 없음")
        for gone in gone_map.get(slug, ()):
            if gone in h:
                errors.append(f"{slug} 168차: 옛 문구 '{gone[:40]}' 남음")
    for slug in pages:
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2027-01-01" not in st[:700]:
                errors.append(f"{slug}: updated 2027-01-01 아님")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 168차 마커 '{marker[:44]}' 없음")


def check_cycle169_blocks():
    """169차 신설 --- 2027-01-01 09:12: law.go.kr 연혁에 일몰법 2건 등재 확인·기초연금 2027 고시 미발표.

    - 국가법령정보센터 연혁(lsHstListR, 09:17)에 12-31 공포 일몰법 5건 가운데 2건이 등재됐다.
      청년고용촉진특별법 [시행 2027. 1. 1.] 법률 제22179호(294257, 부칙 '이 법은 2027년 1월 1일부터
      시행한다', 제5조 개정규정 유효기간 2029년 12월 31일까지), 예금자보호법 [시행 2026. 12. 31.]
      법률 제22180호(294125, 부칙 '이 법은 공포한 날부터 시행한다', 제24조의4 상호저축은행 구조조정
      특별계정 유효기간 2027년 12월 31일까지). 지방세특례제한법(22178)·지방세기본법(22176)·
      지방세법(22177) 3건은 아직 등재 전.
    - 4편에 9시 시각 갱신·2건 등재·부칙 대조 반영, basic-pension에 law.go.kr 링크 2개 추가
      (공식 링크 782→784개). 공개 정정 31건·자동 테스트 1,851건 유지.
    - 기초연금 2027 고시는 9시 현재까지 미발표(제2026-156호 그대로).
    """
    pages = {
        "one-house-capital-gains-first-home-2026": (
            "2027년 1월 1일 13시 현재 국가법령정보센터 연혁에 이 번호가 등재돼 부칙까지 확인됩니다",
            "같은 날 공포된 5건 가운데 청년고용촉진특별법(법률 제22179호)·예금자보호법(법률 제22180호)·지방세특례제한법(법률 제22178호) 3건이 연혁에 등재돼 부칙을 확인할 수 있습니다",
            "2027년 1월 1일 9시 재확인 — 국가법령정보센터 연혁에 청년고용촉진특별법(법률 제22179호, 시행 2027. 1. 1.)·예금자보호법(법률 제22180호, 시행 2026. 12. 31.) 2건이 등재됐고",
        ),
        "buy-vs-jeonse-vs-rent-2026": (
            "2027년 1월 1일 13시 현재 국가법령정보센터 지방세법 연혁에 [시행 2027. 1. 1.] [법률 제22177호, 2026. 12. 31., 일부개정]이 등재돼 부칙까지 확인됩니다",
            "부칙 제2조(법률 제17769호 부칙, 2026년 12월 31일 개정)는 제111조의2·제112조·제113조의 개정규정을 2029년 12월 31일까지 성립한 납세의무에 한정해 적용하도록 했고",
            "2027년 1월 1일 9시 재확인 — 국가법령정보센터 지방세법 연혁은 [시행 2027. 9. 9.] 법률 제21901호·[시행 2027. 1. 1.] 법률 제21308호 그대로로 법률 제22177호는 아직 등재 전이고",
        ),
        "basic-pension-2027-january-amount": (
            "2027년 선정기준액과 기준연금액 고시는 2027년 1월 1일 13시 현재 기초연금 누리집과 국가법령정보센터에 올라오지 않았습니다",
            "2027년 선정기준액·기준연금액 고시는 2027년 1월 1일 13시 현재까지 나오지 않았습니다",
            "국가법령정보센터 연혁에는 이 5건이 모두 등재돼 부칙을 확인할 수 있습니다",
            "공공기관의 청년 미취업자 고용 의무(정원의 100분의 3 이상, 제5조) 규정의 유효기간은 2029년 12월 31일까지입니다",
            "상호저축은행 구조조정 특별계정(제24조의4)의 유효기간은 2027년 12월 31일까지입니다",
            "지방세특례제한법(법률 제22178호)·지방세기본법(법률 제22176호)·지방세법(법률 제22177호)도 13시 현재 연혁에 등재돼 부칙을 확인했습니다",
            "2027년 1월 1일 9시 재확인: 국가법령정보센터 연혁에 청년고용촉진특별법(법률 제22179호)·예금자보호법(법률 제22180호)이 등재돼 부칙(시행일·유효기간)을 대조했고",
        ),
        "2027-changes-summary": (
            "2027년 값은 2027년 1월 1일 13시 현재 발표 전입니다",
            "청년고용촉진특별법·예금자보호법 2건은 연혁에 등재돼 부칙(시행일·유효기간)을 확인했고, 지방세특례제한법·지방세기본법·지방세법 3건도 13시 현재 연혁에 등재돼 부칙을 확인했습니다",
            "2027년 1월 1일 9시 재확인: 국가법령정보센터 연혁에 청년고용촉진특별법(제22179호)·예금자보호법(제22180호)이 등재돼 부칙을 확인했고",
        ),
    }
    gone_map = {
        "one-house-capital-gains-first-home-2026": (
            "2027년 1월 1일 5시 현재 국가법령정보센터",
        ),
        "buy-vs-jeonse-vs-rent-2026": (
            "2027년 1월 1일 5시 현재 국가법령정보센터 지방세법",
        ),
        "basic-pension-2027-january-amount": (
            "2027년 선정기준액과 기준연금액 고시는 2027년 1월 1일 5시 현재",
            "2027년 1월 1일 5시 현재까지 나오지 않았습니다",
        ),
        "2027-changes-summary": (
            "2027년 값은 2027년 1월 1일 5시 현재 발표 전입니다",
        ),
    }
    for slug, markers in pages.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 169차: '{marker[:44]}' 없음")
        for gone in gone_map.get(slug, ()):
            if gone in h:
                errors.append(f"{slug} 169차: 옛 문구 '{gone[:40]}' 남음")
    bp = DIST / "basic-pension-2027-january-amount" / "index.html"
    if bp.exists():
        h = bp.read_text(encoding="utf-8")
        for link in (
            "https://www.law.go.kr/법령/청년고용촉진특별법",
            "https://www.law.go.kr/법령/예금자보호법",
        ):
            if link not in h:
                errors.append(f"basic-pension 169차: 공식 링크 '{link}' 없음")
    for slug in pages:
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2027-01-01" not in st[:700]:
                errors.append(f"{slug}: updated 2027-01-01 아님")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 169차 마커 '{marker[:44]}' 없음")


def check_cycle170_blocks():
    """170차 신설 --- 2027-01-01 13:12: law.go.kr 연혁에 지방세 3법(제22176~22178호) 등재·부칙 원문 대조.

    - 국가법령정보센터 연혁(lsHstListR, 13:15)에 12-31 공포 일몰법 5건 가운데 남은 3건이 등재됐다.
      지방세특례제한법 [시행 2027. 1. 1.] [법률 제22178호, 2026. 12. 31., 일부개정](294285) —
      부칙 제1조 2027-01-01 시행(제62조의3제5항 3-16, 제64조제5항·제92조의4·제180조 7-1,
      제167조의7 2028-01-01), 부칙 제4조(지방세 감면에 관한 적용례)가 제36조의3 제1항부터
      제4항까지의 개정규정을 시행 이후 납세의무 성립분부터 적용.
      지방세법 [시행 2027. 1. 1.] [법률 제22177호](294261) — 부칙 제1조 시행일(일부 조문
      7-1·9-9), 부칙 제2조(법률 제17769호 부칙, 2026-12-31 개정)가 제111조의2·제112조·제113조의
      개정규정을 2029-12-31까지 성립한 납세의무에 한정해 적용, 제111조의2 제2항 신탁 주택 가산.
      지방세기본법 [시행 2027. 1. 1.] [법률 제22176호](294259) — 부칙 제1조 시행일
      (제108조·제140조의2·제147조제1항제3호의2 7-1).
    - P1 정정: one-house의 생애최초 취득세 감면 적용례 '부칙 제3조' → 공포본 부칙 제4조,
      제36조의3 제목 '생애최초 주택 등 구입에 대한 취득세 감면' — 공개 정정 31→32건.
    - basic-pension에 지방세특례제한법·지방세법·지방세기본법 law.go.kr 링크 3개 추가
      (공식 링크 784→787개), 공개 정정 32건·자동 테스트 1,851건 유지.
    - 기초연금 2027 고시는 13시 현재까지 미발표(제2026-156호 그대로).
    """
    pages = {
        "one-house-capital-gains-first-home-2026": (
            "2027년 1월 1일 13시 현재 국가법령정보센터 연혁에 이 번호가 등재돼 부칙까지 확인됩니다",
            "지방세특례제한법 부칙 제1조는 2027년 1월 1일 시행을 정하고, 제62조의3제5항은 2027년 3월 16일, 제64조제5항·제92조의4·제180조는 7월 1일, 제167조의7은 2028년 1월 1일 시행입니다",
            "부칙 제4조(지방세 감면에 관한 적용례)는 제36조의3 제1항부터 제4항까지의 개정규정을 이 법 시행 이후 납세의무가 성립하는 경우부터 적용하도록 했습니다",
            "생애최초 주택 등 구입에 대한 취득세 감면",
            "2027년 1월 1일 13시 재확인 — 국가법령정보센터 지방세특례제한법 연혁에 [시행 2027. 1. 1.] [법률 제22178호, 2026. 12. 31., 일부개정](lsiSeq 294285)이 등재됐습니다",
        ),
        "buy-vs-jeonse-vs-rent-2026": (
            "2027년 1월 1일 13시 현재 국가법령정보센터 지방세법 연혁에 [시행 2027. 1. 1.] [법률 제22177호, 2026. 12. 31., 일부개정]이 등재돼 부칙까지 확인됩니다",
            "부칙 제2조(법률 제17769호 부칙, 2026년 12월 31일 개정)는 제111조의2·제112조·제113조의 개정규정을 2029년 12월 31일까지 성립한 납세의무에 한정해 적용하도록 했고",
            "제111조의2 제2항은 신탁된 주택을 위탁자등의 주택 수에 가산하도록 개정됐습니다",
            "2027년 1월 1일 13시 재확인 — 국가법령정보센터 지방세법 연혁에 [시행 2027. 1. 1.] [법률 제22177호, 2026. 12. 31., 일부개정](lsiSeq 294261)이 등재됐습니다",
        ),
        "basic-pension-2027-january-amount": (
            "2027년 선정기준액과 기준연금액 고시는 2027년 1월 1일 13시 현재 기초연금 누리집과 국가법령정보센터에 올라오지 않았습니다",
            "2027년 선정기준액·기준연금액 고시는 2027년 1월 1일 13시 현재까지 나오지 않았습니다",
            "국가법령정보센터 연혁에는 이 5건이 모두 등재돼 부칙을 확인할 수 있습니다",
            "지방세특례제한법(법률 제22178호)·지방세기본법(법률 제22176호)·지방세법(법률 제22177호)도 13시 현재 연혁에 등재돼 부칙을 확인했습니다",
            "지방세특례제한법 부칙 제1조는 2027년 1월 1일 시행",
            "지방세법 부칙 제2조는 1세대 1주택 재산세 특례세율(제111조의2) 유효기간을 2029년 12월 31일까지로 정하고",
            "지방세기본법 부칙 제1조는 2027년 1월 1일 시행",
        ),
        "2027-changes-summary": (
            "2027년 값은 2027년 1월 1일 13시 현재 발표 전입니다",
            "청년고용촉진특별법·예금자보호법 2건은 연혁에 등재돼 부칙(시행일·유효기간)을 확인했고, 지방세특례제한법·지방세기본법·지방세법 3건도 13시 현재 연혁에 등재돼 부칙을 확인했습니다",
        ),
    }
    gone_map = {
        "one-house-capital-gains-first-home-2026": (
            "2027년 1월 1일 9시 현재 국가법령정보센터 연혁 페이지에는 이 번호가 아직 등재되지 않았습니다",
            "지방세특례제한법은 9시 현재 등재 전입니다",
            "부칙 제3조는 제36조의3",
        ),
        "buy-vs-jeonse-vs-rent-2026": (
            "2027년 1월 1일 9시 현재 국가법령정보센터 지방세법 연혁 페이지에는",
            "지방세법은 9시 현재 등재 전입니다",
        ),
        "basic-pension-2027-january-amount": (
            "2027년 선정기준액과 기준연금액 고시는 2027년 1월 1일 9시 현재",
            "2027년 1월 1일 9시 현재까지 나오지 않았습니다",
            "지방세특례제한법·지방세기본법·지방세법 3건은 9시 현재 연혁에 등재되지 않았습니다",
        ),
        "2027-changes-summary": (
            "2027년 값은 2027년 1월 1일 9시 현재 발표 전입니다",
            "나머지 3건은 아직 등재 전입니다",
        ),
    }
    for slug, markers in pages.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 170차: '{marker[:44]}' 없음")
        for gone in gone_map.get(slug, ()):
            if gone in h:
                errors.append(f"{slug} 170차: 옛 문구 '{gone[:40]}' 남음")
    bp = DIST / "basic-pension-2027-january-amount" / "index.html"
    if bp.exists():
        h = bp.read_text(encoding="utf-8")
        for link in (
            "https://www.law.go.kr/법령/지방세특례제한법",
            "https://www.law.go.kr/법령/지방세법",
            "https://www.law.go.kr/법령/지방세기본법",
        ):
            if link not in h:
                errors.append(f"basic-pension 170차: 공식 링크 '{link}' 없음")
    oh = DIST / "one-house-capital-gains-first-home-2026" / "index.html"
    if oh.exists():
        h = oh.read_text(encoding="utf-8")
        if "%EC%A0%9C36%EC%A1%B0%EC%9D%983" not in h:
            errors.append("one-house 170차: 제36조의3 조문 링크 없음")
        for gone in ("2026년 6월 2일 시행, 2028년 12월 31일까지", "부칙 제3조는 제36조의3"):
            if gone in h:
                errors.append(f"one-house 170차: 옛 문구 '{gone[:36]}' 남음")
    for slug in pages:
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2027-01-01" not in st[:700]:
                errors.append(f"{slug}: updated 2027-01-01 아님")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건", "정정과 업데이트"):
            if marker not in ahtml:
                errors.append(f"/about/: 170차 마커 '{marker[:44]}' 없음")
        for need in ("부칙 제4조로 고치고", "생애최초 주택 등 구입에 대한 취득세 감면"):
            if need not in ahtml:
                errors.append(f"/about/: 170차 정정 기록 '{need[:24]}' 없음")


def check_cycle171_blocks():
    """171차 신설 --- 2027-01-01 17:12: E-E-A-T 조문 원문 절 2편(건강보험 피부양자·지역가입자, 일시적 2주택) + 소득세법 제104조 제8항(2027~2028 중과 완화) 반영.

    - health-insurance-dependent-voluntary-2026: 새 H2 '숫자의 근거 — 국민건강보험법 제110조·제69조, 시행규칙 제2조·제44조 원문'.
      국민건강보험법(시행 2027. 1. 1., 법률 제21687호) 제69조 제5항(지역보험료 구조)·제71조 제2항(소득월액)·제110조(임의계속가입),
      시행령(시행 2027. 1. 1., 대통령령 제37051호) 제77조(36개월), 시행규칙(시행 2027. 1. 1., 보건복지부령 제1230호)
      제2조(피부양자 인정기준)·제44조(소득 산정)·제62조(18개월)·제63조(자격 변동) 조문 링크 8개 추가(확인한 자료 링크 6→14개).
    - temporary-two-home-capital-gains-2026: 새 H2 '숫자의 근거 — 소득세법 제89조·제104조, 시행령 제154조·제155조,
      지방세법 제13조의2·시행령 제28조의5 원문' + 소득세법 제104조 제8항(2026. 12. 22. 신설, 2027. 1. 1. 시행) 반영 —
      대통령령으로 정하는 주택은 2027년 +5%p(3주택 이상 +10%p), 2028년 +10%p(3주택 이상 +15%p), 부칙 제14조 제2항은
      2026. 5. 10.~12. 31. 양도분에 +5%p(+10%p). 대상 주택을 정할 시행령은 2027-01-01 현재 미공포(최신 대통령령 제37050호).
      조문 링크 10개 추가(확인한 자료 링크 6→16개).
    - 공식 링크 787→805개·공개 정정 32건·자동 테스트 1,851건 유지.
    """
    pages = {
        "health-insurance-dependent-voluntary-2026": (
            "숫자의 근거 — 국민건강보험법 제110조·제69조, 시행규칙 제2조·제44조 원문",
            "법 제69조 제5항",
            "시행규칙 제44조 제1항은 이자·배당·사업·근로·연금·기타 6가지 소득을 합산하되",
            "시행규칙 제62조, 시행령 제77조 제1항",
            "시행규칙 제63조 제3항",
        ),
        "temporary-two-home-capital-gains-2026": (
            "숫자의 근거 — 소득세법 제89조·제104조, 시행령 제154조·제155조, 지방세법 제13조의2·시행령 제28조의5 원문",
            "2026년 12월 22일 신설된 제8항은 대통령령으로 정하는 주택에 2027년 100분의 5(3주택 이상 100분의 10), 2028년 100분의 10(3주택 이상 100분의 15)을 더한 세율을 정합니다",
            "소득세법 시행령 최신본은 2026년 12월 31일 대통령령 제37050호(타법개정)인데, 제104조 제8항을 받는 조문이 아직 없습니다",
            "같은 법 부칙 제14조 제2항은 제104조 제8항에 따른 주택을 2026년 5월 10일부터 12월 31일 사이에 양도하고 2027년 이후 예정신고·확정신고를 하는 경우에도",
            "시행령 제155조 제18항",
            "농어촌특별세법 제5조 제1항 제6호",
        ),
    }
    for slug, markers in pages.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        h = page.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in markers:
            if marker not in h:
                errors.append(f"{slug} 171차: '{marker[:44]}' 없음")
        src = ROOT / "posts" / f"{slug}.md"
        if src.exists():
            st = src.read_text(encoding="utf-8")
            if "updated: 2027-01-01" not in st[:700]:
                errors.append(f"{slug}: updated 2027-01-01 아님")
    links = {
        "health-insurance-dependent-voluntary-2026": (
            "https://www.law.go.kr/법령/국민건강보험법/제69조",
            "https://www.law.go.kr/법령/국민건강보험법/제71조",
            "https://www.law.go.kr/법령/국민건강보험법/제110조",
            "https://www.law.go.kr/법령/국민건강보험법시행령/제77조",
            "https://www.law.go.kr/법령/국민건강보험법시행규칙/제2조",
            "https://www.law.go.kr/법령/국민건강보험법시행규칙/제44조",
            "https://www.law.go.kr/법령/국민건강보험법시행규칙/제62조",
            "https://www.law.go.kr/법령/국민건강보험법시행규칙/제63조",
        ),
        "temporary-two-home-capital-gains-2026": (
            "https://www.law.go.kr/법령/소득세법/제89조",
            "https://www.law.go.kr/법령/소득세법/제104조",
            "https://www.law.go.kr/법령/소득세법시행령/제154조",
            "https://www.law.go.kr/법령/소득세법시행령/제155조",
            "https://www.law.go.kr/법령/지방세법/제11조",
            "https://www.law.go.kr/법령/지방세법/제13조의2",
            "https://www.law.go.kr/법령/지방세법/제151조",
            "https://www.law.go.kr/법령/지방세법/제20조",
            "https://www.law.go.kr/법령/지방세법시행령/제28조의5",
            "https://www.law.go.kr/법령/농어촌특별세법/제5조",
        ),
    }
    for slug, urls in links.items():
        page = DIST / slug / "index.html"
        if not page.exists():
            continue
        h = page.read_text(encoding="utf-8")
        for url in urls:
            if f'href="{url}"' not in h:
                errors.append(f"{slug} 171차: 조문 링크 '{url.rsplit('/', 1)[-1]}' 없음")
    about = DIST / "about" / "index.html"
    if about.exists():
        ahtml = about.read_text(encoding="utf-8").replace("\u00a0", " ")
        for marker in ("805개", "32건", "1,851건"):
            if marker not in ahtml:
                errors.append(f"/about/: 171차 마커 '{marker[:44]}' 없음")


def check_touch44_66():
    """66차 신설 --- 44px 터치 타겟 회귀 방지(WCAG 2.5.5 권장).

    check.py는 computed style을 볼 수 없으므로 style.css의 해당 규칙에
    min-height:44px(아이콘 버튼은 width 44px)가 있는지 글자로 확인한다.
    실제 높이는 배포 뒤 390px iframe에서 잰다. 63차 감사의 '44px 미만 잔여 컨트롤'
    (B-2678: select 35·filter-clear 33·tool-btn 34·recent-del 40·태그칩 31·푸터 38 등)을 지킨다.
    """
    css = (ROOT / "assets" / "style.css").read_text(encoding="utf-8")

    def block(selector_regex):
        m = re.search(selector_regex + r"\s*\{([^}]*)\}", css)
        return m.group(1) if m else None

    targets = [
        ("상단 브랜드 링크", r"\.brand", r"min-height:\s*44px"),
        ("섹션 '더 보기' 링크", r"\.more", r"min-height:\s*44px"),
        ("태그 칩", r"\.tag-chip", r"min-height:\s*44px"),
        ("태그 칩 가로", r"\.tag-chip", r"min-width:\s*44px"),
        ("질문 더 보기 링크", r"\.faq-more a", r"min-height:\s*44px"),
        ("글 상단 주제 칩 링크", r"a\.chip", r"min-height:\s*44px"),
        ("빵부스러기", r"\.crumbs a", r"min-height:\s*44px"),
        ("목록 지우기 버튼", r"\.filter-clear", r"min-height:\s*44px"),
        ("정렬 선택", r"\.filter-sort select", r"min-height:\s*44px"),
        ("태그 필터 칩 행", r"\.filter-chips\.is-tag-row \.fchip", r"min-height:\s*44px"),
        ("읽기 도구 버튼", r"\.tool-btn", r"min-height:\s*44px"),
        ("글 하단 마감 링크", r"\.post-next-more", r"min-height:\s*44px"),
        ("최근 검색 삭제(×)", r"\.recent-del", r"(?:width|min-width):\s*44px"),
        ("최근 검색 전체 삭제", r"\.recent-clear", r"min-height:\s*44px"),
        ("푸터 링크", r"\.foot-links a", r"min-height:\s*44px"),
    ]
    for name, sel, need in targets:
        body = block(sel)
        if body is None:
            errors.append(f"style.css: 66차 터치 타겟 검사 --- {name}({sel}) 규칙 없음")
            continue
        if not re.search(need, body):
            errors.append(f"style.css: 66차 터치 타겟 검사 --- {name}({sel})에 44px 없음")
    stats["touch44_rules"] = len(targets)


def check_ui_a11y_63():
    """63차 신설 — check.py가 놓치던 접근성·모바일 UI·성능 회귀를 막는다.

    - 검색 모달 입력(#site-search)에 접근 가능한 이름(aria-label)
    - 통합 검색(/search/) 입력창 스타일(.search-page-form input[type=search]) 누락 방지
    - 목록 검색 입력 글꼴 16px 이상(iOS Safari 포커스 자동 확대 방지)
    - 라이트·다크 --muted의 보조 표면 대비 4.5:1(WCAG AA) 이상
    - D-day 배지는 data-deadline을 가져야 방문 시점에 다시 계산된다
    - 공식 이미지 전송량(개별 150KB·합계 1.2MB 초과는 경고)
    """
    css_text = (ROOT / "assets" / "style.css").read_text(encoding="utf-8")
    # 1) 검색 모달 입력 이름
    for page in DIST.rglob("*.html"):
        html = page.read_text(encoding="utf-8")
        m = re.search(r'<input id="site-search"[^>]*>', html)
        if m and "aria-label=" not in m.group(0):
            errors.append(f"{page.relative_to(DIST)}: 검색 모달 입력 #site-search에 aria-label 없음")
            break
    # 2) 통합 검색 입력 스타일·목록 검색 글꼴
    if '.search-page-form input[type="search"]' not in css_text:
        errors.append("style.css: .search-page-form input[type=search] 스타일 없음(/search/ 입력이 브라우저 기본 입력으로 보임)")
    sp = re.search(r'\.post-filter input\[type="search"\]\s*\{([^}]*)\}', css_text)
    if not sp:
        errors.append("style.css: .post-filter input[type=search] 규칙 없음")
    else:
        fm = re.search(r"font-size:\s*([\d.]+)px", sp.group(1))
        if not fm or float(fm.group(1)) < 16:
            errors.append("style.css: .post-filter input[type=search] font-size 16px 미만 — iOS에서 포커스할 때 화면이 확대된다")
    # 3) --muted 대비 (라이트·다크)
    for label, sel in (("라이트", r":root\s*\{"), ("다크", r':root\[data-theme="dark"\]\s*\{')):
        block = re.search(sel + r"([^}]*)\}", css_text)
        if not block:
            continue
        vals = dict(re.findall(r"--([\w-]+):\s*(#[0-9a-fA-F]{3,6})", block.group(1)))
        if "muted" not in vals:
            continue
        for surface in ("bg", "surface-2", "accent-soft", "zebra"):
            if surface not in vals:
                continue
            ratio = _contrast(vals["muted"], vals[surface])
            if ratio < 4.5:
                errors.append(f"style.css: {label} --muted({vals['muted']}) on --{surface}({vals[surface]}) 대비 {ratio:.2f}:1 < 4.5:1")
    # 4) D-day 배지 data-deadline
    for page in DIST.rglob("*.html"):
        html = page.read_text(encoding="utf-8")
        for span in re.findall(r'<span class="dday[^"]*"[^>]*>', html):
            if "data-deadline=" not in span:
                errors.append(f"{page.relative_to(DIST)}: D-day 배지에 data-deadline 없음 — {span[:80]}")
                break
    # 5) 공식 이미지 전송량
    official_dir = ROOT / "assets" / "official"
    if official_dir.exists():
        files = [p for p in official_dir.iterdir() if p.is_file()]
        total = sum(p.stat().st_size for p in files)
        for p in files:
            if p.stat().st_size > 150_000:
                warnings.append(f"공식 이미지 {p.name} {p.stat().st_size // 1024}KB — 150KB 초과(WebP 재인코딩 검토)")
        if total > 1_200_000:
            warnings.append(f"공식 이미지 합계 {total // 1024}KB — 1.2MB 초과(전송량 점검)")
        stats["official_bytes_kb"] = total // 1024


REPEAT_SENTENCE_MIN_LEN = 20      # 이보다 짧은 연결 문장(\"조건은 세 가지입니다.\" 등)은 맥락 예외
REPEAT_SENTENCE_MIN_POSTS = 3     # 3편 이상에서 똑같은 본문 문장 -> 오류
JUDGE_FIRST_MIN_POSTS = 2         # 판단 표 첫 문장이 2편 이상 그대로 -> 오류
REPEAT_SENTENCE_ALLOW = {"조건은 세 가지입니다."}
JUDGE_MARK = re.compile(r"^## .*\{#judge\}\s*$")


def _sentences_of(text):
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"[*_`]", "", text)
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if len(s.strip()) >= 2]


def check_repeat_sentences_106():
    """106차 신설 --- 판단 표 도입 문장·본문 문장 반복 재발 방지.

    105차에서 '아래 표는 이 글 ...' 판단 표 도입 문장이 69편에 반복되던 것을
    글별 고유 문장으로 바꿨다(최다 27편 -> 3편). AdSense '가치가 별로 없는
    콘텐츠'가 지적한 77편 동일 골격의 마지막 흔적이 되돌아오지 않게 막는다.
      - 20자 이상 본문 문장이 3편 이상에서 그대로 반복 -> 오류
      - 판단 표 절(## ... {#judge}) 바로 아래 첫 문장이 2편 이상에서 반복 -> 오류
      - 옛 도입 문장 '아래 표는 이 글' -> 오류
    '조건은 세 가지입니다.'처럼 서로 다른 문맥의 짧은 연결 문장(20자 미만)은 건넌다.
    """
    sent_posts = defaultdict(set)
    judge_first = defaultdict(set)
    legacy = []
    judged = set()
    for path in sorted((ROOT / "posts").glob("*.md")):
        text = path.read_text(encoding="utf-8")
        body = text.split("---", 2)[2] if text.startswith("---") else text
        chunks = []
        for line in body.split("\n"):
            s = line.strip()
            if not s or s.startswith(("|", "#", "!", "<", ">", "-", "*", "[", "`", "\u2022")):
                continue
            if re.match(r"^\d+[.)]\s", s):
                continue
            chunks.append(s)
        for s in _sentences_of(" ".join(chunks)):
            if s in REPEAT_SENTENCE_ALLOW:
                continue
            sent_posts[s].add(path.stem)
        if "아래 표는 이 글" in body:
            legacy.append(path.name)
        lines = body.split("\n")
        for i, line in enumerate(lines):
            if JUDGE_MARK.match(line.strip()):
                judged.add(path.stem)
                j = i + 1
                while j < len(lines) and not lines[j].strip():
                    j += 1
                if j < len(lines):
                    nxt = lines[j].strip()
                    # 바로 표가 오는 판단 표(도입 문장 없음)는 건넌다 — 7편.
                    if nxt.startswith(("|", "-", "*", "#", "!", "<", ">", "`", "[")):
                        continue
                    first = _sentences_of(nxt)
                    if first:
                        judge_first[first[0]].add(path.stem)

    long_dups = [(s, ps) for s, ps in sent_posts.items()
                 if len(ps) >= REPEAT_SENTENCE_MIN_POSTS and len(s) >= REPEAT_SENTENCE_MIN_LEN]
    for s, ps in sorted(long_dups, key=lambda x: (-len(x[1]), x[0])):
        errors.append(f"반복 문장({len(ps)}편): '{s[:70]}' - {', '.join(sorted(ps)[:5])}")
    jd = [(s, ps) for s, ps in judge_first.items() if len(ps) >= JUDGE_FIRST_MIN_POSTS]
    for s, ps in jd:
        errors.append(f"판단 표 첫 문장 반복({len(ps)}편): '{s[:70]}' - {', '.join(sorted(ps)[:5])}")
    for name in legacy:
        errors.append(f"{name}: 옛 판단 표 도입 문장 '아래 표는 이 글' 재발")

    stats["repeat_sent_ge2"] = sum(1 for ps in sent_posts.values() if len(ps) >= 2)
    stats["repeat_sent_ge3"] = len(long_dups)
    stats["repeat_sent_max"] = max((len(ps) for ps in sent_posts.values()), default=0)
    stats["judge_first_dup"] = len(jd)
    stats["judge_posts"] = len(judged)


def main():
    pages = sorted(DIST.rglob("*.html"))
    titles = {}
    descs = {}

    for page in pages:
        rel = page.relative_to(DIST)
        html = page.read_text(encoding="utf-8")
        stats["pages"] += 1
        # 템플릿에 값을 넘기는 자리가 잘못되면 화면에 [object Object]가 그대로 찍힌다.
        # 48차에 홈 '선별 글' 카드에서 map(postCard)가 (post, index, array)를 넘겨
        # 제목이 <h[object Object],…>가 된 것을 이 검사로 막는다.
        if "[object Object]" in html:
            errors.append(f"{rel}: 템플릿 값이 그대로 찍힘([object Object])")
        c = Checker()
        c.feed(html)
        c.close()

        blocks = []
        for buf in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
            try:
                blocks.append(json.loads(buf))
            except json.JSONDecodeError as e:
                errors.append(f"{rel}: JSON-LD 파싱 실패 {e}")
        stats["jsonld"] += len(blocks)

        # --- 기본 구조
        if c.h1 != 1:
            errors.append(f"{rel}: h1 {c.h1}개")
        for tag in ("main", "header", "footer", "nav"):
            if c.tags.get(tag, 0) < 1:
                warnings.append(f"{rel}: <{tag}> 없음")
        if c.lang != "ko":
            warnings.append(f"{rel}: <html lang> '{c.lang}'")
        dup = [k for k, v in c.ids.items() if v > 1]
        if dup:
            errors.append(f"{rel}: 중복 id {dup}")
        levels = c.headings
        if levels and levels[0] != 1:
            errors.append(f"{rel}: 첫 제목이 h1이 아님(h{levels[0]})")
        for prev, cur in zip(levels, levels[1:]):
            if cur - prev > 1:
                warnings.append(f"{rel}: 제목 단계 건너뜀 h{prev}→h{cur}")
                break

        # --- 본문 앵커(#id)가 실제로 있는지
        missing = sorted({a for a in c.anchors if a and a not in c.ids})
        if missing:
            errors.append(f"{rel}: 없는 앵커로 연결 {missing[:5]}")

        # --- 메타
        m = re.search(r'<meta name="description" content="([^"]*)"', html)
        if not m:
            errors.append(f"{rel}: description 없음")
        else:
            n = len(m.group(1))
            if not (120 <= n <= 155):
                warnings.append(f"{rel}: description {n}자")
            descs.setdefault(m.group(1), []).append(str(rel))
        tm = re.search(r"<title>(.*?)</title>", html)
        if tm:
            titles.setdefault(tm.group(1), []).append(str(rel))
            if len(tm.group(1)) > 68:
                warnings.append(f"{rel}: title {len(tm.group(1))}자 (길면 검색결과에서 잘림)")
        for need in ('rel="canonical"', 'property="og:title"', 'property="og:description"',
                     'name="twitter:card"', 'property="og:image"', 'property="og:image:alt"',
                     'name="twitter:image:alt"'):
            if need not in html:
                errors.append(f"{rel}: {need} 없음")
        if html.count('rel="canonical"') != 1:
            errors.append(f"{rel}: canonical 태그 {html.count('rel=\"canonical\"')}개")

        path = expected_path(page)
        if path is not None:
            want = SITE + path
            cm = re.search(r'<link rel="canonical" href="([^"]+)"', html)
            if cm and cm.group(1) != want:
                errors.append(f"{rel}: canonical '{cm.group(1)}' != '{want}'")
        elif rel.name != "404.html":
            warnings.append(f"{rel}: canonical 확인 대상 아님")
        if 'name="robots"' in html and "noindex" in html and rel.name != "404.html" and rel.as_posix() != "search/index.html":
            warnings.append(f"{rel}: noindex")

        # --- 캐시 버스팅 (CSS·JS)
        for attr in re.findall(r'<link rel="stylesheet" href="([^"]+)"', html):
            if re.search(r"\?v=[0-9a-f]{6,}", attr):
                continue
            # 외부 CDN 스타일시트는 경로에 고정 버전(@v1.3.9)이 있으면 그 자체가 캐시 키다.
            # (2026-12-17 타이포그래피 개편 — Pretendard Variable 웹폰트 CSS)
            if attr.startswith("https://") and re.search(r"@v?\d+\.\d+\.\d+", attr):
                continue
            errors.append(f"{rel}: CSS 캐시 버스팅 없음 {attr}")
        for attr in re.findall(r'<script src="([^"]+)"', html):
            if attr.startswith("/assets/") and not re.search(r"\?v=", attr):
                errors.append(f"{rel}: JS 캐시 버스팅 없음 {attr}")

        # --- 이미지
        for img in c.imgs:
            stats["images"] += 1
            src = img.get("src", "")
            if "alt" not in img:
                continue
            if not (img.get("width") and img.get("height")):
                warnings.append(f"{rel}: 이미지 width/height 없음 {src[:60]}")
            if img.get("loading") not in ("lazy", "eager"):
                warnings.append(f"{rel}: 이미지 loading 없음 {src[:60]}")
            if not img.get("decoding"):
                warnings.append(f"{rel}: 이미지 decoding 없음 {src[:60]}")
            if src.startswith("/assets/") and "?v=" not in src:
                errors.append(f"{rel}: 이미지 캐시 버스팅 없음 {src[:60]}")

        if c.imgs_without_alt:
            warnings.append(f"{rel}: alt 없는 img {c.imgs_without_alt}개")
        if c.th_without_scope:
            warnings.append(f"{rel}: scope 없는 th {c.th_without_scope}개")

        # --- 본문 체크리스트: 눌러서 체크하는 상자에는 초기화 버튼과 저장 키가 있어야 한다.
        if "data-checklist=" in html:
            if "data-checklist-reset" not in html:
                errors.append(f"{rel}: 체크리스트 초기화 버튼 없음")
            if "data-checklist-count" not in html:
                warnings.append(f"{rel}: 체크리스트 진행 수 표시 없음")
            for label in re.findall(r'<div class="checklist" data-checklist="([^"]+)"', html):
                if " " in label or "\"" in label:
                    errors.append(f"{rel}: 체크리스트 저장 키 모양 오류 '{label}'")

        # --- 계산기·헤더 연결
        if 'href="/tools/"' not in html:
            errors.append(f"{rel}: 헤더/푸터에 계산기(/tools/) 링크 없음")

        # --- 표·검색 도구 존재 여부
        stats["tables"] += c.tags.get("table", 0)
        if c.tags.get("table", 0) and 'role="region" aria-label="본문 표" tabindex="0"' not in html:
            warnings.append(f"{rel}: 표 스크롤 영역에 role/tabindex 없음")
        # 비교 행이 4개 이상인 표는 열 정렬 표시(data-sortable)가 있어야 한다.
        for attrs, tbody in re.findall(r"<table([^>]*)>(.*?)</table>", html, re.S):
            rows = re.search(r"<tbody>(.*?)</tbody>", tbody, re.S)
            n = len(re.findall(r"<tr", rows.group(1))) if rows else 0
            sortable = "data-sortable" in attrs
            if n >= 4 and not sortable:
                errors.append(f"{rel}: {n}행 표에 열 정렬 표시(data-sortable) 없음")
            if sortable and n < 4:
                errors.append(f"{rel}: 4행 미만 표에 열 정렬 표시")
        if rel.name != "404.html" and "site-search-modal" not in html:
            errors.append(f"{rel}: 전역 검색 모달 없음")
        # 검색 모달의 인기 검색어 칩
        if "data-search-suggest" not in html:
            errors.append(f"{rel}: 검색 모달 추천 검색어 영역 없음")
        elif len(re.findall(r'data-suggest="', html)) < 5:
            errors.append(f"{rel}: 추천 검색어 칩이 5개 미만")
        if "data-suggest-row" in html and "filter-suggest-chips" not in html:
            warnings.append(f"{rel}: 결과 없음 안내에 추천 검색어 없음")

        # --- 구조화 데이터
        types = check_jsonld(rel, blocks) or set()
        if not blocks:
            if rel.name != "404.html":
                errors.append(f"{rel}: JSON-LD 없음")
        elif rel.name == "404.html":
            pass
        else:
            if path == "/" and "WebSite" not in types:
                errors.append(f"{rel}: 홈에 WebSite 스키마 없음")
            if "Article" in types:
                stats["posts"] += 1
                if "BreadcrumbList" not in types:
                    errors.append(f"{rel}: 글에 BreadcrumbList 없음")
                if "read-tools" not in html:
                    errors.append(f"{rel}: 글에 읽기 도구 없음")
                if 'class="post-next"' not in html:
                    errors.append(f"{rel}: 글 끝 문맥 동선(post-next) 없음")
                if "/posts/?sort=deadline" not in html:
                    errors.append(f"{rel}: 글 끝에 마감 임박순 링킬 없음")
                if "toc-drawer" not in html and "가-1" not in html:
                    warnings.append(f"{rel}: 모바일 목차 서랍 없음")
            elif path not in ("/", None):
                if not any(str(t).endswith("Page") for t in types) and "WebApplication" not in types:
                    warnings.append(f"{rel}: 목록/고정 페이지 스키마 없음")

    # --- 중복 title·description
    for title, rels in titles.items():
        if len(rels) > 1:
            errors.append(f"title 중복: {rels} — {title[:40]}")
    for desc, rels in descs.items():
        if len(rels) > 1:
            warnings.append(f"description 중복: {rels}")

    # --- sitemap
    sm = DIST / "sitemap.xml"
    sitemap_locs = set()
    if not sm.exists():
        errors.append("sitemap.xml 없음")
    else:
        root = ElementTree.fromstring(sm.read_text(encoding="utf-8"))
        ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9", "image": "http://www.google.com/schemas/sitemap-image/1.1"}
        for u in root.findall("s:url", ns):
            loc = u.findtext("s:loc", default="", namespaces=ns)
            sitemap_locs.add(loc)
            if u.find("s:lastmod", ns) is None:
                errors.append(f"sitemap: lastmod 없는 url {loc}")
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", u.findtext("s:lastmod", default="", namespaces=ns)):
                errors.append(f"sitemap: lastmod 형식 오류 {loc}")
            for image in u.findall("image:image", ns):
                if not image.findtext("image:loc", default="", namespaces=ns):
                    errors.append(f"sitemap: image:loc 없음 {loc}")
        # 81차: /search/는 noindex 검색 도구 화면이라 사이트맵 대상에서 뺀다(check_search_noindex_81이 따로 확인).
        expected = {SITE + p for p in (expected_path(pg) for pg in pages if pg.name == "index.html") if p and p != "/search/"}
        for loc in sorted(expected - sitemap_locs):
            errors.append(f"sitemap에 빠진 페이지: {loc}")
        for loc in sorted(sitemap_locs - expected):
            warnings.append(f"sitemap에만 있는 URL: {loc}")

    # --- rss
    rss = DIST / "rss.xml"
    if rss.exists():
        try:
            ElementTree.fromstring(rss.read_text(encoding="utf-8"))
        except ElementTree.ParseError as e:
            errors.append(f"rss.xml 파싱 실패 {e}")
    else:
        errors.append("rss.xml 없음")

    for name in ("robots.txt", "ads.txt", "_headers", "404.html", "assets/style.css", "assets/app.js",
                 "assets/favicon.svg", "assets/logo.png", "search-index.json"):
        if not (DIST / name).exists():
            errors.append(f"{name} 없음")

    robots = (DIST / "robots.txt").read_text(encoding="utf-8") if (DIST / "robots.txt").exists() else ""
    if "Sitemap: " not in robots:
        errors.append("robots.txt: Sitemap 줄 없음")
    if "search-index.json" not in robots:
        warnings.append("robots.txt: search-index.json 차단 없음")

    # --- 검색 색인
    idx_path = DIST / "search-index.json"
    if idx_path.exists():
        try:
            idx = json.loads(idx_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            errors.append(f"search-index.json 파싱 실패 {e}")
            idx = []
        if not isinstance(idx, list) or not idx:
            errors.append("search-index.json 비어 있음")
        else:
            expected_idx = stats["posts"] + (1 if (DIST / "tools" / "index.html").exists() else 0)
            if len(idx) != expected_idx:
                warnings.append(f"search-index {len(idx)}항목 != 글 {stats['posts']}편 + 계산기 허브")
            for item in idx:
                for key in ("s", "t", "d", "c", "h", "k"):
                    if key not in item:
                        errors.append(f"search-index 항목에 {key} 없음 ({item.get('s')})")
                        break
                target = DIST / str(item.get("s", "")) / "index.html"
                if not target.exists():
                    errors.append(f"search-index: 페이지 없는 글 {item.get('s')}")
                    continue
                html = target.read_text(encoding="utf-8")
                for hid, _ in item.get("h", []):
                    if f'id="{hid}"' not in html:
                        errors.append(f"search-index: {item.get('s')}에 없는 소제목 id {hid}")

    # --- 개인정보·내부 경로 노출 (dist 전체 텍스트 대상)
    for target in sorted(DIST.rglob("*")):
        if not target.is_file() or target.suffix not in (".html", ".xml", ".txt", ".json", ".css", ".js", ".svg"):
            continue
        text = target.read_text(encoding="utf-8", errors="ignore")
        rel = target.relative_to(DIST)
        for bad in INTERNAL_PATHS:
            if bad in text:
                errors.append(f"{rel}: 내부 경로 노출 '{bad}'")
        for pattern, label in PII_PATTERNS:
            hit = pattern.search(text)
            if hit:
                errors.append(f"{rel}: {label}로 보이는 문자열 '{hit.group(0)}'")

    # --- 검색 동의어 사전이 실제로 검색 대상에 들어갔는지
    posts_html = DIST / "posts" / "index.html"
    if posts_html.exists():
        list_html = posts_html.read_text(encoding="utf-8")
        if 'id="sn-synonyms"' not in list_html:
            errors.append("/posts/: 동의어 사전(#sn-synonyms) 없음")
        if 'data-q="' in list_html:
            errors.append("/posts/: 목록 항목에 data-q가 남아 있음(화면 글자에서 읽어야 함)")
        for term in ("종소세", "건보", "청약", "원천징수"):
            if term not in list_html:
                errors.append(f"/posts/: 동의어 '{term}'이 동의어 사전(#sn-synonyms)에 없음")
    for cat_slug in ("tax", "benefit", "card", "spend"):
        cat_page = DIST / "category" / cat_slug / "index.html"
        if cat_page.exists():
            cat_html = cat_page.read_text(encoding="utf-8")
            if 'id="sn-synonyms"' not in cat_html:
                errors.append(f"/category/{cat_slug}/: 동의어 사전(#sn-synonyms) 없음")
            if 'data-q="' in cat_html:
                errors.append(f"/category/{cat_slug}/: 카드에 data-q가 남아 있음(화면 글자에서 읽어야 함)")
    if idx_path.exists():
        try:
            idx = json.loads(idx_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            idx = []
        joined = " ".join(str(item.get("k", "")) for item in idx if isinstance(item, dict))
        for term in ("종소세", "건보", "청약", "원천징수", "퇴직금"):
            if term not in joined:
                errors.append(f"search-index: 동의어 '{term}' 없음")

    # --- 계산기 허브 (/tools/) + 계산기 17종 개별 페이지
    CALC_KEYS = ["card", "pension", "hometown", "cartax", "irp", "unemployment", "jeonse_vs_rent",
                 "refinance", "take_home", "buy_vs_rent", "health_insurance", "jeonse_loan",
                 "dsr_limit", "severance_tax", "parental_leave", "gift_tax", "capital_gains"]
    tools_page = DIST / "tools" / "index.html"
    tools_html = ""
    if not tools_page.exists():
        errors.append("/tools/ 계산기 페이지 없음")
    else:
        html = tools_page.read_text(encoding="utf-8")
        tools_html += html
        tblocks = []
        for buf in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
            try:
                tblocks.append(json.loads(buf))
            except json.JSONDecodeError as e:
                errors.append(f"/tools/: JSON-LD 파싱 실패 {e}")
        ttypes = ld_types(tblocks)
        for t in ("WebApplication", "FAQPage", "BreadcrumbList"):
            if t not in ttypes:
                errors.append(f"/tools/: {t} 스키마 없음")
        for b in tblocks:
            if b.get("@type") == "WebApplication":
                for key in ("name", "url", "applicationCategory", "offers", "description"):
                    if not b.get(key):
                        errors.append(f"/tools/: WebApplication {key} 없음")
                if not (b.get("offers") or {}).get("price") == "0":
                    warnings.append("/tools/: WebApplication offers.price가 0이 아님")
        # 허브는 색인 역할만 한다(계산 폼이 다시 쌓이면 3,000개 넘는 DOM으로 돌아간다).
        if "계산기 17종" not in html:
            errors.append("/tools/: 계산기 17종 표기 없음")
        if re.search(r'data-calc="', html):
            errors.append("/tools/: 인덱스에 계산 폼이 남아 있음(가벼운 색인이어야 함)")
        if "data-calc-filter=\"all\"" not in html:
            errors.append("/tools/: 계산기 묶음 탭(전체) 없음")
        for g in ("tax", "home", "work"):
            if f'data-calc-filter="{g}"' not in html:
                errors.append(f"/tools/: 계산기 묶음 탭 '{g}' 없음")
            if f'class="calc-hub-group" data-group="{g}"' not in html:
                errors.append(f"/tools/: 계산기 묶음 '{g}' 없음")
        for key in CALC_KEYS:
            if f'id="calc-{key}"' not in html:
                errors.append(f"/tools/: '{key}' 계산기 카드 없음")
            if f'href="/tools/{key}/"' not in html:
                errors.append(f"/tools/: '{key}' 개별 페이지로 가는 링크 없음")
        # 개별 계산기 페이지: 폼·결과·공유·복사·근거가 그 페이지 안에 있어야 한다.
        for key in CALC_KEYS:
            page = DIST / "tools" / key / "index.html"
            if not page.exists():
                errors.append(f"/tools/{key}/ 계산기 페이지 없음")
                continue
            ph = page.read_text(encoding="utf-8")
            tools_html += ph
            for marker in (f'data-calc="{key}"', f'data-result="{key}"', f'data-calc-share="{key}"',
                           f'data-calc-copy="{key}"', f'data-calc-copy-short="{key}"',
                           'class="calc-nojs"', 'class="calc-related"',
                           'href="/tools/"'):
                if marker not in ph:
                    errors.append(f"/tools/{key}/: '{marker}' 없음")
            if not re.search(r'<script src="/assets/tools\.js\?v=[0-9a-f]{6,}"', ph):
                errors.append(f"/tools/{key}/: tools.js 캐시 버스팅 링크 없음")
            if ph.count("<h1") != 1:
                errors.append(f"/tools/{key}/: h1 {ph.count('<h1')}개")
            if "WebApplication" not in ph:
                errors.append(f"/tools/{key}/: WebApplication 스키마 없음")
            # 계산기별 FAQ: 계산기마다 최소 2문항이 화면과 FAQPage 스키마에 있어야 한다.
            faq_sec = re.search(
                r'<section class="faq" aria-labelledby="calc-' + key + r'-faq">(.*?)</section>', ph, re.S
            )
            n_items = len(re.findall(r'<details class="faq-item">', faq_sec.group(1))) if faq_sec else 0
            if n_items < 2:
                errors.append(f"/tools/{key}/: 계산기별 FAQ {n_items}문항 (2문항 이상 필요)")
            if faq_sec:
                for q in re.findall(r"<summary>([^<]{8,})", faq_sec.group(1)):
                    if q not in ph:
                        errors.append(f"/tools/{key}/: FAQ 질문이 화면에서 다시 보이지 않음 — {q[:24]}")
                        break
                faq_ld = [b for b in re.findall(r'<script type="application/ld\+json">(.*?)</script>', ph, re.S)]
                n_schema = 0
                for buf in faq_ld:
                    try:
                        block = json.loads(buf)
                    except json.JSONDecodeError:
                        continue
                    if block.get("@type") == "FAQPage":
                        n_schema = len(block.get("mainEntity") or [])
                if n_schema != n_items:
                    errors.append(
                        f"/tools/{key}/: FAQPage 스키마 {n_schema}문항 != 화면 {n_items}문항"
                    )
        for label in ("IRP 연금수령", "실업급여", "전세 vs 월세", "주담대 갈아타기", "연봉 실수령액",
                      "매매 vs 전세 vs 월세", "건강보험 피부양자", "버팀목", "스트레스 DSR", "퇴직소득세",
                      "육아휴직", "증여세", "양도소득세", "장기보유특별공제"):
            if label not in tools_html:
                errors.append(f"/tools/: 계산기 '{label}' 안내 없음")
        # 슬라이더·비교 차트가 새 시뮬레이터에 붙었는지 (17개 페이지 합쳐서 센다)
        if tools_html.count('class="calc-range"') < 50:
            errors.append(f"/tools/: 시뮬레이터 슬라이더(calc-range) {tools_html.count('class=\"calc-range\"')}개 (50개 미만)")
        if 'data-sync="deposit"' not in tools_html or 'data-sync="rent"' not in tools_html:
            errors.append("/tools/: 슬라이더-입력 연결(data-sync) 없음")
        if 'data-sync="fee_rate"' not in tools_html or "data-fee=\"0.75\"" not in tools_html:
            errors.append("/tools/: 주담대 수수료율 프리셋(data-fee) 없음")
        if 'data-sync="meal"' not in tools_html or 'data-sync="pension"' not in tools_html:
            errors.append("/tools/: 연봉 시뮬레이터 슬라이더(data-sync) 없음")
        if "월 실수령액" not in tools_html or "한계 실수령률" not in tools_html:
            errors.append("/tools/: 연봉 시뮬레이터 결과 항목(실수령·한계 실수령률) 없음")
        if tools_html.count('class="calc-related"') < 17:
            errors.append(f"/tools/: 계산기별 관련 글 상자 {tools_html.count('class=\"calc-related\"')}개 (17개 필요)")
        for pid in ("jeonse-loan-vs-rent-credit-2026", "mortgage-refinance-prepayment-fee-2027"):
            if f'href="/{pid}/"' not in tools_html:
                errors.append(f"/tools/: '{pid}' 근거 글 링크 없음")
        if "role=\"status\"" not in tools_html:
            warnings.append("/tools/: 계산 결과 영역에 role/status 없음")
        # 계산기 레지스트리( lib/tools-page.js )와 배포된 페이지가 어긋나지 않는지.
        registry = ROOT / "lib" / "tools-page.js"
        if registry.exists():
            slugs = re.findall(r"    slug: '([a-z_]+)'", registry.read_text(encoding="utf-8"))
            if len(slugs) != len(CALC_KEYS):
                errors.append(f"계산기 레지스트리 {len(slugs)}종 != 점검 목록 {len(CALC_KEYS)}종")
            missing = [s for s in slugs if s not in CALC_KEYS]
            if missing:
                errors.append(f"CALC_KEYS에 빠진 계산기: {missing}")
            gone = [s for s in CALC_KEYS if s not in slugs]
            if gone:
                errors.append(f"레지스트리에 없는 계산기 페이지: {gone}")
        if 'data-calc-copy-short' not in tools_html:
            errors.append("/tools/: 핵심만 짧게 복사 버튼 없음")
        for href in sorted(set(re.findall(r'href="(/[^"#?]*)', html))):
            if href.startswith("/assets/") or href == "/":
                continue
            target = DIST / href.strip("/") / "index.html" if href.endswith("/") else DIST / href.lstrip("/")
            if not target.exists():
                errors.append(f"/tools/: 없는 페이지로 연결 {href}")

    # --- /faq/ 질문 허브 즉시 검색·주제 필터
    faq_page = DIST / "faq" / "index.html"
    if not faq_page.exists():
        errors.append("/faq/ 질문 허브 없음")
    else:
        faq_html = faq_page.read_text(encoding="utf-8")
        if 'class="faq-filter"' not in faq_html:
            errors.append("/faq/: 질문 검색 폼(faq-filter) 없음")
        if 'id="faq-q"' not in faq_html:
            errors.append("/faq/: 검색 입력(faq-q) 없음")
        faq_items = re.findall(r'data-faq-item data-faqcat="[a-z]+"', faq_html)
        if len(faq_items) < 100:
            errors.append(f"/faq/: 검색 대상 질문 {len(faq_items)}개 (100개 미만)")
        if 'data-q="' in faq_html:
            errors.append("/faq/: 질문 항목에 data-q가 남아 있음(HTML 경량화 회귀)")
        faq_bytes = len(faq_html.encode("utf-8"))
        if faq_bytes > 320000:
            errors.append(f"/faq/: HTML {faq_bytes:,}B — 320KB 상한 초과")
        if '"@type":"FAQPage"' in faq_html or '"@type": "FAQPage"' in faq_html:
            errors.append("/faq/: FAQPage JSON-LD가 다시 들어옴 — 질문 허브는 글별 FAQPage로 일원화(74차 경량화)")
        for marker in ("data-faq-status", "data-faq-empty", "data-faq-count"):
            if marker not in faq_html:
                errors.append(f"/faq/: '{marker}' 없음")
        for slug in ("tax", "benefit", "card", "spend"):
            if f'data-faqcat="{slug}"' not in faq_html:
                errors.append(f"/faq/: 주제 칩 '{slug}' 없음")

    # --- 4차 신규 글: 시뮬레이터·서로·주제 페이지와 연결되는지
    for slug in ("jeonse-loan-vs-rent-credit-2026", "mortgage-refinance-prepayment-fee-2027"):
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        if "/tools/jeonse_vs_rent/" not in html:
            errors.append(f"/{slug}/: 전세 vs 월세 시뮬레이터 링크 없음")
        if "FAQPage" not in html:
            errors.append(f"/{slug}/: FAQPage 스키마 없음")
        if html.count("<table") < 2:
            errors.append(f"/{slug}/: 비교표 2개 미만")
    both = [
        DIST / "jeonse-loan-vs-rent-credit-2026" / "index.html",
        DIST / "mortgage-refinance-prepayment-fee-2027" / "index.html",
    ]
    if all(p.exists() for p in both):
        a = both[0].read_text(encoding="utf-8")
        b = both[1].read_text(encoding="utf-8")
        if "/mortgage-refinance-prepayment-fee-2027/" not in a:
            errors.append("jeonse-loan-vs-rent-credit-2026: 대환대출 글 링크 없음")
        if "/jeonse-loan-vs-rent-credit-2026/" not in b:
            errors.append("mortgage-refinance-prepayment-fee-2027: 전세대출 글 링크 없음")

    # --- 5차 풀가동: 주담대 갈아타기 시뮬레이터·신규 글 2편·모바일 차트
    for slug in ("dual-income-couple-deduction-allocation-2026", "salary-take-home-2026-2027"):
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        if "FAQPage" not in html:
            errors.append(f"/{slug}/: FAQPage 스키마 없음")
        if html.count("<table") < 2:
            errors.append(f"/{slug}/: 비교표 2개 미만")
        if 'class="chart-svg chart-d"' not in html:
            errors.append(f"/{slug}/: 본문 차트 없음")
    dual = DIST / "dual-income-couple-deduction-allocation-2026" / "index.html"
    sal = DIST / "salary-take-home-2026-2027" / "index.html"
    if dual.exists() and "/tools/card/" not in dual.read_text(encoding="utf-8"):
        errors.append("dual-income 글: 카드 계산기 링크 없음")
    if sal.exists() and "/tools/pension/" not in sal.read_text(encoding="utf-8"):
        errors.append("salary 글: 연금 계산기 링크 없음")
    # 본문 차트마다 모바일(큰 글자) 판이 있어야 한다.
    charts_dir = DIST / "assets" / "charts"
    if charts_dir.exists():
        missing_m = [p.name for p in charts_dir.glob("*.svg") if not (charts_dir / "m" / p.name).exists()]
        if missing_m:
            errors.append(f"모바일 차트 없음: {', '.join(missing_m[:4])}")
    if 'class="preset-btn"' not in tools_html or tools_html.count('class="preset-btn"') < 12:
        errors.append("/tools/: 은행 수수료율 프리셋 버튼 12개 미만")
    if 'href="/tools/refinance/"' not in tools_html:
        errors.append("/tools/: 상단 점프 칩에 주담대 갈아타기 없음")

    # --- 6차 풀가동: 통합 검색 페이지 (/search/)
    search_page = DIST / "search" / "index.html"
    if not search_page.exists():
        errors.append("/search/ 통합 검색 페이지 없음")
    else:
        s_html = search_page.read_text(encoding="utf-8")
        for marker in ('data-search-page', 'id="search-page-q"', 'data-search-group="calc"',
                       'data-search-group="post"', 'data-search-group="faq"', 'data-search-page-empty'):
            if marker not in s_html:
                errors.append(f"/search/: '{marker}' 없음")
        calc_hits = len(re.findall(r'data-search-item data-kind="calc"', s_html))
        post_hits = len(re.findall(r'data-search-item data-kind="post"', s_html))
        faq_hits = len(re.findall(r'data-search-item data-kind="faq"', s_html))
        if calc_hits != 17:
            errors.append(f"/search/: 계산기 항목 {calc_hits}개 (17개 필요)")
        if post_hits != stats["posts"]:
            errors.append(f"/search/: 글 항목 {post_hits}개 != 글 {stats['posts']}편")
        if faq_hits < 126:
            errors.append(f"/search/: 질문 항목 {faq_hits}개 (126개 미만)")
        sq = len(re.findall(r'data-q="', s_html))
        if sq != 17:
            errors.append(f"/search/: data-q {sq}개 (계산기 17개만 허용 — 글·질문은 화면 글자에서 읽음)")
        if 'id="sn-synonyms"' not in s_html:
            errors.append("/search/: 동의어 사전(#sn-synonyms) 없음")
        s_bytes = len(s_html.encode("utf-8"))
        if s_bytes > 270000:
            errors.append(f"/search/: HTML {s_bytes:,}B — 270KB 상한 초과")
        if '<span class="search-kind">질문</span>' in s_html or 'data-kind="faq" data-cat=' in s_html:
            errors.append("/search/: 질문 항목에 배지 쓰임·data-cat이 다시 들어옴 — CSS ::before·색인 c로 그린다(74차 경량화)")
        for term in ("실수령", "양도세", "퇴직연금"):
            if term not in s_html:
                errors.append(f"/search/: 추천 낱말 '{term}' 없음")
        if 'action="/search/"' not in s_html:
            errors.append("/search/: 검색 폼 action이 /search/가 아님")
    # 홈의 SearchAction과 검색 모달이 통합 검색으로 연결되는지
    home_html = (DIST / "index.html").read_text(encoding="utf-8")
    if "/search/?q={search_term_string}" not in home_html:
        errors.append("홈: SearchAction target이 /search/가 아님")
    for pg in pages:
        h = pg.read_text(encoding="utf-8")
        if pg.name == "404.html":
            continue
        if 'class="search-form" role="search" action="/search/"' not in h:
            errors.append(f"{pg.relative_to(DIST)}: 검색 모달 action이 /search/가 아님")
            break
    for marker in ("data-search-page", "data-search-page-suggest", "search-group-count", "sn-synonyms"):
        if marker not in (DIST / "assets" / "app.js").read_text(encoding="utf-8"):
            errors.append(f"assets/app.js: '{marker}' 처리 없음")

    # --- 6차 신규 글 2편
    for slug in ("one-house-capital-gains-first-home-2026", "severance-vs-retirement-pension-irp-2026"):
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        if "FAQPage" not in html:
            errors.append(f"/{slug}/: FAQPage 스키마 없음")
        if html.count("<table") < 2:
            errors.append(f"/{slug}/: 비교표 2개 미만")
        if html.count('class="chart-svg chart-d"') < 1:
            errors.append(f"/{slug}/: 본문 차트 2개 미만")
        if f'/assets/og/{slug}.png' not in html:
            errors.append(f"/{slug}/: OG 카드 없음")
    one = DIST / "one-house-capital-gains-first-home-2026" / "index.html"
    sev = DIST / "severance-vs-retirement-pension-irp-2026" / "index.html"
    if one.exists() and "/housing-deduction-2026-comparison/" not in one.read_text(encoding="utf-8"):
        errors.append("one-house 글: 주택 공제 글 링크 없음")
    if sev.exists() and "/tools/irp/" not in sev.read_text(encoding="utf-8"):
        errors.append("severance 글: IRP 계산기 링크 없음")
    sal = DIST / "salary-take-home-2026-2027" / "index.html"
    if sal.exists() and "/severance-vs-retirement-pension-irp-2026/" not in sal.read_text(encoding="utf-8"):
        errors.append("salary 글: 퇴직금 vs 퇴직연금 글 링크 없음")

    # --- 표 정렬·추천 검색어·계산기 공유가 실제로 붙었는지
    app_js = (DIST / "assets" / "app.js").read_text(encoding="utf-8")
    for marker in ("aria-sort", "data-sortable", "data-suggest", "suggestRow", "data-faqcat", "data-faq-item", "data-theme", "activeTheme"):
        if marker not in app_js:
            errors.append(f"assets/app.js: '{marker}' 처리 없음")
    css = (DIST / "assets" / "style.css").read_text(encoding="utf-8")
    for marker in (".th-sort", ".table-reset", ".suggest-chip", ".post-next", ".calc-share", ".calc-range", ".cc-line", ".faq-filter", ".faq-mark", ".preset-btn", ".has-mobile", ".calc-related", ".theme-card", ".theme-chips"):
        if marker not in css:
            errors.append(f"assets/style.css: '{marker}' 스타일 없음")
    tools_js = (DIST / "assets" / "tools.js").read_text(encoding="utf-8")
    for marker in ("calcIrp", "calcUnemployment", "calcJeonse", "calcRefinance", "calcTakeHome", "calcDsrLimit", "dsrAddon", "data-calc-share", "restoreFromUrl", "calcParams", "syncRanges", "data-fee"):
        if marker not in tools_js:
            errors.append(f"assets/tools.js: '{marker}' 없음")

    # --- 추천 검색어가 실제 검색 색인에서 결과를 낼 수 있는지
    if idx_path.exists():
        try:
            idx = json.loads(idx_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            idx = []
        joined_all = " ".join(json.dumps(item, ensure_ascii=False) for item in idx if isinstance(item, dict))
        for term in ("연말정산", "근로장려금", "실업급여", "자동차세", "계산기", "전세보증금"):
            if term not in joined_all:
                errors.append(f"search-index: 추천 검색어 '{term}'의 결과 없음")
        # 계산기 항목이 열 개 계산기를 모두 가리키는지
        tools_item = next((item for item in idx if isinstance(item, dict) and item.get("s") == "tools"), None)
        if tools_item:
            heads = [h[0] for h in tools_item.get("h", [])]
            for cid in ("calc-irp", "calc-unemployment", "calc-jeonse_vs_rent", "calc-refinance", "calc-take_home", "calc-buy_vs_rent", "calc-health_insurance", "calc-jeonse_loan", "calc-dsr_limit", "calc-severance_tax"):
                if cid not in heads:
                    errors.append(f"search-index: 계산기 항목에 '{cid}' 없음")
        else:
            errors.append("search-index: 계산기(tools) 항목 없음")

    # --- 7차 풀가동: 매매 vs 전세 vs 월세 3-way·신규 글 2편·최근 검색어·계산기 추천 바
    if tools_html:
        for marker in ('data-sync="price"', 'data-sync="grow"', 'data-sync="cash"', 'data-sync="mortgage"'):
            if marker not in tools_html:
                errors.append(f"/tools/: 3-way 시뮬레이터 슬라이더 {marker} 없음")
        if 'href="/tools/buy_vs_rent/"' not in tools_html:
            errors.append("/tools/: 상단 점프 칩에 매매 vs 전세 vs 월세 없음")
        for marker in ("집값 연 상승률 가정", "생애최초 취득세 감면", "주담대 상환 방식", "주담대 이자 소득공제 한도", "비교 기간", "손익분기"):
            if marker not in tools_html:
                errors.append(f"/tools/: 3-way 결과 항목 '{marker}' 없음")
        if 'data-ded' in tools_html:
            errors.append("/tools/: 알 수 없는 속성 data-ded")
        if tools_html.count('name="ded"') < 1 or 'name="payoff"' not in tools_html or 'name="first"' not in tools_html:
            errors.append("/tools/: 3-way 선택 입력(취득세 감면·상환 방식·공제 한도) 없음")

    for slug in ("buy-vs-jeonse-vs-rent-2026", "housing-subscription-dream-2026-2027"):
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        if "FAQPage" not in html:
            errors.append(f"/{slug}/: FAQPage 스키마 없음")
        if html.count("<table") < 2:
            errors.append(f"/{slug}/: 비교표 2개 미만")
        if html.count('class="chart-svg chart-d"') < 1:
            errors.append(f"/{slug}/: 본문 차트 2개 미만")
        if f"/assets/og/{slug}.png" not in html:
            errors.append(f"/{slug}/: OG 카드 없음")
        if "/tools/buy_vs_rent/" not in html:
            errors.append(f"/{slug}/: 3-way 계산기 링크 없음")
        if "data-calc-bar" not in html:
            errors.append(f"/{slug}/: 50% 지점 계산기 추천 바 없음")
        if html.count("<h2") < 6:
            errors.append(f"/{slug}/: 소제목이 6개 미만")
    buy = DIST / "buy-vs-jeonse-vs-rent-2026" / "index.html"
    sub = DIST / "housing-subscription-dream-2026-2027" / "index.html"
    if buy.exists():
        bh = buy.read_text(encoding="utf-8")
        for other in ("housing-deduction-2026-comparison", "one-house-capital-gains-first-home-2026",
                      "jeonse-loan-vs-rent-credit-2026", "housing-subscription-dream-2026-2027"):
            if f'href="/{other}/"' not in bh:
                errors.append(f"buy-vs 글: '{other}' 링크 없음")
    if sub.exists():
        sh = sub.read_text(encoding="utf-8")
        for other in ("housing-deduction-2026-comparison", "buy-vs-jeonse-vs-rent-2026",
                      "youth-support-2026-2027-comparison"):
            if f'href="/{other}/"' not in sh:
                errors.append(f"housing-subscription 글: '{other}' 링크 없음")
    # 기존 글이 신규 글로 되돌아오는지(양방향 내부 링크)
    for slug in ("one-house-capital-gains-first-home-2026", "housing-deduction-2026-comparison",
                 "jeonse-loan-vs-rent-credit-2026", "monthly-rent-tax-credit-vs-cash-receipt",
                 "youth-support-2026-2027-comparison"):
        page = DIST / slug / "index.html"
        if not page.exists():
            continue
        h = page.read_text(encoding="utf-8")
        if slug == "youth-support-2026-2027-comparison":
            if '/housing-subscription-dream-2026-2027/' not in h:
                errors.append(f"{slug}: 청약통장 글 링크 없음")
        elif '/buy-vs-jeonse-vs-rent-2026/' not in h:
            errors.append(f"{slug}: 매매 vs 전세 vs 월세 글 링크 없음")

    # 최근 검색어·계산기 추천 바가 실제로 붙었는지
    search_html = (DIST / "search" / "index.html").read_text(encoding="utf-8") if (DIST / "search" / "index.html").exists() else ""
    for marker in ("data-recent-search", "data-recent-chips", "data-recent-clear", "최근 검색어"):
        if marker not in search_html:
            errors.append(f"/search/: '{marker}' 없음")
    for marker in ("sn-search-recent", "recent-del", "data-recent-term", "sn-calc-bar", "has-calc-bar", "data-calc-bar-close"):
        if marker not in app_js:
            errors.append(f"assets/app.js: '{marker}' 처리 없음")
    for marker in (".recent-search", ".recent-item", ".recent-del", ".calc-bar", ".calc-bar-link", "has-calc-bar", ".calc-grid3"):
        if marker not in css:
            errors.append(f"assets/style.css: '{marker}' 스타일 없음")
    bar_posts = sum(1 for pg in pages if "data-calc-bar" in pg.read_text(encoding="utf-8"))
    if bar_posts < 20:
        errors.append(f"계산기 추천 바가 붙은 글이 {bar_posts}편 (20편 미만)")
    if "calcBuyVsRent" not in tools_js or "acquisitionTax" not in tools_js or "propertyTax" not in tools_js:
        errors.append("assets/tools.js: 3-way 계산 함수(calcBuyVsRent·acquisitionTax·propertyTax) 없음")

    # --- 8차 풀가동: 건강보험 피부양자 시뮬레이터·중개보수 토글·신규 글 2편
    if tools_html:
        for marker in ('data-sync="retire_pay"', 'data-sync="income"', 'data-sync="property"', 'href="/tools/health_insurance/"'):
            if marker not in tools_html:
                errors.append(f"/tools/: 건강보험 시뮬레이터 '{marker}' 없음")
        for marker in ('name="business"', 'name="rent"', 'name="family"', 'name="months"', 'name="year"'):
            if marker not in tools_html:
                errors.append(f"/tools/: 건강보험 시뮬레이터 입력 '{marker}' 없음")
        for marker in ("피부양자 판정", "임의계속가입", "지역가입자", "36개월 누적"):
            if marker not in tools_html:
                errors.append(f"/tools/: 건강보험 결과 항목 '{marker}' 없음")
        if 'name="broker"' not in tools_html or "중개보수 포함" not in tools_html:
            errors.append("/tools/: 3-way 중개보수 포함 토글 없음")
        if "0원(미포함)" not in tools_js and "미포함" not in tools_js:
            errors.append("assets/tools.js: 중개보수 제외 표기 없음")
    for marker in ("calcHealthInsurance", "REALTY_GRADES", "hiBar", "hiLine", "brokerFee", "rentDealAmount", "보수 외 소득분"):
        if marker not in tools_js:
            errors.append(f"assets/tools.js: '{marker}' 없음")

    for slug in ("health-insurance-dependent-voluntary-2026", "side-job-freelancer-tax-health-2026"):
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        if "FAQPage" not in html:
            errors.append(f"/{slug}/: FAQPage 스키마 없음")
        if html.count("<table") < 2:
            errors.append(f"/{slug}/: 비교표 2개 미만")
        if html.count('class="chart-svg chart-d"') < 1:
            errors.append(f"/{slug}/: 본문 차트 2개 미만")
        if f"/assets/og/{slug}.png" not in html:
            errors.append(f"/{slug}/: OG 카드 없음")
        if "/tools/health_insurance/" not in html:
            errors.append(f"/{slug}/: 건강보험 계산기 링크 없음")
        if html.count("<h2") < 6:
            errors.append(f"/{slug}/: 소제목이 6개 미만")
    dep = DIST / "health-insurance-dependent-voluntary-2026" / "index.html"
    if dep.exists():
        dh = dep.read_text(encoding="utf-8")
        for other in ("health-insurance-premium-cut-2026", "side-job-freelancer-tax-health-2026",
                      "severance-vs-retirement-pension-irp-2026"):
            if f'href="/{other}/"' not in dh:
                errors.append(f"피부양자 글: '{other}' 링크 없음")
    side = DIST / "side-job-freelancer-tax-health-2026" / "index.html"
    if side.exists():
        sh = side.read_text(encoding="utf-8")
        for other in ("freelancer-income-tax-2027-refund-expense-rate", "health-insurance-dependent-voluntary-2026",
                      "health-insurance-premium-cut-2026"):
            if f'href="/{other}/"' not in sh:
                errors.append(f"투잡 글: '{other}' 링크 없음")
    # 기존 글이 신규 글로 이어지는지
    for slug, expect in (("health-insurance-premium-cut-2026", "health-insurance-dependent-voluntary-2026"),
                         ("freelancer-income-tax-2027-refund-expense-rate", "side-job-freelancer-tax-health-2026"),
                         ("wage-total-report-2027-four-insurances", "health-insurance-dependent-voluntary-2026")):
        page = DIST / slug / "index.html"
        if page.exists() and f'href="/{expect}/"' not in page.read_text(encoding="utf-8"):
            errors.append(f"{slug}: '{expect}' 링크 없음")
    # 7차 글의 중개보수 반영
    if buy.exists():
        bh = buy.read_text(encoding="utf-8")
        for marker in ("중개보수 490만원을 넣으면", "공인중개사법 시행규칙 별표 1", "5,080만원", "2,039만원"):
            if marker not in bh:
                errors.append(f"buy-vs 글: '{marker}' 없음")

    # --- 9차 풀가동: 버팀목 전세대출 시뮬레이터·건보 주택금융부채 공제·결과 요약 복사·신규 글 2편
    if tools_html:
        for marker in ('href="/tools/jeonse_loan/"', "버팀목", "시중은행", "순자산", "연 1.0%"):
            if marker not in tools_html:
                errors.append(f"/tools/: 전세대출 시뮬레이터 '{marker}' 없음")
        for marker in ('name="type"', 'name="region"', 'name="deposit"', 'name="income"', 'name="asset"', 'name="kids"', 'name="bank_rate"', 'name="term"'):
            if marker not in tools_html:
                errors.append(f"/tools/: 전세대출 입력 '{marker}' 없음")
        for marker in ('data-sync="bank_rate"', 'data-sync="housing_debt"'):
            if marker not in tools_html:
                errors.append(f"/tools/: 슬라이더 '{marker}' 없음")
        for marker in ("주택금융부채 공제", 'name="housing_kind"', "세대 합산"):
            if marker not in tools_html:
                errors.append(f"/tools/: 건보료 보완 '{marker}' 없음")
        if tools_html.count("결과 요약 복사") < 12:
            errors.append(f"/tools/: 결과 요약 복사 버튼 {tools_html.count('결과 요약 복사')}개 (12개 필요)")
        if tools_html.count("핵심만 짧게 복사") < 17:
            errors.append(
                f"/tools/: 핵심만 짧게 복사 버튼 {tools_html.count('핵심만 짧게 복사')}개 (17개 필요)"
            )
    for marker in ("calcJeonseLoan", "jlPolicy", "jlBaseRate", "jlBar", "jlLine", "data-calc-copy",
                   "data-calc-copy-short", "shortSummaryText", "summaryText", "debtDed", "housing_debt"):
        if marker not in tools_js:
            errors.append(f"assets/tools.js: '{marker}' 없음")
    for marker in (".calc-copy", ".calc-copy-short", ".calc-actions"):
        if marker not in css:
            errors.append(f"assets/style.css: '{marker}' 스타일 없음")

    for slug in ("jeonse-loan-bultimmok-vs-bank-2026", "credit-score-dsr-loan-rate-2026"):
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        if "FAQPage" not in html:
            errors.append(f"/{slug}/: FAQPage 스키마 없음")
        if html.count("<table") < 2:
            errors.append(f"/{slug}/: 비교표 2개 미만")
        if html.count('class="chart-svg chart-d"') < 1:
            errors.append(f"/{slug}/: 본문 차트 2개 미만")
        if f"/assets/og/{slug}.png" not in html:
            errors.append(f"/{slug}/: OG 카드 없음")
        if "data-calc-bar" not in html:
            errors.append(f"/{slug}/: 50% 지점 계산기 추천 바 없음")
        if html.count("<h2") < 6:
            errors.append(f"/{slug}/: 소제목이 6개 미만")
    bult = DIST / "jeonse-loan-bultimmok-vs-bank-2026" / "index.html"
    if bult.exists():
        bh = page_html(bult)
        if "/tools/jeonse_loan/" not in bh:
            errors.append("jeonse-loan 글: 버팀목 계산기 링크 없음")
        for other in ("jeonse-loan-vs-rent-credit-2026", "jeonse-guarantee-hug-hf-sgi-2026",
                      "credit-score-dsr-loan-rate-2026", "mortgage-refinance-prepayment-fee-2027"):
            if f'href="/{other}/"' not in bh:
                errors.append(f"jeonse-loan 글: '{other}' 링크 없음")
        for marker in ("3억 4,500만원", "2026년 10월 19일", "1억 5,000만원", "2억 5,000만원"):
            if marker not in bh:
                errors.append(f"jeonse-loan 글: '{marker}' 없음")
    cred = DIST / "credit-score-dsr-loan-rate-2026" / "index.html"
    if cred.exists():
        ch = cred.read_text(encoding="utf-8")
        if "/tools/jeonse_loan/" not in ch:
            errors.append("credit-score 글: 버팀목 계산기 링크 없음")
        for other in ("jeonse-loan-bultimmok-vs-bank-2026", "mortgage-refinance-prepayment-fee-2027",
                      "jeonse-loan-vs-rent-credit-2026", "health-insurance-dependent-voluntary-2026"):
            if f'href="/{other}/"' not in ch:
                errors.append(f"credit-score 글: '{other}' 링크 없음")
        for marker in ("스트레스 DSR 3단계", "NICE", "KCB", "1.5%", "40%"):
            if marker not in ch:
                errors.append(f"credit-score 글: '{marker}' 없음")
    # 기존 글이 신규 전세대출 글로 이어지는지(양방향)
    for slug in ("jeonse-loan-vs-rent-credit-2026", "jeonse-guarantee-hug-hf-sgi-2026",
                 "mortgage-refinance-prepayment-fee-2027", "buy-vs-jeonse-vs-rent-2026"):
        page = DIST / slug / "index.html"
        if page.exists() and '/jeonse-loan-bultimmok-vs-bank-2026/' not in page.read_text(encoding="utf-8"):
            errors.append(f"{slug}: 버팀목 전세대출 글 링크 없음")

    # --- 11차 풀가동: 퇴직금·퇴직소득세 시뮬레이터·신규 글 2편·404 설명
    if tools_html:
        for marker in ('href="/tools/severance_tax/"', 'data-sync="pay"', 'data-sync="years"', 'data-sync="rate"',
                       'name="pay"', 'name="years"', 'name="period"', 'name="rate"'):
            if marker not in tools_html:
                errors.append(f"/tools/: 퇴직소득세 시뮬레이터 '{marker}' 없음")
        for marker in ("근속연수공제", "환산급여공제", "과세표준", "세후 실수령액", "절세액", "IRP 연금 수령 기간"):
            if marker not in tools_html:
                errors.append(f"/tools/: 퇴직소득세 결과 항목 '{marker}' 없음")
        if tools_html.count("결과 요약 복사") < 17:
            errors.append(f"/tools/: 결과 요약 복사 버튼 {tools_html.count('결과 요약 복사')}개 (17개 필요)")
    for marker in ("calcSeveranceTax", "sevTax", "sevPension", "sevBar", "sevLine", "sevServiceDeduction", "sevCut"):
        if marker not in tools_js:
            errors.append(f"assets/tools.js: '{marker}' 없음")

    for slug in ("parental-leave-benefit-2026-2027", "mid-year-resignation-tax-refund-2026"):
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        if "FAQPage" not in html:
            errors.append(f"/{slug}/: FAQPage 스키마 없음")
        if html.count("<table") < 2:
            errors.append(f"/{slug}/: 비교표 2개 미만")
        if html.count('class="chart-svg chart-d"') < 1:
            errors.append(f"/{slug}/: 본문 차트 2개 미만")
        if f"/assets/og/{slug}.png" not in html:
            errors.append(f"/{slug}/: OG 카드 없음")
        if "data-calc-bar" not in html:
            errors.append(f"/{slug}/: 50% 지점 계산기 추천 바 없음")
        if html.count("<h2") < 6:
            errors.append(f"/{slug}/: 소제목이 6개 미만")
    par = DIST / "parental-leave-benefit-2026-2027" / "index.html"
    mid = DIST / "mid-year-resignation-tax-refund-2026" / "index.html"
    if par.exists():
        ph = page_html(par)
        if "/mid-year-resignation-tax-refund-2026/" not in ph:
            errors.append("육아휴직 글: 중도퇴사 글 링크 없음")
        if "/tools/health_insurance/" not in ph or "/tools/take_home/" not in ph:
            errors.append("육아휴직 글: 계산기 링크 없음")
        for marker in ("250만원", "450만원", "2,310만원", "5,920만원", "사후지급금", "1년 6개월"):
            if marker not in ph:
                errors.append(f"육아휴직 글: '{marker}' 없음")
    if mid.exists():
        mh = page_html(mid)
        if "/parental-leave-benefit-2026-2027/" not in mh:
            errors.append("중도퇴사 글: 육아휴직 글 링크 없음")
        if "/tools/severance_tax/" not in mh:
            errors.append("중도퇴사 글: 퇴직소득세 시뮬레이터 링크 없음")
        for marker in ("322만 4,650원", "118만 2,500원", "204만 2,150원", "경정청구", "소득세법 제137조"):
            if marker not in mh:
                errors.append(f"중도퇴사 글: '{marker}' 없음")
    # 기존 글이 신규 글로 이어지는지(양방향 내부 링크)
    for slug, expect in (("child-tax-credit-childcare-allowance-2026", "parental-leave-benefit-2026-2027"),
                         ("wage-total-report-2027-four-insurances", "parental-leave-benefit-2026-2027"),
                         ("unemployment-benefit-2027-limits-guide", "mid-year-resignation-tax-refund-2026"),
                         ("freelancer-income-tax-2027-refund-expense-rate", "mid-year-resignation-tax-refund-2026"),
                         ("severance-vs-retirement-pension-irp-2026", "mid-year-resignation-tax-refund-2026"),
                         ("year-end-tax-2026-december-checklist", "mid-year-resignation-tax-refund-2026"),
                         ("january-2027-calendar-benefit-tax", "parental-leave-benefit-2026-2027"),
                         ("retirement-pension-withdrawal-tax-2027", "mid-year-resignation-tax-refund-2026")):
        page = DIST / slug / "index.html"
        if page.exists() and f'href="/{expect}/"' not in page.read_text(encoding="utf-8"):
            errors.append(f"{slug}: '{expect}' 링크 없음")

    # --- 12차 풀가동: 육아휴직 시뮬레이터·글 54편·IRP 한도 경고·5열 표
    if tools_html:
        for marker in ('href="/tools/parental_leave/"', 'data-calc="parental_leave"', 'data-result="parental_leave"',
                       'data-calc-share="parental_leave"', 'data-calc-copy="parental_leave"',
                       'data-sync="wage"', 'data-sync="spouse_wage"', 'data-sync="months"',
                       'name="spouse_months"', 'name="type"'):
            if marker not in tools_html:
                errors.append(f"/tools/: 육아휴직 시뮬레이터 '{marker}' 없음")
        for marker in ("6+6", "250~450", "한부모", "월별 수령액", "사후지급금", "부부 합산"):
            if marker not in tools_html:
                errors.append(f"/tools/: 육아휴직 결과 항목 '{marker}' 없음")
        if 'value="5"' not in tools_html or "연금수령한도 초과" not in tools_html:
            errors.append("/tools/: IRP 연금수령한도 초과 경고 옵션 없음")
    for marker in ("calcParentalLeave", "plCap", "plPay", "plBar", "extraTax", "firstLimit", "wrapCalcTables"):
        if marker not in tools_js:
            errors.append(f"assets/tools.js: '{marker}' 없음")
    for marker in (".calc-table-scroll", "min-width: 540px", ".cc-bar.is-spouse"):
        if marker not in css:
            errors.append(f"assets/style.css: '{marker}' 없음")

    for slug in ("childbirth-parental-allowance-2026-2027", "gift-tax-family-loan-2026-2027"):
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        if "FAQPage" not in html:
            errors.append(f"/{slug}/: FAQPage 스키마 없음")
        if html.count("<table") < 2:
            errors.append(f"/{slug}/: 비교표 2개 미만")
        if html.count('class="chart-svg chart-d"') < 2:
            errors.append(f"/{slug}/: 본문 차트 2개 미만")
        if f"/assets/og/{slug}.png" not in html:
            errors.append(f"/{slug}/: OG 카드 없음")
        if "data-calc-bar" not in html:
            errors.append(f"/{slug}/: 50% 지점 계산기 추천 바 없음")
        if html.count("<h2") < 6:
            errors.append(f"/{slug}/: 소제목이 6개 미만")
    child = DIST / "childbirth-parental-allowance-2026-2027" / "index.html"
    gift = DIST / "gift-tax-family-loan-2026-2027" / "index.html"
    if child.exists():
        ch = child.read_text(encoding="utf-8")
        if "/tools/parental_leave/" not in ch:
            errors.append("출산지원금 글: 육아휴직 계산기 링크 없음")
        if "/gift-tax-family-loan-2026-2027/" not in ch:
            errors.append("출산지원금 글: 증여·차용증 글 링크 없음")
        for marker in ("부모급여", "아동수당", "첫만남이용권", "100만원", "300만원", "아동기본수당", "4,840만원", "2027년 1월 1일"):
            if marker not in ch:
                errors.append(f"출산지원금 글: '{marker}' 없음")
    if gift.exists():
        gh = gift.read_text(encoding="utf-8")
        if "/tools/gift_tax/" not in gh:
            errors.append("증여·차용증 글: 증여세 vs 차용증 계산기 링크 없음")
        if "/childbirth-parental-allowance-2026-2027/" not in gh:
            errors.append("증여·차용증 글: 출산지원금 글 링크 없음")
        for marker in ("4.6%", "2억 1,739만원", "1,380만원", "6억원", "5,000만원", "27.5%", "혼인세액공제"):
            if marker not in gh:
                errors.append(f"증여·차용증 글: '{marker}' 없음")
    for slug, expect in (("parental-leave-benefit-2026-2027", "childbirth-parental-allowance-2026-2027"),
                         ("child-tax-credit-childcare-allowance-2026", "childbirth-parental-allowance-2026-2027"),
                         ("one-house-capital-gains-first-home-2026", "gift-tax-family-loan-2026-2027"),
                         ("buy-vs-jeonse-vs-rent-2026", "gift-tax-family-loan-2026-2027"),
                         ("december-2026-benefit-deadlines", "gift-tax-family-loan-2026-2027")):
        page = DIST / slug / "index.html"
        if page.exists() and f'href="/{expect}/"' not in page.read_text(encoding="utf-8"):
            errors.append(f"{slug}: '{expect}' 링크 없음")

    # --- 13차 풀가동: 증여세 vs 차용증 시뮬레이터(16번째)·신규 글 2편(56편)
    if tools_html:
        for marker in ('href="/tools/gift_tax/"', 'data-calc="gift_tax"', 'data-result="gift_tax"',
                       'data-calc-share="gift_tax"', 'data-calc-copy="gift_tax"',
                       'data-sync="amount"', 'data-sync="prior"', 'data-sync="rate"',
                       'name="relation"', 'name="marriage"'):
            if marker not in tools_html:
                errors.append(f"/tools/: 증여세 시뮬레이터 '{marker}' 없음")
        for marker in ("증여재산공제", "혼인·출산", "2억 1,739만", "원천징수 27.5%", "신고세액공제", "막대"):
            if marker not in tools_html:
                errors.append(f"/tools/: 증여세 결과 항목 '{marker}' 없음")
        if "무이자로 빌려도" not in tools_html:
            errors.append("/tools/: 증여세 무이자 한도 안내 없음")
    for marker in ("calcGiftTax", "giftTaxOn", "giftBar", "GIFT_DEDUCTION", "GIFT_FAIR_RATE", "GIFT_THRESHOLD"):
        if marker not in tools_js:
            errors.append(f"assets/tools.js: '{marker}' 없음")
    try:
        idx2 = json.loads((DIST / "search-index.json").read_text(encoding="utf-8"))
        tools_item2 = next((it for it in idx2 if isinstance(it, dict) and it.get("s") == "tools"), None)
        heads2 = [h[0] for h in (tools_item2 or {}).get("h", [])]
        if "calc-gift_tax" not in heads2:
            errors.append("search-index: 계산기 항목에 'calc-gift_tax' 없음")
        if len(heads2) < 17:
            errors.append(f"search-index: 계산기 허브 소제목 {len(heads2)}개 (17개 필요)")
        if "calc-capital_gains" not in heads2:
            errors.append("search-index: 계산기 항목에 'calc-capital_gains' 없음")
    except (OSError, json.JSONDecodeError):
        errors.append("search-index.json 읽기 실패")

    # --- 14차 보완: 양도소득세·장기보유특별공제 시뮬레이터(17번째)·신규 글 2편(58편)
    if tools_html:
        for marker in ('href="/tools/capital_gains/"', 'data-calc="capital_gains"', 'data-result="capital_gains"',
                       'data-calc-share="capital_gains"', 'data-calc-copy="capital_gains"',
                       'data-sync="cost"', 'data-sync="amount"', 'data-sync="hold"', 'data-sync="reside"',
                       'name="mode"'):
            if marker not in tools_html:
                errors.append(f"/tools/: 양도세 시뮬레이터 '{marker}' 없음")
        for marker in ("장기보유특별공제", "12억원", "2028년", "2029년", "20억원", "10억원", "지방소득세", "막대"):
            if marker not in tools_html:
                errors.append(f"/tools/: 양도세 결과 항목 '{marker}' 없음")
        if "조정대상지역 2주택 이상은 2026년 5월 9일부터" not in tools_html:
            errors.append("/tools/: 양도세 다주택 중과 안내 없음")
    for marker in ("calcCapitalGains", "gainsTax", "ltcgRate", "gainsBar", "HIGH_PRICE", "GAINS_BASE_DEDUCTION"):
        if marker not in tools_js:
            errors.append(f"assets/tools.js: '{marker}' 없음")

    for slug, markers in (
        ("temporary-two-home-capital-gains-2026",
         ("일시적", "3년", "2년", "취득세", "양도소득세", "12억", "조정대상지역", "중과", "장기보유특별공제")),
        ("newborn-jeonse-loan-vs-guarantee-2026",
         ("신생아 특례", "2.4억", "1억 3,000만원", "5억", "전세보증", "90%", "선순위채권", "위반건축물", "7억")),
        ("capital-gains-deduction-2028",
         ("장기보유특별공제", "거주 2년", "12억원", "2028년", "2029년", "20억원", "10억원", "80%", "2,209만", "4,724만")),
        ("inheritance-tax-deduction-2026-2027",
         ("상속세", "일괄공제 5억원", "배우자", "30억", "1억 2,887만", "4억 2,680만", "10~50%", "가업상속공제", "유산취득세")),
    ):
        page = DIST / slug / "index.html"
        if not page.exists():
            errors.append(f"/{slug}/ 없음")
            continue
        html = page.read_text(encoding="utf-8")
        if "FAQPage" not in html:
            errors.append(f"/{slug}/: FAQPage 스키마 없음")
        if html.count("<table") < 3:
            errors.append(f"/{slug}/: 비교표 3개 미만")
        if html.count('class="chart-svg chart-m"') < 2:
            errors.append(f"/{slug}/: 모바일 차트 2개 미만")
        if f"/assets/og/{slug}.png" not in html:
            errors.append(f"/{slug}/: OG 카드 없음")
        if "data-calc-bar" not in html:
            errors.append(f"/{slug}/: 50% 지점 계산기 추천 바 없음")
        if html.count("<h2") < 6:
            errors.append(f"/{slug}/: 소제목이 6개 미만")
        if "체크리스트" not in html:
            errors.append(f"/{slug}/: 체크리스트 없음")
        for marker in markers:
            if marker not in html:
                errors.append(f"{slug}: '{marker}' 없음")

    for slug, expect in (("temporary-two-home-capital-gains-2026", "one-house-capital-gains-first-home-2026"),
                         ("temporary-two-home-capital-gains-2026", "gift-tax-family-loan-2026-2027"),
                         ("newborn-jeonse-loan-vs-guarantee-2026", "jeonse-guarantee-hug-hf-sgi-2026"),
                         ("newborn-jeonse-loan-vs-guarantee-2026", "jeonse-loan-bultimmok-vs-bank-2026"),
                         ("newborn-jeonse-loan-vs-guarantee-2026", "didimdol-vs-newborn-special-loan-2026"),
                         ("temporary-two-home-capital-gains-2026", "newborn-jeonse-loan-vs-guarantee-2026"),
                         ("newborn-jeonse-loan-vs-guarantee-2026", "temporary-two-home-capital-gains-2026"),
                         ("one-house-capital-gains-first-home-2026", "temporary-two-home-capital-gains-2026"),
                         ("jeonse-guarantee-hug-hf-sgi-2026", "newborn-jeonse-loan-vs-guarantee-2026"),
                         ("jeonse-loan-bultimmok-vs-bank-2026", "newborn-jeonse-loan-vs-guarantee-2026"),
                         ("gift-tax-family-loan-2026-2027", "temporary-two-home-capital-gains-2026"),
                         ("didimdol-vs-newborn-special-loan-2026", "newborn-jeonse-loan-vs-guarantee-2026")):
        page = DIST / slug / "index.html"
        if page.exists() and f'href="/{expect}/"' not in page.read_text(encoding="utf-8"):
            errors.append(f"{slug}: '{expect}' 링크 없음")

    check_inline_charts()
    check_image_licenses()
    check_updated_dates()
    check_readability()
    check_key_points()
    check_list_markers()
    check_source_links()
    check_internal_links()
    check_calc_facts()
    check_ui_a11y_63()
    check_deadline_counts_64()
    check_deadline_board_65()
    check_deadline_board_81()
    check_search_noindex_81()
    check_compare_hub_88()
    check_cycle89_blocks()
    check_cycle90_blocks()
    check_cycle91_blocks()
    check_cycle92_blocks()
    check_cycle93_blocks()
    check_cycle94_blocks()
    check_cycle95_blocks()
    check_cycle96_blocks()
    check_cycle97_blocks()
    check_cycle98_blocks()
    check_cycle99_blocks()
    check_cycle100_blocks()
    check_cycle101_blocks()
    check_cycle102_blocks()
    check_cycle103_blocks()
    check_cycle104_blocks()
    check_cycle110_blocks()
    check_cycle111_blocks()
    check_cycle112_blocks()
    check_cycle113_blocks()
    check_cycle114_blocks()
    check_cycle115_blocks()
    check_cycle119_blocks()
    check_cycle120_blocks()
    check_cycle121_blocks()
    check_cycle122_blocks()
    check_cycle123_blocks()
    check_cycle124_blocks()
    check_cycle125_blocks()
    check_cycle126_blocks()
    check_cycle127_blocks()
    check_cycle128_blocks()
    check_cycle129_blocks()
    check_cycle130_blocks()
    check_cycle131_blocks()
    check_cycle132_blocks()
    check_cycle133_blocks()
    check_cycle134_blocks()
    check_cycle135_blocks()
    check_cycle136_blocks()
    check_cycle137_blocks()
    check_cycle138_blocks()
    check_cycle139_blocks()
    check_cycle140_blocks()
    check_cycle141_blocks()
    check_cycle142_blocks()
    check_cycle143_blocks()
    check_cycle144_blocks()
    check_cycle145_blocks()
    check_cycle146_blocks()
    check_cycle147_blocks()
    check_cycle148_blocks()
    check_cycle149_blocks()
    check_cycle150_blocks()
    check_cycle151_blocks()
    check_cycle152_blocks()
    check_cycle153_blocks()
    check_cycle154_blocks()
    check_cycle155_blocks()
    check_cycle156_blocks()
    check_cycle157_blocks()
    check_cycle158_blocks()
    check_cycle159_blocks()
    check_cycle160_blocks()
    check_cycle161_blocks()
    check_cycle162_blocks()
    check_cycle163_blocks()
    check_cycle164_blocks()
    check_cycle165_blocks()
    check_cycle167_blocks()
    check_cycle168_blocks()
    check_cycle169_blocks()
    check_cycle170_blocks()
    check_cycle171_blocks()
    check_touch44_66()
    check_repeat_sentences_106()

    print(f"페이지 {stats['pages']}개 (글 {stats['posts']}편) · JSON-LD {stats['jsonld']}블록 · 표 {stats['tables']}개 · 이미지 {stats['images']}개 · 공식 이미지 {stats.get('official_images', 0)}개 · 인라인 차트 {stats.get('inline_charts', 0)}개 검사")
    print(f"  내부 링크: 대상 {stats.get('link_targets', 0)}개(글·계산기) · 본문 인바운드 최소 {stats.get('link_min_prose', 0)}건 — {stats.get('link_weakest', '')}")
    print(f"  계산기 사실: 수치 {stats_out.get('number_facts', 0)}개(글에서 확인 {stats_out.get('number_seen', 0)}) · 제도 상태 {stats_out.get('state_facts', 0)}건 · 조건 {stats_out.get('conditions', 0)}건")
    print(f"  본문 문단: 가장 긴 문단 {stats.get('readability_longest', 0)}자(기준 {READABILITY_PARAGRAPH_LIMIT}자) · 넘은 문단 {stats.get('readability_long', 0)}곳")
    print(f"  3줄 요약: 가장 긴 줄 {stats.get('kp_longest', 0)}자(기준 {KEY_POINT_LIMIT}자·목표 {KEY_POINT_TARGET}자) · 합계 최대 {stats.get('kp_worst_total', 0)}자 · 목표 넘은 줄 {stats.get('kp_over_target', 0)}곳")
    print(f"  목록 기호 중복: {stats.get('list_marker_dup', 0)}곳")
    print(f"  확인한 자료 링크: 공식 링크 있는 글 {stats.get('source_link_posts', 0)}편 · 링크 {stats.get('source_links', 0)}개")
    print(f"  공식 이미지 전송량: {stats.get('official_bytes_kb', 0)}KB · 검색 입력 aria-label·대비·D-day data-deadline·터치 44px 규칙 {stats.get('touch44_rules', 0)}개 검사 포함")
    print(f"  반복 문장: 20자 이상 3편 이상 중복 {stats.get('repeat_sent_ge3', 0)}개 · 판단 표 첫 문장 중복 {stats.get('judge_first_dup', 0)}쌍 · 2편 이상 중복 {stats.get('repeat_sent_ge2', 0)}개(정보) · 판단 표 표식 {stats.get('judge_posts', 0)}편")
    shown = 0
    for w in warnings:
        if shown >= 12:
            print(f"  … 경고 {len(warnings) - shown}건 더")
            break
        print("  경고:", w)
        shown += 1
    for e in errors:
        print("  오류:", e)
    print("결과:", "통과" if not errors else f"오류 {len(errors)}건", f"(경고 {len(warnings)}건)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
