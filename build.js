#!/usr/bin/env node
/**
 * 실속노트 정적 사이트 생성기
 * posts/*.md, pages/*.md → dist/
 * 외부 패키지 없이 Node 18+ 에서 동작합니다. (Cloudflare Pages: build command `node build.js`, output `dist`)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./site.config.js');
const toolsPage = require('./lib/tools-page.js');
const { compareHubSection, COMPARE_HUB } = require('./lib/compare-hub.js');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || config.url || '').replace(/\/+$/, '');

/* ------------------------------------------------------------------ utils */

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
// 화면에 보이는 글자(카드 설명·글 리드·질문)에만 숫자 묶기를 적용한다.
// 속성·메타·JSON-LD에는 쓰지 않는다(값 자체가 검색 결과에 그대로 나가므로).
const escText = (s) => bindNumberUnits(esc(s));

const pad = (n) => String(n).padStart(2, '0');

// /assets/*는 1년 immutable 캐시라, 내용이 바뀔 때만 URL이 바뀌도록 해시를 붙인다.
const assetVersion = (rel) => {
  try {
    return crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex').slice(0, 10);
  } catch (err) {
    return '1';
  }
};
const CSS_V = assetVersion('assets/style.css');
// 2026-12-20 68차: 모바일 FCP·LCP 개선 — Pretendard 동적 서브셋(jsDelivr, 페이지마다 19~40개·약 480KB~1MB)을
// 사이트 글자만 남긴 직접 호스팅 가변폰트 한 파일(약 180KB, tools/font-subset.py 생성)로 바꾸고,
// <head>에서 preload로 가장 먼저 받는다. @font-face는 assets/style.css 맨 위에 있다.
const FONT_V = assetVersion('assets/fonts/silsok-sans.woff2');
const FONT_GLYPHS = (() => {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/fonts/silsok-sans-glyphs.json'), 'utf8'));
    return new Set(j.codepoints || []);
  } catch (err) {
    return null;
  }
})();
const JS_V = assetVersion('assets/app.js');
const TOOLS_V = assetVersion('assets/tools.js');
// 빌드 시점(한국 시간) 기준 날짜. 홈의 마감 안내와 글 노출을 여기에 맞춘다.
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());

// YAML 값·목록 항목의 앞뒤 따옴표를 '한 쌍'만 제거한다.
// 예) key_points 의 `- "요약 문장"` → `요약 문장` (따옴표가 남지 않도록)
const unquote = (s) => {
  const t = String(s).trim();
  if (t.length >= 2 && (t[0] === '"' || t[0] === "'") && t[t.length - 1] === t[0]) {
    return t.slice(1, -1).replace(/\\"/g, '"').trim();
  }
  return t;
};

function imageDims(src) {
  const file = path.join(ROOT, src.replace(/^\//, ''));
  try {
    const buf = fs.readFileSync(file);
    if (src.endsWith('.svg')) {
      const head = buf.slice(0, 500).toString('utf8');
      const w = head.match(/width="(\d+)"/);
      const h = head.match(/height="(\d+)"/);
      if (w && h) return { w: Number(w[1]), h: Number(h[1]) };
      const vb = head.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
      if (vb) return { w: Math.round(Number(vb[1])), h: Math.round(Number(vb[2])) };
    }
    if (src.endsWith('.png')) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (src.endsWith('.webp')) {
      // 63차: 공식 이미지를 WebP로 재인코딩했다(전송량 3.0→0.7MB). RIFF 컨테이너의 첫 청크를 읽는다.
      const fourcc = buf.slice(12, 16).toString('ascii');
      if (fourcc === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
      if (fourcc === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
      if (fourcc === 'VP8L') {
        const bits = buf.readUInt32LE(21);
        return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
      }
    }
    if (src.endsWith('.jpg') || src.endsWith('.jpeg')) {
      // SOF0~SOF15 마커에서 높이·너비를 읽는다 (프로그레시브 JPEG 포함)
      let i = 2;
      while (i < buf.length - 9) {
        if (buf[i] !== 0xff) {
          i++;
          continue;
        }
        const marker = buf[i + 1];
        const len = buf.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
        }
        i += 2 + len;
      }
    }
  } catch (err) {
    /* 파일이 없으면 크기 생략 */
  }
  return null;
}

// 49차: 차트 SVG를 인라인으로 넣는다. <img>로 실으면 SVG가 페이지 웹폰트(Pretendard)를
// 쓸 수 없어 차트 글자만 시스템 글꼴(Malgun Gothic 등)로 어긋났다. 인라인하면 글꼴을
// 페이지에서 상속하고 색은 style.css의 차트 변수(라이트·다크 테마)를 따른다.
// 모바일용 판(380px, 큰 글자)은 CSS 미디어쿼리로 골라 보여 준다.
const chartSvgCache = new Map();
function inlineChartSvg(src, variant) {
  const key = `${src}|${variant}`;
  if (chartSvgCache.has(key)) return chartSvgCache.get(key);
  let svg = '';
  try {
    svg = fs.readFileSync(path.join(ROOT, src.slice(1)), 'utf8');
  } catch (err) {
    chartSvgCache.set(key, '');
    return '';
  }
  svg = svg
    .replace(/<\?xml[^>]*\?>\s*/, '')
    .replace(/<style>[\s\S]*?<\/style>\s*/, '')
    .trim()
    .replace(/^<svg\b/, `<svg class="chart-svg ${variant === 'm' ? 'chart-m' : 'chart-d'}"`);
  chartSvgCache.set(key, svg);
  return svg;
}

function figureHtml(alt, src, caption, priority = false) {
  const dims = imageDims(src);
  const size = dims ? ` width="${dims.w}" height="${dims.h}"` : '';
  const official = src.indexOf('/assets/official/') === 0;
  // /assets/*는 1년 immutable 캐시라, 그림 내용이 바뀌면 URL이 바뀌도록 해시를 붙인다.
  const ver = src.indexOf('/assets/') === 0 ? `?v=${assetVersion(src.slice(1))}` : '';
  // 글의 첫 그림은 본문에서 가장 큰 요소라 지연 로딩 대신 먼저 받아 온다(LCP 단축).
  const load = priority
    ? 'loading="eager" fetchpriority="high" decoding="async"'
    : 'loading="lazy" decoding="async"';
  // 본문 차트는 900px 가로 그림이라 390px 화면에서는 글자가 작아진다.
  // 같은 차트를 모바일용(380px, 큰 글자)으로 한 벌 더 그려 두고, 좁은 화면에서만 그쪽을 쓴다.
  // 본문 차트: 인라인 SVG(위 그림) — 아래 <picture> 경로는 차트 파일을 찾지 못했을 때만 쓴다.
  if (src.indexOf('/assets/charts/') === 0) {
    const dSvg = inlineChartSvg(src, 'd');
    if (dSvg) {
      const mSrc = src.replace('/assets/charts/', '/assets/charts/m/');
      const mSvg = fs.existsSync(path.join(ROOT, mSrc.slice(1))) ? inlineChartSvg(mSrc, 'm') : '';
      const mobileClass = mSvg ? ' has-mobile' : '';
      return `<figure class="chart chart-inline${mobileClass}">
  <div class="chart-outer">
    <div class="chart-scroll">${dSvg}${mSvg}</div>
    <p class="scroll-hint" aria-hidden="true">좌우로 넘겨서 크게 보기</p>
  </div>
  ${caption ? `<figcaption>${inline(caption)}</figcaption>` : ''}
</figure>`;
    }
  }
  let source = '';
  let mobileClass = '';
  if (src.indexOf('/assets/charts/') === 0) {
    const mSrc = src.replace('/assets/charts/', '/assets/charts/m/');
    if (fs.existsSync(path.join(ROOT, mSrc.slice(1)))) {
      const mDims = imageDims(mSrc);
      const mSize = mDims ? ` width="${mDims.w}" height="${mDims.h}"` : '';
      source = `<source media="(max-width: 640px)" srcset="${mSrc}?v=${assetVersion(mSrc.slice(1))}"${mSize}>`;
      mobileClass = ' has-mobile';
    }
  }
  return `<figure class="chart${official ? ' official' : ''}${mobileClass}">
  <div class="chart-outer">
    <div class="chart-scroll"><picture>${source}<img src="${src}${ver}" alt="${esc(alt)}"${size} ${load}></picture></div>
    <p class="scroll-hint" aria-hidden="true">좌우로 넘겨서 크게 보기</p>
  </div>
  ${caption ? `<figcaption>${official ? '<span class="fig-tag">공식 자료</span>' : ''}${inline(caption)}</figcaption>` : ''}
</figure>`;
}
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function formatKoDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${y}년 ${Number(m)}월 ${Number(d)}일`;
}

function monthDay(iso) {
  if (!iso) return '';
  return `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;
}

function daysUntil(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const [ty, tm, td] = TODAY.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86400000);
}

function rfc822(iso) {
  const d = new Date(`${iso}T09:00:00+09:00`);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${days[d.getUTCDay()]}, ${pad(d.getUTCDate())} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()} 00:00:00 +0900`;
}

// 스키마 datePublished·dateModified는 시간대가 붙은 ISO 8601이어야 한다.
// 날짜만 적으면 구글 리치 결과 테스트가 'datetime 값이 잘못됨·시간대 누락(선택사항)'을 띄운다(72차).
function isoDateTime(iso) {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T09:00:00+09:00` : iso;
}

function writeFile(rel, content) {
  const target = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function copyDir(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(src, dst);
    else fs.copyFileSync(src, dst);
  }
}

/* ------------------------------------------------------------- frontmatter */

function parseFrontmatter(raw, file) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) throw new Error(`frontmatter가 없습니다: ${file}`);
  const data = {};
  let current = null;
  for (const line of m[1].split(/\r?\n/)) {
    const faqQ = line.match(/^\s*-\s*q:\s*(.*)$/);
    if (faqQ && current === 'faq') {
      data.faq.push({ q: unquote(faqQ[1]), a: '' });
      continue;
    }
    const faqA = line.match(/^\s+a:\s*(.*)$/);
    if (faqA && current === 'faq' && data.faq.length) {
      data.faq[data.faq.length - 1].a = unquote(faqA[1]);
      continue;
    }
    const kv = line.match(/^([A-Za-z_][\w]*):\s*(.*)$/);
    if (kv) {
      const key = kv[1];
      let val = kv[2].trim();
      if (val === '') {
        data[key] = [];
        current = key;
        continue;
      }
      if (val.startsWith('[') && val.endsWith(']')) {
        data[key] = val
          .slice(1, -1)
          .split(',')
          .map((s) => s.trim().replace(/^["']|["']$/g, ''))
          .filter(Boolean);
        current = null;
        continue;
      }
      data[key] = val.replace(/^["']|["']$/g, '');
      current = null;
      continue;
    }
    const li = line.match(/^\s*-\s+(.*)$/);
    if (li && current) {
      if (!Array.isArray(data[current])) data[current] = [];
      data[current].push(unquote(li[1]));
    }
  }
  return { data, body: raw.slice(m[0].length) };
}

/* ---------------------------------------------------------------- search */

// 검색 동의어 사전: 한 낱말을 넣어도 같은 제도를 부르는 다른 말로 찾을 수 있게 한다.
// (예: '종소세'로 찾아도 '종합소득세' 글이 나오고, 그 반대도 된다)
const SYNONYM_GROUPS = [
  ['종소세', '종합소득세'],
  ['장려금', '근로장려금', '자녀장려금'],
  ['건보', '건강보험', '건강보험료'],
  ['퇴직금', '퇴직연금', 'IRP'],
  ['연납', '자동차세'],
  ['원천징수', '프리랜서', '3.3%'],
  ['청약', '주택청약'],
  ['종부세', '종합부동산세'],
  ['구직급여', '실업급여'],
  ['고향사랑', '고향사랑기부', '고향사랑기부금'],
  ['월세', '월세 세액공제'],
  ['보수총액', '4대보험'],
  ['양도세', '양도소득세'],
  ['실수령', '실수령액']
];

// 글 본문에 한 낱말이라도 있으면 같은 묶음의 다른 낱말을 검색어로 더해 둔다.
function synonymExtras(text) {
  const low = String(text).toLowerCase();
  const extra = [];
  for (const group of SYNONYM_GROUPS) {
    const hit = group.some((t) => low.indexOf(t.toLowerCase()) > -1);
    if (!hit) continue;
    for (const t of group) {
      if (low.indexOf(t.toLowerCase()) < 0 && extra.indexOf(t) < 0) extra.push(t);
    }
  }
  return extra;
}

/* 검색 창이 비어 있을 때 바로 눌러 보는 인기 검색어. 실제로 결과가 있는 낱말만 쓴다.
   모달은 검색 색인(글+계산기 허브)을 뒤지고, 목록은 글 카드에 보이는 글자·태그·동의어 사전을 거르므로
   '계산기'는 모달에서만 검색어로 쓰고 목록에서는 계산기 허브로 바로 가는 링크로 둔다. */
const MODAL_SUGGEST = ['연말정산', '근로장려금', '실업급여', '자동차세', '계산기', '전세보증금'];
const LIST_SUGGEST = ['연말정산', '근로장려금', '실업급여', '자동차세', '전세보증금', '종소세'];

function suggestChipsHtml(terms, scope = '') {
  return terms
    .map(
      (t) =>
        `<a class="suggest-chip" href="/posts/?q=${encodeURIComponent(t)}" data-suggest="${esc(t)}"${
          scope ? ` data-suggest-for="${scope}"` : ''
        }>${esc(t)}</a>`
    )
    .join('\n      ');
}


/* 상황별 빠른 찾기 — 5가지 테마. 글마다 해당 테마를 data-themes로 달고, /posts/에서 칩으로 거른다.
   검색어·주제·태그 필터와 함께 쓸 수 있고, 주소(?theme=home)에도 남는다. */
const THEMES = [
  { key: 'tax', label: '연말정산·절세', desc: '카드·연금·월세·기부금 공제와 12월 31일 마감' },
  { key: 'home', label: '내 집·전월세', desc: '매매·전세·월세, 주담대·전세대출 한도와 보증금' },
  { key: 'work', label: '직장·투잡·건보', desc: '4대보험·건강보험·프리랜서·실업급여' },
  { key: 'youth', label: '청년·지원금', desc: '청년 지원금·근로장려금·월별 마감 달력' },
  { key: 'retire', label: '노후·사업자', desc: 'IRP·퇴직연금·노란우산·종합소득세' }
];
const THEME_MAP = {
  tax: [
    'card-discount-vs-spending-requirement-2026',
    'child-tax-credit-childcare-allowance-2026',
    'dependent-deduction-card-mistakes-2026',
    'dual-income-couple-deduction-allocation-2026',
    'education-medical-tax-credit-2026',
    'earned-child-tax-credit-2026',
    'hometown-donation-2026-2027-tax-credit',
    'housing-deduction-2026-comparison',
    'isa-tax-free-2026-2027',
    'missing-receipts-year-end-tax-2026',
    'monthly-rent-tax-credit-vs-cash-receipt',
    'one-house-capital-gains-first-home-2026',
    'pension-savings-irp-tax-credit-2026',
    'tax-changes-2027-household',
    'tax-payment-card-fee-2026',
    'year-end-tax-2026-bulk-service-guide',
    'year-end-tax-2026-december-checklist',
    'yellow-umbrella-vs-irp-tax-2026',
    'mid-year-resignation-tax-refund-2026',
    'freelancer-income-tax-2027-refund-expense-rate'
  ],
  home: [
    'buy-vs-jeonse-vs-rent-2026',
    'credit-score-dsr-loan-rate-2026',
    'didimdol-vs-newborn-special-loan-2026',
    'housing-deduction-2026-comparison',
    'housing-subscription-dream-2026-2027',
    'jeonse-guarantee-hug-hf-sgi-2026',
    'jeonse-loan-bultimmok-vs-bank-2026',
    'jeonse-loan-vs-rent-credit-2026',
    'monthly-rent-tax-credit-vs-cash-receipt',
    'mortgage-refinance-prepayment-fee-2027',
    'one-house-capital-gains-first-home-2026'
  ],
  work: [
    'freelancer-income-tax-2027-refund-expense-rate',
    'health-insurance-dependent-voluntary-2026',
    'health-insurance-premium-cut-2026',
    'mid-year-resignation-tax-refund-2026',
    'severance-vs-retirement-pension-irp-2026',
    'side-job-freelancer-tax-health-2026',
    'unemployment-benefit-2027-limits-guide',
    'wage-total-report-2027-four-insurances'
  ],
  youth: [
    'april-may-2027-calendar-tax-benefit',
    'august-december-2027-calendar-tax-benefit',
    'december-2026-benefit-deadlines',
    'eitc-2027-application-half-year-vs-regular',
    'energy-cashback-2026-winter',
    'expiring-points-miles-december-2026',
    'february-march-2027-calendar-tax-benefit',
    'hidden-money-official-channels',
    'housing-subscription-dream-2026-2027',
    'january-2027-calendar-benefit-tax',
    'june-july-2027-calendar-tax-benefit',
    'kpass-climate-pass-comparison-2026',
    'parental-leave-benefit-2026-2027',
    'youth-support-2026-2027-comparison'
  ],
  retire: [
    'insurance-renewal-checklist-2026',
    'isa-tax-free-2026-2027',
    'mid-year-resignation-tax-refund-2026',
    'pension-savings-irp-tax-credit-2026',
    'retirement-pension-withdrawal-tax-2027',
    'severance-vs-retirement-pension-irp-2026',
    'tax-changes-2027-household',
    'yellow-umbrella-vs-irp-tax-2026'
  ]
};
function themesFor(slug) {
  return Object.keys(THEME_MAP).filter((k) => THEME_MAP[k].indexOf(slug) > -1);
}

/* ---------------------------------------------------------------- markdown */

/* 금액이 줄바꿈에서 '4인 221만 / 7,563원'처럼 끊기면 읽는 사람이 다른 수로 오해한다.
   만·억·조 단위와 바로 뒤따르는 숫자를 줄바꿈 없는 공백(NBSP)으로 묶는다.
   '1억 2,000만원', '34만 9,700원', '10만 명'처럼 한 단위로 읽혀야 하는 자리에만 적용한다. */
const BIND_UNIT_RE = /([\d,]+(?:만|억|조|천))[ \t]+(?=[\d,]+[ \t]*(?:[가-힣]{0,2}원|만|억|천|명|건|개|%|년|개월))/g;
const bindNumberUnits = (s) => s.replace(BIND_UNIT_RE, (m, unit) => `${unit}\u00A0`);

function inline(text) {
  const codes = [];
  let s = text.replace(/`([^`]+)`/g, (_, code) => {
    codes.push(code);
    return `\u0000C${codes.length - 1}\u0000`;
  });
  s = esc(s);
  s = bindNumberUnits(s);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    const external = /^https?:\/\//i.test(href);
    const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
    const mark = external ? '<span class="ext" aria-hidden="true">↗</span>' : '';
    return `<a href="${href}"${attrs}>${label}${mark}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  s = s.replace(/\u0000C(\d+)\u0000/g, (_, i) => `<code>${esc(codes[Number(i)])}</code>`);
  return s;
}

// 표에서 금액·비율처럼 숫자만 있는 칸은 오른쪽 정렬하고 자리수를 고정한다.
const NUM_CELL = /^[+~\-]?[\d,]+(?:\.\d+)?\s*(?:만|억|천)?\s*[\d,]*\s*(?:원|만원|억원|%|%p|명|건|개|점|회|배|일|년|개월|시간)?$/;
const plainCell = (cell) => cell.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const numericText = (cell) => {
  const plain = plainCell(cell);
  if (!plain || !/\d/.test(plain)) return false;
  if (NUM_CELL.test(plain)) return true;
  // '연 25만원', '최대 40만원'처럼 짧은 말머리가 붙은 금액
  const m = plain.match(/^([가-힣]{1,4})\s+(.+)$/);
  return !!m && NUM_CELL.test(m[2]);
};

function renderMarkdown(md, opts = {}) {
  const slug = opts.slug || 'page';
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  const headings = [];
  let i = 0;
  let hid = 0;
  let figures = 0;
  // '체크리스트' 소제목 아래의 목록은 눌러서 체크하는 상자로 만든다(글마다 브라우저에 저장).
  let checklistKey = null;
  let checklistSeq = 0;
  const isBlockStart = (line) =>
    /^\s*$/.test(line) ||
    /^```/.test(line) ||
    /^#{2,4}\s+/.test(line) ||
    /^---+$/.test(line) ||
    /^>\s?/.test(line) ||
    /^\s*[-*]\s+/.test(line) ||
    /^\s*\d+\.\s+/.test(line) ||
    /^\|/.test(line);

  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*$/.test(line)) {
      i++;
      continue;
    }

    if (/^```/.test(line)) {
      const lang = line.slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(
        `<pre><code${lang ? ` class="language-${esc(lang)}"` : ''}>${esc(buf.join('\n'))}</code></pre>`
      );
      continue;
    }

    const h = line.match(/^(#{2,4})\s+(.*)$/);
    if (h) {
      const level = h[1].length;
      // 106차: 제목 끝 `{#judge}`는 화면에 내보내지 않고 판단 표 절 표식(data-judge)으로만 쓴다.
      const judge = /\s*\{#judge\}\s*$/.test(h[2]);
      const text = judge ? h[2].replace(/\s*\{#judge\}\s*$/, '').trim() : h[2].trim();
      const id = `h-${++hid}`;
      headings.push({ id, text, level });
      out.push(`<h${level} id="${id}"${judge ? ' data-judge="1"' : ''}>${inline(text)}</h${level}>`);
      if (level === 2) checklistKey = /체크리스트|점검표/.test(text) ? `chk-${slug}-${id}` : null;
      i++;
      continue;
    }

    if (/^---+$/.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }

    const fig = line.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/);
    if (fig) {
      out.push(figureHtml(fig[1], fig[2], fig[3], figures === 0));
      figures++;
      i++;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      const inner = buf
        .join('\n')
        .split(/\n{2,}/)
        .map((p) => `<p>${inline(p.replace(/\n/g, ' '))}</p>`)
        .join('');
      out.push(`<blockquote>${inner}</blockquote>`);
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      if (checklistKey) {
        checklistSeq++;
        const key = `${checklistKey}-${checklistSeq}`;
        out.push(`<div class="checklist" data-checklist="${key}">
  <div class="checklist-bar">
    <span class="checklist-count" data-checklist-count>0 / ${buf.length}</span>
    <button class="checklist-reset" type="button" data-checklist-reset aria-label="이 체크리스트의 체크를 모두 지웁니다">체크 초기화</button>
  </div>
  <ul>
    ${buf
      .map((t, k) => `<li><label><input type="checkbox" data-check="${k}"><span>${inline(t)}</span></label></li>`)
      .join('\n    ')}
  </ul>
</div>`);
        continue;
      }
      out.push(`<ul>${buf.map((t) => `<li>${inline(t)}</li>`).join('')}</ul>`);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      out.push(`<ol>${buf.map((t) => `<li>${inline(t)}</li>`).join('')}</ol>`);
      continue;
    }

    if (/^\|/.test(line) && /^\|[\s:|-]+\|?\s*$/.test(lines[i + 1] || '')) {
      const rows = [];
      const header = line;
      i += 2;
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (row) =>
        row
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => c.trim());
      const head = cells(header);
      const body = rows.map(cells);
      // 한 열의 값이 모두 숫자면 그 열 전체를 오른쪽 정렬한다(금액·비율 표 가독성).
      // 첫 열은 항목 이름이라 오른쪽 정렬하지 않는다.
      const numericCol = head.map((_, col) => {
        if (col === 0) return false;
        const values = body.map((r) => r[col] || '').filter((v) => v.trim() !== '');
        return values.length > 0 && values.every(numericText);
      });
      // 첫 열이 짧은 표만 모바일에서 첫 열을 붙여 둔다(긴 문장이면 화면을 가린다).
      const firstCol = Math.max(
        plainCell(head[0] || '').length,
        ...body.map((r) => plainCell(r[0] || '').length)
      );
      const stickyFirst = firstCol <= 14;    
      // 비교 행이 4개 이상인 표만 열 제목을 눌러 정렬할 수 있게 표시한다(app.js가 버튼과 aria-sort를 붙인다).
      const sortable = body.length >= 4;
      const cls = (col) => (numericCol[col] ? ' class="num"' : '');
      // 열이 다섯 개를 넘는 표(와이드)는 560px 이하에서 카드형으로 펼친다. 칸마다 머리글을
      // data-label로 붙여 두면 좁은 화면에서 '라벨: 값' 꼴로 읽힌다. 빈 칸(—)은 그 줄을 감춘다.
      const isWide = head.length >= 5;
      // 101차: /about/ '정정과 업데이트' 표처럼 첫 열이 날짜('바뀐 날')인 표는 390px에서
      // 첫 열 머리글과 2026-12-23 같은 날짜가 두 줄로 쪼개지지 않게 한 줄로 둔다(style.css .fixes-table).
      const tableClasses = [];
      if (isWide) tableClasses.push('is-wide');
      if (plainCell(head[0] || '') === '바뀐 날') tableClasses.push('fixes-table');
      const wide = tableClasses.length ? ` class="${tableClasses.join(' ')}"` : '';
      const cellAttrs = (col, text) => {
        const names = [];
        if (numericCol[col]) names.push('num');
        if (isWide && /^[\s—–\-]*$/.test(plainCell(text))) names.push('is-blank');
        let attr = names.length ? ` class="${names.join(' ')}"` : '';
        if (isWide) attr += ` data-label="${esc(plainCell(head[col] || ''))}"`;
        return attr;
      };
      out.push('<div class="table-outer">');
      out.push(
        `<div class="table-wrap${stickyFirst ? ' is-sticky-col' : ''}" role="region" aria-label="본문 표" tabindex="0"><table${wide}${sortable ? ' data-sortable' : ''}>`
      );
      out.push(
        `<thead><tr>${head.map((c, col) => `<th scope="col"${cls(col)}>${inline(c)}</th>`).join('')}</tr></thead>`
      );
      out.push('<tbody>');
      for (const r of body) {
        out.push(`<tr>${r.map((c, col) => `<td${cellAttrs(col, c)}>${inline(c)}</td>`).join('')}</tr>`);
      }
      out.push('</tbody></table></div>');
      out.push('<p class="scroll-hint" aria-hidden="true">좌우로 넘겨서 표 전체 보기</p>');
      out.push('</div>');
      continue;
    }

    // paragraph
    const buf = [];
    while (i < lines.length && !isBlockStart(lines[i])) buf.push(lines[i++]);
    out.push(`<p>${inline(buf.join('\n').replace(/\n/g, ' '))}</p>`);
  }

  return { html: out.join('\n'), headings };
}

/* ------------------------------------------------------------------ layout */

function themeScript() {
  return `<script>
(function(){try{var s=localStorage.getItem('sn-theme');if(s==='dark')document.documentElement.setAttribute('data-theme','dark');if(localStorage.getItem('sn-read')==='large')document.documentElement.setAttribute('data-read','large');}catch(e){}})();
</script>`;
}

function navHtml(active) {
  const items = config.categories
    .map(
      (c) =>
        `<a href="/category/${c.slug}/"${active === c.slug ? ' aria-current="page"' : ''}>${c.short}</a>`
    )
    .join('');
  return `<nav class="nav" aria-label="주제별 글">
      ${items}
      <a href="/tools/"${active === 'tools' ? ' aria-current="page"' : ''}>계산기</a>
      <a href="/about/"${active === 'about' ? ' aria-current="page"' : ''}>소개</a>
      <a href="/contact/"${active === 'contact' ? ' aria-current="page"' : ''}>문의</a>
    </nav>`;
}

// 모든 페이지에서 같은 검색 창을 쓴다. JS가 없으면 form이 /posts/?q=로 넘겨 기존 목록 필터가 받는다.
function searchModalHtml() {
  return `<div class="search-modal" id="site-search-modal" hidden>
  <div class="search-backdrop" data-search-close></div>
  <div class="search-panel" role="dialog" aria-modal="true" aria-labelledby="site-search-title">
    <p class="sr-only" id="site-search-title">글 검색</p>
    <form class="search-form" role="search" action="/search/" method="get" data-search-form>
      <svg class="search-form-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16.5 16.5 21 21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      <input id="site-search" name="q" type="search" placeholder="연말정산, 전세보증금, 카드포인트…" autocomplete="off" spellcheck="false" aria-label="사이트에서 글 찾기" aria-controls="site-search-results" aria-autocomplete="list" aria-describedby="site-search-hint">
      <button class="search-close" type="button" data-search-close aria-label="검색 닫기">Esc</button>
    </form>
    <p class="search-hint" id="site-search-hint">글 제목·소제목·태그와 질문에서 찾습니다. '종소세'처럼 줄여 써도 '종합소득세' 글을 찾습니다. <span class="search-keys"><kbd>↑</kbd><kbd>↓</kbd> 고르기 · <kbd>Enter</kbd> 열기</span></p>
    <div class="search-suggest" data-search-suggest>
      <p class="search-suggest-label">많이 찾는 낱말</p>
      <div class="search-suggest-chips">
      ${suggestChipsHtml(MODAL_SUGGEST, 'modal')}
      </div>
    </div>
    <ul class="search-results" id="site-search-results" role="listbox" aria-label="검색 결과"></ul>
    <div class="search-empty" hidden>
      <p>맞는 글이 없습니다. 낱말을 짧게 바꾸거나 아래에서 전체 글을 훑어보세요.</p>
      <p class="search-suggest-label">이 낱말로 찾아보기</p>
      <div class="search-suggest-chips">
      ${suggestChipsHtml(MODAL_SUGGEST, 'modal')}
      </div>
    </div>
    <div class="search-foot">
      <a href="/search/" data-search-all>통합 검색에서 직접 찾기</a>
      <span class="search-count" data-search-count aria-live="polite"></span>
    </div>
  </div>
</div>`;
}

function layout({
  title,
  description,
  canonical,
  ogType = 'website',
  ogImage,
  ogImageAlt,
  body,
  active = '',
  jsonLd = [],
  noindex = false,
  extraMeta = '',
  extraHead = '',
  ogTitle
}) {
  const image = ogImage || `${SITE_URL}/assets/og/default.png`;
  const socialTitle = ogTitle || title;
  const imageAlt = ogImageAlt || `${config.name} — ${config.tagline}`;
  const ld = jsonLd.length
    ? jsonLd.map((obj) => `<script type="application/ld+json">${JSON.stringify(obj)}</script>`).join('\n')
    : '';
  const adsense = config.adsenseClient
    ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${config.adsenseClient}" crossorigin="anonymous"></script>
<meta name="google-adsense-account" content="${config.adsenseClient}">`
    : '<!-- AdSense 승인 후 site.config.js의 adsenseClient를 채우면 이 위치에 광고 스크립트가 삽입됩니다. -->';

  // Google 애널리틱스 4: 방문 통계용. IP는 익명화하고, 계산기 입력값이 담기는 주소 쿼리(?calc=)는
  // page_location·page_referrer에서 지워 애널리틱스로 넘기지 않는다(개인 금액이 통계에 남지 않도록).
  const analytics = config.gaMeasurementId
    ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${config.gaMeasurementId}"></script>
<script>
(function(){
  var DROP=['calc'];
  function clean(href){
    try{
      var u=new URL(href,location.href);
      for(var i=0;i<DROP.length;i++)u.searchParams.delete(DROP[i]);
      return u.origin+u.pathname+(u.search||'')+(u.hash||'');
    }catch(e){return location.origin+location.pathname;}
  }
  window.dataLayer=window.dataLayer||[];
  function gtag(){dataLayer.push(arguments);}
  gtag('js',new Date());
  gtag('config','${config.gaMeasurementId}',{
    anonymize_ip:true,
    page_location:clean(location.href),
    page_referrer:document.referrer?clean(document.referrer):undefined
  });
})();
</script>`
    : '';

  return `<!doctype html>
<html lang="${config.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="preload" href="/assets/fonts/silsok-sans.woff2?v=${FONT_V}" as="font" type="font/woff2" crossorigin>
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="${noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'}">
<meta name="author" content="${esc(config.author.name)}">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${esc(config.name)}">
<meta property="og:locale" content="${config.locale}">
<meta property="og:title" content="${esc(socialTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(socialTitle)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="${esc(imageAlt)}">
${extraMeta}${extraHead}
<meta name="theme-color" content="#fbfaf6" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#12130f" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/logo.png">
<link rel="alternate" type="application/rss+xml" title="${esc(config.name)} RSS" href="${SITE_URL}/rss.xml">
${themeScript()}
<link rel="stylesheet" href="/assets/style.css?v=${CSS_V}">
<meta name="google-site-verification" content="AeYw6KyDXkEG9TDzdvyw4D8BSB3k7hG3YXOVgzF5kvA">
<meta name="naver-site-verification" content="8642771de0f506c7048d12cb54c2c306ffaad46b">
${adsense}
${analytics}
${ld}
</head>
<body${active ? ` data-section="${active}"` : ''} id="top">
<a class="skip" href="#main">본문으로 바로 가기</a>
<div class="read-progress" aria-hidden="true"><span></span></div>
<header class="site-head">
  <div class="wrap head-inner">
    <a class="brand" href="/">
      <span class="brand-mark" aria-hidden="true">실</span>
      <span class="brand-text"><strong>${esc(config.name)}</strong><span>${esc(config.tagline)}</span></span>
    </a>
    ${navHtml(active)}
    <div class="head-tools">
      <button class="icon-btn search-open" type="button" data-search-open aria-label="글 검색" title="글 검색 (단축키 /)">
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16.5 16.5 21 21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <span class="icon-btn-label">검색</span>
        <kbd class="icon-btn-kbd" aria-hidden="true">/</kbd>
      </button>
      <button class="theme-btn" type="button" aria-label="다크 모드 전환" title="다크 모드 전환">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path id="theme-icon" d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z" fill="currentColor"/></svg>
      </button>
    </div>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="site-foot">
  <div class="wrap foot-inner">
    <div class="foot-about">
      <strong>${esc(config.name)}</strong>
      <p>${esc(config.footerNote || config.description)}</p>
    </div>
    <nav class="foot-links" aria-label="사이트 안내">
      <a href="/posts/">전체 글</a>
      <a href="/tools/">계산기</a>
      <a href="/faq/">자주 묻는 질문</a>
      <a href="/about/">소개</a>
      <a href="/contact/">문의</a>
      <a href="/privacy/">개인정보처리방침</a>
      <a href="/terms/">이용약관</a>
      <a href="/rss.xml">RSS</a>
      <a href="/sitemap.xml">사이트맵</a>
    </nav>
    <p class="copyright">© ${config.startYear === new Date().getFullYear() ? config.startYear : `${config.startYear}–${new Date().getFullYear()}`} ${esc(config.name)}. 이 사이트의 글은 공개된 공식 자료를 정리한 정보이며, 개별 상황에 대한 세무·법률 자문이 아닙니다.</p>
  </div>
</footer>
<a class="to-top" href="#top" aria-label="글 맨 위로" hidden>
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
</a>
${searchModalHtml()}
<div class="toast" id="sn-toast" role="status" aria-live="polite" hidden></div>
${DEADLINE_GROUPS.length ? `<script type="application/json" id="sn-deadlines">${JSON.stringify(DEADLINE_GROUPS)}</script>` : ''}
<script src="/assets/app.js?v=${JS_V}" defer></script>
</body>
</html>
`;
}

/* --------------------------------------------------------------- components */

function deadlineBadge(post) {
  // 다가오는 마감만 배지로 보여 준다. 지난 마감은 빌드 시점에 자동으로 빠진다.
  // deadline_kind: schedule(고시 기한·제도 시행일)은 독자 행동 마감이 아니라 배지를 달지 않는다.
  if (!post.deadline || post.deadline < TODAY || post.deadline_kind === 'schedule') return '';
  const n = daysUntil(post.deadline);
  const text = n === 0 ? '오늘 마감' : `D-${n}`;
  const label = post.deadline_label ? `${post.deadline_label} ` : '';
  // D-day 배지는 빌드 시점에 구워지므로 배포 없이 날짜가 지나면 틀린 숫자가 된다(63차).
  // data-deadline을 붙여 두면 app.js가 방문 시점의 KST 날짜로 다시 계산한다.
  return `<span class="dday${n <= 7 ? ' is-soon' : ''}" data-deadline="${post.deadline}" title="${esc(label)}${monthDay(post.deadline)} 마감">${text}</span>`;
}

// 태그는 글마다 대부분 하나씩만 붙어 있어, 여러 글에 겹치는 태그를 앞세워 카드에 노출한다.
let TAG_COUNTS = new Map();
// 날짜별 다가오는 마감 건수 — app.js가 방문 시점에 "마감 N건" 텍스트를 다시 세도록 모든 페이지에 JSON으로 싣는다(64차).
let DEADLINE_GROUPS = [];

function cardTags(post, max = 2) {
  const tags = post.tags || [];
  if (!tags.length) return '';
  const picked = tags
    .map((t, i) => ({ t, i, n: TAG_COUNTS.get(t) || 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, max)
    .map((x) => x.t);
  return `<div class="card-tags">
    ${picked
      .map(
        (t) => `<a class="tag-chip" href="/posts/?tag=${encodeURIComponent(t)}">${esc(t)}</a>`
      )
      .join('\n    ')}
  </div>`;
}

function postCard(post, filterable = false, level = 3) {
  // 검색어(data-q)는 싣지 않는다. 카드에 보이는 글자와 data-tags·data-syn(본문에서 찾은 동의어, 68편 합쳐 약 4KB)을
  // app.js가 실행 시점에 읽는다(HTML 30KB 이상 절감).
  const upcoming = post.deadline && post.deadline >= TODAY && post.deadline_kind !== 'schedule';
  const attrs = filterable
    ? ` data-filter-item data-cat="${post.categorySlug}" data-tags="${esc((post.tags || []).join('|').toLowerCase())}" data-syn="${esc(post.syn || '')}" data-date="${post.date}" data-chars="${post.charCount}" data-deadline="${upcoming ? post.deadline : ''}"`
    : '';
  const badge = deadlineBadge(post);
  return `<article class="card"${attrs}>
  <a class="card-link" href="/${post.slug}/">
    <span class="card-top"><span class="chip">${esc(post.categoryName)}</span>${badge}</span>
    <h${level}>${esc(post.title)}</h${level}>
    <p>${escText(post.description)}</p>
    <span class="card-meta"><time datetime="${post.date}">${formatKoDate(post.date)}</time> · ${post.reading}분</span>
  </a>
  ${cardTags(post)}
</article>`;
}

// 목록 정렬 선택: 최신순(기본), 다가오는 마감이 가까운 순, 짧은 글 먼저.
function sortControl(id, label = '정렬') {
  return `<div class="filter-sort">
      <label class="filter-label" for="${id}">${esc(label)}</label>
      <select id="${id}" name="sort">
        <option value="new">최신순</option>
        <option value="deadline">마감 임박순</option>
        <option value="short">짧은 글 먼저</option>
      </select>
    </div>`;
}

// 두 편 이상이 같이 쓰는 태그를 칩으로 보여 준다. 카드·목록의 태그 칩도 이 칩과 같은 URL(?tag=)로 들어온다.
function tagFilterRow(list) {
  const stats = new Map();
  for (const p of list) {
    for (const t of p.tags || []) stats.set(t, (stats.get(t) || 0) + 1);
  }
  const chips = Array.from(stats.entries())
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'))
    .slice(0, 12);
  if (!chips.length) return '';
  return `<div class="filter-chips is-tag-row" role="group" aria-label="태그로 좁히기">
      <button type="button" class="fchip is-on" data-tag="all" aria-pressed="true">태그 전체</button>
      ${chips
        .map(
          ([t, n]) =>
            `<button type="button" class="fchip" data-tag="${esc(t)}" aria-pressed="false">${esc(t)} <span>${n}</span></button>`
        )
        .join('\n      ')}
    </div>`;
}

// 카테고리 페이지에서 그 주제의 질문을 미리 보여 주고 /faq/ 허브로 잇는다.
function categoryFaqSection(cat, list) {
  const items = [];
  for (const p of list) {
    for (const item of p.faq || []) items.push({ ...item, post: p });
    if (items.length >= 4) break;
  }
  const picked = items.slice(0, 4);
  if (!picked.length) return '';
  return `<section class="cat-faq" aria-labelledby="cat-faq-title">
  <div class="section-head">
    <h2 id="cat-faq-title">자주 묻는 질문 — ${esc(cat.name)}</h2>
    <a class="more" href="/faq/#faq-${cat.slug}">질문 ${items.length >= 4 ? '더' : ''} 모아 보기</a>
  </div>
  <div class="faq">
    ${picked
      .map(
        (item) => `<details class="faq-item">
      <summary><span class="faq-q">Q. ${escText(item.q)}</span></summary>
      <p>${inline(item.a)}</p>
      <p class="faq-src"><a href="/${item.post.slug}/">${esc(item.post.title)}</a>에서 확인</p>
    </details>`
      )
      .join('\n    ')}
  </div>
</section>`;
}

// 글 끝 '확인한 자료'의 항목을 뽑아 글 상단 접기/펼치기 상자로 보여 준다.
function sourceItems(body) {
  const m = /^##\s*확인한 자료\s*$/m.exec(body);
  if (!m) return [];
  const rest = body.slice(m.index + m[0].length);
  const next = /^##\s/m.exec(rest);
  const section = next ? rest.slice(0, next.index) : rest;
  return section
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).trim())
    .filter((line) => line && !/^확인일/.test(line));
}

function sourcesBox(post) {
  const items = sourceItems(post.body || '');
  if (!items.length) return '';
  // 목록에는 자료 이름만 두고, 조문·수치 같은 자세한 설명은 글 끝 목록에 남긴다.
  const names = items.map((s) => s.split(/\s+—\s+/)[0]);
  return `<details class="src-summary">
      <summary>
        <span class="src-title">이 글에서 확인한 공식 자료</span>
        <span class="src-count">${items.length}건</span>
        <span class="src-date">${formatKoDate(post.updated || post.date)} 확인</span>
        <span class="src-toggle" aria-hidden="true"></span>
      </summary>
      <ul>
        ${names.map((n) => `<li>${inline(n)}</li>`).join('\n        ')}
      </ul>
      <p class="src-more"><a href="#sources">글 끝에서 출처별 설명과 확인일 전체 보기</a></p>
    </details>`;
}

/* 글에서 계산기로 이어지는 동선: 그 글의 숫자를 직접 넣어 볼 수 있는 계산기를 붙인다. */
const CALC_LABELS = {
  'calc-card': '카드 소득공제',
  'calc-pension': '연금저축·IRP 세액공제',
  'calc-hometown': '고향사랑기부 공제·답례품',
  'calc-cartax': '자동차세 연납 할인',
  'calc-irp': 'IRP 연금수령 감면·한도',
  'calc-unemployment': '실업급여 예상 수급액',
  'calc-jeonse_vs_rent': '전세 vs 월세 2년 총비용',
  'calc-refinance': '주담대 갈아타기 손익분기',
  'calc-take_home': '2026~2027 연봉 실수령액',
  'calc-buy_vs_rent': '매매 vs 전세 vs 월세 3-way',
  'calc-health_insurance': '건강보험 피부양자·지역 vs 임의계속',
  'calc-jeonse_loan': '버팀목 vs 시중은행 전세대출',
  'calc-dsr_limit': '스트레스 DSR 주담대 한도',
  'calc-severance_tax': '퇴직금·퇴직소득세·IRP 연금',
  'calc-parental_leave': '육아휴직 급여·6+6 부모육아휴직제',
  'calc-gift_tax': '증여세 vs 가족 간 차용증',
  'calc-capital_gains': '양도소득세·장기보유특별공제'
};
const CALC_PROMOS = {
  'year-end-tax-2026-december-checklist': ['calc-card', 'calc-pension', 'calc-hometown'],
  'dependent-deduction-card-mistakes-2026': ['calc-card'],
  'card-discount-vs-spending-requirement-2026': ['calc-card'],
  'pension-savings-irp-tax-credit-2026': ['calc-pension', 'calc-irp'],
  'unemployment-benefit-2027-limits-guide': ['calc-unemployment'],
  'isa-tax-free-2026-2027': ['calc-pension'],
  'tax-changes-2027-household': ['calc-card', 'calc-pension', 'calc-hometown'],
  'hometown-donation-2026-2027-tax-credit': ['calc-hometown'],
  'car-tax-prepayment-january-2027': ['calc-cartax'],
  'january-2027-calendar-benefit-tax': ['calc-cartax'],
  'august-december-2027-calendar-tax-benefit': ['calc-card', 'calc-pension', 'calc-hometown'],
  'december-2026-benefit-deadlines': ['calc-hometown'],
  'february-march-2027-calendar-tax-benefit': ['calc-unemployment'],
  'jeonse-loan-vs-rent-credit-2026': ['calc-jeonse_vs_rent', 'calc-buy_vs_rent'],
  'mortgage-refinance-prepayment-fee-2027': ['calc-refinance', 'calc-jeonse_vs_rent'],
  'housing-deduction-2026-comparison': ['calc-jeonse_vs_rent'],
  // 81차: 아래 키들은 한때 두 번씩 적혀 앞 배열이 조용히 덮였다(JS 객체는 같은 키를 마지막 값으로 쓴다).
  // 덮여 있던 계산기까지 합쳐 하나만 남긴다.
  'monthly-rent-tax-credit-vs-cash-receipt': ['calc-jeonse_vs_rent', 'calc-card'],
  'retirement-pension-withdrawal-tax-2027': ['calc-severance_tax', 'calc-irp', 'calc-pension'],
  'jeonse-guarantee-hug-hf-sgi-2026': ['calc-jeonse_vs_rent'],
  'salary-take-home-2026-2027': ['calc-take_home', 'calc-pension'],
  'severance-vs-retirement-pension-irp-2026': ['calc-severance_tax', 'calc-irp', 'calc-health_insurance', 'calc-pension'],
  'wage-total-report-2027-four-insurances': ['calc-take_home', 'calc-unemployment', 'calc-health_insurance'],
  'dual-income-couple-deduction-allocation-2026': ['calc-take_home', 'calc-card'],
  'buy-vs-jeonse-vs-rent-2026': ['calc-buy_vs_rent'],
  'housing-subscription-dream-2026-2027': ['calc-buy_vs_rent'],
  'one-house-capital-gains-first-home-2026': ['calc-capital_gains', 'calc-buy_vs_rent'],
  'health-insurance-dependent-voluntary-2026': ['calc-health_insurance', 'calc-take_home'],
  'side-job-freelancer-tax-health-2026': ['calc-health_insurance', 'calc-take_home'],
  'health-insurance-premium-cut-2026': ['calc-health_insurance'],
  'freelancer-income-tax-2027-refund-expense-rate': ['calc-health_insurance', 'calc-take_home'],
  'jeonse-loan-bultimmok-vs-bank-2026': ['calc-jeonse_loan', 'calc-jeonse_vs_rent'],
  'credit-score-dsr-loan-rate-2026': ['calc-dsr_limit', 'calc-jeonse_loan'],
  'didimdol-vs-newborn-special-loan-2026': ['calc-dsr_limit', 'calc-jeonse_loan'],
  'yellow-umbrella-vs-irp-tax-2026': ['calc-pension', 'calc-irp'],
  'mid-year-resignation-tax-refund-2026': ['calc-take_home', 'calc-severance_tax'],
  'parental-leave-benefit-2026-2027': ['calc-parental_leave', 'calc-take_home'],
  'childbirth-parental-allowance-2026-2027': ['calc-parental_leave', 'calc-health_insurance'],
  'gift-tax-family-loan-2026-2027': ['calc-gift_tax'],
  'capital-gains-deduction-2028': ['calc-capital_gains', 'calc-buy_vs_rent'],
  'inheritance-tax-deduction-2026-2027': ['calc-gift_tax', 'calc-capital_gains'],
  'temporary-two-home-capital-gains-2026': ['calc-capital_gains', 'calc-gift_tax', 'calc-buy_vs_rent'],
  'newborn-jeonse-loan-vs-guarantee-2026': ['calc-jeonse_loan'],
  // 82차: 주제가 맞는 미연결 글(한도 총정리·기부금·4대보험·국민연금·최저임금·2027 허브)에 계산기 동선 연결
  '2027-changes-summary': ['calc-take_home', 'calc-card', 'calc-pension'],
  'year-end-tax-deduction-limits-2026': ['calc-card', 'calc-pension'],
  'donation-tax-credit-2026': ['calc-hometown'],
  'four-insurances-rates-2027': ['calc-take_home', 'calc-health_insurance'],
  'national-pension-premium-10-percent-2027': ['calc-take_home', 'calc-health_insurance'],
  'minimum-wage-2027-hourly-monthly': ['calc-take_home', 'calc-unemployment'],
  // 85차: 주제가 맞는데 계산기 동선이 없던 글 9편 연결(48→57편)
  'april-may-2027-calendar-tax-benefit': ['calc-health_insurance'],
  'june-july-2027-calendar-tax-benefit': ['calc-cartax'],
  'one-home-jeonse-loan-2027': ['calc-jeonse_loan', 'calc-buy_vs_rent'],
  'tax-payment-card-fee-2026': ['calc-card'],
  // 86차: 노출 상위 글(expiring-points)에 카드 계산기 동선 연결
  'expiring-points-miles-december-2026': ['calc-card'],
  'sme-employment-income-tax-credit-2026': ['calc-take_home'],
  'year-end-tax-2026-bulk-service-guide': ['calc-card', 'calc-pension'],
  'year-end-tax-refund-timing-2027': ['calc-take_home'],
  'year-end-tax-schedule-2027': ['calc-card', 'calc-pension'],
  'child-tax-credit-childcare-allowance-2026': ['calc-take_home', 'calc-card'],
  // 87차: 노출 상위 잔여 글(earned-child·wage-total) 계산기 동선 보강
  'earned-child-tax-credit-2026': ['calc-take_home'],
  // 91차: 교육비·의료비 세액공제 글에 카드·연금계좌 계산기 동선 연결
  'education-medical-tax-credit-2026': ['calc-card', 'calc-pension']
};

function calcPromo(post) {
  const ids = CALC_PROMOS[post.slug];
  if (!ids || !ids.length) return '';
  return `<p class="calc-inline"><span>이 글의 숫자 계산기</span>${ids
    .map((id) => `<a href="/tools/${id.replace(/^calc-/, '')}/">${esc(CALC_LABELS[id] || id)} <span aria-hidden="true">→</span></a>`)
    .join('')}</p>`;
}

/* 글을 절반 넘게 읽었을 때 그 글의 계산기로 바로 가는 슬림 바.
   JS가 스크롤 위치를 보고 띄우며, 닫으면 그 세션에서는 다시 뜨지 않는다. */
/* 89차: 주제 허브(page-head 아래)에 그 주제의 대표 계산기·비교표 바로가기를 둔다.
   어느 진입 페이지로 들어와도 도구 자산이 첫 화면에서 보이게 한다. 계산기는 이 주제 글의
   CALC_PROMOS에서 많이 쓰인 순서로 고르고, 비교표는 이 주제에 속한 비교 글(COMPARE_HUB)만 단다. */
function categoryQuickHtml(cat, list) {
  const counts = {};
  for (const p of list) {
    for (const id of CALC_PROMOS[p.slug] || []) counts[id] = (counts[id] || 0) + 1;
  }
  const ids = Object.keys(counts)
    .sort((a, b) => counts[b] - counts[a] || a.localeCompare(b))
    .slice(0, 6);
  const compares = COMPARE_HUB.filter((c) => list.some((p) => `/${p.slug}/` === c.href)).slice(0, 3);
  if (!ids.length && !compares.length) return '';
  const calcLinks = ids
    .map((id) => `<a href="/tools/${id.replace(/^calc-/, '')}/">${esc(CALC_LABELS[id] || id)}</a>`)
    .join('\n    ');
  const cmpLinks = compares.map((c) => `<a href="${c.href}">${esc(c.title)}</a>`).join('\n    ');
  return `<section class="cat-quick" aria-label="이 주제의 계산기와 비교표" data-cat-quick>
    ${
      ids.length
        ? `<p class="cat-quick-row"><span class="cat-quick-label">계산기</span>\n    ${calcLinks}</p>`
        : ''
    }
    ${
      cmpLinks
        ? `<p class="cat-quick-row"><span class="cat-quick-label">비교표</span>\n    ${cmpLinks}</p>`
        : ''
    }
  </section>`;
}

function calcBarHtml(post) {
  const ids = CALC_PROMOS[post.slug];
  if (!ids || !ids.length) return '';
  const id = ids[0];
  return `<aside class="calc-bar" data-calc-bar data-slug="${esc(post.slug)}" hidden aria-label="관련 계산기 추천">
    <p class="calc-bar-text"><strong>이 글의 숫자</strong><span class="calc-bar-name">, ${esc(CALC_LABELS[id] || '계산기')}</span> 계산기로 확인</p>
    <a class="calc-bar-link" href="/tools/${id.replace(/^calc-/, '')}/">계산기 열기 <span aria-hidden="true">→</span></a>
    <button type="button" class="calc-bar-close" data-calc-bar-close aria-label="계산기 추천 닫기">×</button>
  </aside>`;
}

/* 글 읽기 도구: 글자 크기, 인쇄·PDF, 링크 복사 */
function readToolsHtml() {
  return `<div class="read-tools" role="group" aria-label="읽기 도구">
    <span class="read-tools-label">읽기 도구</span>
    <button class="tool-btn" type="button" data-font-size aria-pressed="false" title="본문 글자를 크게 봅니다">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 19 9.5 5h1.6L16.6 19M6.2 14.4h8.2M16.5 19l3.2-8h1.1l3.2 8M17.9 16.4h5.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span>글자 크게</span>
    </button>
    <button class="tool-btn" type="button" data-print title="인쇄하거나 PDF로 저장합니다">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 9V4h10v5M7 18H4v-7h16v7h-3M7 14h10v6H7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span>인쇄·PDF</span>
    </button>
    <button class="tool-btn" type="button" data-copy-link title="이 글 주소를 복사합니다">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M10 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7L11.3 6.6M14 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.3-1.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span>링크 복사</span>
    </button>
  </div>`;
}

/* 모바일에서 본문 목차를 접었다 펼 수 있는 서랍 */
function tocDrawerHtml(headings) {
  return `<button class="toc-fab" type="button" data-toc-open aria-controls="toc-drawer" aria-expanded="false">
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M4 7h16M4 12h11M4 17h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
    <span>목차</span>
  </button>
  <div class="toc-drawer" id="toc-drawer" hidden>
    <div class="toc-drawer-backdrop" data-toc-close></div>
    <div class="toc-drawer-panel" role="dialog" aria-modal="true" aria-labelledby="toc-drawer-title">
      <div class="toc-drawer-head">
        <p id="toc-drawer-title">이 글의 목차</p>
        <button class="toc-drawer-close" type="button" data-toc-close aria-label="목차 닫기">×</button>
      </div>
      <ol>
        ${headings.map((h) => `<li><a href="#${h.id}">${inline(h.text)}</a></li>`).join('\n        ')}
      </ol>
    </div>
  </div>`;
}

/* 같은 주제 안에서 앞뒤 글로 이어지는 링크. posts는 최신순 정렬이라 이전 글이 더 최신이다. */
function prevNextHtml(prev, next) {
  if (!prev && !next) return '';
  return `<nav class="post-neighbors" aria-label="앞뒤 글">
  ${prev ? `<a class="neighbor is-prev" href="/${prev.slug}/" rel="prev">
    <span class="neighbor-kicker">이전 글</span>
    <strong>${esc(prev.title)}</strong>
  </a>` : '<span class="neighbor is-empty" aria-hidden="true"></span>'}
  ${next ? `<a class="neighbor is-next" href="/${next.slug}/" rel="next">
    <span class="neighbor-kicker">다음 글</span>
    <strong>${esc(next.title)}</strong>
  </a>` : '<span class="neighbor is-empty" aria-hidden="true"></span>'}
</nav>`;
}

function breadcrumbHtml(items) {
  return `<nav class="crumbs" aria-label="위치">
    ${items
      .map((it, idx) =>
        idx === items.length - 1
          ? `<spann>${esc(it.name)}</span>`
          : `<a href="${it.url}">${esc(it.name)}</a><span class="sep" aria-hidden="true">/</span>`
      )
      .join('')}
  </nav>`.replace(/<spann>/g, '<span>');
}

function breadcrumbLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: it.name,
      item: `${SITE_URL}${it.url}`
    }))
  };
}

const publisherLd = {
  '@type': 'Organization',
  name: config.name,
  url: `${SITE_URL}/`,
  logo: {
    '@type': 'ImageObject',
    url: `${SITE_URL}${config.logo || '/assets/logo.png'}`,
    width: config.logoSize || 512,
    height: config.logoSize || 512
  }
};

const itemListLd = (list, name) => ({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name,
  numberOfItems: list.length,
  itemListOrder: 'https://schema.org/ItemListOrderDescending',
  itemListElement: list.map((p, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: p.title,
    url: `${SITE_URL}/${p.slug}/`
  }))
});

/* ------------------------------------------------------- 통합 검색 페이지 */

// 계산기 9종을 검색 결과에 바로 노출하기 위한 목록(제목·설명·찾을 낱말).
const CALC_SEARCH = [
  ['calc-take_home', '2026~2027 연봉 실수령액 시뮬레이터', '4대보험·소득세·지방소득세, 2026 vs 2027 비교, 한계 실수령률', '연봉 월급 실수령 실수령액 4대보험 국민연금 건강보험 장기요양 고용보험 소득세 지방소득세 비과세 식대 부양가족 자녀 연금저축 IRP'],
  ['calc-buy_vs_rent', '매매 vs 전세 vs 월세 3-way 총비용 시뮬레이터', '취득세·주담대 이자·보유세·집값 변동 vs 전세대출·월세 세액공제, 중개보수 포함', '매매 전세 월세 내집마련 취득세 생애최초 보유세 재산세 주담대 이자소득공제 집값 상승률 기회비용 3way 손익분기 중개보수 복비'],
  ['calc-health_insurance', '건강보험 피부양자 탈락·지역가입자 vs 임의계속가입', '소득 2,000만원·재산 과표 5.4억원 판정, 소득월액 7.19%·재산 211.5원', '건강보험 건보료 피부양자 지역가입자 임의계속가입 소득월액 재산 과표 재산보험료 장기요양 퇴직 건강보험료 주택금융부채'],
  ['calc-jeonse_loan', '버팀목(일반·청년·신혼) vs 시중은행 전세대출 비교', '소득 5,000만·순자산 3.45억·보증금 3억 자격 판정, 연 1.9~3.5% 금리와 한도', '버팀목 전세대출 청년버팀목 신혼부부버팀목 전세자금대출 주택도시기금 기금e든든 전세대출 금리 전세대출 한도 순자산 보증금 임차보증금'],
  ['calc-dsr_limit', '스트레스 DSR 3단계 · 주담대 최대 한도', '수도권 3.0%·지방 0.75% 가산, DSR 40·50% 한도와 월 상환액', '스트레스DSR DSR 주담대 주택담보대출 한도 수도권 규제지역 지방 변동 혼합형 주기형 연봉 소득 원리금균등 원금균등 LTV'],
  ['calc-card', '신용·체크카드 소득공제', '25% 문턱, 2026년 자녀 수별 기본한도(350만·400만원), 전통시장·대중교통 추가한도', '카드 소득공제 체크카드 현금영수증 전통시장 대중교통 연말정산 자녀 자녀수 한도 350 400'],
  ['calc-pension', '연금저축·IRP 세액공제', '16.5%·13.2%, 600만·900만원 한도', '연금저축 IRP 세액공제 900만 600만 환급'],
  ['calc-hometown', '고향사랑기부 세액공제·답례품', '10만원 전액, 20만원 44%, 답례품 30%', '고향사랑 기부 답례품 세액공제 10만원 20만원'],
  ['calc-cartax', '자동차세 연납 할인', '1·3·6·9월 시기별 공제액과 납부액', '자동차세 연납 1월 3월 6월 9월 지방세'],
  ['calc-irp', 'IRP 연금수령 감면·연금수령한도', '연차별 한도와 퇴직소득세 30·40·50% 감면', 'IRP 연금수령한도 퇴직소득세 감면 퇴직연금'],
  ['calc-unemployment', '실업급여(구직급여) 예상 수급액', '2027년 하한·상한과 소정급여일수 120~270일', '실업급여 구직급여 소정급여일수 고용보험 2027'],
  ['calc-jeonse_vs_rent', '전세 vs 월세 2년 총비용 시뮬레이터', '전세대출 이자·보증료·기회비용 vs 월세 세액공제', '전세 월세 전세대출 보증료 기회비용 세액공제'],
  ['calc-refinance', '주담대 갈아타기 손익분기 시뮬레이터', '중도상환수수료·부대비용 회수 개월, 은행 프리셋', '주담대 대환 갈아타기 중도상환수수료 금리 부대비용'],
  ['calc-severance_tax', '퇴직금 · 퇴직소득세 실수령액 & IRP 연금 수령 절세', '근속연수공제·환산급여공제 5단계, 30·40·50% 감면과 절세액', '퇴직금 퇴직소득세 퇴직연금 IRP 연금수령 감면 근속연수공제 환산급여공제 세후 실수령액 절세 연금소득세'],
  ['calc-parental_leave', '육아휴직 급여 · 6+6 부모육아휴직제 실수령액', '본인·배우자 통상임금과 휴직 개월 수, 250·200·160만원 상한과 6+6 450만원', '육아휴직 육아휴직급여 6+6 부모육아휴직제 부모함께육아휴직제 한부모 통상임금 사후지급금 배우자출산휴가 출산휴가 육아수당'],
  ['calc-gift_tax', '증여세 · 혼인·출산 공제 & 가족 간 차용증(4.6%) 비교', '배우자 6억·자녀 5,000만·미성년 2,000만원 공제, 무이자 2억 1,739만원, 원천징수 27.5%', '증여세 증여재산공제 차용증 적정이자율 4.6% 무이자 1,000만원 혼인출산공제 신고세액공제 원천징수 가족간계좌이체 대여'],
  ['calc-capital_gains', '1세대 1주택 양도소득세 · 장기보유특별공제', '12억원 초과분 과세, 보유·거주 연 4% 최대 80%, 2028년·2029년 개편 비교', '양도소득세 양도세 장기보유특별공제 장특공 1세대1주택 12억 고가주택 거주 보유 취득세 필요경비 기본세율 2029 장기거주소득공제 공제한도']
];

const SEARCH_SUGGEST = ['연말정산', '실수령', '양도세', '퇴직연금', '건보료', '전세보증금'];

function searchPageBody(posts, faqGroups, faqTotal) {
  const q = (s) => esc(String(s).toLowerCase());
  const calcItems = CALC_SEARCH.map(
    ([id, title, desc, kw]) => `<li class="search-hit" data-search-item data-kind="calc" data-q="${q(
      [title, desc, kw, '계산기'].join(' ')
    )}">
      <a href="/tools/${id.replace(/^calc-/, '')}/"><span class="search-kind">계산기</span><strong data-mark>${esc(title)}</strong><span class="search-hit-desc">${esc(desc)}</span></a>
    </li>`
  ).join('\n');

  // 글 항목의 숨은 검색어(태그·동의어·소제목)는 HTML에 넣지 않는다.
  // 검색 입력이 시작되면 /search-index.json(모달 검색이 쓰는 같은 색인)을 받아 붙인다.
  const postItems = posts
    .map((p) => {
      return `<li class="search-hit" data-search-item data-kind="post">
      <a href="/${p.slug}/"><span class="search-kind">글</span><strong data-mark>${esc(p.title)}</strong><span class="search-hit-desc">${esc(p.description)}</span><span class="search-hit-meta">${esc(p.categoryName)} · ${formatKoDate(p.date)}</span></a>
    </li>`;
    })
    .join('\n');

  const faqItems = faqGroups
    .flatMap((g) => g.items)
    .map((item) => {
      // 질문·답·글 제목은 화면에 보이는 글자를 그대로 검색 대상으로 읽는다. 글 주제(data-cat 속성)는
      // 검색 입력 때 /search-index.json의 c(글 항목과 같은 색인)에서 붙인다. '질문' 배지와 '에서 확인'은
      // style.css(::before·::after)가 그려 HTML에서 반복 글자를 덜어낸다(74차 — 270KB 상한 여유).
      return `<li class="search-hit is-faq" data-search-item data-kind="faq">
      <details><summary data-mark>${esc(item.q)}</summary>
        <p>${inline(item.a)}</p>
        <p class="search-hit-meta"><a href="/${item.post.slug}/">${esc(item.post.title)}</a></p>
      </details>
    </li>`;
    })
    .join('\n');

  return `<div class="wrap page search-page" data-search-page>
  ${breadcrumbHtml([
    { name: '홈', url: '/' },
    { name: '통합 검색', url: '/search/' }
  ])}
  <header class="page-head">
    <p class="kicker">통합 검색</p>
    <h1>글 ${posts.length}편, 계산기 17종, 질문 ${faqTotal}개를 한 번에</h1>
    <p class="lead">제목·소제목·태그·본문 질문까지 한 화면에서 찾습니다. '종소세'처럼 줄여 써도 '종합소득세' 글과 계산기를 함께 보여 주고, 질문은 답을 펼쳐 그 자리에서 읽을 수 있습니다. 검색어는 주소(?q=)에 남아 새로고침·공유·뒤로가기에도 유지됩니다.</p>
  </header>
  <form class="search-page-form" role="search" action="/search/" method="get" aria-label="통합 검색">
    <div class="filter-row">
      <label class="filter-label" for="search-page-q">찾는 내용</label>
      <input id="search-page-q" name="q" type="search" placeholder="예: 실수령, 양도세, 퇴직연금, 건보료" autocomplete="off" aria-describedby="search-page-status">
      <button type="button" class="filter-clear" data-search-page-clear hidden>지우기</button>
    </div>
    <div class="filter-suggest">
      <span class="filter-suggest-label">많이 찾는 낱말</span>
      ${SEARCH_SUGGEST.map(
        (t) => `<button type="button" class="suggest-chip" data-search-page-suggest="${esc(t)}">${esc(t)}</button>`
      ).join('\n      ')}
    </div>
    <div class="recent-search" data-recent-search hidden>
      <span class="recent-label">최근 검색어</span>
      <div class="recent-chips" data-recent-chips></div>
      <button type="button" class="recent-clear" data-recent-clear>전체 삭제</button>
    </div>
    <p class="filter-status" id="search-page-status" role="status" aria-live="polite">글 ${posts.length}편 · 계산기 17종 · 질문 ${faqTotal}개</p>
  </form>
  <div class="search-empty" data-search-page-empty hidden>
    <p>맞는 결과가 없습니다. 낱말을 짧게 바꾸거나 아래 낱말로 찾아보세요.</p>
    <div class="filter-suggest-chips">
      ${SEARCH_SUGGEST.map(
        (t) => `<button type="button" class="suggest-chip" data-search-page-suggest="${esc(t)}">${esc(t)}</button>`
      ).join('\n      ')}
    </div>
  </div>
  <section class="search-group" data-search-group="calc" aria-labelledby="search-calc-title">
    <h2 id="search-calc-title">계산기 <span class="search-group-count" data-search-group-count>14</span></h2>
    <ul class="search-hits">${calcItems}</ul>
  </section>
  <section class="search-group" data-search-group="post" aria-labelledby="search-post-title">
    <h2 id="search-post-title">글 <span class="search-group-count" data-search-group-count>${posts.length}</span></h2>
    <ul class="search-hits">${postItems}</ul>
  </section>
  <section class="search-group" data-search-group="faq" aria-labelledby="search-faq-title">
    <h2 id="search-faq-title">자주 묻는 질문 <span class="search-group-count" data-search-group-count>${faqTotal}</span></h2>
    <ul class="search-hits">${faqItems}</ul>
  </section>
  <p class="note">찾는 내용이 없으면 <a href="/contact/">문의</a>로 알려 주세요. 글 전체 목록은 <a href="/posts/">전체 글</a>, 계산기는 <a href="/tools/">계산기 허브</a>에서도 볼 수 있습니다.</p>
</div>
<script type="application/json" id="sn-synonyms">${JSON.stringify(SYNONYM_GROUPS)}</script>`;
}

/* ------------------------------------------------------------------- build */

function build() {
  const started = Date.now();
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  const catBySlug = Object.fromEntries(config.categories.map((c) => [c.slug, c]));

  // posts
  const postsDir = path.join(ROOT, 'posts');
  const posts = fs
    .readdirSync(postsDir)
    .filter((f) => f.endsWith('.md'))
    .map((file) => {
      const raw = fs.readFileSync(path.join(postsDir, file), 'utf8');
      const { data, body } = parseFrontmatter(raw, file);
      const slug = data.slug || file.replace(/\.md$/, '');
      const rendered = renderMarkdown(body, { slug });
      const plain = body
        .replace(/[#>*`|_-]/g, ' ')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\s+/g, '');
      const category = catBySlug[data.category];
      if (!category) throw new Error(`알 수 없는 카테고리 '${data.category}' (${file})`);
      if (!data.title || !data.description || !data.date)
        throw new Error(`title/description/date가 필요합니다: ${file}`);
      return {
        ...data,
        slug,
        body,
        categorySlug: data.category,
        categoryName: category.name,
        file,
        html: rendered.html,
        headings: rendered.headings,
        charCount: plain.length,
        themes: themesFor(slug),
        reading: Math.max(1, Math.round(plain.length / 550)),
        // 검색·목록 필터가 동의어로도 찾을 수 있게, 본문에 없는 같은 묶음 낱말을 따로 둔다.
        syn: synonymExtras(
          [data.title, data.description, (data.tags || []).join(' '), category.name, body].join(' ')
        ).join(' ')
      };
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.title.localeCompare(b.title, 'ko')));

  if (!posts.length) throw new Error('posts/에 글이 없습니다.');

  const bySlug = Object.fromEntries(posts.map((p) => [p.slug, p]));
  const hrefs = [];

  // 카드와 목록에 노출한 태그를 여러 글이 같이 쓰는 것부터 보여 주기 위해 전체 글에서 횟수를 센다.
  TAG_COUNTS = new Map();
  for (const p of posts) {
    for (const t of p.tags || []) TAG_COUNTS.set(t, (TAG_COUNTS.get(t) || 0) + 1);
  }

  // --- home
  // 글 frontmatter의 deadline/deadline_label에서 다가오는 마감만 모아 홈 상단을 만든다.
  // 날짜가 지난 글은 빌드할 때 자동으로 빠지므로, 지난 안내가 홈에 남지 않는다.
  // deadline_kind: schedule은 고시 기한·제도 시행일처럼 독자가 그 날까지 해야 할 일이
  // 아닌 국가 절차 일정이다(56차). '지금 챙길 마감'·'가장 가까운 마감'·마감 임박순에서 뺀다.
  // 81차: 같은 마감을 다루는 글이 둘 이상일 때(예: 1/25 부가세 — 1월 달력 글과 부가세 글,
  // 5/31 종합소득세 — 프리랜서 글 두 편, 12/31 연금저축·IRP — 연금저축 글과 퇴직연금 글) 홈 판에
  // 같은 마감이 두 번 실리지 않도록, 대표 글이 아닌 글에 frontmatter `deadline_board: false`를 둔다.
  // 그 글의 마감 배지·목록 정렬·다른 글의 '가장 가까운 마감' 계산은 그대로 둔다.
  const deadlineMap = new Map();
  for (const p of posts) {
    if (!p.deadline || p.deadline < TODAY || p.deadline_kind === 'schedule') continue;
    if (p.deadline_board === 'false') continue;
    if (!deadlineMap.has(p.deadline)) deadlineMap.set(p.deadline, []);
    deadlineMap.get(p.deadline).push(p);
  }
  const upcomingGroups = Array.from(deadlineMap.entries())
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([date, items]) => ({ date, items }));
  const firstGroup = upcomingGroups[0];
  const upcomingTotal = upcomingGroups.reduce((n, g) => n + g.items.length, 0);
  // 마감 건수 텍스트("마감 26건"·"12월 31일 마감 12건부터")도 방문 시점에 다시 세도록 날짜별 건수를 싣는다(64차).
  DEADLINE_GROUPS = upcomingGroups.map((g) => ({ date: g.date, n: g.items.length }));
  const benefitCount = posts.filter((p) => p.categorySlug === 'benefit').length;
  // 홈 '선별 글': 마감이 가까운 시즌 글을 먼저, 그다음 최근 확인 글. 중복 없이 8편.
  const seasonalPicks = upcomingGroups.flatMap((g) => g.items).slice(0, 3);
  const homePicks = [];
  for (const p of [...seasonalPicks, ...posts]) {
    if (homePicks.length >= 8) break;
    if (!homePicks.some((x) => x.slug === p.slug)) homePicks.push(p);
  }
  // 행동별 진입 카드의 부제 — 계산으로 채운다(숫자를 손으로 적지 않는다).
  const actionDeadline = firstGroup
    ? `<span data-deadline-first>${monthDay(firstGroup.date)} 마감 ${firstGroup.items.length}건부터 · <span class="dday" data-deadline="${firstGroup.date}">D-${daysUntil(firstGroup.date)}</span></span>`
    : '이번 달에 끝나는 마감이 없습니다';
  // 85차(2026-12-22): AdSense '가치가 별로 없는 콘텐츠' 대응 — 첫 화면의 주인공을 '계산기·비교 도구'로 바꾼다.
  // 공식 산식으로 만든 계산기 17종이 이 사이트의 대체 불가능한 자산이므로, 히어로 → 계산기 12선 →
  // A vs B 비교표 → 마감판 → 가이드 순으로 둔다(기존: 히어로 → 행동 카드 → 마감판 → 가이드 → 주요 계산기(하단)).
  const HOME_CALC_SLUGS = [
    'take_home',
    'card',
    'pension',
    'capital_gains',
    'hometown',
    'jeonse_vs_rent',
    'buy_vs_rent',
    'jeonse_loan',
    'severance_tax',
    'unemployment',
    'refinance',
    'health_insurance'
  ];
  const homeCalcs = HOME_CALC_SLUGS.map((slug) => toolsPage.CALCS.find((c) => c.slug === slug)).filter(Boolean);
  // 88차(B-2723): A vs B 비교표 8종은 lib/compare-hub.js 단일 출처 — 홈·/posts/·/tools/ 허브가 함께 쓴다.
  const homeCompareHtml = compareHubSection({
    id: 'home-compare-title',
    note: '이름이 비슷해 헷갈리는 두 제도를 같은 조건에 놓고 차이를 계산한 글입니다. 표를 본 뒤 계산기로 내 경우를 확인합니다.',
    moreHref: '/category/tax/',
    moreLabel: '비교 글 전체'
  });
  const homeBody = `
<section class="hero">
  <div class="wrap">
    <p class="kicker">생활경제 계산기 ${toolsPage.CALCS.length}종 · 공식 자료 비교표 · ${Number(TODAY.slice(0, 4))}년 ${Number(TODAY.slice(5, 7))}월 업데이트</p>
    <h1>세금·지원금·대출,<br><em>내 숫자로 계산하고 비교합니다.</em></h1>
    <p class="lead">실속노트는 국세청·금융위원회·지자체 공고에서 확인한 산식으로 생활경제 계산기 ${toolsPage.CALCS.length}종을 만들고, 헷갈리는 제도는 같은 조건의 표로 비교합니다. 계산은 브라우저 안에서만 하고, 글마다 확인한 날짜와 공식 출처를 남깁니다.</p>
    <div class="hero-search">
      <button class="hero-search-btn" type="button" data-search-open>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16.5 16.5 21 21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <span>궁금한 제도·금액으로 찾기<span class="hs-ex"> — 예: 연말정산, 전세보증금</span></span>
        <kbd aria-hidden="true">/</kbd>
      </button>
    </div>
    <div class="hero-cta">
      <a class="btn" href="/tools/">계산기 ${toolsPage.CALCS.length}종 바로 쓰기</a>
      ${
        firstGroup
          ? `<a class="btn ghost" href="/posts/?sort=deadline" data-deadline-total="button" data-post-count="${posts.length}">마감 ${upcomingTotal}건 보기</a>`
          : `<a class="btn ghost" href="/posts/">글 ${posts.length}편 보기</a>`
      }
      <a class="btn ghost" href="/about/">확인하는 방식</a>
    </div>
    <dl class="hero-facts">
      <div>
        <dt>계산기</dt>
        <dd><span>${toolsPage.CALCS.length}종</span> — 연봉 실수령액·카드 소득공제·양도세·전세 vs 월세</dd>
      </div>
      <div>
        <dt>비교표</dt>
        <dd><span>같은 조건</span>에서 매매·전세·월세, 정책대출과 퇴직연금을 나란히</dd>
      </div>
      <div>
        <dt>출처</dt>
        <dd>법령·국세청·금융위·지자체 공고 <span>원문 링크</span>와 확인일</dd>
      </div>
      <div>
        <dt>계산 방식</dt>
        <dd>입력값은 서버로 보내지 않고 <span>브라우저에서만</span> 계산</dd>
      </div>
    </dl>
  </div>
</section>

<section class="wrap section home-tools" aria-labelledby="home-tools-title">
  <div class="section-head">
    <h2 id="home-tools-title">먼저 계산해 보세요 — 계산기 ${toolsPage.CALCS.length}종</h2>
    <a class="more" href="/tools/">계산기 전체</a>
  </div>
  <p class="section-note">공식 산식에 내 숫자를 넣으면 바로 결과가 나옵니다. 각 계산기 아래 '계산 방법과 근거'에 조문과 계산식을 펼쳐 두었습니다.</p>
  <div class="calc-hub-grid">
    ${homeCalcs
      .map(
        (c) => `<a class="calc-hub-card" href="/tools/${c.slug}/">
      <strong>${esc(c.name)}</strong>
      <span>${esc(c.line)}</span>
      <em>계산기 열기 →</em>
    </a>`
      )
      .join('\n    ')}
  </div>
  <p class="section-foot"><a class="btn ghost" href="/tools/">계산기 ${toolsPage.CALCS.length}종 모두 보기 <span aria-hidden="true">→</span></a></p>
</section>

${homeCompareHtml}

<section class="wrap section home-deadlines" data-deadline-section>
  <div class="section-head">
    <h2>지금 챙길 마감</h2>
    <a class="more" href="/posts/?sort=deadline">마감 임박순 전체</a>
  </div>
  <p class="section-note">신청이 끝나는 것과 이미 받은 돈을 써야 하는 것이 섞여 있습니다. 날짜가 지난 마감은 목록에서 자동으로 빠지고, 다음 마감이 빈자리를 채웁니다.</p>
  <ul class="deadline-board" data-deadline-board>
    ${upcomingGroups
      .reduce((acc, g) => acc.concat(g.items.map((post) => ({ post, date: g.date }))), [])
      .map(
        ({ post, date }, i) => `<li data-deadline-item="${date}"${i < 4 ? '' : ' hidden'}>
      <a href="/${post.slug}/">
        <span class="deadline-cat">${esc(post.categoryName)}</span>
        <span class="deadline-label">${esc(post.deadline_label || post.title)}</span>
        <span class="deadline-date">${monthDay(date)} 마감 <span class="dday${daysUntil(date) <= 7 ? ' is-soon' : ''}" data-deadline="${date}">D-${daysUntil(date)}</span></span>
      </a>
    </li>`
      )
      .join('\n    ')}
  </ul>
</section>

<section class="wrap section home-actions">
  <div class="section-head">
    <h2>어디서부터 볼까요</h2>
    <span class="section-sub">목적을 고르면 바로 그 글로 갑니다</span>
  </div>
  <div class="action-grid">
    <a class="action-card" href="/tools/">
      <span class="action-kicker">계산기 ${toolsPage.CALCS.length}종</span>
      <strong>내 세금·대출 계산하기</strong>
      <span>연봉 실수령액부터 카드 소득공제·양도세·퇴직소득세까지 숫자 몇 개로 계산합니다.</span>
    </a>
    <a class="action-card" href="/category/benefit/">
      <span class="action-kicker">지원금·환급금 ${benefitCount}편</span>
      <strong>내가 받을 돈 찾기</strong>
      <span>신청 기간이 정해진 지원금과 환급금. 대상·금액·신청 창구를 표로 정리했습니다.</span>
    </a>
    <a class="action-card" href="/posts/?sort=deadline">
      <span class="action-kicker" data-deadline-total="kicker">마감 ${upcomingTotal}건</span>
      <strong>이번 달 마감 확인</strong>
      <span>${actionDeadline}</span>
    </a>
    <a class="action-card" href="/hidden-money-official-channels/">
      <span class="action-kicker">숨은 돈</span>
      <strong>잊고 있는 돈 찾기</strong>
      <span>숨은 보험금·카드포인트·잠자는 계좌를 공식 창구에서 확인하는 순서.</span>
    </a>
  </div>
</section>

<section class="wrap section">
  <div class="section-head">
    <h2>주제별 가이드</h2>
    <a class="more" href="/posts/">글 ${posts.length}편 전체</a>
  </div>
  <div class="cat-grid">
    ${config.categories
      .map(
        (c) => `<a class="cat-card" href="/category/${c.slug}/">
      <strong>${esc(c.name)}</strong>
      <span>${esc(c.desc)}</span>
      <em>${posts.filter((p) => p.categorySlug === c.slug).length}편</em>
    </a>`
      )
      .join('\n    ')}
  </div>
</section>

<section class="wrap section">
  <div class="section-head">
    <h2>선별 글</h2>
    <a class="more" href="/posts/">전체 글 ${posts.length}편 보기</a>
  </div>
  <p class="section-note">마감이 가까운 글부터, 이어서 최근에 확인한 글을 골랐습니다.</p>
  <div class="cards">
    ${homePicks.map((p) => postCard(p, false, 3)).join('\n    ')}
  </div>
  <p class="section-foot"><a class="btn ghost" href="/posts/">글 ${posts.length}편 모두 보기 <span aria-hidden="true">→</span></a></p>
</section>

<section class="wrap section principles">
  <div class="section-head"><h2>이 사이트가 숫자를 다루는 방식</h2></div>
  <ol class="principles-list">
    <li><strong>출처를 먼저 봅니다.</strong> 법 조문, 국세청·금융위원회·지자체 공고, 공식 요금 안내를 확인하고 글 끝에 남깁니다.</li>
    <li><strong>날짜와 계산을 적습니다.</strong> 글마다 확인일을 남기고, "많이 돌려받는다" 대신 어떤 금액에 어떤 비율을 곱해 얼마가 되는지 씁니다.</li>
    <li><strong>계산기는 같은 산식으로 만듭니다.</strong> 글에 적은 공식·조문을 그대로 계산기 코드로 옮기고, 배포 전마다 자동 테스트로 결과를 대조합니다.</li>
    <li><strong>대신 신청해 드리지 않습니다.</strong> 신청 창구와 순서만 안내합니다. 수수료를 받고 대행하는 곳은 공식 창구가 아닙니다.</li>
  </ol>
  <p class="note">글을 만들고 확인하는 방식과 계산기 검증 절차, 공식 자료 이미지의 이용 조건, 최근 정정 기록은 <a href="/about/">소개</a>에 적었습니다. 다루지 못한 제도나 지역별로 다른 내용은 <a href="/contact/">문의</a>로 알려 주시면 확인해 반영합니다.</p>
</section>
`;
  hrefs.push('/');

  writeFile(
    'index.html',
    layout({
      title: config.title,
      description: config.description,
      canonical: `${SITE_URL}/`,
      body: homeBody,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: config.name,
          url: `${SITE_URL}/`,
          description: config.description,
          inLanguage: 'ko-KR',
          publisher: publisherLd,
          // 사이트 내 검색은 통합 검색 페이지가 결과를 보여 준다.
          potentialAction: {
            '@type': 'SearchAction',
            target: {
              '@type': 'EntryPoint',
              urlTemplate: `${SITE_URL}/search/?q={search_term_string}`
            },
            'query-input': 'required name=search_term_string'
          }
        },
        itemListLd(homePicks, '선별 글')
      ]
    })
  );

  // --- posts index
  const filterChips = config.categories
    .map(
      (c) =>
        `<button type="button" class="fchip" data-cat="${c.slug}" aria-pressed="false">${esc(c.short)} <span>${posts.filter((p) => p.categorySlug === c.slug).length}</span></button>`
    )
    .join('\n      ');
  const postsBody = `
<div class="wrap page">
  <header class="page-head">
    <p class="kicker">전체 글</p>
    <h1>${posts.length}편의 생활경제 정리</h1>
    <p class="lead">최근에 확인한 순서대로 정리했습니다. 정렬을 '마감 임박순'으로 바꾸면 마감이 가까운 글부터, '짧은 글 먼저'로 바꾸면 짧게 읽을 글부터 볼 수 있습니다. 검색어와 겹치는 부분은 결과에서 표시됩니다. 각 글에는 확인한 날짜와 공식 출처가 들어 있습니다.</p>
  </header>
  ${compareHubSection({
    id: 'posts-compare-title',
    note: '목록 아래로 내려가기 전에, 이름이 비슷해 헷갈리는 제도를 같은 조건에서 비교한 표 8종을 먼저 볼 수 있습니다. 표를 본 뒤 계산기로 내 경우를 확인합니다.',
    className: 'hub-compare compare-hub'
  })}
  <form class="post-filter" role="search" aria-label="글 찾기">
    <div class="filter-row">
      <label class="filter-label" for="post-q">찾는 내용</label>
      <input id="post-q" name="q" type="search" placeholder="예: 연말정산, 전세보증금, 카드포인트" autocomplete="off" aria-describedby="filter-status">
      <button type="button" class="filter-clear" data-clear hidden>지우기</button>
      ${sortControl('post-sort')}
    </div>
    <div class="filter-suggest" data-suggest-row>
      <span class="filter-suggest-label">많이 찾는 낱말</span>
      ${suggestChipsHtml(LIST_SUGGEST, 'list')}
      <a class="suggest-chip is-hub" href="/tools/">계산기 <span aria-hidden="true">→</span></a>
    </div>
    <div class="filter-chips theme-chips" role="group" aria-label="상황별 빠른 찾기">
      <button type="button" class="fchip is-on" data-theme="all" aria-pressed="true">상황 전체 <span>${posts.length}</span></button>
      ${THEMES.map(
        (t) =>
          `<button type="button" class="fchip" data-theme="${t.key}" aria-pressed="false" title="${esc(t.desc)}">${esc(t.label)} <span>${posts.filter((p) => p.themes.indexOf(t.key) > -1).length}</span></button>`
      ).join('\n      ')}
    </div>
    <div class="filter-chips" role="group" aria-label="주제로 좁히기">
      <button type="button" class="fchip is-on" data-cat="all" aria-pressed="true">전체 <span>${posts.length}</span></button>
      ${filterChips}
    </div>
    ${tagFilterRow(posts)}
    <p class="filter-status" id="filter-status" role="status" aria-live="polite">${posts.length}편 모두 보는 중</p>
    <div class="filter-empty" hidden>
      <p>조건에 맞는 글이 없습니다. 낱말을 짧게 바꾸거나 주제를 '전체'로 돌려 보세요.</p>
      <p class="filter-suggest-label">이 낱말로 찾아보기</p>
      <div class="filter-suggest-chips">
        ${suggestChipsHtml(LIST_SUGGEST, 'list')}
      </div>
    </div>
  </form>
  <ul class="post-list">
    ${posts
      .map(
        (p) => `<li data-filter-item data-cat="${p.categorySlug}" data-tags="${esc((p.tags || []).join('|').toLowerCase())}" data-syn="${esc(p.syn || '')}" data-themes="${p.themes.join(' ')}" data-date="${p.date}" data-chars="${p.charCount}" data-deadline="${p.deadline && p.deadline >= TODAY && p.deadline_kind !== 'schedule' ? p.deadline : ''}">
      <a href="/${p.slug}/">
        <span class="post-list-top"><span class="chip">${esc(p.categoryName)}</span>${deadlineBadge(p)}</span>
        <strong>${esc(p.title)}</strong>
        <span class="post-list-desc">${esc(p.description)}</span>
        <span class="post-list-meta"><time datetime="${p.date}">${formatKoDate(p.date)}</time> · ${p.reading}분 · ${p.charCount.toLocaleString('ko-KR')}자</span>
      </a>
      ${cardTags(p)}
    </li>`
      )
      .join('\n    ')}
  </ul></div>
<script type="application/json" id="sn-synonyms">${JSON.stringify(SYNONYM_GROUPS)}</script>`;
  writeFile(
    'posts/index.html',
    layout({
      title: `전체 글 | ${config.name}`,
      description: `실속노트에 올라온 생활경제 글 전체 목록입니다. 연말정산, 지원금, 숨은 환급금, 카드포인트, 통신비와 구독료를 공식 자료로 확인해 정리한 글을 최근 확인 순서대로 모았습니다. 각 글에는 확인한 날짜와 공식 출처가 들어 있습니다.`,
      canonical: `${SITE_URL}/posts/`,
      body: postsBody,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: '전체 글',
          url: `${SITE_URL}/posts/`,
          isPartOf: { '@type': 'WebSite', name: config.name, url: `${SITE_URL}/` }
        },
        itemListLd(posts, '전체 글')
      ]
    })
  );
  hrefs.push('/posts/');

  // --- categories
  for (const cat of config.categories) {
    const list = posts.filter((p) => p.categorySlug === cat.slug);
    // 카테고리 안에서 다시 좁힐 수 있도록, 이 주제에서 두 편 이상 겹치는 태그만 칩으로 보여 준다.
    const tagStats = new Map();
    for (const p of list) {
      for (const t of p.tags || []) tagStats.set(t, (tagStats.get(t) || 0) + 1);
    }
    const tagChips = Array.from(tagStats.entries())
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'))
      .slice(0, 8);
    const categoryFilter = list.length
      ? `<form class="post-filter" role="search" aria-label="${esc(cat.name)} 글 찾기">
    <div class="filter-row">
      <label class="filter-label" for="cat-q">이 주제에서 찾기</label>
      <input id="cat-q" type="search" placeholder="예: 월세, 연금저축, 자녀" autocomplete="off" aria-describedby="cat-status">
      <button type="button" class="filter-clear" data-clear hidden>지우기</button>
      ${sortControl('cat-sort')}
    </div>
    ${
      tagChips.length
        ? `<div class="filter-chips" role="group" aria-label="태그로 좁히기">
      <button type="button" class="fchip is-on" data-tag="all" aria-pressed="true">전체 <span>${list.length}</span></button>
      ${tagChips
        .map(
          ([t, n]) =>
            `<button type="button" class="fchip" data-tag="${esc(t)}" aria-pressed="false">${esc(t)} <span>${n}</span></button>`
        )
        .join('\n      ')}
    </div>`
        : ''
    }
    <p class="filter-status" id="cat-status" role="status" aria-live="polite">${list.length}편 모두 보는 중</p>
    <p class="filter-empty" hidden>조건에 맞는 글이 없습니다. 낱말을 짧게 바꾸거나 태그를 '전체'로 돌려 보세요.</p>
  </form>`
      : '';
    const body = `
<div class="wrap page">
  ${breadcrumbHtml([
    { name: '홈', url: '/' },
    { name: cat.name, url: `/category/${cat.slug}/` }
  ])}
  <header class="page-head">
    <p class="kicker">주제</p>
    <h1>${esc(cat.name)}</h1>
    <p class="lead">${esc(cat.desc)}</p>
  </header>
  ${categoryQuickHtml(cat, list)}
  ${categoryFilter}
  ${
    list.length
      ? `<div class="cards">${list.map((p) => postCard(p, true, 2)).join('\n')}</div>`
      : `<p class="note">이 주제의 글을 준비하고 있습니다.</p>`
  }
  ${categoryFaqSection(cat, list)}
</div>
<script type="application/json" id="sn-synonyms">${JSON.stringify(SYNONYM_GROUPS)}</script>`;
    const canonical = `${SITE_URL}/category/${cat.slug}/`;
    writeFile(
      `category/${cat.slug}/index.html`,
      layout({
        title: `${cat.name} 글 모음 | ${config.name}`,
        description: cat.metaDesc || cat.desc,
        canonical,
        body,
        active: cat.slug,
        jsonLd: [
          breadcrumbLd([
            { name: '홈', url: '/' },
            { name: cat.name, url: `/category/${cat.slug}/` }
          ]),
          {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: cat.name,
            url: canonical,
            isPartOf: { '@type': 'WebSite', name: config.name, url: `${SITE_URL}/` }
          },
          ...(list.length ? [itemListLd(list, cat.name)] : [])
        ]
      })
    );
    hrefs.push(`/category/${cat.slug}/`);
  }

  // --- FAQ hub: 글마다 붙은 '자주 묻는 질문'을 주제별로 모아 한 페이지에 둔다.
  // 글 하나에 3개까지만 옮기고, 전체 질문은 각 글에서 볼 수 있게 잇는다.
  const faqGroups = config.categories
    .map((cat) => {
      const items = [];
      for (const p of posts.filter((x) => x.categorySlug === cat.slug)) {
        for (const item of (p.faq || []).slice(0, 3)) items.push({ ...item, post: p });
      }
      return { cat, items };
    })
    .filter((g) => g.items.length);
  const faqTotal = faqGroups.reduce((n, g) => n + g.items.length, 0);
  const faqBody = `
<div class="wrap page faq-hub">
  ${breadcrumbHtml([
    { name: '홈', url: '/' },
    { name: '자주 묻는 질문', url: '/faq/' }
  ])}
  <header class="page-head">
    <p class="kicker">자주 묻는 질문</p>
    <h1>${posts.length}편에서 뽑은 질문 ${faqTotal}개</h1>
    <p class="lead">글마다 붙은 질문 가운데 많이 찾는 것을 주제별로 모았습니다. 낱말로 바로 찾고, 주제 칩으로 좁혀 보세요. 답을 펼쳐 보고, 더 자세한 계산과 표는 각 글에서 확인하세요. 각 글에는 그 글의 질문이 모두 들어 있습니다.</p>
  </header>
  <form class="faq-filter" role="search" aria-label="질문 찾기">
    <div class="faq-filter-row">
      <label class="filter-label" for="faq-q">질문 찾기</label>
      <input id="faq-q" name="q" type="search" placeholder="예: 월세, 중도상환, 전세보증금, 실업급여" autocomplete="off" aria-describedby="faq-status">
      <button type="button" class="filter-clear" data-clear hidden>지우기</button>
    </div>
    <div class="filter-chips" role="group" aria-label="주제로 좁히기">
      <button type="button" class="fchip is-on" data-faqcat="all" aria-pressed="true">전체 <span>${faqTotal}</span></button>
      ${faqGroups
        .map(
          (g) =>
            `<button type="button" class="fchip" data-faqcat="${g.cat.slug}" aria-pressed="false">${esc(g.cat.name)} <span>${g.items.length}</span></button>`
        )
        .join('\n      ')}
    </div>
    <p class="filter-status" id="faq-status" data-faq-status role="status" aria-live="polite">질문 ${faqTotal}개 모두 보는 중</p>
  </form>
  <p class="faq-empty" data-faq-empty hidden>조건에 맞는 질문이 없습니다. 낱말을 짧게 바꾸거나 주제를 '전체'로 돌려 보세요. <a href="/posts/">전체 글 ${posts.length}편에서 찾기</a></p>
  <nav class="faq-jump" aria-label="주제별 질문">
    ${faqGroups
      .map(
        (g) =>
          `<a class="fchip" href="#faq-${g.cat.slug}">${esc(g.cat.name)} <span>${g.items.length}</span></a>`
      )
      .join('\n    ')}
  </nav>
  ${faqGroups
    .map(
      (g) => `<section class="faq-group" id="faq-${g.cat.slug}" aria-labelledby="faq-${g.cat.slug}-title">
    <div class="section-head">
      <h2 id="faq-${g.cat.slug}-title">${esc(g.cat.name)} <span class="faq-count" data-faq-count>${g.items.length}개</span></h2>
      <a class="more" href="/category/${g.cat.slug}/">${posts.filter((p) => p.categorySlug === g.cat.slug).length}편 보기</a>
    </div>
    <div class="faq">
      ${g.items
        .map(
          (item) => `<details class="faq-item" data-faq-item data-faqcat="${g.cat.slug}">
        <summary><span class="faq-q">Q. ${escText(item.q)}</span></summary>
        <p>${inline(item.a)}</p>
        <p class="faq-src"><a href="/${item.post.slug}/">${esc(item.post.title)}</a>에서 확인</p>
      </details>`
        )
        .join('\n      ')}
    </div>
  </section>`
    )
    .join('\n  ')}
  <p class="faq-hub-more">찾는 질문이 없으면 <a href="/posts/">전체 글 ${posts.length}편</a>에서 낱말로 찾거나 <a href="/contact/">문의</a>로 알려 주세요.</p>
</div>`;
  // 질문 허브는 글별 FAQPage(77편 각각의 글에 있음)를 모아 보여 주는 목록이다. 같은 231문항·답을
  // 123KB FAQPage JSON-LD로 한 번 더 싣던 것을 74차에 걷어냈다 — FAQ 리치 결과는 Google이 정부·의료
  // 사이트로 제한해 노출 유형이 없고, 글별 구조화 데이터와 내용이 겹친다. BreadcrumbList·CollectionPage만 둔다.
  // 태그 사이 공백도 걷어낸다(/search/와 같은 방식 — 화면 글자는 그대로).
  writeFile(
    'faq/index.html',
    layout({
      title: `자주 묻는 질문 | ${config.name}`,
      description: `연말정산·지원금·카드포인트·고정지출 ${posts.length}편에서 뽑은 질문 ${faqTotal}개를 주제별로 모았습니다. 기한과 한도, 대상처럼 다시 찾는 질문을 펼쳐 보고 각 글의 계산 예시와 비교표로 이어집니다. 확인일과 출처는 글마다 남깁니다.`,
      canonical: `${SITE_URL}/faq/`,
      body: faqBody,
      active: 'faq',
      jsonLd: [
        breadcrumbLd([
          { name: '홈', url: '/' },
          { name: '자주 묻는 질문', url: '/faq/' }
        ]),
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: '자주 묻는 질문',
          url: `${SITE_URL}/faq/`,
          isPartOf: { '@type': 'WebSite', name: config.name, url: `${SITE_URL}/` }
        }
      ]
    }).replace(/>\s*\n\s*</g, '><')
  );
  hrefs.push('/faq/');

  // --- 통합 검색: 글·계산기·질문을 한 화면에서. 검색어는 ?q=로 남는다.
  // 태그 사이 공백만 걷어낸다(화면 글자는 그대로) — 질문 231개가 실려 270KB 상한에 바짝 닿는다(71차).
  // 74차: 질문 항목의 data-cat·배지 span·'에서 확인' 글자를 덜어 268→246KB로 줄였다(270KB 상한 여유).
  writeFile(
    'search/index.html',
    layout({
      title: `통합 검색 — 글 ${posts.length}편·계산기 17종·질문 ${faqTotal}개 | ${config.name}`,
      description: `실속노트의 글 ${posts.length}편, 계산기 17종, 자주 묻는 질문 ${faqTotal}개를 한 화면에서 찾습니다. 제목·소제목·태그·질문을 함께 뒤지고 동의어도 인식하며, 질문은 답을 펼쳐 바로 읽을 수 있습니다. 검색어는 주소에 남아 새로고침·공유에도 유지됩니다.`,
      canonical: `${SITE_URL}/search/`,
      body: searchPageBody(posts, faqGroups, faqTotal),
      active: 'search',
      // 81차: 통합 검색은 글 77편·질문 231개를 그대로 펼쳐 보여 주는 검색 도구 화면이다.
      // /faq/ 허브·글과 내용이 겹쳐 검색에 실릴 고유 페이지가 아니므로 noindex,follow로 두고
      // 사이트맵에서도 뺀다(주소는 그대로 살아 있고 검색 모달·검색 동작에 영향이 없다).
      noindex: true,
      jsonLd: [
        breadcrumbLd([
          { name: '홈', url: '/' },
          { name: '통합 검색', url: '/search/' }
        ]),
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: '통합 검색',
          url: `${SITE_URL}/search/`,
          inLanguage: 'ko-KR',
          description: `글 ${posts.length}편, 계산기 17종, 질문 ${faqTotal}개를 한 화면에서 찾습니다.`,
          isPartOf: { '@type': 'WebSite', name: config.name, url: `${SITE_URL}/` }
        }
      ]
    }).replace(/>\s*\n\s*</g, '><')
  );
  hrefs.push('/search/');

  // --- 계산기 허브: 글에서 확인한 공식 산식을 그대로 옮긴 4종 계산기.
  // 계산은 assets/tools.js가 브라우저 안에서만 하고, 입력값을 서버로 보내지 않는다.
  writeFile(
    'tools/index.html',
    layout({
      title: toolsPage.title,
      description: toolsPage.description,
      canonical: `${SITE_URL}/tools/`,
      body: toolsPage.body,
      active: 'tools',
      extraHead: `<script src="/assets/tools.js?v=${TOOLS_V}" defer></script>`,
      jsonLd: [
        breadcrumbLd([
          { name: '홈', url: '/' },
          { name: '계산기', url: '/tools/' }
        ]),
        {
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: '실속노트 생활경제 계산기',
          url: `${SITE_URL}/tools/`,
          description: toolsPage.description,
          inLanguage: 'ko-KR',
          applicationCategory: 'FinanceApplication',
          applicationSubCategory: '세금·생활경제 계산기',
          operatingSystem: '웹 브라우저',
          browserRequirements: 'JavaScript',
          isAccessibleForFree: true,
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
          featureList: toolsPage.features,
          publisher: publisherLd
        },
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: toolsPage.faq.map((item) => ({
            '@type': 'Question',
            name: item.q,
            acceptedAnswer: { '@type': 'Answer', text: item.a }
          }))
        }
      ]
    })
  );
  hrefs.push('/tools/');

  // --- 계산기 개별 페이지: 계산기 하나만 담아 가볍게(허브는 17종을 고르는 색인 역할만 한다).
  for (const calc of toolsPage.CALCS) {
    // 46차: 검색 노출이 잡힌 계산기는 제목·설명에 검색어와 실제 계산값을 넣는다(seoTitle·seoDesc).
    const toolTitle = `${calc.seoTitle || `${calc.name} 계산기`} | ${config.name}`;
    const toolDesc =
      calc.seoDesc || `${calc.desc} 입력한 값은 서버로 보내지 않고 브라우저 안에서만 계산합니다. 확인일 2026년 12월 14일.`;
    writeFile(
      `tools/${calc.slug}/index.html`,
      layout({
        title: toolTitle,
        description: toolDesc,
        canonical: `${SITE_URL}/tools/${calc.slug}/`,
        body: toolsPage.toolBody(calc.slug),
        active: 'tools',
        extraHead: `<script src="/assets/tools.js?v=${TOOLS_V}" defer></script>`,
        jsonLd: [
          breadcrumbLd([
            { name: '홈', url: '/' },
            { name: '계산기', url: '/tools/' },
            { name: calc.name, url: `/tools/${calc.slug}/` }
          ]),
          {
            '@context': 'https://schema.org',
            '@type': 'WebApplication',
            name: `실속노트 ${calc.name} 계산기`,
            url: `${SITE_URL}/tools/${calc.slug}/`,
            description: toolDesc,
            inLanguage: 'ko-KR',
            applicationCategory: 'FinanceApplication',
            applicationSubCategory: '세금·생활경제 계산기',
            operatingSystem: '웹 브라우저',
            browserRequirements: 'JavaScript',
            isAccessibleForFree: true,
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
            featureList: [`${calc.name} — ${calc.line}`],
            publisher: publisherLd
          },
          ...(calc.qa
            ? [
                {
                  '@context': 'https://schema.org',
                  '@type': 'FAQPage',
                  mainEntity: calc.qa.map(([q, a]) => ({
                    '@type': 'Question',
                    name: q,
                    acceptedAnswer: { '@type': 'Answer', text: a }
                  }))
                }
              ]
            : [])
        ]
      })
    );
    hrefs.push(`/tools/${calc.slug}/`);
  }

  // --- post pages
  const postIndex = new Map(posts.map((p, idx) => [p.slug, idx]));
  for (const post of posts) {
    const canonical = `${SITE_URL}/${post.slug}/`;
    const idx = postIndex.get(post.slug);
    const newerPost = idx > 0 ? posts[idx - 1] : null;
    const olderPost = idx < posts.length - 1 ? posts[idx + 1] : null;
    const crumbs = [
      { name: '홈', url: '/' },
      { name: post.categoryName, url: `/category/${post.categorySlug}/` },
      { name: post.title, url: `/${post.slug}/` }
    ];
    const related = posts
      .filter((p) => p.slug !== post.slug)
      .map((p) => {
        const shared = (p.tags || []).filter((t) => (post.tags || []).includes(t)).length;
        const sameCat = p.categorySlug === post.categorySlug ? 1 : 0;
        return { post: p, score: shared * 3 + sameCat };
      })
      .sort((a, b) => b.score - a.score || (a.post.date < b.post.date ? 1 : a.post.date > b.post.date ? -1 : 0))
      .slice(0, 3)
      .map((x) => x.post);

    const h2s = post.headings.filter(
      (h) => h.level === 2 && !/^(확인한 자료|함께 보면 좋은 글)$/.test(h.text.trim())
    );

    // 글을 다 읽은 뒤 바로 이어질 일: 이 글의 계산기와 가장 가까운 마감.
    const calcIds = CALC_PROMOS[post.slug] || [];
    const upcomingTotal = upcomingGroups.reduce((n, g) => n + g.items.length, 0);
    const nextGroupForPost = upcomingGroups[0];
    const postNextHtml =
      calcIds.length || nextGroupForPost
        ? `<aside class="post-next" aria-label="이 글을 읽은 뒤에 할 일">
    ${
      calcIds.length
        ? `<div class="post-next-col">
      <p class="post-next-kicker">이 글의 숫자로 계산하기</p>
      <ul class="post-next-list">
        ${calcIds
          .map(
            (id) =>
              `<li><a href="/tools/${id.replace(/^calc-/, '')}/">${esc(CALC_LABELS[id] || id)} <span aria-hidden="true">→</span></a></li>`
          )
          .join('\n        ')}
      </ul>
      <a class="post-next-more" href="/tools/">계산기 전체 보기</a>
    </div>`
        : ''
    }
    ${
      nextGroupForPost
        ? `<div class="post-next-col">
      <p class="post-next-kicker">가장 가까운 마감</p>
      <a class="post-next-deadline" href="/${nextGroupForPost.items[0].slug}/">
        <span class="post-next-date">${monthDay(nextGroupForPost.date)} 마감 <span class="dday${
            daysUntil(nextGroupForPost.date) <= 7 ? ' is-soon' : ''
          }" data-deadline="${nextGroupForPost.date}">D-${daysUntil(nextGroupForPost.date)}</span></span>
        <strong>${esc(nextGroupForPost.items[0].deadline_label || nextGroupForPost.items[0].title)}</strong>
        ${nextGroupForPost.items.length > 1 ? `<span class="post-next-sub">외 ${nextGroupForPost.items.length - 1}건</span>` : ''}
      </a>
      <a class="post-next-more" href="/posts/?sort=deadline" data-deadline-total="more">다가오는 마감 ${upcomingTotal}건, 임박한 순서로 보기 →</a>
    </div>`
        : ''
    }
  </aside>`
        : '';
    const toc =
      h2s.length >= 3
        ? `<nav class="toc" aria-label="글 목차">
      <div class="toc-head">
        <p class="toc-title">목차</p>
        <span class="toc-count">${h2s.length}개 항목</span>
      </div>
      <ol>
        ${h2s
          .map((h) => `<li><a href="#${h.id}">${inline(h.text)}</a></li>`)
          .join('\n        ')}
      </ol>
    </nav>`
        : '';

    const seoTitle =
      post.title.length + config.name.length + 3 <= 62
        ? `${post.title} | ${config.name}`
        : post.title;

    const keyPoints =
      post.key_points && post.key_points.length
        ? `<section class="key-points" aria-label="핵심 요약">
      <div class="key-points-head">
        <h2>${esc(post.summary_label || '3줄 요약')}</h2>
        <span class="key-points-date">${formatKoDate(post.updated || post.date)} 확인</span>
      </div>
      <ol>${post.key_points.map((k) => `<li>${inline(k)}</li>`).join('')}</ol>
    </section>`
        : '';

    const repImage = post.image
      ? /^https?:\/\//.test(post.image)
        ? post.image
        : `${SITE_URL}${post.image}`
      : undefined;
    const ogImage =
      repImage ||
      (fs.existsSync(path.join(ROOT, 'assets', 'og', `${post.slug}.png`))
        ? `${SITE_URL}/assets/og/${post.slug}.png`
        : undefined);

    const faqHtml =
      post.faq && post.faq.length
        ? `<section class="faq" aria-labelledby="faq-title">
  <h2 id="faq-title">자주 묻는 질문</h2>
  ${post.faq
    .map(
      (item) => `<div class="faq-item">
    <h3>Q. ${inline(item.q)}</h3>
    <p>${inline(item.a)}</p>
  </div>`
    )
    .join('\n  ')}
  <p class="faq-more"><a href="/faq/#faq-${post.categorySlug}">이 주제 질문 모아 보기</a></p>
</section>`
        : '';

    const faqLd =
      post.faq && post.faq.length
        ? {
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: post.faq.map((item) => ({
              '@type': 'Question',
              name: item.q,
              acceptedAnswer: { '@type': 'Answer', text: item.a }
            }))
          }
        : null;

    const srcIdx = post.html.search(/<h2[^>]*>확인한 자료<\/h2>/);
    const postBodyHtml = srcIdx > -1 ? post.html.slice(0, srcIdx) : post.html;
    const sourcesHtml =
      srcIdx > -1
        ? `<section class="sources" id="sources" aria-label="확인한 자료">\n${post.html.slice(srcIdx)}\n</section>`
        : '';

    const body = `
<article class="wrap article">
  ${breadcrumbHtml(crumbs)}
  <header class="article-head">
    <a class="chip" href="/category/${post.categorySlug}/">${esc(post.categoryName)}</a>
    <h1>${esc(post.title)}</h1>
    <p class="article-desc">${escText(post.description)}</p>
    <div class="article-meta">
      <span>${esc(config.author.name)}</span>
      <span>작성 <time datetime="${post.date}">${formatKoDate(post.date)}</time></span>
      ${post.updated && post.updated !== post.date ? `<span>업데이트 <time datetime="${post.updated}">${formatKoDate(post.updated)}</time></span>` : ''}
      <span>${post.reading}분 분량</span>
    </div>
  </header>
  ${keyPoints}
  ${calcPromo(post)}
  ${readToolsHtml()}
  ${calcBarHtml(post)}
  ${sourcesBox(post)}
  ${toc}
  ${h2s.length >= 3 ? tocDrawerHtml(h2s) : ''}
  <div class="prose">
${postBodyHtml}
  </div>
  ${faqHtml}
  ${sourcesHtml}
  <aside class="ad-slot" aria-hidden="true"><!-- AdSense 광고 단위 삽입 위치 --></aside>
  <section class="author-box">
    <strong>${esc(config.author.name)}</strong>
    <p>${esc(config.author.bio)} 이 글에서 확인한 자료와 확인 날짜는 본문 마지막에 적었습니다. 바뀐 내용을 발견하시면 <a href="/contact/">문의</a>로 알려 주세요. 정정 기록은 <a href="/about/">소개</a>에 남깁니다.</p>
  </section>
  <p class="disclaimer">이 글은 공개된 공식 자료를 정리한 정보입니다. 개인의 소득·가구 상황에 따라 적용 결과가 달라질 수 있으므로, 신청·신고 전에 국세청(126)이나 해당 기관에 한 번 더 확인하시기 바랍니다.</p>
  ${postNextHtml}
  ${prevNextHtml(newerPost, olderPost)}
</article>
<section class="wrap section related">
  <div class="section-head related-head">
    <h2>이어서 볼 글</h2>
    <a class="more" href="/posts/">전체 글 ${posts.length}편</a>
  </div>
  <ul class="related-compact">${related
    .map((p) => `<li><a href="/${p.slug}/">${esc(p.title)}</a></li>`)
    .join('\n')}</ul>
</section>`;

    writeFile(
      `${post.slug}/index.html`,
      layout({
        title: seoTitle,
        description: post.description,
        canonical,
        ogType: 'article',
        ogImage,
        ogImageAlt: `${post.title} — ${config.name}`,
        ogTitle: post.title,
        body,
        active: post.categorySlug,
        extraMeta: `<meta property="article:published_time" content="${post.date}">
<meta property="article:modified_time" content="${post.updated || post.date}">
<meta property="article:section" content="${esc(post.categoryName)}">
${(post.tags || []).map((t) => `<meta property="article:tag" content="${esc(t)}">`).join('\n')}`,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: post.title,
            description: post.description,
            datePublished: isoDateTime(post.date),
            dateModified: isoDateTime(post.updated || post.date),
            inLanguage: 'ko-KR',
            articleSection: post.categoryName,
            keywords: (post.tags || []).join(', '),
            wordCount: post.charCount,
            isAccessibleForFree: true,
            mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
            image: [
              {
                '@type': 'ImageObject',
                url: ogImage || `${SITE_URL}/assets/og/default.png`,
                width: 1200,
                height: 630
              }
            ],
            about: { '@type': 'Thing', name: post.categoryName },
            author: { '@type': 'Organization', name: config.author.name, url: `${SITE_URL}/about/` },
            publisher: publisherLd,
            speakable: {
              '@type': 'SpeakableSpecification',
              cssSelector: ['.article-head h1', '.key-points']
            }
          },
          breadcrumbLd(crumbs),
          ...(faqLd ? [faqLd] : [])
        ]
      })
    );
    hrefs.push(`/${post.slug}/`);
  }

  // --- static pages
  const pagesDir = path.join(ROOT, 'pages');
  const staticPages = fs
    .readdirSync(pagesDir)
    .filter((f) => f.endsWith('.md'))
    .map((file) => {
      const raw = fs.readFileSync(path.join(pagesDir, file), 'utf8');
      const { data, body } = parseFrontmatter(raw, file);
      const slug = file.replace(/\.md$/, '');
      const rendered = renderMarkdown(body);
      const contactHtml = config.contactEmail
        ? `<a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a>`
        : `<span class="mail-placeholder">contact@example.com</span>`;
      const html = rendered.html.replace(/\{\{contact_email\}\}/g, contactHtml);
      return { ...data, slug, html };
    });

  for (const page of staticPages) {
    const canonical = `${SITE_URL}/${page.slug}/`;
    const body = `
<div class="wrap page">
  ${breadcrumbHtml([
    { name: '홈', url: '/' },
    { name: page.title, url: `/${page.slug}/` }
  ])}
  <header class="page-head">
    <p class="kicker">${esc(page.kicker || config.name)}</p>
    <h1>${esc(page.title)}</h1>
    ${page.description ? `<p class="lead">${esc(page.description)}</p>` : ''}
    ${page.updated ? `<p class="page-updated">최종 업데이트 ${formatKoDate(page.updated)}</p>` : ''}
  </header>
  <div class="prose">
${page.html}
  </div>
</div>`;
    writeFile(
      `${page.slug}/index.html`,
      layout({
        title: `${page.title} | ${config.name}`,
        description: page.description || config.description,
        canonical,
        body,
        active: page.slug,
        jsonLd: [
          breadcrumbLd([
            { name: '홈', url: '/' },
            { name: page.title, url: `/${page.slug}/` }
          ]),
          {
            '@context': 'https://schema.org',
            '@type': page.schemaType || 'WebPage',
            name: page.title,
            url: canonical,
            description: page.description || config.description,
            isPartOf: { '@type': 'WebSite', name: config.name, url: `${SITE_URL}/` }
          }
        ]
      })
    );
    hrefs.push(`/${page.slug}/`);
  }

  // --- 404
  writeFile(
    '404.html',
    layout({
      title: `페이지를 찾을 수 없습니다 | ${config.name}`,
      description:
        '요청한 주소에 있는 글이 없습니다. 주소가 바뀌었거나 오타일 수 있으니, 생활경제 계산기 17종과 연말정산·지원금·환급금 글 목록, 통합 검색에서 다시 찾아보세요. 홈의 상황별 빠른 찾기로도 원하는 글을 찾을 수 있습니다.',
      canonical: `${SITE_URL}/404.html`,
      noindex: true,
      body: `<div class="wrap page">
  <header class="page-head">
    <p class="kicker">404</p>
    <h1>이 주소에 글이 없습니다</h1>
    <p class="lead">주소가 바뀌었거나 오타일 수 있습니다. 아래에서 다시 찾아보세요.</p>
  </header>
  <p><a class="btn" href="/posts/">전체 글 보기</a> <a class="btn ghost" href="/">홈으로</a></p>
</div>`
    })
  );

  // --- assets
  copyDir(path.join(ROOT, 'assets'), path.join(DIST, 'assets'));

  // --- robots.txt
  writeFile(
    'robots.txt',
    `User-agent: *
Allow: /
Disallow: /404.html
Disallow: /search-index.json

# Google AdSense 크롤러
User-agent: Mediapartners-Google
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`
  );

  // --- ads.txt
  const pubId = config.adsenseClient ? config.adsenseClient.replace(/^ca-/, '') : '';
  writeFile(
    'ads.txt',
    pubId
      ? `google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`
      : `# Google AdSense 승인 후 아래 주석을 풀고 본인의 게시자 ID로 바꾸세요.\n# google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0\n`
  );

  // --- llms.txt (AI 검색·LLM 크롤러용 사이트 안내 — llmstxt.org 제안 형식, 72차)
  // robots.txt는 모든 크롤러를 허용하지만, AI 도구가 사이트 구조와 편집 원칙을 한 번에 읽을 수 있게 요약을 둔다.
  writeFile(
    'llms.txt',
    `# ${config.name}

> ${config.description}

${config.name}(${SITE_URL})는 국세청·금융위원회·지자체 공고·법령 원문을 직접 확인한 숫자와 마감일을 표로 정리하는 한국어 생활경제 정보 사이트입니다. 글마다 확인일·공식 출처 링크·자주 묻는 질문을 제공하고, 계산기는 브라우저 안에서만 계산합니다. 세무·법률 자문이 아닙니다.

## 주요 안내

- [사이트 소개·검증 절차·편집 원칙](${SITE_URL}/about/): 글을 만드는 방식, 확인한 자료와 확인일, 공식 이미지 이용 조건
- [전체 글 목록](${SITE_URL}/posts/): ${posts.length}편
- [자주 묻는 질문 모음](${SITE_URL}/faq/)
- [생활경제 계산기 ${toolsPage.CALCS.length}종](${SITE_URL}/tools/)
- [사이트맵](${SITE_URL}/sitemap.xml) · [RSS](${SITE_URL}/rss.xml)

## 최신 글 (최근 갱신순 10편)

${[...posts]
  .sort((a, b) => (a.updated || a.date) < (b.updated || b.date) ? 1 : -1)
  .slice(0, 10)
  .map((p) => `- [${p.title}](${SITE_URL}/${p.slug}/): ${p.description}`)
  .join('\n')}

## 인용할 때

- 숫자·마감일은 글에 적힌 확인일 기준입니다. 날짜가 지난 내용은 최신 글과 공식 기관 안내를 다시 확인하세요.
- 출처 표기: ${config.name} (${SITE_URL})
`
  );

  // --- sitemap.xml
  const urls = [];
  const pushUrl = (loc, lastmod, priority, image, imageTitle) =>
    urls.push({
      loc: `${SITE_URL}${loc}`,
      lastmod,
      priority,
      image: image ? `${SITE_URL}${image}` : null,
      imageTitle: imageTitle || null
    });
  pushUrl('/', posts[0].updated || posts[0].date, '1.0');
  pushUrl('/posts/', posts[0].date, '0.8');
  for (const cat of config.categories) {
    const list = posts.filter((p) => p.categorySlug === cat.slug);
    pushUrl(`/category/${cat.slug}/`, list[0] ? list[0].date : posts[0].date, '0.7');
  }
  pushUrl('/faq/', posts[0].updated || posts[0].date, '0.6');
  // 81차: /search/는 noindex 검색 도구 화면이라 사이트맵에서 뺀다.
  pushUrl('/tools/', posts[0].updated || posts[0].date, '0.8');
  for (const calc of toolsPage.CALCS) pushUrl(`/tools/${calc.slug}/`, posts[0].updated || posts[0].date, '0.7');
  for (const post of posts) {
    const img = post.image || (fs.existsSync(path.join(ROOT, 'assets', 'og', `${post.slug}.png`)) ? `/assets/og/${post.slug}.png` : null);
    pushUrl(`/${post.slug}/`, post.updated || post.date, '0.9', img, `${post.title} — ${config.name}`);
  }
  for (const page of staticPages) pushUrl(`/${page.slug}/`, page.updated || posts[0].date, page.priority || '0.4');

  writeFile(
    'sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.priority === '0.9' ? 'monthly' : 'weekly'}</changefreq>
    <priority>${u.priority}</priority>${u.image ? `\n    <image:image><image:loc>${u.image}</image:loc>${u.imageTitle ? `<image:title>${esc(u.imageTitle)}</image:title>` : ''}</image:image>` : ''}
  </url>`
  )
  .join('\n')}
</urlset>
`
  );

  // --- rss.xml
  writeFile(
    'rss.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(config.name)}</title>
    <link>${SITE_URL}/</link>
    <description>${esc(config.description)}</description>
    <language>ko-KR</language>
    <lastBuildDate>${rfc822(posts[0].updated || posts[0].date)}</lastBuildDate>
    <atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml"/>
${posts
  .map(
    (p) => `    <item>
      <title>${esc(p.title)}</title>
      <link>${SITE_URL}/${p.slug}/</link>
      <guid isPermaLink="true">${SITE_URL}/${p.slug}/</guid>
      <pubDate>${rfc822(p.date)}</pubDate>
      <category>${esc(p.categoryName)}</category>
      <description>${esc(p.description)}</description>
    </item>`
  )
  .join('\n')}
  </channel>
</rss>
`
  );

  // --- _headers (Cloudflare Pages)
  writeFile(
    '_headers',
    `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
  Permissions-Policy: geolocation=(), microphone=(), camera=()

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`
  );

  // --- 검색 색인: 전역 검색 모달이 처음 열릴 때 한 번만 받아 간다.
  const searchIndex = posts.map((p) => ({
    s: p.slug,
    t: p.title,
    d: p.description,
    c: p.categoryName,
    cs: p.categorySlug,
    g: p.tags || [],
    k: p.syn || '',
    dt: p.date,
    u: p.updated || p.date,
    r: p.reading,
    h: p.headings
      .filter((h) => h.level === 2 || h.level === 3)
      .map((h) => [h.id, h.text])
  }));
  // 계산기 허브도 검색에서 바로 나오게 한 항목 더 넣는다(글 수와 별도로 센다).
  searchIndex.push({
    s: 'tools',
    t: '생활경제 계산기 17종 — 양도세·장특공·증여세 vs 차용증·육아휴직·6+6 부모육아휴직제·퇴직소득세·IRP 연금·스트레스 DSR 주담대 한도·버팀목 전세대출·매매 vs 전세 vs 월세·건강보험 피부양자·연봉 실수령액·카드 소득공제·연금저축 IRP·고향사랑기부·자동차세 연납·실업급여·주담대 갈아타기',
    d: '매매가·전세보증금·월세, 임차보증금과 소득·순자산, 세전 연봉, 퇴직금과 근속연수, 월 통상임금과 휴직 개월 수, 총급여와 사용액, 계좌 잔액, 월 임금, 대출 잔액과 금리, 증여·대여 금액, 취득가액·양도가액과 보유·거주 기간만 넣으면 바로 계산하는 계산기 모음입니다. 1세대 1주택 양도소득세와 장기보유특별공제(12억원 초과분 비율, 보유 연 4%·거주 연 4% 최대 80%, 2028년 보유 2%·거주 6%, 2029년 거주 8%만·한도 10억), 증여세와 가족 간 차용증(적정이자율 4.6%·무이자 한도 2억 1,739만원·원천징수 27.5%) 비교, 육아휴직 급여와 6+6 부모육아휴직제 부부 합산 수령액, 퇴직금 실수령액과 IRP 연금 30·40·50% 감면·연금수령한도 초과 경고, 버팀목(일반·청년·신혼) vs 시중은행 전세대출 비교, 매매 vs 전세 vs 월세 3-way 총비용, 2026·2027년 연봉 실수령액, 카드 소득공제 25% 문턱, 연금저축·IRP 900만원 한도, 고향사랑기부 공제와 답례품, 자동차세 연납, 2027년 실업급여 하한·상한, 전세 vs 월세 2년 총비용, 주담대 갈아타기 손익분기, 건강보험 피부양자와 지역가입자·임의계속가입 비교, 스트레스 DSR 3단계 주담대 한도까지 브라우저 안에서 계산합니다.',
    c: '계산기',
    cs: 'tools',
    g: ['계산기', '소득공제', '세액공제', '연납', '퇴직연금', '퇴직소득세', '퇴직금', 'IRP', '실업급여', '전세', '월세', '매매', '취득세', '보유세', '주담대', '중도상환수수료', '실수령액', '연봉', '건강보험', '피부양자', '버팀목', '전세대출', '스트레스DSR', 'DSR', '육아휴직', '6+6', '증여세', '차용증', '적정이자율', '양도소득세', '장기보유특별공제'],
    k: '계산기 계산 카드 소득공제 연금저축 IRP 세액공제 고향사랑기부 답례품 자동차세 연납 퇴직금 퇴직연금 퇴직소득세 연금수령한도 감면 연금소득세 실업급여 구직급여 소정급여일수 전세 월세 매매 내집마련 취득세 생애최초 지방교육세 보유세 재산세 공정시장가액비율 집값 상승률 전세대출 보증료 기회비용 손익분기 절세 환급 주담대 대환대출 갈아타기 중도상환수수료 금리인하 부대비용 인지세 근저당 연봉 실수령 실수령액 월급 4대보험 국민연금 건강보험 장기요양 고용보험 소득세 지방소득세 비과세 식대 부양가족 자녀세액공제 근로소득세액공제 표준세액공제 건강보험 건보료 피부양자 지역가입자 임의계속가입 소득월액 재산 과표 재산보험료 장기요양 퇴직 중개보수 버팀목 청년버팀목 신혼부부버팀목 전세자금대출 주택도시기금 기금e든든 순자산 임차보증금 전세대출금리 스트레스DSR 스트레스DSR3단계 DSR 주담대한도 수도권 규제지역 지방 변동형 혼합형 주기형 원리금균등 원금균등 LTV DTI 근속연수공제 환산급여 환산급여공제 연분연승 세후실수령액 연금수령 육아휴직 육아휴직급여 육아휴직수당 6+6 부모육아휴직제 부모함께육아휴직제 한부모 통상임금 사후지급금 배우자출산휴가 증여세 증여재산공제 차용증 적정이자율 무이자 가족간계좌이체 혼인출산공제 신고세액공제 원천징수 양도소득세 양도세 장기보유특별공제 장특공 1세대1주택 12억 고가주택 거주기간 보유기간 필요경비 기본세율 장기거주소득공제 공제한도',
    dt: TODAY,
    u: TODAY,
    r: 3,
    h: [
      ['calc-card', '신용·체크카드 소득공제'],
      ['calc-pension', '연금저축·IRP 세액공제'],
      ['calc-hometown', '고향사랑기부 세액공제·답례품'],
      ['calc-cartax', '자동차세 연납 할인'],
      ['calc-irp', 'IRP 연금수령 감면·연금수령한도'],
      ['calc-unemployment', '실업급여(구직급여) 예상 수급액'],
      ['calc-jeonse_vs_rent', '전세 vs 월세 2년 총비용·절세 시뮬레이터'],
      ['calc-refinance', '주담대 갈아타기 vs 중도상환수수료 손익분기 시뮬레이터'],
      ['calc-take_home', '2026~2027 연봉 실수령액·비과세·절세 시뮬레이터'],
      ['calc-buy_vs_rent', '내 집 마련(매매) vs 전세 vs 월세 3-way 총비용 시뮬레이터'],
      ['calc-health_insurance', '건강보험 피부양자 탈락·지역가입자 vs 임의계속가입 비교 시뮬레이터'],
      ['calc-jeonse_loan', '버팀목(일반·청년·신혼) vs 시중은행 전세대출 비교 시뮬레이터'],
      ['calc-dsr_limit', '스트레스 DSR 3단계 · 연봉별 주담대 최대 한도 시뮬레이터'],
      ['calc-severance_tax', '퇴직금 · 퇴직소득세 실수령액 & IRP 연금 수령 절세 시뮬레이터'],
      ['calc-parental_leave', '육아휴직 급여 · 6+6 부모육아휴직제 실수령액 시뮬레이터'],
      ['calc-gift_tax', '증여세 · 혼인·출산 공제 & 가족 간 차용증(4.6%) 적정이자 비교 시뮬레이터'],
      ['calc-capital_gains', '1세대 1주택 양도소득세 · 장기보유특별공제 시뮬레이터']
    ]
  });
  writeFile('search-index.json', JSON.stringify(searchIndex));

  // --- link check
  const broken = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.name.endsWith('.html')) {
        const html = fs.readFileSync(p, 'utf8');
        const re = /(?:href|src)="(\/[^"#?]*)"/g;
        let m;
        while ((m = re.exec(html))) {
          const href = m[1];
          if (/\.(png|jpg|jpeg|svg|css|js|xml|txt)$/.test(href)) {
            if (!fs.existsSync(path.join(DIST, href))) broken.push({ file: path.relative(DIST, p), href });
            continue;
          }
          const target = href.endsWith('/')
            ? path.join(DIST, href, 'index.html')
            : path.join(DIST, href);
          if (!fs.existsSync(target)) broken.push({ file: path.relative(DIST, p), href });
        }
      }
    }
  };
  walk(DIST);

  // --- 웹폰트 서브셋 글자 검사 (68차): 화면에 그리는 글자가 모두 서브셋에 있어야 시스템 폰트 폴백이 섞이지 않는다.
  // 새 글에 처음 나온 글자가 있으면 빌드를 멈추고 tools/font-subset.py 재생성을 안내한다.
  const missingGlyphs = new Set();
  if (FONT_GLYPHS) {
    const scan = (text) => {
      for (const ch of text) {
        const cp = ch.codePointAt(0);
        if (cp >= 0x20 && !FONT_GLYPHS.has(cp)) missingGlyphs.add(ch);
      }
    };
    const walkText = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) walkText(p);
        else if (entry.name.endsWith('.html')) {
          const text = fs
            .readFileSync(p, 'utf8')
            .replace(/<script[\s\S]*?<\/script>/gi, '')
            .replace(/<style[\s\S]*?<\/style>/gi, '')
            .replace(/<[^>]+>/g, '');
          scan(text);
        }
      }
    };
    walkText(DIST);
    for (const rel of ['assets/app.js', 'assets/tools.js']) {
      try {
        scan(fs.readFileSync(path.join(DIST, rel), 'utf8'));
      } catch (err) {
        /* 파일이 없으면 check.py가 잡는다 */
      }
    }
  }

  // --- report
  const short = posts.filter((p) => p.charCount < 1800);
  console.log(`\n${config.name} 빌드 완료 (${Date.now() - started}ms)`);
  console.log(`  글 ${posts.length}편, 고정 페이지 ${staticPages.length}개, URL ${urls.length}개`);
  for (const p of posts) {
    console.log(
      `  · ${p.slug}  ${p.charCount.toLocaleString('ko-KR')}자  ${p.reading}분  소제목 ${p.headings.length}  FAQ ${(p.faq || []).length}  설명 ${p.description.length}자`
    );
  }
  const badDesc = posts.filter((p) => p.description.length < 120 || p.description.length > 155);
  if (badDesc.length)
    console.log(`  ! 설명 길이(120~155자) 이탈: ${badDesc.map((p) => `${p.slug}(${p.description.length})`).join(', ')}`);
  if (short.length) console.log(`  ! 1,800자 미만 글: ${short.map((p) => p.slug).join(', ')}`);
  if (broken.length) {
    console.error('\n깨진 내부 링크:');
    for (const b of broken) console.error(`  ${b.file} → ${b.href}`);
    process.exitCode = 1;
  } else {
    console.log('  내부 링크 검사: 이상 없음');
  }
  if (missingGlyphs.size) {
    console.error(`\n웹폰트 서브셋에 없는 글자 ${missingGlyphs.size}개: ${[...missingGlyphs].join(' ')}`);
    console.error('  → python3 tools/font-subset.py 를 실행해 서브셋을 다시 만든 뒤 빌드하세요.');
    process.exitCode = 1;
  } else if (FONT_GLYPHS) {
    console.log('  웹폰트 서브셋 글자 검사: 이상 없음');
  }
  if (!config.contactEmail) console.log('  ! site.config.js의 contactEmail이 비어 있어 문의 페이지에 임시 주소가 표시됩니다.');
  if (!config.adsenseClient) console.log('  · adsenseClient 비어 있음 (승인 후 입력)');
  console.log('');
}

build();
