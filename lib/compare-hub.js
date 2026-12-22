/**
 * 88차(B-2723): 'A vs B 비교표' 8종 — 홈·/posts/·/tools/ 허브가 함께 쓰는 단일 출처.
 * 비교 글(href)과 그 글의 계산기(tool)를 짝지어 둔다. 문구·링크는 기존 85차 홈 비교 섹션 그대로다.
 */

'use strict';

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const COMPARE_HUB = [
  {
    href: '/buy-vs-jeonse-vs-rent-2026/',
    title: '매매 vs 전세 vs 월세',
    line: '취득세·이자·기회비용까지 2년·5년 총비용과 손익분기 상승률',
    tool: '/tools/buy_vs_rent/'
  },
  {
    href: '/jeonse-loan-bultimmok-vs-bank-2026/',
    title: '버팀목 vs 시중은행 전세대출',
    line: '소득·순자산·보증금 세 기준으로 자격 판정과 2년 이자 차이',
    tool: '/tools/jeonse_loan/'
  },
  {
    href: '/didimdol-vs-newborn-special-loan-2026/',
    title: '디딤돌 vs 신생아 특례대출',
    line: '소득·주택가격·한도·LTV가 서로 다른 두 정책대출을 같은 표에서',
    tool: '/tools/dsr_limit/'
  },
  {
    href: '/jeonse-loan-vs-rent-credit-2026/',
    title: '전세대출 이자 vs 월세 세액공제',
    line: '소득공제와 세액공제, 2년 동안 돌려받는 금액 차이',
    tool: '/tools/jeonse_vs_rent/'
  },
  {
    href: '/mortgage-refinance-prepayment-fee-2027/',
    title: '주담대 갈아타기 손익분기',
    line: '중도상환수수료와 부대비용을 회수하는 데 걸리는 개월 수',
    tool: '/tools/refinance/'
  },
  {
    href: '/severance-vs-retirement-pension-irp-2026/',
    title: '퇴직금 vs IRP 연금',
    line: '일시금과 연금(30·40·50% 감면)의 세후 실수령액 비교',
    tool: '/tools/severance_tax/'
  },
  {
    href: '/yellow-umbrella-vs-irp-tax-2026/',
    title: '노란우산공제 vs 연금저축·IRP',
    line: '소득공제와 세액공제, 한도와 받을 때의 세금 차이',
    tool: '/tools/pension/'
  },
  {
    href: '/monthly-rent-tax-credit-vs-cash-receipt/',
    title: '월세 세액공제 vs 현금영수증',
    line: '월세 960만원이면 어느 쪽이 더 돌아오는지 계산',
    tool: '/tools/card/'
  }
];

/**
 * 비교표 묶음 섹션 HTML. 홈은 section 클래스, 허브는 상자형(hub-compare) 클래스를 넘긴다.
 */
function compareHubSection(opts) {
  const o = opts || {};
  const id = o.id || 'compare-hub-title';
  const heading = o.heading || '숫자로 고르는 비교 — A vs B';
  const note =
    o.note ||
    '이름이 비슷해 헷갈리는 두 제도를 같은 조건에 놓고 차이를 계산한 글입니다. 표를 본 뒤 계산기로 내 경우를 확인합니다.';
  const className = o.className || 'wrap section home-compare';
  const more =
    o.moreHref && o.moreLabel
      ? `\n    <a class="more" href="${o.moreHref}">${esc(o.moreLabel)}</a>`
      : '';
  return `<section class="${className}" aria-labelledby="${id}" data-compare-hub>
  <div class="section-head">
    <h2 id="${id}">${esc(heading)}</h2>${more}
  </div>
  <p class="section-note">${esc(note)}</p>
  <div class="calc-hub-grid">
    ${COMPARE_HUB.map(
      (c) => `<a class="calc-hub-card" href="${c.href}" data-compare-item>
      <strong>${esc(c.title)}</strong>
      <span>${esc(c.line)}</span>
      <em>비교표 보기 →</em>
    </a>`
    ).join('\n    ')}
  </div>
</section>`;
}

module.exports = { COMPARE_HUB, compareHubSection };
