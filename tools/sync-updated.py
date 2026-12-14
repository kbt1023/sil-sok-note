#!/usr/bin/env python3
"""글·고정 페이지의 frontmatter `updated`를 실제 마지막 수정일(커밋 날짜, KST)에 맞춘다.

사이트맵 lastmod와 Article.dateModified가 이 값에서 나온다. 본문을 고쳤는데
`updated`를 그대로 두면 구글에 "이 페이지는 안 바뀌었다"고 알리는 셈이라
재크롤 우선순위가 올라가지 않는다.

사용:
    python3 tools/sync-updated.py          # 실제로 고친다
    python3 tools/sync-updated.py --dry    # 무엇이 바뀔지만 본다

git 기록이 없는 환경(얕은 클론 등)에서는 아무것도 하지 않고 0으로 끝난다.
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TARGETS = [ROOT / "posts", ROOT / "pages"]
DRY = "--dry" in sys.argv[1:]


def git_last_date(rel_path):
    env = dict(os.environ, TZ="Asia/Seoul")
    try:
        out = subprocess.run(
            ["git", "log", "-1", "--format=%cd", "--date=format-local:%Y-%m-%d", "--", rel_path],
            cwd=ROOT, capture_output=True, text=True, timeout=20, env=env,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    value = out.stdout.strip()
    return value if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value) else None


def main():
    changes = []
    skipped = 0
    for folder in TARGETS:
        for path in sorted(folder.glob("*.md")):
            rel = path.relative_to(ROOT).as_posix()
            head = path.read_text(encoding="utf-8")[:1200]
            m = re.search(r"^(date|updated):\s*(\d{4}-\d{2}-\d{2})\s*$", head, re.M)
            updated_m = re.search(r"^updated:\s*(\S+)\s*$", head, re.M)
            date_m = re.search(r"^date:\s*(\d{4}-\d{2}-\d{2})\s*$", head, re.M)
            if not date_m:
                continue
            commit_date = git_last_date(rel)
            if commit_date is None:
                skipped += 1
                continue
            current = updated_m.group(1) if updated_m else date_m.group(1)
            target = max(commit_date, date_m.group(1), current)
            if target == current:
                continue
            text = path.read_text(encoding="utf-8")
            if updated_m:
                new_text = text.replace(f"updated: {current}", f"updated: {target}", 1)
            else:
                new_text = text.replace(
                    f"date: {date_m.group(1)}", f"date: {date_m.group(1)}\nupdated: {target}", 1
                )
            changes.append((rel, current, target))
            if not DRY:
                path.write_text(new_text, encoding="utf-8")

    for rel, before, after in changes:
        print(f"{rel}: updated {before} → {after}")
    print(f"{'바꿀' if DRY else '바꾼'} 파일 {len(changes)}개" + (f" · git 기록 없어 건너뜀 {skipped}개" if skipped else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
