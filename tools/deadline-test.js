#!/usr/bin/env node
/* D-day·마감 건수 새로 고침 단위시험 (2026-12-19 64차 신설, 65차 홈 마감판 빈자리 채움 추가)
 *
 * assets/app.js의 refreshDday()를 가짜 문서와 가짜 '오늘'(한국 날짜)로 돌려
 *  ① 빌드 때 구워진 D-day 배지가 방문 시점 날짜로 다시 계산되는지
 *  ② "마감 23건"·"12월 31일 마감 11건부터"·"다가오는 마감 23건" 건수 텍스트가
 *     #sn-deadlines의 날짜별 건수에서 지난 날짜를 빼고 다시 세어지는지
 *  ③ 홈 '지금 챙길 마감' 판(4건 노출 + 예비 항목 hidden)이 지난 항목을 빼고
 *     다음 마감으로 빈자리를 채우는지(65차), 남은 마감이 없으면 판을 숨기는지
 *  ④ 마감이 모두 지나면 버튼이 '글 N편 보기'로 바뀌고 글 하단 링크가 숨는지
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
const DIST_GROUPS = JSON.parse(groupsMatch[1]);
const DIST_TOTAL = DIST_GROUPS.reduce((n, g) => n + g.n, 0);
// 167차: 2027-01-01부터 build.js는 지난 마감(2026-12-31 연금저축·IRP 11건)을 홈 마감 데이터에서 뺀다 —
// 실제 산출물은 1월 19일 1건부터 12건이다. 아래 ①·② 시험(12-31 마감이 지나며 23→12건)은
// 12-31에 빌드된 산출물을 재현해야 하므로, 지난 묶음을 앞에 붙인 픽스처를 쓴다.
if (!DIST_GROUPS.length || DIST_GROUPS[0].date !== '2027-01-19' || DIST_GROUPS[0].n !== 1 || DIST_TOTAL !== 12) {
  console.error(`시험 전제가 달라졌습니다: 첫 묶음 ${JSON.stringify(DIST_GROUPS[0])}, 합계 ${DIST_TOTAL}건 (2027-01-19·1건·12건 기준으로 작성)`);
  process.exit(1);
}
// 81차: 홈 마감판에서 같은 마감 중복 3건(1/25 부가세·5/31 종소세·12/31 연금저축·IRP)을 뺐다 — 26건→23건.
const GROUPS = [{ date: '2026-12-31', n: 11 }, ...DIST_GROUPS];
const TOTAL = GROUPS.reduce((n, g) => n + g.n, 0);
// 홈 마감판은 빌드 HTML이 마감 항목 23개를 모두 싣고, 앞 4개만 보이며 나머지는 hidden이다(65차).
const ITEM_DATES = GROUPS.reduce((acc, g) => acc.concat(Array(g.n).fill(g.date)), []);
if (ITEM_DATES.length !== TOTAL) {
  console.error('마감 항목 날짜 배열이 합계와 다릅니다.');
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
  first.firstChild = textNode('12월 31일 마감 11건부터 · ');
  const laterBadge = el({ 'data-deadline': GROUPS[1].date });
  laterBadge.textContent = 'D-31';
  // 홈 마감판: 23개 항목, 앞 4개만 보이고 나머지는 hidden(빌드 HTML과 같은 상태)
  const items = ITEM_DATES.map((d, i) => {
    const li = el({ 'data-deadline-item': d });
    li.hidden = i >= 4;
    return li;
  });
  const item = items[0];
  const board = el({ 'data-deadline-board': '' });
  const section = el({ 'data-deadline-section': '' });
  const filt = el({ 'data-deadline': GROUPS[0].date });
  const doc = {
    querySelector(sel) {
      if (sel === '[data-deadline-board]') return board;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '.dday[data-deadline]') return [badge, laterBadge];
      if (sel === '[data-deadline-item]') return items;
      if (sel === '[data-deadline-total]') return [kicker, button, more];
      if (sel === '[data-deadline-first]') return [first];
      if (sel === '[data-deadline-section]') return [section];
      if (sel === '[data-filter-item][data-deadline]') return [filt];
      return [];
    },
    getElementById(id) { return id === 'sn-deadlines' ? { textContent: JSON.stringify(GROUPS) } : null; }
  };
  class FakeDTF { format() { return todayIso; } }
  const ctx = { document: doc, Intl: { DateTimeFormat: FakeDTF }, Date };
  require('vm').createContext(ctx);
  require('vm').runInContext(SEG, ctx);
  return { kicker, button, more, badge, first, laterBadge, item, items, board, section, filt };
}
function visibleDates(r) {
  return r.items.filter((li) => !li.hidden).map((li) => li.getAttribute('data-deadline-item'));
}
const exp = (arr) => JSON.stringify(arr);

let pass = 0;
let fail = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) pass++;
  else { fail++; failures.push(msg); }
}

// ① 12-30 — 하루 전: 모든 건수가 그대로이고 D-day만 하루 줄어든다. 마감판은 첫 4건 그대로.
{
  const a = run('2026-12-30');
  ok(a.kicker.textContent === '마감 23건', `12-30 kicker: ${a.kicker.textContent}`);
  ok(a.button.textContent === '마감 23건 보기', `12-30 button: ${a.button.textContent}`);
  ok(a.more.textContent === '다가오는 마감 23건, 임박한 순서로 보기 →', `12-30 more: ${a.more.textContent}`);
  ok(a.badge.textContent === 'D-1', `12-30 첫 배지: ${a.badge.textContent}`);
  ok(a.first.firstChild.nodeValue === '12월 31일 마감 11건부터 · ', '12-30 첫 묶음 문구 유지');
  ok(a.item.hidden === false, '12-30 지금 챙길 마감 항목 숨김 없음');
  ok(exp(visibleDates(a)) === exp(['2026-12-31', '2026-12-31', '2026-12-31', '2026-12-31']), `12-30 마감판 노출 4건 유지: ${exp(visibleDates(a))}`);
  ok(a.items[4].hidden === true, '12-30 예비 항목 5번째는 hidden');
  ok(a.section.hidden === false, '12-30 마감판 영역 보임');
}

// ② 1-1 — 12-31 마감 11건이 지나면 총 23→12건, 첫 묶음이 1월 19일 1건으로 바뀐다.
//    마감판은 지난 11건을 빼고 다음 4건(1/19 1건·1/25 1건·1/31 1건·2/1 1건)으로 빈자리를 채운다.
{
  const b = run('2027-01-01');
  ok(b.kicker.textContent === '마감 12건', `1-1 kicker: ${b.kicker.textContent}`);
  ok(b.button.textContent === '마감 12건 보기', `1-1 button: ${b.button.textContent}`);
  ok(b.more.textContent === '다가오는 마감 12건, 임박한 순서로 보기 →', `1-1 more: ${b.more.textContent}`);
  ok(b.first.firstChild.nodeValue === '1월 19일 마감 1건부터 · ', `1-1 첫 묶음 문구: ${b.first.firstChild.nodeValue}`);
  ok(b.badge.getAttribute('data-deadline') === '2027-01-19', `1-1 첫 배지 날짜: ${b.badge.getAttribute('data-deadline')}`);
  ok(b.badge.textContent === 'D-18', `1-1 첫 배지: ${b.badge.textContent}`);
  ok(b.laterBadge.textContent === 'D-18', `1-1 다음 배지: ${b.laterBadge.textContent}`);
  ok(b.item.hidden === true, '1-1 지난 마감판 항목 숨김');
  ok(exp(visibleDates(b)) === exp(['2027-01-19', '2027-01-25', '2027-01-31', '2027-02-01']), `1-1 마감판 실제 노출: ${exp(visibleDates(b))}`);
  ok(b.section.hidden === false, '1-1 마감판 영역 보임');
  ok(b.filt.getAttribute('data-deadline') === '', '1-1 지난 목록 항목 마감 정렬값 비움');
}

// 02b 1-20 — 1월 19일 1건이 지나면 다음 4건(1/25 1건·1/31 1건·2/1 2건)으로 다시 채운다
{
  const d = run('2027-01-20');
  ok(d.kicker.textContent === '마감 11건', `1-20 kicker: ${d.kicker.textContent}`);
  ok(exp(visibleDates(d)) === exp(['2027-01-25', '2027-01-31', '2027-02-01', '2027-02-01']), `1-20 마감판 실제 노출: ${exp(visibleDates(d))}`);
}

// 02c 2-2 — 2월 1일까지 16건이 지나면 7건이 남고, 마감판은 3/15 2건·4/12 1건·5/31 1건
{
  const e = run('2027-02-02');
  ok(e.kicker.textContent === '마감 7건', `2-2 kicker: ${e.kicker.textContent}`);
  ok(exp(visibleDates(e)) === exp(['2027-03-15', '2027-03-15', '2027-04-12', '2027-05-31']), `2-2 마감판 실제 노출: ${exp(visibleDates(e))}`);
}

// ③ 2028-01-01 — 마감이 모두 지나면 버튼이 '글 72편 보기'로, 하단 링크·마감판은 숨는다
{
  const c = run('2028-01-01');
  ok(c.kicker.textContent === '마감 0건', `2028 kicker: ${c.kicker.textContent}`);
  ok(c.button.textContent === '글 72편 보기' && c.button.getAttribute('href') === '/posts/', `2028 button: ${c.button.textContent} ${c.button.getAttribute('href')}`);
  ok(c.more.hidden === true, '2028 하단 마감 링크 숨김');
  ok(c.first.textContent === '이번 달에 끝나는 마감이 없습니다', `2028 첫 묶음 문구: ${c.first.textContent}`);
  ok(c.laterBadge.textContent === '마감됨', `2028 배지: ${c.laterBadge.textContent}`);
  ok(visibleDates(c).length === 0, `2028 마감판 노출 0건: ${exp(visibleDates(c))}`);
  ok(c.section.hidden === true, '2028 마감판 영역 숨김');
}

console.log(`D-day·마감 건수 테스트: 통과 ${pass} · 실패 ${fail}`);
if (fail) {
  failures.forEach((f) => console.log('  ✗ ' + f));
  process.exit(1);
}
