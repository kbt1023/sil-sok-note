# 실속노트 (economy-note)

생활경제·지원금·절세 주제의 애드센스 승인용 정적 사이트입니다. 빌드 도구나 데이터베이스 없이 `posts/*.md`를 HTML로 바꿔 `dist/`에 내보냅니다. 외부 패키지 의존성이 0이라 `npm install` 없이 바로 빌드됩니다.

## 지금 상태

- 글 20편 (각 2,800~4,700자, 비교표·계산 예시·FAQ 3~6개, 본문 데이터 차트 23종 포함)
- 고정 페이지: 소개 `/about/`, 문의 `/contact/`, 개인정보처리방침 `/privacy/`, 이용약관 `/terms/`
- 홈, 전체 글 `/posts/`, 카테고리 4개, 404
- `sitemap.xml`(lastmod 포함), `robots.txt`, `rss.xml`, `ads.txt`(주석 자리)
- JSON-LD: Article + BreadcrumbList + FAQPage, 홈은 WebSite
- OG/Twitter 카드, 글별 OG 이미지 1200×630 (`assets/og/`)
- 다크/라이트 테마, 모바일 대응, 외부 폰트·스크립트 없음 (CSS 1개 + JS 1개, JS는 defer)

## 폴더 구조

```
sites/economy-note/
├── build.js              # 생성기 (Node 18+, 의존성 없음)
├── site.config.js        # 사이트 이름·설명·카테고리·문의 이메일·AdSense ID
├── posts/                # 글 20편 (frontmatter + 마크다운)
├── pages/                # about, contact, privacy, terms
├── assets/               # style.css, app.js, favicon.svg, og/*.png, charts/*.svg
├── tools/
│   ├── make-og.py        # OG 이미지 재생성 (Pillow + Noto Serif CJK)
│   ├── make-charts.py    # 본문 차트(SVG) 재생성
│   └── check.py          # dist 자체 점검 (태그·스키마·메타 길이)
├── dist/                 # 빌드 결과 (커밋해 두면 빌드 없이도 배포 가능)
├── package.json
└── README.md
```

## 빌드

```bash
cd sites/economy-note
node build.js          # dist/ 생성, 내부 링크 검사까지 수행
python3 tools/check.py # 산출물 구조·JSON-LD·메타 길이 점검
```

Node가 없다면 `dist/`가 이미 커밋되어 있으므로 그대로 배포해도 됩니다. 글을 고쳤을 때만 다시 빌드하면 됩니다.

## 이미지와 차트

- **글 대표 이미지**: `posts/*.md`의 `image:` 값. 비워 두면 `assets/og/<slug>.png`를 자동으로 씁니다. 이 이미지가 `og:image`, Twitter 카드, Article 스키마 `image`, 사이트맵 `image:loc`에 들어갑니다.
- **본문 그림**: 글 안에 `![대체텍스트](/assets/charts/파일.svg "캡션")` 한 줄을 넣으면 `<figure>` + `figcaption`으로 렌더링되고 `loading="lazy"`, `decoding="async"`, 원본 크기(width/height)가 자동으로 붙습니다.
- **공식 자료 이미지**: `assets/official/`에 공공기관이 공개한 홍보 포스터·리플릿을 출처와 함께 두고, 본문에서는 `![대체텍스트](/assets/official/파일.jpg "자료: 기관명·게시일")`로 넣습니다. 그림 위에 `공식 자료` 표시가 붙고, 캡션에 출처가 남습니다. AI 생성 이미지는 쓰지 않습니다.
- **차트**: `python3 tools/make-charts.py`로 생성합니다. 공식 보도자료·요금표의 수치를 직접 막대로 그린 자체 제작 SVG이고, 다크 모드 색상이 SVG 안에 들어 있습니다. 외부 이미지를 가져오지 않습니다.
- **모바일**: 600px 이하에서는 차트를 가로로 넘겨 볼 수 있게 두어 글자가 작아지지 않습니다.
- **OG 이미지**: `python3 tools/make-og.py` (Pillow + Noto Serif CJK). 문구를 바꾸려면 스크립트의 `CARDS`를 고칩니다.

## 새 글 쓰기

`posts/`에 `.md` 파일을 추가합니다. 파일명이 URL이 됩니다(`my-post.md` → `/my-post/`).

```markdown
---
title: "핵심 키워드를 앞에 둔 제목"
description: "검색 결과에 보일 설명. 120~155자"
date: 2026-12-13
updated: 2026-12-13
image: /assets/og/파일.png
category: tax        # tax | benefit | card | spend
tags: [연말정산, 소득공제]
key_points:
  - "본문 맨 위 요약 박스에 들어갈 한 줄"
faq:
  - q: "자주 묻는 질문 1"
    a: "답변"
---

## 소제목

본문. **굵게**, [내부 링크](/slug/), [외부 링크](https://example.com) 지원.
표는 파이프(|) 문법으로 씁니다.
```

`build.js`가 다음을 자동으로 만듭니다: 목차(2단계 소제목 3개 이상), 읽는 시간, 3줄 요약, FAQ 섹션과 FAQPage 스키마, 관련 글 3편, 사이트맵·RSS 갱신.

## 배포 (Cloudflare Pages, 서버비 0원)

### 방법 A — GitHub 연동 (자동 배포, 권장)

1. GitHub에 새 저장소를 만들고 이 폴더를 올립니다(현재 `kbt1023/sil-sok-note`, main 브랜치).
   ```bash
   cd sites/economy-note
   git branch -M main
   git remote add origin https://github.com/kbt1023/sil-sok-note.git
   git push -u origin main
   ```
2. Cloudflare 대시보드 → Workers & Pages → Create → Pages → Connect to Git → 저장소 선택
3. 빌드 설정
   - Framework preset: **None**
   - Build command: `node build.js`
   - Build output directory: `dist`
   - 환경 변수: `NODE_VERSION` = `20`
4. Deploy. `https://<프로젝트>.pages.dev` 주소가 나옵니다.

### 방법 B — dist 직접 업로드 (Git 없이)

Cloudflare Pages → Create → Upload assets → `dist` 폴더를 통째로 올립니다. 빌드 명령이 필요 없습니다.

### 도메인 연결

1. `.com` 또는 `.kr` 도메인을 구입합니다(연 1.5~2만원대).
2. Cloudflare Pages 프로젝트 → Custom domains → 도메인 추가 → 안내에 따라 네임서버 또는 CNAME 설정.
3. `site.config.js`의 `url`을 실제 도메인으로 바꾸고 `node build.js`를 다시 실행한 뒤 push합니다.
   (canonical, OG, 사이트맵, RSS가 모두 이 값으로 생성됩니다.)

## 애드센스 신청 전에 바꿀 값 2개

`site.config.js`:

| 값 | 지금 | 바꿀 내용 |
| --- | --- | --- |
| `contactEmail` | `kbt1023@gmail.com` (2026-12-13 확정) | 바꿀 필요 없음 |
| `adsenseClient` | 빈 값 | 승인 후 `ca-pub-0000000000000000` |

`adsenseClient`를 채우면 모든 페이지 head에 AdSense 스크립트와 `google-adsense-account` 메타태그가 들어갑니다. 승인 후에는 `ads.txt`의 주석을 풀고 발급받은 게시자 ID를 넣으세요.

## 애드센스 승인 순서 (참고)

1. 사이트를 도메인에 올리고 **글 15~20편**까지 늘립니다. 지금은 20편이라 승인 신청 기준을 넘겼고, 추가 발행으로 밀도를 높입니다.
2. 필수 페이지(소개·문의·개인정보처리방침·이용약관)와 `ads.txt`가 열리는지 확인합니다.
3. AdSense → 사이트 → 새 사이트 추가 → 도메인 입력 → 소유권 확인(코드 또는 ads.txt).
4. 승인 신청 후 보통 며칠~2주. 거절되면 사유(가치 없는 콘텐츠, 정책 위반, 사이트 접근 불가)를 확인해 보완합니다.
5. 승인 후 광고 단위를 만들고, `build.js`의 `<!-- AdSense 광고 단위 삽입 위치 -->` 자리에 코드를 넣습니다.

## 글 품질 기준 (이 사이트가 지키는 것)

- 확인한 날짜와 공식 출처를 글 끝에 남깁니다.
- 숫자는 두 곳 이상에서 대조하고, 시행 전 제도는 그렇다고 표시합니다.
- 계산 예시는 금액과 비율을 그대로 보여 줍니다.
- "마무리하며", "도움이 되셨길 바랍니다" 같은 상투어를 쓰지 않습니다.
- 지역·개인 상황에 따라 달라지는 내용은 단정하지 않고 확인 창구를 안내합니다.
