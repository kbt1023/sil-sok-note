#!/usr/bin/env node
/* D-day·마감 건수 새로 고침 단위시험 (2026-12-19 64차 신설)
 *
 * assets/app.js의 refreshDday()를 가짜 문서와 가짜 '오늘'(한국 날짜)로 돌려
 *  ① 빌드 때 구워진 D-day 배지가 방문 시점 날짜로 다시 계산되는지
 *  ② "마감 26건"·"12월 31일 마감 12건부터"·"다가오는 마감 26건" 건수 텍스트가
 *     #sn-deadlines의 날짜별 건수에서 지난 날짜를 빼고 다시 세어지는지
 *  ③ 마감이 모두 지나면 버튼이 '글 N편 보기'로 바뀌고 글 하단 링크가 숨는지
 * 를 확인한다. 실행 전 `node build.js`로 dist/index.html(#sn-deadlines)이 있어야 한다.
 * 실행: node tools/deadline-test.js   (실패하면 종료코드 1)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'assets/app.js'), 'utf8');
const distHome = path.join(ROOT, 'dist/index.html');
if (!fs.existsSync(distHome)) {
  console.error('dist/index.html이 없습니다. 먼저 node build.js를 실행하세요.');
  process.exit(1);
}
const groupsMatch = fs.readFileSync(distHome, 'utf8').match(/<script type="application\/json" id="sn-deadlines">([\s\S]*?)<\/script>/);
if (!groupsMatch) {
  console.error('dist/index.html에 #sn-deadlines JSON이 없습니다.');
  process.exit(1);
}
const GROUPS = JSON.parse(groupsMatch[1]);
const TOTAL = GROUPS.reduce((n, g) => n + g.n, 0);
if (!GROUPS.length || GROUPS[0].date !== '2026-12-31' || GROUPS[0].n !== 12 || TOTAL !== 26) {
  console.error(`시험 전제가 달라졌습니다: 첫 묶음 ${JSON.stringify(GROUPS[0])}, 합계 ${TOTAL}건 (2026-12-31·12건·26건 기준으로 작성)`);
  process.exit(1);
}

const start = app.indexOf('  (function refreshDday() {');
const endMark = '\n  })();\n})();';
const end = app.lastIndexOf(endMark);
if (start < 0 || end < 0) {
  console.error('assets/app.js에서 refreshDday()를 찾지 못했습니다.');
  process.exit(1);
}
const SEG = app.slice(start, end + '\n  })();'.length);

function el(attrs = {}) {
  return {
    attrs: { ...attrs },
    textContent: '',
    hidden: false,
    children: {},
    firstChild: null,
    nodeType: 1,
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    classList: { toggle() {} },
    querySelector(sel) { return this.children[sel] || null; }
  };
}
function textNode(v) { return { nodeType: 3, nodeValue: v }; }

function run(todayIso) {
  const kicker = el({ 'data-deadline-total': 'kicker' });
  kicker.textContent = `마감 ${TOTAL}건`;
  const button = el({ 'data-deadline-total': 'button', 'data-post-count': '72', href: '/posts/?sort=deadline' });
  button.textContent = `마감 ${TOTAL}건 보기`;
  const more = el({ 'data-deadline-total': 'more' });
  more.textContent = `다가오는 마감 ${TOTAL}건, 임박한 순서로 보기 →`;
  const badge = el({ 'data-deadline': GROUPS[0].date });
  badge.textContent = 'D-12';
  const first = el();
  first.children = { '.dday': badge };
  first.firstChild = textNode('12월 31일 마감 12건부터 · ');
  const laterBadge = el({ 'data-deadline': GROUPS[1].date });
  laterBadge.textContent = 'D-31';
  const item = el({ 'data-deadline-item': GROUPS[0].date });
  const filt = el({ 'data-deadline': GROUPS[0].date });
  const doc = {
    querySelectorAll(sel) {
      if (sel === '.dday[data-deadline]') return [badge, laterBadge];
      if (sel === '[data-deadline-item]') return [item];
      if (sel === '[data-deadline-total]') return [kicker, button, more];
      if (sel === '[data-deadline-first]') return [first];
      if (sel === '[data-filter-item][data-deadline]') return [filt];
      return [];
    },
    getElementById(id) { return id === 'sn-deadlines' ? { textContent: JSON.stringify(GROUPS) } : null; }
  };
  class FakeDTF { format() { return todayIso; } }
  const ctx = { document: doc, Intl: { DateTimeFormat: FakeDTF }, Date };
  require('vm').createContext(ctx);
  require('vm').runInContext(SEG, ctx);
  return { kicker, button, more, badge, first, laterBadge, item, filt };
}

let pass = 0;
let fail = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) pass++;
  else { fail++; failures.push(msg); }
}

// ① 12-30 — 하루 전: 모든 건수가 그대로이고 D-day만 하루 줄어든다
{
  const a = run('2026-12-30');
  ok(a.kicker.textContent === '마감 26건', `12-30 kicker: ${a.kicker.textContent}`);
  ok(a.button.textContent === '마감 26건 보기', `12-30 button: ${a.button.textContent}`);
  ok(a.more.textContent === '다가오는 마감 26건, 임박한 순서로 보기 →', `12-30 more: ${a.more.textContent}`);
  ok(a.badge.textContent === 'D-1', `12-30 첫 배지: ${a.badge.textContent}`);
  ok(a.first.firstChild.nodeValue === '12월 31일 마감 12건부터 · ', '12-30 첫 묶음 문구 유지');
  ok(a.item.hidden === false, '12-30 지금 챙길 마감 항목 숨김 없음');
}

// ② 1-1 — 12-31 마감 12건이 지나면 총 26→14건, 첫 묶음이 1월 19일 1건으로 바뀐다
{
  const b = run('2027-01-01');
  ok(b.kicker.textContent === '마감 14건', `1-1 kicker: ${b.kicker.textContent}`);
  ok(b.button.textContent === '마감 14건 보기', `1-1 button: ${b.button.textContent}`);
  ok(b.more.textContent === '다가오는 마감 14건, 임박한 순서로 보기 →', `1-1 more: ${b.more.textContent}`);
  ok(b.first.firstChild.nodeValue === '1월 19일 마감 1건부터 · ', `1-1 첫 묶음 문구: ${b.first.firstChild.nodeValue}`);
  ok(b.badge.getAttribute('data-deadline') === '2027-01-19', `1-1 첫 배지 날짜: ${b.badge.getAttribute('data-deadline')}`);
  ok(b.badge.textContent === 'D-18', `1-1 첫 배지: ${b.badge.textContent}`);
  ok(b.laterBadge.textContent === 'D-18', `1-1 다음 배지: ${b.laterBadge.textContent}`);
  ok(b.item.hidden === true, '1-1 지난 마감판 항목 숨김');
  ok(b.filt.getAttribute('data-deadline') === '', '1-1 지난 목록 항목 마감 정렬값 비움');
}

// ③ 2028-01-01 — 마감이 모두 지나면 버튼이 '글 72편 보기'로, 하단 링크는 숨는다
{
  const c = run('2028-01-01');
  ok(c.kicker.textContent === '마감 0건', `2028 kicker: ${c.kicker.textContent}`);
  ok(c.button.textContent === '글 72편 보기' && c.button.getAttribute('href') === '/posts/', `2028 button: ${c.button.textContent} ${c.button.getAttribute('href')}`);
  ok(c.more.hidden === true, '2028 하단 마감 링크 숨김');
  ok(c.first.textContent === '이번 달에 끝나는 마감이 없습니다', `2028 첫 묶음 문구: ${c.first.textContent}`);
  ok(c.laterBadge.textContent === '마감됨', `2028 배지: ${c.laterBadge.textContent}`);
}

console.log(`D-day·마감 건수 테스트: 통과 ${pass} · 실패 ${fail}`);
if (fail) {
  failures.forEach((f) => console.log('  ✗ ' + f));
  process.exit(1);
}
