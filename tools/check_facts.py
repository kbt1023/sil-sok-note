#!/usr/bin/env python3
"""계산기 17종 핵심 수치·제도 진행 상태 ↔ 글 58편 정합성 상설 검사 (29차 신설).

28차에 수동 대조로 잡은 불일치 3건(월세 세액공제 청년 17% 소득요건 누락,
장특공 2028·2029 '정부안' 잔존, 연말정산 간소화 개통일 근거 누락)이
다시 생기지 않도록, 대조 기준을 `tools/calc-facts.json`에 적어 두고
배포 전마다 자동으로 확인한다.

검사 세 갈래
- numbers    : 계산기 정의(lib/tools-page.js)·공식 조문에 적힌 핵심 수치.
               글에서 같은 사실을 말하는 문장에 '허용값'이 아닌 값이 오면 오류.
               `stale`(지난 기준·폐지된 값)는 그 자체로 오류.
- states     : 제도 진행 상태(정부안 → 국회 의결 → 공포 → 시행).
               국회를 통과한 사안을 '정부안'으로 적으면 오류. 과거 사실을
               말하는 문장(부결·철회·계류 등)은 `historical`로 건넌다.
- conditions : 조건 누락. '청년 17%'처럼 소득요건이 함께 있어야 맞는 서술에서
               요건 문구가 같은 문장에 없으면 오류(28차 ①의 재발 방지).
               `unless`가 있는 조건은 그 표현이 문장에 있으면 건넌다 — 링크
               제목처럼 공제율 '서술'이 아닌 문장에 걸리지 않게 한다(30차).

쓰는 법
    python3 tools/check_facts.py              # 검사(오류 0·경고 0이면 통과)
    python3 tools/check_facts.py --discover   # 사실별로 글에 나온 수치 분포를 보여 준다
    python3 tools/check_facts.py --list       # 등록된 사실 목록

check.py가 `check_calc_facts()`로 함께 돌린다.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REGISTRY = Path(__file__).resolve().parent / "calc-facts.json"

PERCENT = re.compile(r"(\d+(?:\.\d+)?)\s*%")
# 한국어 금액: 2억 1,739만원 / 68,480원 / 1,400만원 / 3,000만원
# '만원'은 숫자 뒤에 단위만 붙으므로 마지막 숫자 묶음을 선택으로 둔다.
MONEY = re.compile(
    r"(?:(\d[\d,]*(?:\.\d+)?)\s*억\s*)?"
    r"(?:(\d[\d,]*(?:\.\d+)?)\s*만\s*)?"
    r"(?:(\d[\d,]*(?:\.\d+)?)\s*)?원"
)
SENT_END = re.compile(r"(?<=[.!?])\s+")
# 링크 주소는 '수치'가 아니다. URL 인코딩 한글(%EC%A0%9C100%EC%A1%B0)은 '100%'처럼
# 숫자+%로 읽혀 없는 값을 만든다(39차 — %20 오탐의 근본 원인). 검사 전에 주소를 지운다.
URL_IN_TEXT = re.compile(r"https?://\S+|\(\s*https?://[^)]*\)")
YEAR = re.compile(r"(20\d\d)\s*년")
# 개정·인상처럼 '바뀐다'를 말하는 문장은 통과·시행 연도가 함께 적히므로 연도 대조에서 건넌다.
CHANGE_WORDS = re.compile(r"개정|올리|인상|오르|오릅|통과|시행|부터|예정|신설|상향|내년|다음 해")
# 금액 앞에 붙는 '기준'(소득·집값 등)은 사실의 값이 아니라 문맥이므로 건넌다.
BASIS_BEFORE = re.compile(
    r"(총급여|연봉|연소득|소득|월급|보수월액|공시가격|집값|매매가|시세|보증금|"
    r"기부액|월세액|대출|잔액|평가액)\s*$"
)


def _num(s):
    return float(s.replace(",", ""))


def sentences(text, prose_only=False):
    """글을 문장 단위로 나눈다.

    수치 검사는 표·이미지 줄도 '수치가 실린 자리'라 포함하고, 조건 검사는
    소제목·표·이미지 줄을 건넌다(표는 열이 곧 기준연도라 문장 요건이 다르다).
    """
    out = []
    for line in text.split("\n"):
        s = line.strip()
        if not s:
            continue
        if prose_only and s.startswith(("#", "|", "!", ">")):
            continue
        for part in SENT_END.split(s):
            part = part.strip()
            if part:
                out.append(part)
    return out


def percents(sentence, skip_points=False):
    """% 값을 (숫자, 원문)으로. skip_points면 '0.5%포인트' 같은 금리차를 건넌다."""
    out = []
    for m in PERCENT.finditer(sentence):
        if skip_points:
            tail = sentence[m.end():m.end() + 4].lstrip()
            if tail.startswith("포인트") or tail.startswith("p"):
                continue
        out.append((_num(m.group(1)), m.group(0).strip()))
    return out


def moneys(sentence, basis_filter=BASIS_BEFORE):
    """문장 안 금액을 원 단위로 환산해 (값, 원문)으로 돌려준다. 기준 문맥 금액은 뺀다."""
    out = []
    for m in MONEY.finditer(sentence):
        eok, man, won = m.group(1), m.group(2), m.group(3)
        if eok is None and man is None and won is None:
            continue
        value = 0.0
        if eok:
            value += _num(eok) * 100_000_000
        if man:
            value += _num(man) * 10_000
        if won:
            value += _num(won)
        prefix = sentence[max(0, m.start() - 12):m.start()]
        if basis_filter and basis_filter.search(prefix):
            continue
        out.append((value, m.group(0).strip()))
    return out


def years_in(sentence):
    return {y for y in YEAR.findall(sentence)}


def allowed_values(fact, years):
    allowed = set(fact.get("allowed", {}).get("all", []))
    by_year = fact.get("allowed", {})
    if years:
        for y in years:
            allowed |= set(by_year.get(y, []))
    else:
        for key, vals in by_year.items():
            if key != "all":
                allowed |= set(vals)
    for extra in fact.get("extras", []):
        allowed.add(extra["value"])
    return allowed


def all_values(fact):
    """연도와 무관하게 이 사실에 나올 수 있는 값 전부(연도별 허용값 + examples)."""
    vals = set(fact.get("allowed", {}).get("all", []))
    for key, v in fact.get("allowed", {}).items():
        if key != "all":
            vals |= set(v)
    for extra in fact.get("extras", []):
        vals.add(extra["value"])
    return vals


def extract(fact, sentence):
    sentence = URL_IN_TEXT.sub(" ", sentence)
    if fact["unit"] == "percent":
        return percents(sentence, fact.get("ignorePercentPoints", False))
    basis_filter = BASIS_BEFORE if fact.get("ignoreBefore", True) else None
    return moneys(sentence, basis_filter)


def scan_posts(text_filter=None):
    posts = []
    for path in sorted((ROOT / "posts").glob("*.md")):
        if text_filter and path.stem not in text_filter:
            continue
        posts.append((path.stem, path.read_text(encoding="utf-8")))
    return posts


def load_registry():
    return json.loads(REGISTRY.read_text(encoding="utf-8"))


def run_registry(root=None, registry=None, posts=None, synthetic=False):
    """검사 실행. (errors, warnings, stats)를 돌려준다. check.py가 부른다."""
    reg = registry or load_registry()
    errors, warnings = [], []
    stats = {"number_facts": 0, "state_facts": 0, "conditions": 0, "sentences_checked": 0}
    if posts is None:
        posts = scan_posts()

    # 1) 수치 정합성
    for fact in reg.get("numbers", []):
        stats["number_facts"] += 1
        scope = fact.get("posts")
        stale = {v for v in fact.get("stale", [])}
        stale_why = fact.get("staleWhy", "")
        topic = re.compile(fact["match"])
        # 사실 단위 unless: 같은 낱말('지역가입자'·'보험료율')을 쓰지만 다른 제도를
        # 말하는 문장은 이 사실의 대조 대상이 아니다(37차 유형 — 39차 추가).
        # 예) 건강보험료율 사실은 '국민연금'이 함께 나오는 문장을 건넌다.
        unless = re.compile(fact["unless"]) if fact.get("unless") else None
        seen_any = False
        for slug, text in posts:
            if scope and slug not in scope:
                continue
            for s in sentences(text):
                if not topic.search(s):
                    continue
                if unless and unless.search(s):
                    continue
                values = extract(fact, s)
                if not values:
                    continue
                years = years_in(s)
                allow = allowed_values(fact, years)
                any_year = all_values(fact)
                for value, raw in values:
                    if value in stale:
                        errors.append(
                            f"{slug}: {fact['name']}에 지난 값 '{raw}' — {stale_why} ({s[:90]})"
                        )
                    elif value in allow:
                        seen_any = True
                    elif value in any_year and not CHANGE_WORDS.search(s):
                        errors.append(
                            f"{slug}: {fact['name']} 값 '{raw}' — 이 문장이 말하는 연도"
                            f"({', '.join(sorted(years)) or '없음'})의 값이 아님 ({s[:90]})"
                        )
                    elif fact.get("nearMiss") and any(
                        abs(value - a) <= fact["nearMiss"] for a in any_year
                    ):
                        warnings.append(
                            f"{slug}: {fact['name']} 값 '{raw}'가 기준값과 비슷하지만 다름 — 대조 필요 ({s[:90]})"
                        )
        stats["number_seen"] = stats.get("number_seen", 0) + (1 if seen_any else 0)
        if not seen_any and not synthetic:
            warnings.append(f"{fact['id']}: '{fact['name']}' 수치를 어떤 글에서도 확인하지 못함 — 대조 범위 확인")

    # 2) 제도 진행 상태
    for st in reg.get("states", []):
        stats["state_facts"] += 1
        topic = re.compile(st["topic"])
        stale = [re.compile(p) for p in st.get("stale", [])]
        current = [re.compile(p) for p in st.get("current", [])]
        historical = [re.compile(p) for p in st.get("historical", [])]
        scope = st.get("posts")
        mentioned = 0
        for slug, text in posts:
            if scope and slug not in scope:
                continue
            body_has_current = any(c.search(text) for c in current)
            topic_in_post = False
            for s in sentences(text):
                if not topic.search(s):
                    continue
                topic_in_post = True
                mentioned += 1
                if any(h.search(s) for h in historical):
                    continue
                for p in stale:
                    if p.search(s):
                        errors.append(
                            f"{slug}: {st['name']} 상태가 '{p.pattern}'로 적힘 — "
                            f"{st.get('currentText', '현재 상태')} ({s[:90]})"
                        )
                        break
            if (
                st.get("requireCurrent")
                and body_has_current is False
                and topic_in_post
                and (not synthetic or st.get("selftest"))
            ):
                has_new = any(re.compile(p).search(text) for p in st.get("newRule", []))
                if has_new:
                    warnings.append(
                        f"{slug}: {st['name']} — 새 기준을 쓰는데 현재 상태 문구"
                        f"({st.get('currentText', '')})가 없음"
                    )
        stats["state_mentioned"] = stats.get("state_mentioned", 0) + mentioned

    # 3) 조건 누락 — 조건이 함께 있어야 맞는 서술에서 조건 문구가 빠졌는지
    for co in reg.get("conditions", []):
        stats["conditions"] += 1
        cond = re.compile(co["if"])
        need = re.compile(co["then"])
        # unless: 링크 제목처럼 공제율 '서술'이 아닌 문장은 건넌다(30차 추가).
        unless = re.compile(co["unless"]) if co.get("unless") else None
        scope = co.get("posts")
        for slug, text in posts:
            if scope and slug not in scope:
                continue
            if co.get("scope") == "document":
                if cond.search(text) and not (unless and unless.search(text)):
                    stats["sentences_checked"] += 1
                    if not need.search(text):
                        (warnings if co.get("level") == "warn" else errors).append(
                            f"{slug}: {co['name']} — 문서 어디에도 "
                            f"조건 문구({co.get('thenText', co['then'])})가 없음"
                        )
                continue
            for s in sentences(text, prose_only=True):
                if not cond.search(s):
                    continue
                if unless and unless.search(s):
                    continue
                stats["sentences_checked"] += 1
                if not need.search(s):
                    msg = (
                        f"{slug}: {co['name']} — 조건 문구({co.get('thenText', co['then'])})가 "
                        f"같은 문장에 없음 ({s[:100]})"
                    )
                    (warnings if co.get("level") == "warn" else errors).append(msg)

    # 4) 금지 표현 — 같은 실수가 반복된 문장을 그대로 막는다(28차 ①의 재발 방지)
    for fb in reg.get("forbid", []):
        pattern = re.compile(fb["pattern"])
        unless = re.compile(fb["unless"]) if fb.get("unless") else None
        for slug, text in posts:
            if fb.get("posts") and slug not in fb["posts"]:
                continue
            for s in sentences(text):
                if not pattern.search(s):
                    continue
                if unless and unless.search(s):
                    continue
                errors.append(f"{slug}: {fb['name']} — '{fb['why']}' ({s[:100]})")
    return errors, warnings, stats


SELFTEST_CASES = (
    # (설명, 글 본문, 기대 오류 문구, 기대 수준)
    ("28차 ① 청년 소득요건 누락",
     "월세 세액공제는 2027년부터 청년이면 총급여와 관계없이 17%를 적용받습니다.",
     "소득요건을 지운 서술", "error"),
    ("28차 ①의 정상 문장",
     "월세 세액공제는 2027년부터 공제 대상 소득요건(총급여 8,000만원 이하)을 채운 청년이 17%를 적용받습니다.",
     None, None),
    ("28차 ② 장특공 '정부안' 잔존",
     "장기보유특별공제 2028년 개편은 정부안이 나와 있습니다.",
     "장기보유특별공제 2028·2029 개정 진행 상태", "error"),
    ("28차 ②의 정상 문장",
     "장기보유특별공제 2028년 개편은 2026년 12월 2일 국회를 통과해 12월 22일 공포됐습니다(법률 제22151호).",
     None, None),
    ("수치 stale(자동차세 4.6%)",
     "자동차세 1월 연납은 4.6%를 깎아 줍니다.",
     "지난 값", "error"),
    ("연도 혼동(2026년 문장에 2027년 한도)",
     "2026년 월세 세액공제 한도는 1,400만원입니다.",
     "이 문장이 말하는 연도", "error"),
    ("구직급여 하한 연도 누락",
     "구직급여 하한은 68,480원입니다.",
     "2027년 이직분 기준을 밝힌다", "error"),
    ("연금 공제율을 소득세율로만 적고 지방소득세 누락(30차)",
     "연금저축에 900만원을 넣으면 15%를 세액공제 받습니다.",
     "지방소득세 포함 값", "error"),
    ("연금 공제율에 지방소득세 포함 값을 함께 적은 정상 문장",
     "연금저축에 900만원을 넣으면 15%(지방소득세 포함 16.5%)를 세액공제 받습니다.",
     None, None),
    ("사실 단위 unless — 다른 제도를 함께 적은 문장은 건넌다(39차)",
     "건강보험료율과 국민연금 보험료율은 2027년 9%입니다.",
     None, None),
    ("링크 주소의 인코딩 숫자는 %로 읽지 않는다(39차)",
     "- [국민연금법 제100조의4](https://www.law.go.kr/%EB%B2%95%EB%A0%B9/%EA%B5%AD%EB%AF%BC%EC%97%B0%EA%B8%88%EB%B2%95/%EC%A0%9C100%EC%A1%B0%EC%9D%984) — 연금보험료 지원, 국민연금 보험료율 10%",
     None, None),
    ("80차 12월 2일 통과 개정안 공포 상태 누락",
     "국회 통과 개정안은 2027년 1월 1일부터 생산적금융 ISA를 신설합니다. 2026년 12월 2일 국회 본회의를 통과했습니다.",
     "공포 상태를 본문에 밝힌다", "warn"),
    ("80차 12월 2일 통과 개정안 정상 문장(12월 22일 공포)",
     "2026년 12월 2일 국회 본회의를 통과해 12월 22일 공포된 개정안은 2027년 1월 1일부터 생산적금융 ISA를 신설합니다.",
     None, None),
    ("80차 12월 2일 통과 개정안에 '공포 전' 잔존",
     "2026년 12월 2일 국회 본회의를 통과한 개정안(공포 전)은 2027년 1월 1일부터 생산적금융 ISA를 신설합니다.",
     "상태가 '공포 전'로 적힘", "error"),
)


def selftest():
    """검사가 실제로 막는지 역으로 확인한다(역시험). 통과하면 0."""
    reg = load_registry()
    failures = []
    for name, body, expect, level in SELFTEST_CASES:
        errors, warnings, _ = run_registry(
            registry=reg, posts=[("selftest-sample", body)], synthetic=True
        )
        found = errors + warnings
        hit = [m for m in found if expect and expect in m]
        if expect and not hit:
            failures.append(f"{name}: 잡지 못함 — {found}")
        if not expect and found:
            failures.append(f"{name}: 정상 문장인데 걸림 — {found}")
        else:
            print(f"  OK  {name}")
    if failures:
        for f in failures:
            print("  실패:", f)
        return 1
    print(f"역시험 {len(SELFTEST_CASES)}건 통과")
    return 0


def discover():
    """사실별로 글에 나온 수치 분포를 보여 준다(기준값을 고칠 때 쓴다)."""
    reg = load_registry()
    posts = scan_posts()
    for fact in reg.get("numbers", []):
        topic = re.compile(fact["match"])
        counts = {}
        examples = {}
        for slug, text in posts:
            for s in sentences(text):
                if not topic.search(s):
                    continue
                for value, raw in extract(fact, s):
                    counts[value] = counts.get(value, 0) + 1
                    examples.setdefault(value, f"{slug}: {s[:110]}")
        allow = allowed_values(fact, set())
        print(f"\n## {fact['id']} {fact['name']} [{fact['unit']}] — 허용 {sorted(allow)}")
        for value in sorted(counts, reverse=True):
            mark = "OK " if value in allow else ("STALE" if value in set(fact.get("stale", [])) else "??? ")
            print(f"   {mark} {value:>12} ×{counts[value]:<3} {examples[value]}")


def list_facts():
    reg = load_registry()
    print(f"검사 기준 {reg.get('version')} · 확인일 {reg.get('checked')}")
    for fact in reg.get("numbers", []):
        print(f"  N {fact['id']:<16} {fact['calc']:<16} {fact['name']}")
    for st in reg.get("states", []):
        print(f"  S {st['id']:<16} {st.get('calc', ''):<16} {st['name']}")
    for co in reg.get("conditions", []):
        print(f"  C {co['id']:<16} {co.get('calc', ''):<16} {co['name']}")


def main(argv):
    if "--selftest" in argv:
        return selftest()
    if "--discover" in argv:
        discover()
        return 0
    if "--list" in argv:
        list_facts()
        return 0
    errors, warnings, stats = run_registry()
    print(
        "계산기 사실 검사: 수치 {}개(글에서 확인 {}) · 제도 상태 {}건 · 조건 {}건".format(
            stats["number_facts"], stats.get("number_seen", 0),
            stats["state_facts"], stats["conditions"],
        )
    )
    for w in warnings:
        print("  경고:", w)
    for e in errors:
        print("  오류:", e)
    print("결과:", "통과" if not errors else f"오류 {len(errors)}건", f"(경고 {len(warnings)}건)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
