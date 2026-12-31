/**
 * /tools/ 계산기 허브 페이지 본문.
 * 계산 로직은 assets/tools.js, 산식과 근거는 사이트 글에서 가져왔다.
 */

'use strict';

const { compareHubSection } = require('./compare-hub.js');

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// 소수 step(0.1·0.05·0.01) 칸은 아이폰 숫자 키패드에 소수점이 없어 입력할 수 없다.
// step에 소수점이 있으면 inputmode="decimal"로 두어 소수점 키가 나오게 한다(27차).
function inputModeOf(step) {
  return String(step).indexOf('.') >= 0 ? 'decimal' : 'numeric';
}

function field(name, label, value, unit, hint, step) {
  return `<label class="calc-field">
        <span class="calc-label">${label}</span>
        <span class="calc-input"><input type="number" name="${name}" inputmode="${inputModeOf(step || 10)}" min="0" step="${step || 10}" value="${value}" autocomplete="off"> <em>${unit}</em></span>
        ${hint ? `<span class="calc-hint">${hint}</span>` : ''}
      </label>`;
}

function jumpChip(id, label) {
  return `<a class="fchip" href="#${id}">${label}</a>`;
}

// 시중은행 중도상환수수료율 프리셋 — 누르면 수수료율 칸이 바뀐다.
const BANK_FEES = {
  고정금리형: [
    ['KB국민', 0.75],
    ['신한', 0.59],
    ['우리', 0.71],
    ['하나', 0.65],
    ['NH농협', 0.63],
    ['카카오뱅크', 0]
  ],
  변동금리형: [
    ['KB국민', 0.55],
    ['신한', 0.69],
    ['우리', 0.95],
    ['하나', 0.78],
    ['NH농협', 0.93],
    ['카카오뱅크', 0]
  ]
};

function feePresets() {
  const row = (kind) => `<div class="preset-row">
        <span class="preset-kind">${kind}</span>
        ${BANK_FEES[kind]
          .map(
            ([bank, rate]) =>
              `<button type="button" class="preset-btn" data-fee="${rate}" data-bank="${bank}" data-kind="${kind}" aria-pressed="false">${bank} ${rate}%</button>`
          )
          .join('\n        ')}
      </div>`;
  return `<div class="calc-presets" role="group" aria-label="은행별 중도상환수수료율 프리셋">
        <span class="calc-presets-title">시중은행 수수료율 프리셋 <em>2026년 계약분 공시</em></span>
        ${row('고정금리형')}
        ${row('변동금리형')}
        <p class="calc-hint calc-preset-note">은행을 누르면 수수료율 칸이 바뀝니다. 2027년 계약분 요율은 2027년 1월에 새로 공시됩니다.</p>
      </div>`;
}

// 슬라이더와 숫자 칸을 함께 두어, 끌어 보거나 정확한 숫자를 넣을 수 있게 한다.
function sliderField(name, label, value, unit, min, max, step, hint, idName) {
  const id = idName || `f-${name}`;
  return `<div class="calc-field is-slider">
        <label class="calc-label" for="${id}">${label}</label>
        <span class="calc-input"><input id="${id}" type="number" name="${name}" inputmode="${inputModeOf(step)}" min="0" step="${step}" value="${value}" autocomplete="off"> <em>${unit}</em></span>
        <input class="calc-range" type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-sync="${name}" aria-label="${label} 슬라이더">
        ${hint ? `<span class="calc-hint">${hint}</span>` : ''}
      </div>`;
}

function sectionHtml({ n, id, title, lead, form, how, src, related }) {
  const key = id.replace('calc-', '');
  const rel = (related || [])
    .map(([href, label]) => `<li><a href="${href}">${label}</a></li>`)
    .join('');
  return `<section class="calc" id="${id}" aria-labelledby="${id}-title">
  <div class="calc-head">
    <p class="calc-kicker">계산기 ${n}</p>
    <h2 id="${id}-title">${title}</h2>
    <p class="calc-lead">${lead}</p>
  </div>
  <form class="calc-form" data-calc="${key}" novalidate>
    <div class="calc-fields">
${form}
    </div>
    <p class="calc-nojs">자바스크립트가 꺼져 있어 자동 계산이 되지 않습니다. 아래 <strong>계산 방법과 근거</strong>의 공식으로 직접 계산하시고, 계산 예시가 담긴 근거 글을 함께 보세요.</p>
    <div class="calc-result" data-result="${key}">
      <p class="calc-placeholder">값을 넣으면 바로 계산됩니다.</p>
    </div>
    <p class="sr-only" data-live="${key}" role="status" aria-live="polite"></p>
    <div class="calc-actions">
      <button type="button" class="btn ghost calc-copy-short" data-calc-copy-short="${key}" title="제목·핵심 숫자·주소 3줄만 복사합니다">핵심만 짧게 복사</button>
      <button type="button" class="btn ghost calc-copy" data-calc-copy="${key}">결과 요약 복사</button>
      <button type="button" class="btn ghost calc-share" data-calc-share="${key}">계산 결과 링크 복사</button>
      <span class="calc-share-note">입력한 값이 주소(?calc=${key})에 담겨, 같은 화면을 다시 열거나 보낼 수 있습니다. 서버에는 아무것도 보내지 않습니다.</span>
    </div>
  </form>
  ${
    rel
      ? `<div class="calc-related">
    <p class="calc-related-title">이 계산 결과로 볼 글</p>
    <ul>${rel}</ul>
  </div>`
      : ''
  }
  <details class="calc-how">
    <summary>계산 방법과 근거</summary>
    <div class="calc-how-body">
      <ol>${how}</ol>
      <p class="calc-src">${src}</p>
    </div>
  </details>
</section>`;
}

/* 계산기 17종의 정의를 한 번만 만들어 두고, 허브 인덱스와 개별 페이지가 함께 쓴다. */
const SECTIONS = [];
function section(opts) {
  const html = sectionHtml(opts);
  SECTIONS.push({ ...opts, html });
  return html;
}

function toolsBody() {
  return `<div class="wrap page tools-page">
  <nav class="crumbs" aria-label="위치"><a href="/">홈</a><span class="sep" aria-hidden="true">/</span><span>계산기</span></nav>
  <header class="page-head">
    <p class="kicker">계산기</p>
    <h1>숫자만 넣으면 바로 — 생활경제 계산기 17종</h1>
    <p class="lead">연말정산 카드 소득공제, 연금저축·IRP 세액공제, 고향사랑기부 공제와 답례품, 자동차세 연납 할인, IRP 연금수령 감면·한도, 2027년 실업급여, <strong>전세 vs 월세 2년 총비용</strong>, <strong>주담대 갈아타기 vs 중도상환수수료 손익분기</strong>, <strong>2026~2027 연봉 실수령액 시뮬레이터</strong>에 이어 <strong>매매 vs 전세 vs 월세 3-way 총비용 시뮬레이터</strong>, <strong>건강보험 피부양자 탈락·지역가입자 vs 임의계속가입 비교</strong>, <strong>버팀목(일반·청년·신혼) vs 시중은행 전세대출 비교</strong>, <strong>스트레스 DSR 3단계 연봉별 주담대 한도 시뮬레이터</strong>, <strong>퇴직금·퇴직소득세 실수령액과 IRP 연금 수령 절세 비교</strong>, <strong>육아휴직 급여·6+6 부모육아휴직제 실수령액</strong>, <strong>증여세와 가족 간 차용증(적정이자율 4.6%) 비교</strong>에 이어 <strong>1세대 1주택 양도소득세와 장기보유특별공제(2027·2028·2029년 양도 비교)</strong>까지 열일곱 가지를 페이지 안에서 바로 계산합니다. 사이트 글이 쓴 공식 산식과 근거 조문을 그대로 옮겼고, 입력한 값은 서버로 보내지 않고 브라우저 안에서만 계산합니다. 결과는 '결과 요약 복사'로 카톡·메모에 붙여넣거나 '계산 결과 링크 복사'로 주소에 담아 보낼 수 있습니다. 예시 값이 들어 있으니 숫자만 바꿔 보세요.</p>
  </header>

  <nav class="filter-chips calc-jump" aria-label="계산기 바로 가기">
    ${jumpChip('calc-card', '카드 소득공제')}
    ${jumpChip('calc-pension', '연금저축·IRP')}
    ${jumpChip('calc-hometown', '고향사랑기부')}
    ${jumpChip('calc-cartax', '자동차세 연납')}
    ${jumpChip('calc-irp', 'IRP 연금수령')}
    ${jumpChip('calc-unemployment', '실업급여 2027')}
    ${jumpChip('calc-jeonse_vs_rent', '전세 vs 월세')}
    ${jumpChip('calc-refinance', '주담대 갈아타기')}
    ${jumpChip('calc-take_home', '연봉 실수령액')}
    ${jumpChip('calc-buy_vs_rent', '매매 vs 전세 vs 월세')}
    ${jumpChip('calc-health_insurance', '건강보험 피부양자')}
    ${jumpChip('calc-jeonse_loan', '버팀목 vs 시중은행')}
    ${jumpChip('calc-dsr_limit', '스트레스 DSR 한도')}
    ${jumpChip('calc-severance_tax', '퇴직소득세·IRP 연금')}
    ${jumpChip('calc-parental_leave', '육아휴직·6+6')}
    ${jumpChip('calc-gift_tax', '증여세 vs 차용증')}
    ${jumpChip('calc-capital_gains', '양도세·장특공')}
  </nav>

  ${section({
    n: 1,
    id: 'calc-card',
    related: [
      ['/dependent-deduction-card-mistakes-2026/', '부양가족 인적공제 실수 TOP 4'],
      ['/tax-changes-2027-household/', '2027년 달라지는 연말정산 12가지']
    ],
    title: '신용·체크카드 소득공제',
    lead:
      '총급여의 25%를 넘긴 사용액에 결제 수단별 공제율(신용 15%, 체크·현금영수증 30%, 전통시장 40%, 문화체육 30%)을 적용하고, 자녀 수에 따른 기본한도와 추가한도를 반영합니다. 적용 연도를 고르면 2026년 사용분(대중교통 40%, 추가한도 300만원)과 2027년 사용분(대중교통 40% 폐지, 추가한도 200만원)을 나눠 계산합니다.',
    form: [
      `<label class="calc-field">
        <span class="calc-label">적용 연도 (사용한 해)</span>
        <span class="calc-select"><select name="year">
          <option value="2026" selected>2026년 사용분</option>
          <option value="2027">2027년 사용분</option>
        </select></span>
        <span class="calc-hint">2027년은 대중교통 40% 폐지·추가한도 200만원(총급여 7,000만원 초과 100만원)</span>
      </label>`,
      field('salary', '총급여', '5000', '만원', '연간 근로소득. 예: 5,000만원 → 5000'),
      field('kids', '기본공제 대상 자녀 수', '0', '명', '2026년 사용분부터 1명 350만·2명 이상 400만원(총급여 7,000만원 초과 275만·300만원)', 1),
      field('credit', '신용카드', '1400', '만원', '예: 1,400만원 → 1400 (2027년은 대중교통을 신용카드로 냈으면 여기에 합산)'),
      field('check', '체크카드·현금영수증', '600', '만원', '예: 600만원 → 600 (2027년은 대중교통을 체크카드로 냈으면 여기에 합산)'),
      field('market', '전통시장', '0', '만원', '온누리상품권·전통시장 결제분 (40%)'),
      field('transit', '대중교통', '120', '만원', '2026년 사용분만 — 2027년부터 별도 40% 구분 폐지'),
      field('culture', '문화체육 (도서·공연·영화·체육시설)', '0', '만원', '2026년은 총급여 7,000만원 이하만 30% · 2027년은 소득과 관계없이 30%')
    ].join('\n      '),
    how: `<li>최저사용금액은 총급여의 25%입니다. 이 금액까지는 소득공제가 0원입니다.</li>
        <li>문턱은 공제율이 낮은 결제 수단부터 채웁니다 — 신용카드(15%) → 체크카드·현금영수증(30%) → 문화체육(30%, 별도 구분되는 해) → 전통시장·대중교통(40%). 이렇게 뺀 금액이 '한도 적용 전 공제액'입니다(조세특례제한법 제126조의2 제2항 제6호).</li>
        <li>기본한도는 2026년 사용분부터 자녀 수에 따라 갈립니다. 총급여 7,000만원 이하 300만·350만·400만원, 7,000만원 초과 250만·275만·300만원(자녀 없음·1명·2명 이상)이고, 자녀 3명 이상도 '2명 이상' 한도입니다. 자녀가 기본공제 대상(2026년 소득금액 100만원 또는 총급여 500만원 이하, 2027년 소득분부터 300만원 또는 750만원 이하)일 때만 늘어납니다(조특법 제126조의2 제10항).</li>
        <li><strong>추가공제(제11항)</strong>: 한도 적용 전 공제액이 기본한도를 넘으면, 넘는 금액과 추가공제 대상 공제액 중 작은 금액을 연간 한도까지 더합니다. 2026년 사용분은 전통시장·대중교통(40%)과 총급여 7,000만원 이하 문화체육(30%) 공제액, 연 300만원(총급여 7,000만원 초과 200만원)입니다.</li>
        <li><strong>2027년 사용분부터</strong>(조특법 제126조의2 [시행 2027.1.1.] 법률 제22152호, 2026. 12. 22. 공포): 제2항 제2호 대중교통 40%가 삭제되어 대중교통은 결제수단 공제율(신용 15%·체크·현금영수증 30%)로 계산합니다. 추가공제는 전통시장(40%)·문화체육(30%) 공제액으로 바뀌고 한도는 200만원(총급여 7,000만원 초과 100만원)으로 줄어듭니다. 문화체육 30%는 총급여 7,000만원 이하 조건이 없어집니다.</li>
        <li>소득공제는 과세표준을 줄이는 제도라, 절세액은 공제액에 본인 세율을 곱한 만큼입니다.</li>`,
    src:
      '근거 글: <a href="/year-end-tax-2026-december-checklist/">2026년 연말정산 12월 체크리스트</a> · <a href="/tax-changes-2027-household/">2027년 달라지는 연말정산 12가지</a> · 조세특례제한법 제126조의2 [시행 2027.1.1.] 법률 제22152호'
  })}

  ${section({
    n: 2,
    id: 'calc-pension',
    related: [
      ['/pension-savings-irp-tax-credit-2026/', '연금저축·IRP 900만원 세액공제'],
      ['/tax-changes-2027-household/', '2027년 달라지는 연말정산']
    ],
    title: '연금저축·IRP 세액공제',
    lead:
      '총급여 5,500만원 이하 16.5%, 초과 13.2%(지방소득세 포함)를 낸 돈에 곱해 산출세액에서 바로 빼 줍니다. 연금저축은 600만원, IRP와 합치면 900만원까지 인정됩니다. 적용 연도를 2027년 귀속으로 바꾸면 청년의 퇴직연금계좌 15%(지방소득세 포함 16.5%)와 ISA 전환 추가 인정 2년 합산을 반영합니다.',
    form: [
      `<label class="calc-field">
        <span class="calc-label">적용 연도 (납입한 해)</span>
        <span class="calc-select"><select name="year">
          <option value="2026" selected>2026년 귀속</option>
          <option value="2027">2027년 귀속</option>
        </select></span>
        <span class="calc-hint">2027년 1월 1일 이후 납입분부터 청년 퇴직연금 15%·ISA 전환 2년 합산</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">청년 여부 (2027년 귀속)</span>
        <span class="calc-select"><select name="youth">
          <option value="no" selected>해당 없음</option>
          <option value="yes">청년 (정부안 만 15~34세)</option>
        </select></span>
        <span class="calc-hint">청년은 퇴직연금계좌(IRP·DC 추가납입) 납입액에 소득과 관계없이 15%</span>
      </label>`,
      field('salary', '총급여', '5000', '만원', '5,500만원 기준으로 공제율이 갈립니다'),
      field('saving', '연금저축 납입액', '600', '만원', '단독 한도 600만원'),
      field('irp', 'IRP·DC 추가납입', '300', '만원', '합산 900만원 한도'),
      field('isa', 'ISA 만기 전환금액', '0', '만원', '전환액의 10%를 900만원 한도와 별도로 추가 인정(최대 300만원). 위 납입액 칸에도 함께 적습니다'),
      field('isa_used', '전환 추가 인정으로 이미 받은 금액', '0', '만원', '2026년은 직전 과세기간, 2027년은 직전 2개 과세기간 합계')
    ].join('\n      '),
    how: `<li>공제율은 총급여 5,500만원 이하 16.5%, 초과 13.2%입니다(지방소득세 10% 포함).</li>
        <li>연금저축계좌는 연 600만원까지만 인정되고, IRP·퇴직연금과 합쳐 900만원까지 공제 대상입니다. IRP 단독으로도 900만원을 채울 수 있습니다.</li>
        <li>연금저축에 900만원을 몰아 넣으면 600만원만 인정되어, IRP에 300만원을 나눠 넣을 때보다 49만 5,000원(5,500만원 이하 기준) 적게 돌려받습니다.</li>
        <li>ISA 만기 후 60일 안에 연금계좌로 옮긴 금액(전환금액)은 전환액의 10%, 최대 300만원이 900만원 한도와 별도로 한 번 더 인정됩니다(소득세법 제59조의3 제3항·제4항). 2026년 귀속은 직전 과세기간과 해당 과세기간에 걸쳐 납입한 경우 직전 과세기간에 적용된 금액을 차감하고, 2027년 1월 1일 이후 납입분부터는 직전 2개 과세기간에 전환금액으로 공제받은 금액 합계를 300만원에서 뺍니다.</li>
        <li><strong>2027년 1월 1일 시행 개정</strong>(소득세법 제59조의3, 2026. 12. 22. 공포 법률 제22151호): 종합소득이 있는 대통령령으로 정하는 청년이 퇴직연금계좌(IRP, DC형 본인 추가납입)에 납입한 금액은 소득 수준과 관계없이 15%(지방소득세 포함 16.5%)입니다. 연금저축계좌 납입액은 청년이어도 종전 공제율(16.5%·13.2%) 그대로입니다.</li>
        <li>'청년'의 나이·소득 기준은 대통령령에서 정할 사항으로 2026년 12월 28일 현재 공포 전입니다. 정부 세제개편안 문답자료의 만 15~34세(군 복무기간 최대 6년 차감) 기준으로 안내했습니다.</li>
        <li>ISA 전환 추가 인정분은 소득 구간 공제율(16.5%·13.2%)로 계산합니다. 생산적금융 ISA(조세특례제한법 제91조의29)도 2027년 1월 1일부터 같은 전환 대상에 들어가고, 금융위원회는 계좌 출시를 2027년 하반기로 예고했습니다.</li>`,
    src:
      '근거 글: <a href="/pension-savings-irp-tax-credit-2026/">연금저축·IRP 세액공제 900만원</a> · <a href="/tax-changes-2027-household/">2027년 달라지는 연말정산</a> · 소득세법 제59조의3 [시행 2027.1.1.] 법률 제22151호'
  })}

  ${section({
    n: 3,
    id: 'calc-hometown',
    related: [
      ['/hometown-donation-2026-2027-tax-credit/', '고향사랑기부제 2026~2027 세액공제'],
      ['/december-2026-benefit-deadlines/', '12월 31일 마감 6가지']
    ],
    title: '고향사랑기부 세액공제·답례품',
    lead:
      '2026년 기부분은 10만원까지 전액, 10만원 초과 20만원까지 44%, 20만원 초과분 16.5%(지방소득세 포함)를 공제하고, 기부액의 30% 한도로 답례품을 받습니다. 적용 연도를 2027년으로 바꾸면 지방우대권역(1·2권역 44%·16.5%, 3권역 55%·16.5%, 4권역 55%·27.5%)에 따른 공제율로 계산합니다.',
    form: [
      `<label class="calc-field">
        <span class="calc-label">적용 연도 (기부한 해)</span>
        <span class="calc-select"><select name="year">
          <option value="2026" selected>2026년 기부분</option>
          <option value="2027">2027년 기부분</option>
        </select></span>
        <span class="calc-hint">2027년 1월 1일 이후 기부분부터 지방우대권역별 공제율</span>
      </label>`,
      field('gift', '기부액', '20', '만원', '개인 연간 2,000만원 한도'),
      `<label class="calc-field">
        <span class="calc-label">기부 지역 (2027년 기부분)</span>
        <span class="calc-select"><select name="region">
          <option value="r12" selected>1·2권역 (지방우대지수)</option>
          <option value="r3">3권역</option>
          <option value="r4">4권역</option>
        </select></span>
        <span class="calc-hint">2026년 기부분은 전국 동일 공제율입니다</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">특별재난지역 여부</span>
        <span class="calc-select"><select name="disaster">
          <option value="no" selected>일반 지자체</option>
          <option value="yes">특별재난지역(선포일부터 3개월)</option>
        </select></span>
        <span class="calc-hint">특별재난지역은 20만원 초과분 33%</span>
      </label>`
    ].join('\n      '),
    how: `<li>공제율은 기부금 전체에 한 비율을 곱하지 않고 구간별로 나눠 계산합니다. 10만원 이하 전액, 10만원 초과~20만원 이하 44%, 20만원 초과~2,000만원 이하 16.5%입니다.</li>
        <li>특별재난지역에 선포일부터 3개월 안에 기부한 금액은 20만원 초과분에 33%가 적용됩니다.</li>
        <li>답례품은 기부액의 30%를 한도로 지자체가 정한 비율만큼 포인트로 들어오고, 유효기간은 5년입니다.</li>
        <li>2026년 12월 31일 결제분까지 2026년 귀속입니다. 2027년 1월 1일 이후 기부분부터는 조세특례제한법 제58조 [시행 2027.1.1.](2026. 12. 22. 공포 법률 제22152호)에 따라 지방우대권역별로 10만원 초과분 공제율이 달라집니다.</li>
        <li><strong>2027년 기부분 권역별 공제율</strong>(지방소득세 포함): 1·2권역은 지금과 같습니다 — 10만원 초과 20만원까지 44%, 20만원 초과분 16.5%. 3권역은 10만원 초과 20만원까지 55%, 20만원 초과분 16.5%. 4권역은 10만원 초과 20만원까지 55%, 20만원 초과분 27.5%. 특별재난지역은 20만원 초과분 33%입니다.</li>
        <li>같은 해에 여러 지자체에 기부하면 합계액을 기준으로 계산합니다(제58조 제4항). 권역은 행정안전부 지방우대지수로 정해지고, 지자체별 권역 지정 시행령은 2026년 12월 28일 현재 확인되지 않았습니다.</li>`,
    src:
      '근거 글: <a href="/hometown-donation-2026-2027-tax-credit/">고향사랑기부제 2026~2027 세액공제</a> · 조세특례제한법 제58조 [시행 2027.1.1.] 법률 제22152호'
  })}

  ${section({
    n: 4,
    id: 'calc-cartax',
    related: [
      ['/car-tax-prepayment-january-2027/', '자동차세 1월 연납, 5%가 아니라 4.58%인 이유'],
      ['/january-2027-calendar-benefit-tax/', '2027년 1월 신고·신청 달력']
    ],
    title: '자동차세 연납 할인',
    lead:
      '연 5% 이자율을 남은 기간에만 적용해 1월 연납은 연세액의 약 4.58%가 깎입니다. 연세액과 연납 시기를 고르면 공제액과 납부액을 계산합니다.',
    form: [
      field('annual', '자동차세 연세액', '52', '만원', '고지서의 1년치 합계'),
      `<label class="calc-field">
        <span class="calc-label">연납 시기</span>
        <span class="calc-select"><select name="when">
          <option value="jan">1월 (1.16~2.1)</option>
          <option value="mar">3월 (3.16~31)</option>
          <option value="jun">6월 (6.16~30)</option>
          <option value="sep">9월 (9.16~30)</option>
        </select></span>
        <span class="calc-hint">6월·9월은 제2기분에만 적용</span>
      </label>`
    ].join('\n      '),
    how: `<li>공제 이자율은 연 5%지만 연세액 전체에 곱하지 않습니다. 1월 연납은 2월 1일부터 12월 31일까지 334일치(334÷365×5%=4.575%), 3월 연납은 275일치(3.77%)에만 적용됩니다.</li>
        <li>6월·9월 연납은 제2기분(7~12월분) 세액에만 5%·92일치가 적용되어 연세액 기준으로는 2.5%·1.25% 수준입니다.</li>
        <li>2027년 1월분 공제율을 확정한 행정안전부 공고는 2026년 12월 23일 기준 나오지 않아 현행 시행령(지방세법 제128조·시행령 제125조)으로 계산했습니다.</li>`,
    src:
      '근거 글: <a href="/car-tax-prepayment-january-2027/">자동차세 1월 연납, 5%가 아니라 4.58%인 이유</a> · <a href="/january-2027-calendar-benefit-tax/">2027년 1월 신고·신청 달력</a>'
  })}

  ${section({
    n: 5,
    id: 'calc-irp',
    related: [
      ['/retirement-pension-withdrawal-tax-2027/', '퇴직연금 수령과 퇴직소득세 30·40·50% 감면'],
      ['/pension-savings-irp-tax-credit-2026/', '연금저축·IRP 900만원 세액공제']
    ],
    title: 'IRP 연금수령 감면·연금수령한도',
    lead:
      'IRP에서 연금으로 받으면 퇴직소득세를 1~10년차 30%, 11~20년차 40%, 21년차 이후 50% 덜 냅니다. 올해 받을 수 있는 금액은 평가액 ÷ (11 − 연금수령연차) × 120%이고, 11년차부터는 계산식을 적용하지 않습니다.',
    form: [
      field('balance', 'IRP 계좌 평가액', '12000', '만원', '1월 1일(개시 연도는 신청일) 평가액'),
      field('year', '연금수령연차', '1', '년차', '11년차부터는 계산식 없이 잔액까지', '1'),
      field('retire_tax', '퇴직소득세(지방소득세 포함)', '123.2', '만원', '퇴직금 1억·근속 20년 예시는 123만 2,000원', '0.1')
    ].join('\n      '),
    how: `<li>연금수령한도 = 그해 1월 1일 평가액 ÷ (11 − 연금수령연차) × 120%입니다. 개시 신청한 해에는 신청일 평가액을 씁니다(소득세법 시행령 제40조의2).</li>
        <li>연금수령연차는 '최초로 연금을 받을 수 있게 된 날'이 속한 해를 1년차로 세고, 실제로 받은 해가 아니라 받을 수 있게 된 해 기준입니다. 55세에 받을 수 있게 되고 60세에 시작하면 첫해부터 6년차로 계산합니다.</li>
        <li>감면은 실제로 연금으로 받은 금액의 비율만큼 적용됩니다. 10년 이하 30%, 10년 초과~20년 이하 40%, 20년 초과 50%이며 2026년 1월 1일 이후 연금수령분부터 21년차 구간이 생겼습니다(소득세법 제129조 제1항 제5호의3).</li>
        <li>한도를 넘긴 금액은 연금외수령으로 보아 퇴직소득세 100%가 부과되고 감면은 없습니다. 이 계산기는 퇴직소득세 전액을 연금으로 받는다고 가정한 값입니다.</li>
        <li>세액공제 받은 개인 납입금과 운용수익은 연금소득세 3.3~5.5%(나이별)로 따로 과세되며, 이 계산의 퇴직소득세 감면과는 별개입니다.</li>`,
    src:
      '근거 글: <a href="/retirement-pension-withdrawal-tax-2027/">퇴직연금 수령 — 퇴직소득세 30·40·50% 감면과 연금수령한도</a> · <a href="/pension-savings-irp-tax-credit-2026/">연금저축·IRP 900만원 세액공제</a> · 소득세법 제129조·시행령 제40조의2'
  })}

  ${section({
    n: 6,
    id: 'calc-unemployment',
    related: [
      ['/unemployment-benefit-2027-limits-guide/', '실업급여 2027년 상한·하한과 수급기간'],
      ['/february-march-2027-calendar-tax-benefit/', '2027년 2~3월 마감 달력']
    ],
    title: '실업급여(구직급여) 예상 수급액',
    lead:
      '2027년 1월 1일 이후 이직하면 하한액이 하루 68,480원, 상한액이 70,568원입니다(고용보험법 시행령 제68조, 대통령령 제37052호). 이직 전 임금과 나이·가입기간을 넣으면 하루 지급액과 소정급여일수(120~270일)를 곱한 예상 총액을 계산합니다.',
    form: [
      field('wage', '이직 전 3개월 월평균 임금', '300', '만원', '세전 기준, 1일 평균임금은 ÷30으로 계산'),
      field('hours', '1일 소정근로시간', '8', '시간', '8시간 미만이면 하한이 그 시간으로 다시 계산됩니다', '1'),
      `<label class="calc-field">
        <span class="calc-label">이직일 현재 나이</span>
        <span class="calc-select"><select name="age">
          <option value="under50">50세 미만</option>
          <option value="over50">50세 이상 또는 장애인</option>
        </select></span>
        <span class="calc-hint">50세 이상·장애인은 소정급여일수가 30일 많습니다</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">고용보험 피보험기간</span>
        <span class="calc-select"><select name="period">
          <option value="lt1">1년 미만</option>
          <option value="y1to3">1~3년</option>
          <option value="y3to5">3~5년</option>
          <option value="y5to10" selected>5~10년</option>
          <option value="y10">10년 이상</option>
        </select></span>
        <span class="calc-hint">보수 지급 기초일을 합한 피보험단위기간 180일 이상</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">이직 시기</span>
        <span class="calc-select"><select name="when">
          <option value="2027" selected>2027년 1월 1일 이후</option>
          <option value="2026">2026년 12월 31일 이전</option>
        </select></span>
        <span class="calc-hint">하한액은 신청일이 아니라 이직일 기준입니다</span>
      </label>`
    ].join('\n      '),
    how: `<li>1일 평균임금(이직 전 3개월 임금총액 ÷ 그 기간 날수)에 60%를 곱하되, 기초일액이 상한을 넘으면 그 금액으로 깎습니다(고용보험법 제45조 제5항). 상한은 2027년 1월 1일 이후 이직이면 최저임금 10,700원 × 8시간 × 1.374배 = 117,614원, 그 전 이직이면 113,500원입니다.</li>
        <li>2027년 하한액은 최저임금 10,700원 × 1일 8시간 × 80% = 68,480원이고, 상한액은 117,614원 × 60% = 70,568원입니다(고용보험법 시행령 제68조 제1항, 2026. 12. 31. 대통령령 제37052호로 공포, 2027. 1. 1. 시행). 60% 금액이 하한보다 낮으면 하한을 지급합니다(같은 법 제46조 제2항).</li>
        <li>2027년에는 상한 70,568원이 하한 68,480원보다 2,088원 높아, 8시간 근로자는 하한 68,480원부터 상한 70,568원 사이에서 받습니다. 8시간 미만은 그 시간으로 하한을 다시 계산합니다.</li>
        <li>소정급여일수는 이직일 현재 나이와 피보험기간으로 정해집니다(같은 법 별표 1). 50세 미만은 120·150·180·210·240일, 50세 이상·장애인은 120·180·210·240·270일입니다.</li>
        <li>예상 총액은 하루 지급액 × 소정급여일수입니다. 실제 수급은 7일 대기와 실업인정일 수에 따라 달라지고, 이직일 다음 날부터 12개월 안에 받아야 합니다. 시행령 부칙 제2조에 따라 2026년 12월 31일 이전에 이직한 사람은 종전 상한 68,100원 그대로입니다.</li>`,
    src:
      '근거 글: <a href="/unemployment-benefit-2027-limits-guide/">실업급여 2027년 — 상한 70,568원, 하한 68,480원</a> · 고용보험법 제45조·제46조·제50조·별표 1, 시행령 제68조(대통령령 제37052호) · 고용노동부 고시 제2026-60호'
  })}

  ${section({
    n: 7,
    id: 'calc-jeonse_vs_rent',
    related: [
      ['/jeonse-loan-vs-rent-credit-2026/', '전세대출 이자 vs 월세 세액공제 2년 손익'],
      ['/jeonse-guarantee-hug-hf-sgi-2026/', '전세보증금 반환보증 3사 보증료']
    ],
    title: '전세 vs 월세 2년 총비용·절세 시뮬레이터',
    lead:
      '전세 이자·보증료·자기자본 기회비용에서 전세대출 소득공제 절세를 빼고, 월세 24개월과 보증금 기회비용에서 월세 세액공제를 뺀 뒤 두 값을 나란히 놓습니다. 슬라이더를 끌면 숫자·막대·24개월 누적 그래프가 바로 바뀝니다.',
    form: [
      sliderField('deposit', '전세보증금', '20000', '만원', 1000, 100000, 1000, '예: 2억원 → 20000'),
      sliderField('loan_share', '전세대출 비중', '40', '%', 0, 100, 5, '보증금에서 빌리는 비율'),
      sliderField('loan_rate', '전세대출 금리(연)', '4.6', '%', 0, 10, 0.1, '2026년 10월 신규취급 평균 4.63%'),
      sliderField('guarantee_fee', '보증료율(연)', '0.13', '%', 0, 0.5, 0.01, 'HUG 0.097~0.211%, HF 0.04~0.18%'),
      sliderField('rent', '월세액', '70', '만원', 10, 300, 1, '매달 내는 월세(관리비 제외)'),
      sliderField('rent_deposit', '월세보증금', '2000', '만원', 0, 50000, 500, '월세 계약 보증금'),
      sliderField('save_rate', '여유자금 예금금리(연)', '3.6', '%', 0, 8, 0.1, '2026년 12월 은행 정기예금 평균 3.64%'),
      sliderField('salary', '총급여', '5500', '만원', 1000, 20000, 100, '월세 공제율과 한계세율을 가릅니다'),
      `<label class="calc-field">
        <span class="calc-label">12월 31일 기준 주택 보유</span>
        <span class="calc-select"><select name="homes">
          <option value="none">무주택 세대</option>
          <option value="own">1주택 이상</option>
        </select></span>
        <span class="calc-hint">1주택 이상이면 두 혜택 모두 대상이 아닙니다</span>
      </label>`
    ].join('\n      '),
    how: `<li>전세 쪽은 대출 이자(대출액 × 금리 × 2년), 보증료(대출액 × 보증료율 × 2년), 자기자본의 예금 기회비용(자기자본 × 예금금리 × 2년, 이자소득세 15.4% 차감)을 더하고, 전세대출 원리금 상환액의 40%(연 400만원 한도) 소득공제 절세를 뺩니다.</li>
        <li>전세대출 소득공제는 소득공제라서, 절세액은 공제액에 한계세율을 곱한 만큼입니다. 총급여 5,500만원 이하 16.5%, 8,000만원 이하 26.4%, 초과 38.5%로 어림했습니다(지방소득세 포함).</li>
        <li>월세 쪽은 월세 × 24개월, 보증금의 예금 기회비용을 더하고, 월세액의 17%(총급여 5,500만원 이하) 또는 15%(8,000만원 이하) 세액공제를 뺩니다. 공제 대상 월세액은 연 1,000만원까지입니다.</li>
        <li>두 혜택 모두 12월 31일 현재 무주택 세대 요건이 있고, 전세대출은 국민주택규모 이하 주택에 임대인 계좌로 직접 입금된 대출이어야 합니다(소득세법 제52조, 조세특례제한법 제95조의2).</li>
        <li>손익분기: 같은 전세 조건과 2년 총비용이 같아지는 월세액을 구해, 지금 월세와 비교합니다. 누적 그래프는 세제혜택이 연말정산 뒤(12·24개월)에 반영되는 것을 보여 줍니다.</li>
        <li>제외한 것: 관리비·공과금, 이사비·중개보수, 보증금 반환 지연 위험, 매매 전환 계획. 전세대출을 원금까지 갚는 경우(분할상환)에는 공제 대상 원리금이 늘어 절세가 커집니다.</li>`,
    src:
      '근거 글: <a href="/jeonse-loan-vs-rent-credit-2026/">전세대출 이자 vs 월세 세액공제 2년 손익</a> · <a href="/mortgage-refinance-prepayment-fee-2027/">주담대 갈아타기 vs 중도상환수수료 손익분기</a> · <a href="/housing-deduction-2026-comparison/">주택 공제 3종 비교</a> · <a href="/jeonse-guarantee-hug-hf-sgi-2026/">전세보증금 반환보증 보증료</a>'
  })}

  ${section({
    n: 8,
    id: 'calc-refinance',
    related: [
      ['/mortgage-refinance-prepayment-fee-2027/', '주담대 갈아타기 vs 중도상환수수료 손익분기'],
      ['/housing-deduction-2026-comparison/', '주택 공제 3종 비교']
    ],
    title: '주담대 갈아타기 vs 중도상환수수료 손익분기 시뮬레이터',
    lead:
      '기존 대출을 갚을 때 내는 중도상환수수료와 새 대출 부대비용이, 매달 아끼는 이자로 언제 회수되는지 계산합니다. 잔액·두 금리·수수료율·남은 기간을 넣으면 손익분기 개월, 총 순이익, 비용선과 누적 절감선이 만나는 그래프, 금리차별 시나리오가 바로 바뀝니다. 은행 프리셋 버튼으로 2026년 공시 수수료율을 넣을 수 있습니다.',
    form: [
      sliderField('balance', '대출 잔액', '30000', '만원', 1000, 100000, 1000, '예: 3억원 → 30000'),
      sliderField('rate_old', '기존 금리(연)', '5.1', '%', 1, 10, 0.1, '지금 내고 있는 주담대 금리'),
      sliderField('rate_new', '갈아탈 금리(연)', '4.6', '%', 1, 10, 0.1, '새 대출 금리, 우대조건 반영 후'),
      sliderField('fee_rate', '중도상환수수료율', '0.75', '%', 0, 2, 0.01, '계약서·은행 공시의 내 대출 요율'),
      sliderField('remain', '남은 기간', '24', '개월', 6, 360, 6, '만기까지 남은 개월'),
      sliderField('elapsed', '대출 받은 뒤 지난 기간', '12', '개월', 0, 120, 1, '3년(36개월)이 지나면 수수료 0원'),
      sliderField('extra', '부대비용', '40', '만원', 0, 500, 10, '인지세·근저당 설정·말소 등'),
      feePresets()
    ].join('\n      '),
    how: `<li>중도상환수수료 = 중도상환원금 × 수수료율 × (잔존일수 ÷ 대출기간)입니다. 대출기간이 3년을 넘으면 대출일부터 3년째 되는 날을 만기로 봅니다(금융소비자보호법 제20조 제1항 제4호 나목, 감독규정 제14조 제6항). 그래서 30년 만기 대출도 분모가 36개월이고, 받은 뒤 12개월이 지났다면 잔존 24개월분만 붙습니다.</li>
        <li>2026년 은행권 수수료율은 고정금리형 0.59~0.75%, 변동금리형 0.55~0.95%입니다. 카카오뱅크는 2027년 6월 30일까지 면제입니다. 위 프리셋 버튼은 은행연합회 소비자포털 공시(2026년 1월 재산정)와 각 은행 안내를 대조한 값입니다.</li>
        <li>월 이자 절감액 = 대출 잔액 × (기존 금리 − 새 금리) ÷ 12입니다. 잔액 3억원에서 0.5%포인트 차이면 월 12만 5,000원입니다.</li>
        <li>손익분기 개월 = (중도상환수수료 + 부대비용) ÷ 월 이자 절감액입니다. 이 개월을 넘기면 그 뒤로 아끼는 이자가 그대로 이익이 됩니다.</li>
        <li>부대비용은 인지세(1억 초과~10억 이하 15만원), 근저당권 설정 등록면허세(채권최고액의 0.2%), 기존 근저당 말소(15만~30만원), 감정평가(0~50만원)를 합친 값입니다. 은행이 지원하는 대환 상품이 많아 실제 부담은 0원에서 100만원 넘게 갈립니다(인지세법 제3조, 지방세법 제28조).</li>
        <li>금리차 시나리오 표는 수수료·부대비용을 그대로 두고 새 금리만 바꿔 손익분기를 다시 계산한 것입니다. 0.2%포인트 안쪽이면 남은 기간이 길지 않은 한 회수하기 어렵습니다.</li>
        <li>제외한 것: DSR·LTV 규제로 줄어드는 대환 한도, 새 대출의 우대조건이 깨질 위험, 변동금리로 바뀐 뒤의 금리 상승, 원금 분할상환에 따른 이자 감소. 잔여 기간 동안 원금은 갚지 않고 이자만 낸다고 가정했습니다.</li>`,
    src:
      '근거 글: <a href="/mortgage-refinance-prepayment-fee-2027/">주담대 갈아타기 vs 중도상환수수료 손익분기 가이드</a> · <a href="/jeonse-loan-vs-rent-credit-2026/">전세대출 이자 vs 월세 세액공제 2년 손익</a> · <a href="/housing-deduction-2026-comparison/">주택 공제 3종 비교</a> · 금융소비자보호법 제20조·감독규정 제14조 제6항, 은행연합회 소비자포털 공시'
  })}

  ${section({
    n: 9,
    id: 'calc-take_home',
    related: [
      ['/salary-take-home-2026-2027/', '2026~2027 연봉별 실수령액 총정리'],
      ['/retirement-pension-withdrawal-tax-2027/', '퇴직연금 수령과 퇴직소득세 감면']
    ],
    title: '2026~2027 연봉 실수령액·비과세·절세 시뮬레이터',
    lead:
      '세전 연봉과 비과세 식대, 부양가족·자녀 수, 연금계좌 납입액을 넣으면 4대보험과 소득세·지방소득세를 항목별로 뜯어 월 실수령액을 계산합니다. 적용 연도를 바꾸면 2027년 국민연금 10%·장기요양 0.9994% 인상이 실수령을 얼마나 줄이는지 같은 조건으로 바로 비교되고, 월 급여가 어디로 가는지와 연봉 구간별 한계 실수령률을 그래프로 보여 줍니다.',
    form: [
      sliderField('salary', '세전 연봉(총급여)', '5000', '만원', 2000, 20000, 100, '예: 5,000만원 → 5000', 'f-take-salary'),
      sliderField('meal', '월 비과세 식대', '0', '만원', 0, 20, 1, '식대 비과세는 월 20만원까지'),
      `<label class="calc-field">
        <span class="calc-label">부양가족 수(본인 포함)</span>
        <span class="calc-select"><select name="deps">
          <option value="1" selected>1명(본인만)</option>
          <option value="2">2명</option>
          <option value="3">3명</option>
          <option value="4">4명</option>
          <option value="5">5명</option>
          <option value="6">6명</option>
          <option value="7">7명</option>
          <option value="8">8명 이상</option>
        </select></span>
        <span class="calc-hint">1명당 기본공제 150만원</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">20세 이하 자녀 수</span>
        <span class="calc-select"><select name="kids">
          <option value="0" selected>0명</option>
          <option value="1">1명</option>
          <option value="2">2명</option>
          <option value="3">3명 이상</option>
        </select></span>
        <span class="calc-hint">자녀세액공제 25·55·95만원</span>
      </label>`,
      sliderField('pension', '연금저축·IRP 추가 납입', '0', '만원', 0, 900, 10, '합산 900만원까지 세액공제'),
      `<label class="calc-field">
        <span class="calc-label">적용 연도</span>
        <span class="calc-select"><select name="year">
          <option value="2026" selected>2026년</option>
          <option value="2027">2027년</option>
        </select></span>
        <span class="calc-hint">2027년은 국민연금 10%·장기요양 0.9994%</span>
      </label>`
    ].join('\n      '),
    how: `<li>4대보험은 근로자 부담분만 뺍니다. 2026년 국민연금 4.75%, 건강보험 3.595%(보험료율 7.19%의 절반), 장기요양은 건강보험료의 13.14%, 고용보험 0.9%입니다. 2027년에는 국민연금이 5.0%, 장기요양이 건강보험료의 13.90%로 오르고 건강보험료율은 7.19%로 동결됩니다.</li>
        <li>국민연금은 기준소득월액 상한 월 659만원·하한 월 41만원을 적용합니다. 연봉이 그 위로 올라도 연금보험료는 늘지 않습니다.</li>
        <li>근로소득공제는 총급여 구간별로 70%·40%·15%·5%·2%를 적용하고 한도는 2,000만원입니다(소득세법 제47조).</li>
        <li>기본공제는 본인을 포함한 부양가족 1명당 150만원, 국민연금 보험료는 낸 금액 전액을 소득공제합니다. 자녀가 있으면 산출세액에서 자녀세액공제(1명 25만·2명 55만·3명 95만원)를 뺍습니다.</li>
        <li>근로소득세액공제는 산출세액 130만원 이하 55%, 초과분 30%에 총급여별 한도를 적용합니다. 한도는 3,300만원 이하 74만원, 3,300만~7,000만원은 74만원에서 66만원까지 0.008씩, 7,000만~1억 2,000만원은 66만원에서 50만원까지 1원당 0.5원씩, 1억 2,000만원 초과는 50만원에서 20만원까지 1원당 0.5원씩 줄어듭니다(소득세법 제59조 제2항). 7,000만원을 1원 넘는다고 실수령이 갑자기 줄지는 않고, 7,000만~7,032만원 32만원 구간에 걸쳐 한도가 16만원(지방소득세 포함 17만 6,000원) 줄어듭니다.</li>
        <li>연금저축·IRP 납입액은 총급여 5,500만원 이하 16.5%, 초과 13.2%(지방소득세 포함)로 900만원까지 세액공제합니다. 납입액은 저축이라 월 실수령에서 빼고, 환급액을 더한 <strong>연간 실질 가처분소득</strong>을 따로 보여 줍니다.</li>
        <li>비과세 식대는 현물 식사를 제공하지 않는 근로자가 받는 월 20만원 이하의 식사대로, 4대보험료와 과세소득에서 빠집니다(소득세법 제12조 제3호 러목).</li>
        <li>제외한 것: 카드·의료비·월세·보장성 보험료·교육비 공제, 부양가족의 소득·나이 요건, 회사의 원천징수 방식. 실제 급여명세서와는 이 항목들만큼 차이가 납니다.</li>`,
    src:
      '근거 글: <a href="/salary-take-home-2026-2027/">2026~2027 연봉별 실수령액</a> · <a href="/retirement-pension-withdrawal-tax-2027/">퇴직연금 수령과 퇴직소득세</a> · <a href="/dual-income-couple-deduction-allocation-2026/">맞벌이 공제 몰아주기</a> · 소득세법 제47조·제51조의3·제55조·제59조·제59조의3·제59조의4, 지방세법 제103조의15, 국민건강보험법 시행령 제44조'
  })}

  ${section({
    n: 10,
    id: 'calc-buy_vs_rent',
    related: [
      ['/buy-vs-jeonse-vs-rent-2026/', '매매 vs 전세·월세 총비용 손익분기'],
      ['/one-house-capital-gains-first-home-2026/', '1세대 1주택 양도세·생애최초 취득세']
    ],
    title: '내 집 마련(매매) vs 전세 vs 월세 3-way 총비용 시뮬레이터',
    lead:
      '매매(취득세·주담대 이자·보유세·기회비용−집값 변동), 전세(대출 이자·보증료·기회비용−소득공제), 월세(월세·보증금 기회비용−세액공제)를 같은 조건에서 2년 또는 5년으로 나란히 놓습니다. 슬라이더를 끌면 막대·누적 선 그래프·집값 시나리오 표가 바로 바뀌고, 집값이 연 몇 % 이상 올라야 매매가 유리해지는지도 함께 계산합니다.',
    form: [
      sliderField('price', '매매가', '60000', '만원', 10000, 200000, 1000, '예: 6억원 → 60000'),
      sliderField('deposit', '전세보증금', '36000', '만원', 1000, 150000, 1000, '같은 집의 전세 시세', 'f-buy-deposit'),
      sliderField('rent_deposit', '월세보증금', '3000', '만원', 0, 50000, 500, '월세 계약 보증금', 'f-buy-rentdep'),
      sliderField('rent', '월세액', '90', '만원', 10, 400, 5, '매달 내는 월세(관리비 제외)', 'f-buy-rent'),
      sliderField('cash', '보유 현금(자기자본)', '20000', '만원', 0, 200000, 1000, '세 시나리오에 같은 금액을 넣습니다'),
      sliderField('mortgage', '주담대 금리(연)', '4.3', '%', 1, 10, 0.1, '2026년 12월 신규취급 기준 예시'),
      sliderField('jeonse_rate', '전세대출 금리(연)', '4.6', '%', 0, 10, 0.1, '2026년 10월 신규취급 평균 4.63%'),
      sliderField('save', '예금금리(연)', '3.6', '%', 0, 8, 0.1, '자기자본 기회비용의 기준'),
      `<div class="calc-field is-slider">
        <label class="calc-label" for="f-grow">집값 연 상승률 가정</label>
        <span class="calc-input"><input id="f-grow" type="number" name="grow" inputmode="decimal" min="-2" max="5" step="0.5" value="2" autocomplete="off"> <em>%</em></span>
        <input class="calc-range" type="range" min="-2" max="5" step="0.5" value="2" data-sync="grow" aria-label="집값 연 상승률 슬라이더">
        <span class="calc-hint">−2%부터 +5%까지. 마이너스면 집값이 내리는 경우입니다</span>
      </div>`,
      sliderField('fee', '전세 보증료율(연)', '0.13', '%', 0, 0.5, 0.01, 'HUG 0.097~0.211%, HF 0.04~0.18%'),
      sliderField('salary', '총급여', '5500', '만원', 1000, 20000, 100, '한계세율과 월세 공제율을 가릅니다', 'f-buy-salary'),
      `<label class="calc-field">
        <span class="calc-label">비교 기간</span>
        <span class="calc-select"><select name="years">
          <option value="2" selected>2년</option>
          <option value="5">5년</option>
        </select></span>
        <span class="calc-hint">기간이 길수록 집값 변동과 기회비용이 커집니다</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">생애최초 취득세 감면</span>
        <span class="calc-select"><select name="first">
          <option value="no" selected>받지 않음</option>
          <option value="yes">받음(12억원 이하, 200만원)</option>
        </select></span>
        <span class="calc-hint">산출 취득세가 200만원 이하면 취득세·지방교육세 0원</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">주담대 상환 방식</span>
        <span class="calc-select"><select name="payoff">
          <option value="amort" selected>원리금균등(30년)</option>
          <option value="interest">이자만(만기일시)</option>
        </select></span>
        <span class="calc-hint">원리금균등이면 갚은 원금만큼 이자가 줄어듭니다</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">주담대 이자 소득공제 한도</span>
        <span class="calc-select"><select name="ded">
          <option value="2000" selected>2,000만원(15년 이상·고정+비거치)</option>
          <option value="1800">1,800만원(15년 이상·고정 또는 비거치)</option>
          <option value="800">800만원(15년 이상·그 밖)</option>
          <option value="600">600만원(10년 이상)</option>
        </select></span>
        <span class="calc-hint">기준시가 6억원 이하·무주택 또는 1주택 세대주</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">중개보수 포함</span>
        <span class="calc-select"><select name="broker">
          <option value="yes" selected>포함(법정 상한요율)</option>
          <option value="no">포함하지 않음</option>
        </select></span>
        <span class="calc-hint">매매는 매수·매도 각각, 전세·월세는 계약 때 한 번. 부가세 별도</span>
      </label>`
    ].join('\n      '),
    how: `<li>매매는 취득세(6억원 이하 1%, 6~9억원 1~3% 누진, 9억원 초과 3%)와 지방교육세(취득세의 10%), 주담대 이자, 보유세(재산세 근사), 자기자본의 예금 기회비용을 더하고, 장기주택저당차입금 이자 소득공제 절세와 집값 변동액을 뺍니다.</li>
        <li>장기주택저당차입금 이자 소득공제는 취득 당시 기준시가 6억원 이하 주택을 담보로 한 10년 이상 대출에만 적용되고, 한도는 상환 방식에 따라 600만·800만·1,800만·2,000만원입니다(소득세법 제52조). 소득공제라서 절세액은 한도에 한계세율을 곱한 만큼입니다.</li>
        <li>전세는 전세대출 이자와 보증료, 자기자본 기회비용을 더하고 전세대출 원리금 40%(연 400만원 한도) 소득공제 절세를 뺍니다. 월세는 월세×개월 수와 보증금 기회비용을 더하고 월세액의 17%·15%(연 1,000만원 한도) 세액공제를 뺍니다.</li>
        <li>세 시나리오 모두 같은 보유 현금을 넣습니다. 매매는 그 돈이 집값으로 묶이고, 전세·월세는 보증금으로 묶이므로, 묶인 돈의 예금 이자(이자소득세 15.4% 차감)를 기회비용으로 계산합니다.</li>
        <li>보유세는 공시가격을 매매가의 70%로 가정하고, 1세대 1주택 공정시장가액비율(공시 3억 이하 43%·6억 이하 44%·초과 45%)과 특례세율(0.05~0.35%), 도시지역분 0.14%, 지방교육세 20%로 계산했습니다. 공시 9억원을 넘으면 표준세율(0.1~0.4%)을 씁니다.</li>
        <li>원리금균등은 30년 만기로 매달 같은 금액을 내는 조건입니다. 거치기간이 없고 금리가 만기까지 그대로라고 가정했으며, 5년마다 금리가 바뀌는 변동금리는 반영하지 않습니다.</li>
        <li>손익분기 상승률은 매매의 고정비용(취득세·중개보수·이자·보유세·기회비용−절세)에서 전세·월세 총비용을 뺀 금액을 매매가로 나눠, 보유 기간 동안 그만큼 집값이 올라야 본전이 되는 연 상승률을 구한 값입니다. 팔 때 중개보수는 현재 집값 가정으로 고정해 계산합니다.</li>
        <li><strong>중개보수</strong>는 공인중개사법 시행규칙 별표 1의 법정 상한요율로 계산합니다. 매매는 2억~9억원 0.4%, 9~12억원 0.5%, 12~15억원 0.6%, 15억원 이상 0.7%이고, 임대차는 1억~6억원 0.3%, 6~12억원 0.4%, 12~15억원 0.5%, 15억원 이상 0.6%입니다. 한쪽(매수인·임차인)이 내는 금액이라 매매는 살 때와 팔 때 각각 한 번씩 두 번 잡았고, 전세·월세는 계약할 때 한 번만 넣었습니다. 월세의 거래금액은 보증금+월세×100(5,000만원 미만이면 월세×70)이고, 부가세는 별도입니다.</li>
        <li>제외한 것: 이사비, 등기·법무 비용, 관리비·공과금, 대출 중도상환수수료, 종합부동산세(공시가격 12억원 초과 1주택), 다주택 중과 취득세(8%·12%), 전세보증금 반환 지연 위험, 전세·월세 보증금 대출(월세보증금이 보유 현금보다 큰 경우).</li>`,
    src:
      '근거 글: <a href="/buy-vs-jeonse-vs-rent-2026/">내 집 마련 vs 전세·월세 총비용 손익분기</a> · <a href="/housing-deduction-2026-comparison/">주택 공제 3종 비교</a> · <a href="/jeonse-loan-vs-rent-credit-2026/">전세대출 vs 월세 세액공제</a> · 지방세법 제11조·제111조·제111조의2·제151조, 소득세법 제52조, 조세특례제한법 제87조·제95조의2, 공인중개사법 시행규칙 별표 1'
  })}

  ${section({
    n: 11,
    id: 'calc-health_insurance',
    related: [
      ['/health-insurance-dependent-voluntary-2026/', '건강보험 피부양자 탈락 — 지역 vs 임의계속가입'],
      ['/side-job-freelancer-tax-health-2026/', '투잡·프리랜서 3.3% 환급과 보수외소득 2,000만원']
    ],
    title: '건강보험 피부양자 탈락 · 지역가입자 vs 임의계속가입 비교 시뮬레이터',
    lead:
      '퇴직 전 월급과 퇴직 후 세대 소득·재산을 넣으면 피부양자로 남을 수 있는지 세 가지 기준(소득 2,000만원·사업소득·재산 과표 5.4억원)으로 먼저 판정하고, 탈락했을 때 지역가입자 보험료와 임의계속가입 보험료를 월 합계와 36개월 누적액으로 나란히 계산합니다. 주택금융부채 공제를 신청했다면 재산분에서 그만큼 빼고 계산합니다. 슬라이더를 끌면 막대와 누적 그래프가 바로 바뀝니다.',
    form: [
      sliderField('retire_pay', '퇴직 전 보수월액', '400', '만원', 100, 1000, 10, '최근 12개월 보수월액 평균 — 임의계속가입 보험료의 기준', 'f-hi-pay'),
      sliderField('income', '퇴직 후 연간 합산소득(세대)', '2400', '만원', 0, 6000, 100, '세대의 이자·배당·사업·연금·근로·기타소득 합계', 'f-hi-income'),
      sliderField('pension', '그중 연금·근로소득', '1200', '만원', 0, 6000, 100, '지역보험료는 50%만 반영됩니다(피부양자 판정은 전액)', 'f-hi-pension'),
      `<label class="calc-field">
        <span class="calc-label">사업자등록</span>
        <span class="calc-select"><select name="business">
          <option value="no" selected>없음</option>
          <option value="yes">있음</option>
        </select></span>
        <span class="calc-hint">사업자등록이 있으면 사업소득 0원이어야 피부양자 유지</span>
      </label>`,
      sliderField('biz_income', '사업소득(연)', '0', '만원', 0, 5000, 100, '소득금액(수입−필요경비) 기준', 'f-hi-biz'),
      `<label class="calc-field">
        <span class="calc-label">주택임대소득</span>
        <span class="calc-select"><select name="rent">
          <option value="no" selected>없음</option>
          <option value="yes">있음</option>
        </select></span>
        <span class="calc-hint">있으면 사업자등록과 관계없이 피부양자 제외</span>
      </label>`,
      sliderField('property', '재산세 과세표준 합계(세대)', '30000', '만원', 0, 200000, 1000, '세대의 주택·건물·토지 과표 합계(시세 아님). 무주택이면 전월세 평가액도 포함', 'f-hi-property'),
      sliderField('housing_debt', '주택금융부채(주담대·전세대출 잔액)', '0', '만원', 0, 100000, 1000, '공제 신청한 대출 잔액. 없으면 0', 'f-hi-debt'),
      `<label class="calc-field">
        <span class="calc-label">주택금융부채 공제 대상</span>
        <span class="calc-select"><select name="housing_kind">
          <option value="none" selected>해당 없음</option>
          <option value="own">1세대 1주택(주택 구입 대출)</option>
          <option value="rent">1세대 무주택(전·월세 대출)</option>
        </select></span>
        <span class="calc-hint">1주택은 잔액×공정시장가액비율(최대 5,000만원), 무주택은 잔액×30%</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">가족 중 직장가입자</span>
        <span class="calc-select"><select name="family">
          <option value="yes" selected>있음(피부양자 등재 가능)</option>
          <option value="no">없음(등재 불가)</option>
        </select></span>
        <span class="calc-hint">배우자·부모·자녀 중 직장가입자가 있어야 피부양자가 됩니다</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">비교 기간</span>
        <span class="calc-select"><select name="months">
          <option value="12">12개월</option>
          <option value="24">24개월</option>
          <option value="36" selected>36개월(임의계속가입 최대)</option>
        </select></span>
        <span class="calc-hint">임의계속가입은 퇴직 다음 날부터 최대 36개월</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">적용 연도</span>
        <span class="calc-select"><select name="year">
          <option value="2026" selected>2026년</option>
          <option value="2027">2027년</option>
        </select></span>
        <span class="calc-hint">건보료율 7.19%는 같고, 장기요양만 13.14% vs 13.90%</span>
      </label>`
    ].join('\n      '),
    how: `<li>피부양자 소득요건은 모든 소득(사업·금융·연금·근로·기타)을 합해 연 2,000만원 이하입니다. 사업소득은 원칙적으로 없어야 하고, 사업자등록이 없거나 장애인·국가유공자라면 연 500만원까지 없는 것으로 봅니다. 주택임대소득은 이 예외에서 빠져 하나라도 있으면 탈락합니다(국민건강보험법 시행규칙 별표 1의2).</li>
        <li><strong>세대 합산</strong>: 지역가입자 보험료는 세대 단위로 매기고, 재산·소득은 같은 세대의 배우자·세대원 것을 합칩니다. 위 입력은 본인 한 사람 것이 아니라 <strong>세대 합산 금액</strong>을 넣어야 합니다. 기혼자는 부부 모두 소득요건을 따로 채워야 피부양자가 되므로, 배우자 소득이 2,000만원을 넘으면 신청자만 유지되는 경우도 있습니다.</li>
        <li>재산요건은 재산세 과세표준 합계 5억 4,000만원 이하입니다. 5억 4,000만원을 넘고 9억원 이하라면 소득이 연 1,000만원 이하여야 하고, 9억원을 넘으면 소득과 관계없이 피부양자가 될 수 없습니다. 형제·자매는 1억 8,000만원 이하로 기준이 더 낮습니다.</li>
        <li><strong>주택금융부채 공제</strong>: 실제 거주 목적으로 산 1세대 1주택(공시가격 6억원 이하)의 주택 구입 대출은 잔액에 공정시장가액비율(2026년 1주택 43~45%)을 곱한 금액을, 1세대 무주택의 전·월세 대출은 잔액의 30%를 재산 과표에서 빼 줍니다(국민건강보험법 시행령 제42조의2). 1주택 공제는 최대 5,000만원이고 그 주택의 재산세 과표를 넘을 수 없으며, 기본공제 1억원과 함께 적용됩니다. 자동 반영되지 않으니 공단에 따로 신청해야 하고, 신청한 다음 달 보험료부터 빠집니다.</li>
        <li>지역가입자 보험료는 <strong>소득월액 × 7.19%</strong> + <strong>재산 점수 × 211.5원</strong>입니다. 소득월액은 사업·이자·배당·기타소득 100%, 근로·연금소득 50%를 반영하며, 1,000만원 이하 이자·배당은 합산하지 않습니다. 재산은 과세표준에서 1억원을 뺀 금액을 시행령 별표 4의 60등급 표에 넣어 점수를 구하고, 합계는 월 20,160원에서 4,591,740원 사이로 맞춥니다.</li>
        <li>장기요양보험료는 건강보험료에 장기요양보험료율을 곱합니다. 2026년은 소득 대비 0.9448%(건보료의 13.14%), 2027년은 0.9994%(건보료의 13.90%)입니다.</li>
        <li>임의계속가입은 퇴직 전 18개월 중 직장가입자였던 기간이 통산 1년 이상인 사람이, 최초 지역보험료를 고지받은 날부터 그 납부기한에서 2개월이 지나기 전에 신청합니다. 최대 36개월 유지되고, 보험료는 최근 12개월 보수월액 평균 × 7.19%에서 경감 50%를 적용해 3.595%만 냅니다(보험료 경감고시 제9조). 연 2,000만원을 넘는 소득에는 보수 외 소득월액보험료가 따로 부과됩니다.</li>
        <li>2027년 건강보험료율과 재산 부과점수당 금액은 2026년과 같은 7.19%·211.5원으로 동결됐습니다(2026년 9월 8일 건정심). 월 보험료 상한·하한 고시(현행 보건복지부고시 제2025-222호)는 매년 12월 말에 개정되며, 2027년분 새 고시는 2026년 12월 14일 현재 나오지 않아 2026년 값(20,160원~4,591,740원)을 적용했습니다.</li>`,
    src:
      '근거 글: <a href="/health-insurance-dependent-voluntary-2026/">건강보험 피부양자 탈락 — 지역 vs 임의계속가입</a> · <a href="/side-job-freelancer-tax-health-2026/">투잡·프리랜서 3.3% 환급과 건보료 2,000만원</a> · 국민건강보험법 제69조·제71조·제110조, 시행령 제41조·제42조·별표 4, 시행규칙 별표 1의2, 보건복지부고시 제2025-221호(보험료 경감)·제2025-222호(상한·하한), 2026년 제15차 건정심 결과'
  })}

  ${section({
    n: 12,
    id: 'calc-jeonse_loan',
    related: [
      ['/jeonse-loan-bultimmok-vs-bank-2026/', '버팀목·청년·신혼 전세대출 자격·금리·한도'],
      ['/credit-score-dsr-loan-rate-2026/', '신용점수·스트레스 DSR과 대출 금리 우대']
    ],
    title: '버팀목(일반·청년·신혼) vs 시중은행 전세대출 비교 시뮬레이터',
    lead:
      '임차보증금과 소득·순자산을 넣으면 버팀목 자격을 먼저 판정하고(소득·순자산·보증금 상한), 정책대출의 예상 금리와 최대 한도를 계산해 시중은행 전세대출과 이자를 나란히 놓습니다. 대상 유형·지역·자녀 수를 바꾸면 금리와 한도가 바로 바뀌고, 막대와 월별 누적 이자 차이 그래프가 같이 움직입니다.',
    form: [
      `<label class="calc-field">
        <span class="calc-label">대상 유형</span>
        <span class="calc-select"><select name="type">
          <option value="normal" selected>일반 버팀목</option>
          <option value="youth">청년전용(만 19~34세)</option>
          <option value="newlywed">신혼부부전용</option>
        </select></span>
        <span class="calc-hint">신혼·2자녀 이상은 소득·보증금·한도 기준이 더 높습니다</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">대상 주택 지역</span>
        <span class="calc-select"><select name="region">
          <option value="cap" selected>수도권(서울·인천·경기)</option>
          <option value="local">수도권 외</option>
        </select></span>
        <span class="calc-hint">지방 주택은 기본금리 0.2%p 인하, 보증금·한도는 낮음</span>
      </label>`,
      sliderField('deposit', '임차보증금', '20000', '만원', 1000, 60000, 1000, '예: 2억원 → 20000', 'f-jl-deposit'),
      sliderField('income', '부부합산 연소득', '4500', '만원', 0, 10000, 100, '최근년도 또는 최근 1년 총소득', 'f-jl-income'),
      sliderField('own_income', '신청인 본인 연소득', '4500', '만원', 0, 10000, 100, '신혼부부전용 소득 완화 확인용(합산 7,500만 초과 시)', 'f-jl-own'),
      sliderField('asset', '부부합산 순자산(억원)', '3', '억원', 0, 20, 0.05, '자산−부채. 3억 4,500만원이면 3.45', 'f-jl-asset'),
      `<label class="calc-field">
        <span class="calc-label">미성년 자녀 수</span>
        <span class="calc-select"><select name="kids">
          <option value="0" selected>0명</option>
          <option value="1">1명</option>
          <option value="2">2명</option>
          <option value="3">3명 이상</option>
        </select></span>
        <span class="calc-hint">자녀 우대 0.3·0.5·0.7%p, 2자녀 이상은 소득·한도 상향</span>
      </label>`,
      sliderField('bank_rate', '시중은행 전세대출 금리(연)', '4.63', '%', 2, 8, 0.01, '2026년 10월 신규 취급 평균 4.63%', 'f-jl-bank'),
      `<label class="calc-field">
        <span class="calc-label">대출 기간</span>
        <span class="calc-select"><select name="term">
          <option value="2" selected>2년</option>
          <option value="4">4년</option>
        </select></span>
        <span class="calc-hint">버팀목 기본은 2년 일시상환·연장 가능</span>
      </label>`
    ].join('\n      '),
    how: `<li>버팀목 기본금리는 국토교통부 고시 변동금리(2026년 10월 19일 기준)입니다. 일반은 소득 2,000만·4,000만·6,000만·7,500만원 구간과 보증금 5,000만·1억원 구간으로 2.5~3.5%, 청년은 소득 구간으로 2.2~3.3%, 신혼은 1.9~3.3%(보증금 5,000만·1억·1억 5,000만원 구간 +0.1%씩)입니다.</li>
        <li>자격 기준은 부부합산 연소득 5,000만원 이하, 합산 순자산 3억 4,500만원 이하, 임차보증금 수도권 3억·수도권 외 2억원 이하입니다. 2자녀 이상 가구는 소득 6,000만원·보증금 수도권 4억/지방 3억원, 신혼가구는 소득 7,500만원·보증금 수도권 4억/지방 3억원으로 완화됩니다.</li>
        <li>한도는 보증금의 70%(2자녀 이상·신혼은 80%)와 호당 한도 중 작은 금액입니다. 일반은 수도권 1억 2,000만·수도권 외 8,000만원, 신혼·2자녀 이상은 수도권 2억 5,000만(주택금융신용보증서는 2억 2,200만)·수도권 외 1억 6,000만원, 청년은 1억 5,000만원(만 25세 미만 단독세대주 1억 2,000만원)입니다.</li>
        <li>자녀가 있으면 1자녀 0.3%p·2자녀 0.5%p·3자녀 0.7%p를 빼 주고(우대 상한 0.5%p, 다자녀가구 0.7%p), 수도권 외 주택은 기본금리에서 0.2%p를 더 내립니다. 우대 적용 후 금리가 연 1.0%보다 낮으면 1.0%로 맞춥니다.</li>
        <li>이자는 만기일시상환(원금은 만기에 갚고 이자만 내는 방식)이라 대출금액×금리×기간으로 계산했습니다. 시중은행도 같은 금액을 같은 기간 빌린다고 가정했고, 금리는 2026년 10월 예금은행 전세자금대출 신규 취급 평균 4.63%를 기본값으로 넣었습니다(5대 은행 12월 4일 창구 금리 3.85~6.55%).</li>
        <li>보증료는 이자와 별도로 냅니다. HF 주택금융신용보증서는 0.12%(보증금 1억원 이하)·0.15~0.22%(1억원 초과~4억원), HUG 전세금안심대출보증은 대출금의 0.05%에 전세금반환보증금액의 0.128%(아파트)·0.154%(그 외)를 더한 구조입니다. 표의 '보증료(연, 참고)'는 보증금액과 대출금액이 같다고 보고 계산한 범위이고, 실제 금액은 보증기관 심사로 정해집니다.</li>
        <li><strong>신혼 소득 완화</strong>: 2026년 10월 19일부터 신혼부부전용은 부부합산 소득이 7,500만원을 넘어도 <strong>신청인 한 사람의 소득이 5,000만원 이하</strong>면 신청할 수 있습니다. 대신 금리에 0.3%p가 붙고, 신청인이 매매·임대차계약서상 계약자여야 하며 DTI는 신청인 소득·부채로만 심사합니다. 위 계산기는 대상 유형을 '신혼부부전용'으로 고르고 합산 소득이 7,500만원을 넘을 때 '신청인 본인 연소득'을 5,000만원 이하로 넣으면 이 완화를 적용해 자격을 판정합니다.</li>
        <li>제외한 것: 세대주·무주택 요건과 전용면적 85㎡ 기준은 입력받지 않고 충족한다고 가정했습니다. 청년은 만 19~34세(중소기업 취업청년은 병역기간 연장해 최대 39세), 신혼은 혼인 7년 이내·3개월 내 결혼 예정이어야 합니다.</li>`,
    src:
      '근거 글: <a href="/jeonse-loan-bultimmok-vs-bank-2026/">버팀목·청년·신혼 전세대출 자격·금리·한도와 시중은행 비교</a> · <a href="/credit-score-dsr-loan-rate-2026/">신용점수·스트레스 DSR과 대출 금리 우대</a> · 주택도시기금 버팀목전세자금대출 상품안내(2026.10.19 기준 고시), 한국은행 ECOS, 금융감독원 금융상품통합비교공시'
  })}

  ${section({
    n: 13,
    id: 'calc-dsr_limit',
    related: [
      ['/credit-score-dsr-loan-rate-2026/', '신용점수·스트레스 DSR과 주담대 한도'],
      ['/didimdol-vs-newborn-special-loan-2026/', '디딤돌 vs 신생아 특례대출']
    ],
    title: '스트레스 DSR 3단계 · 연봉별 주담대 최대 한도 시뮬레이터',
    lead:
      '세전 연소득과 신규 주담대 금리를 넣으면 지역(수도권·지방)과 금리 유형(변동·5년 혼합·5년 주기)에 따라 붙는 스트레스 가산금리와 심사 적용 금리를 먼저 구하고, DSR 40%(1금융권)와 50%(2금융권) 최대 한도를 나란히 계산합니다. 기존 대출의 연 원리금을 넣으면 그만큼 줄어드는 한도와, 기존 대출이 없을 때와의 차이도 바로 보입니다.',
    form: [
      sliderField('income', '세전 연소득(부부합산)', '5000', '만원', 2000, 20000, 100, '예: 5,000만원 → 5000', 'f-dsr-income'),
      sliderField('existing', '기존 대출 연간 원리금 상환액', '600', '만원', 0, 6000, 50, '주담대·전세대출·신용대출 등 모든 가계대출', 'f-dsr-existing'),
      sliderField('rate', '신규 주담대 기본 금리(연)', '4.30', '%', 2, 8, 0.01, '은행이 제시한 실제 약정금리', 'f-dsr-rate'),
      `<label class="calc-field">
        <span class="calc-label">상환 기간</span>
        <span class="calc-select"><select name="term">
          <option value="30" selected>30년</option>
          <option value="40">40년</option>
        </select></span>
        <span class="calc-hint">기간이 길수록 월 상환액은 줄고 한도는 늘어납니다</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">금리 유형</span>
        <span class="calc-select"><select name="kind">
          <option value="variable" selected>변동형(주기 5년 미만)</option>
          <option value="mixed">5년 혼합형(5년 고정 후 변동)</option>
          <option value="cycle">5년 주기형(5년마다 금리 변경)</option>
          <option value="fixed">순수 고정형(만기까지 고정)</option>
        </select></span>
        <span class="calc-hint">고정 기간이 길수록 스트레스 가산이 작아 한도가 큽니다</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">주택 소재지</span>
        <span class="calc-select"><select name="region">
          <option value="cap" selected>수도권·규제지역</option>
          <option value="local">지방(비규제)</option>
        </select></span>
        <span class="calc-hint">수도권·규제지역은 스트레스 금리 하한 3.0%</span>
      </label>`,
      `<label class="calc-field">
        <span class="calc-label">상환 방식</span>
        <span class="calc-select"><select name="method">
          <option value="equal" selected>원리금균등</option>
          <option value="principal">원금균등</option>
        </select></span>
        <span class="calc-hint">원금균등은 1년차 원리금(가장 큰 해)으로 심사합니다</span>
      </label>`
    ].join('\n      '),
    how: `<li>스트레스 DSR은 금리가 오를 위험을 미리 반영해, 한도를 계산할 때만 실제 금리에 가산금리(스트레스 금리)를 더하는 제도입니다. 실제로 내는 이자는 계약 금리 그대로입니다. 2025년 7월 1일부터 모든 업권의 가계대출에 3단계가 적용됐고, 신용대출은 총잔액이 1억원을 넘을 때만 대상입니다.</li>
        <li>스트레스 금리는 과거 5년 중 가장 높았던 가계대출 신규취급 가중평균금리(5.64%, 2022년 12월)와 현재 금리의 차이로 연 2회(6월·12월) 정하고, 하한 1.5%·상한 3.0%를 둡니다. 2026년 하반기 산출값은 1.18%p였지만 하한 1.5%가 적용됐고(은행연합회 2026.6.30 공시, 적용 2026.7.1~12.31), 2027년 상반기 산출값도 0.53%p(5.64%−5.11%)로 하한 1.5%가 적용됐습니다(2026.12.31 공시, 적용 2027.1.1~6.30).</li>
        <li>2027년 상반기(1월 1일~6월 30일) 스트레스 금리는 12월 31일 은행연합회 공시로 1.50%로 확정됐습니다. 수도권·규제지역 주담대 3.0%, 그 외 1.5%, 지방 비규제 2단계 0.75%(2027년 6월 30일까지)로 2026년 하반기와 같아, 이 계산기도 같은 값으로 계산합니다(금융위원회 공고 제2026-848호로 2027년 6월 30일까지 유예 연장).</li>
        <li>수도권·규제지역 주담대는 2025년 10월 16일부터 스트레스 금리 하한이 3.0%이고, 100% 반영합니다. 지방 비규제 주담대는 3단계 적용을 유예해 1.5%의 50%인 0.75%만 붙습니다. 유예는 2026년 12월 10일 금융위원회 결정으로 2027년 6월 30일까지 다시 연장됐습니다.</li>
        <li>금리 유형별로 반영 비율이 다릅니다. 30년 만기 기준 변동형 100%, 5년 혼합형 80%, 5년 주기형 40%를 곱합니다(지방은 2단계 비율인 60%·30%). 그래서 수도권 5년 혼합형은 3.0%×80%=2.40%p, 5년 주기형은 3.0%×40%=1.20%p가 됩니다. 만기의 70% 이상을 고정하면(예: 30년 만기 21년 이상 고정) 가산이 0입니다.</li>
        <li>DSR은 연소득에서 모든 대출의 연 원리금이 차지하는 비율입니다. 은행 40%, 2금융권(저축은행·여전·보험 등) 50%가 상한이고, 총대출액 1억원을 넘는 차주에게 적용됩니다. 한도는 <strong>월 상환 여력 = (연소득 × DSR − 기존 대출 연 원리금) ÷ 12</strong>를 구한 뒤, 심사 적용 금리(기본금리+스트레스 가산)로 원리금균등 상환액을 역산해 계산했습니다. 원금균등은 1년차 원리금을 기준으로 했습니다.</li>
        <li>빠진 것: LTV·주택가격별 한도, 신용대출·전세대출에 붙는 스트레스 가산, 2금융권의 실제 금리(은행보다 높음), 정책대출(디딤돌·버팀목)은 DSR 적용 제외라 이 계산기와 별개입니다. 2026년 12월 31일까지 접수하거나 매매계약을 맺은 지방 주담대는 실행일이 2027년이어도 2단계 기준을 적용받는 경과규정이 있습니다.</li>`,
    src:
      '근거 글: <a href="/credit-score-dsr-loan-rate-2026/">신용점수·스트레스 DSR 3단계와 주담대 한도</a> · <a href="/didimdol-vs-newborn-special-loan-2026/">디딤돌 vs 신생아 특례대출</a> · 금융위원회 「3단계 스트레스 DSR」 행정지도(공고 제2026-362호, 2026.6.30), 스트레스 DSR 행정지도 변경 예고(공고 제2026-848호, 2026.12.18), 가계부채 점검회의 보도자료(2026.12.10), 은행연합회 스트레스금리 공시(2026.12.31, 적용 2027.1.1~6.30)'
  })}

  ${section({
    n: 14,
    id: 'calc-severance_tax',
    related: [
      ['/severance-vs-retirement-pension-irp-2026/', '퇴직금 vs 퇴직연금(IRP) — 일시금·연금 실수령'],
      ['/retirement-pension-withdrawal-tax-2027/', '퇴직연금 수령 — 30·40·50% 감면과 연금수령한도']
    ],
    title: '퇴직금 · 퇴직소득세 실수령액 & IRP 연금 수령 절세 시뮬레이터',
    lead:
      '세전 퇴직금과 근속연수를 넣으면 근속연수공제부터 지방소득세까지 다섯 단계로 퇴직소득세를 계산해 일시금 실수령액을 보여 줍니다. 같은 돈을 IRP에서 5년·10년·15년·21년 연금으로 나눠 받을 때의 30·40·50% 감면액과 세후 총 수령액을 나란히 비교하고, 예상 운용수익률까지 넣어 볼 수 있습니다. 연금수령한도를 넘겨 받으면 초과분의 감면이 회수되는 것도 경고로 알려 줍니다.',
    form: [
      sliderField('pay', '세전 퇴직금', '10000', '만원', 1000, 100000, 100, '예: 1억원 → 10000', 'f-sev-pay'),
      sliderField('years', '근속연수', '20', '년', 1, 40, 1, '입사일부터 퇴직일까지', 'f-sev-years'),
      `<label class="calc-field">
        <span class="calc-label">IRP 연금 수령 기간</span>
        <span class="calc-select"><select name="period">
          <option value="5">5년(연금수령한도 초과 예시)</option>
          <option value="10" selected>10년(1~10년차 30% 감면)</option>
          <option value="15">15년(11~15년차 40% 구간 포함)</option>
          <option value="21">21년(21년차 50% 구간 포함)</option>
        </select></span>
        <span class="calc-hint">감면은 실제 수령연차 기준입니다</span>
      </label>`,
      sliderField('rate', '예상 운용수익률(연)', '0', '%', 0, 4, 0.1, '세금만 비교하려면 0%', 'f-sev-rate')
    ].join('\n      '),
    how: `<li>퇴직소득세는 퇴직금 전액에 바로 세율을 매기지 않고, 근속연수만큼 나눠 한 해 소득처럼 계산한 뒤 다시 근속연수를 곱하는 연분연승 방식을 씁니다. ① 퇴직소득금액에서 근속연수공제를 빼고 ② 남은 금액 × 12 ÷ 근속연수로 환산급여를 구하고 ③ 환산급여공제를 빼 ④ 과세표준에 기본세율(6~45%)을 매긴 뒤 ⑤ 그 세액 ÷ 12 × 근속연수에 지방소득세 10%를 더합니다.</li>
        <li>근속연수공제는 2023년 1월 1일 이후 퇴직분부터 5년 이하 근속연수×100만원, 6~10년 500만원+200만원×(근속−5), 11~20년 1,500만원+250만원×(근속−10), 20년 초과 4,000만원+300만원×(근속−20)입니다. 개정 전(2022년 12월 31일까지)보다 20년 근속 기준 1,200만원에서 4,000만원으로 커졌습니다.</li>
        <li>환산급여공제는 800만원 이하 전액, 7,000만원 이하 800만원+60%, 1억원 이하 4,520만원+55%, 3억원 이하 6,170만원+45%, 3억원 초과 1억 5,170만원+35%입니다.</li>
        <li>퇴직급여를 IRP로 옮기면 연금을 받을 때까지 퇴직소득세를 내지 않고, 실제 연금으로 받으면 수령연차에 따라 1~10년차 30%, 11~20년차 40%, 21년차 이후 50%를 덜 냅니다(소득세법 제129조 제1항 제5호의3). 감면은 그해 연금으로 실제 받은 금액 비율만큼만 적용합니다.</li>
        <li>연금 수령액은 매년 같은 금액을 받아 기간이 끝나면 잔액이 0이 되는 방식(연말 인출)으로 계산했습니다. 운용수익률을 0%로 두면 퇴직금을 기간으로 나눈 금액을 매년 받습니다. 운용수익률을 넣으면 잔액이 그만큼 늘어 연금액과 세후 총액이 함께 커지고, 늘어난 운용수익에도 같은 비율로 퇴직소득세가 붙습니다.</li>
        <li>연금으로 인정받으려면 55세 이후 개시 신청, 가입 5년 경과(이연퇴직소득은 제외), 연금수령한도(평가액÷(11−연금수령연차)×120%) 이내 인출을 모두 지켜야 합니다. 한도를 넘긴 금액은 감면 없이 퇴직소득세 100%가 붙고, 55세 이전 해지도 연금외수령입니다. 이 계산기는 1년차 인출액이 1년차 한도(평가액의 12%)를 넘으면 초과 연도와 회수되는 감면액을 경고로 보여 줍니다. 5년에 나눠 받는 계획이 대표적으로 한도를 넘습니다.</li>
        <li>빠진 것: 퇴직금 산정(평균임금·수당 포함 여부), 비과세 소득(장해보상금 등), IRP 개인 납입분의 세액공제와 연금소득세, 사적연금 1,500만원 분리과세 기준, 연금수령한도 초과 여부는 넣지 않았습니다. 퇴직금이 IRP로 이전됐다면 이연퇴직소득은 사적연금 1,500만원 기준에 들어가지 않습니다.</li>`,
    src:
      '근거 글: <a href="/severance-vs-retirement-pension-irp-2026/">퇴직금 vs 퇴직연금(IRP) — 일시금·연금 실수령 비교와 건보료 피부양자</a> · <a href="/retirement-pension-withdrawal-tax-2027/">퇴직연금 수령 — 퇴직소득세 30·40·50% 감면과 연금수령한도</a> · 국세청 「퇴직소득세 계산방법」(근속연수공제·환산급여공제 표, 근속 20년·퇴직급여 1억원 사례), 소득세법 제48조·제55조·제129조, 시행령 제148조·제40조의2'
  })}

  ${section({
    n: 15,
    id: 'calc-parental_leave',
    related: [
      ['/parental-leave-benefit-2026-2027/', '2026~2027 육아휴직 급여 — 250만원·사후지급금 폐지·6+6'],
      ['/childbirth-parental-allowance-2026-2027/', '부모급여·아동수당·첫만남이용권 출산·육아 지원금 총정리']
    ],
    title: '육아휴직 급여 · 6+6 부모육아휴직제 실수령액 시뮬레이터',
    lead:
      '본인과 배우자의 월 통상임금, 각자의 휴직 개월 수를 넣으면 구간별 상한(1~3개월 250만원·4~6개월 200만원·7개월부터 160만원)과 6+6 부모육아휴직제 상한(250·250·300·350·400·450만원), 한부모 특례(첫 3개월 300만원)를 적용해 부부 합산 수령액과 월별 수령액을 계산합니다. 6+6은 두 사람이 공통으로 쓴 기간에만 상한이 올라가는 것까지 반영했습니다.',
    form: [
      sliderField('wage', '본인 월 통상임금', '400', '만원', 100, 1000, 10, '휴직 시작일 기준 기본급+고정수당', 'f-pl-wage'),
      sliderField('spouse_wage', '배우자 월 통상임금', '400', '만원', 0, 1000, 10, '배우자가 휴직하지 않으면 0', 'f-pl-spwage'),
      sliderField('months', '본인 휴직 개월 수', '12', '개월', 1, 18, 1, '최대 1년 6개월(부모 각 3개월 이상)', 'f-pl-months'),
      sliderField('spouse_months', '배우자 휴직 개월 수', '6', '개월', 0, 18, 1, '0이면 배우자 급여 없음', 'f-pl-spmonths'),
      `<label class="calc-field">
        <span class="calc-label">적용 유형</span>
        <span class="calc-select"><select name="type">
          <option value="general" selected>일반 (250·200·160만원)</option>
          <option value="six">6+6 부모육아휴직제 (250~450만원)</option>
          <option value="single">한부모 특례 (첫 3개월 300만원)</option>
        </select></span>
        <span class="calc-hint">6+6은 자녀 생후 18개월 이내 부모 모두 휴직할 때</span>
      </label>`
    ].join('\n      '),
    how: `<li>상한과 지급률은 육아휴직을 시작한 날의 월 통상임금을 기준으로 합니다. 중간에 임금이 올라도 처음 기준을 씁니다. 1~3개월 통상임금 100%·상한 250만원, 4~6개월 100%·상한 200만원, 7개월부터 통상임금 80%·상한 160만원이고, 어느 구간이든 월 70만원 아래로는 내려가지 않습니다(고용보험법 시행령 제95조).</li>
        <li>6+6 부모육아휴직제는 같은 자녀가 태어난 지 18개월이 될 때까지 부모가 모두 육아휴직을 하면(기간이 겹치지 않아도 됨) 첫 6개월 상한이 1·2개월 250만원, 3개월 300만원, 4개월 350만원, 5개월 400만원, 6개월 450만원으로 올라갑니다. 상한이 오르는 기간은 두 사람이 공통으로 쓴 기간만큼이라, 배우자가 3개월만 쓰면 두 사람 모두 3개월차까지만 특례 상한이 적용됩니다(같은 법 시행령 제95조의3).</li>
        <li>한부모가족지원법상 모 또는 부는 첫 3개월 상한이 300만원이고, 4개월부터는 일반과 같습니다(같은 법 시행령 제95조의3 제3항). 6+6은 부모가 모두 있어야 하므로 한부모 특례와 함께 적용되지 않습니다.</li>
        <li>7개월째부터는 통상임금의 80%가 기준이라, 통상임금 200만원이면 160만원, 250만원 이상이면 상한 160만원입니다. 통상임금이 100만원처럼 낮아 계산액이 70만원보다 적으면 하한 70만원을 받습니다.</li>
        <li>2025년 1월 1일 이후 육아휴직분부터 사후지급금(급여의 25%를 복직 후 6개월 근무해야 지급)이 폐지되어 매달 전액이 나옵니다. 휴직을 나눠 쓰면 각 사용기간을 합산한 기간으로 구간이 흘러가고, 한 달을 채우지 못한 달은 휴직 일수에 비례해 계산합니다.</li>
        <li>육아휴직 급여는 소득세법 제12조 제3호 마목의 비과세 소득입니다. 4대보험은 국민연금 납부예외, 건강보험 육아휴직자 경감·고지 유예, 고용·산재보험의 ‘근로자 휴직 등 신고’(사유 발생일부터 14일 이내)를 회사가 따로 신청해야 합니다.</li>
        <li>빠진 것: 휴직 일수가 월 중간에 시작·종료되는 경우의 일할 계산, 육아기 근로시간 단축 급여, 특고·프리랜서 육아수당(2027년 예산 신설안), 회사가 지급하는 급여와의 정산. 1년 6개월 특례는 부모 모두 3개월 이상 써야 하므로, 배우자 휴직이 3개월 미만이면 12개월을 넘는 기간은 인정되지 않을 수 있습니다.</li>`,
    src:
      '근거 글: <a href="/parental-leave-benefit-2026-2027/">2026~2027 육아휴직 급여 — 첫 3개월 250만원·사후지급금 폐지·6+6</a> · <a href="/childbirth-parental-allowance-2026-2027/">부모급여·아동수당·첫만남이용권 총정리</a> · 고용보험법 제70조, 같은 법 시행령 제95조·제95조의3(2026.9.18 시행), 소득세법 제12조 제3호 마목'
  })}

  ${section({
    n: 16,
    id: 'calc-gift_tax',
    related: [
      ['/gift-tax-family-loan-2026-2027/', '가족 간 계좌이체·차용증 — 적정이자율 4.6%와 증여재산공제'],
      ['/temporary-two-home-capital-gains-2026/', '일시적 1세대 2주택 비과세·취득세·양도세']
    ],
    title: '증여세 · 혼인·출산 공제 & 가족 간 차용증(4.6%) 적정이자 비교 시뮬레이터',
    lead:
      '같은 돈을 증여할 때와 차용증으로 빌릴 때의 세금을 나란히 계산합니다. 바로 증여하면 관계별 증여재산공제(배우자 6억원·직계존속 5,000만원·미성년 2,000만원·직계비속 5,000만원·기타친족 1,000만원)와 혼인·출산 공제 1억원, 10년 합산, 10~50% 누진세율, 기한 내 신고세액공제 3%를 반영합니다. 차용증으로 빌리면 적정이자율 4.6%로 계산한 이자 차액이 연 1,000만원 기준을 넘는지 판정하고(무이자 최대 2억 1,739만원), 약정이자에 붙는 원천징수 27.5%까지 더해 비교합니다.',
    form: [
      sliderField('amount', '이체(증여·대여) 금액', '30000', '만원', 10, 100000, 10, '예: 3억원 → 30000', 'f-gift-amount'),
      `<label class="calc-field">
        <span class="calc-label">증여 관계 (받는 사람 기준)</span>
        <span class="calc-select"><select name="relation">
          <option value="spouse">배우자 — 공제 6억원</option>
          <option value="adult_child" selected>성년 자녀 — 공제 5,000만원</option>
          <option value="minor_child">미성년 자녀 — 공제 2,000만원</option>
          <option value="parent">부모·조부모 — 공제 5,000만원</option>
          <option value="other">기타친족 — 공제 1,000만원</option>
        </select></span>
        <span class="calc-hint">부모·조부모는 하나의 공제 묶음으로 합산</span>
      </label>`,
      sliderField('prior', '10년 내 기증여 합산액', '0', '만원', 0, 100000, 100, '같은 공제 묶음에서 이미 받은 금액', 'f-gift-prior'),
      `<label class="calc-field">
        <span class="calc-label">혼인·출산 증여재산공제</span>
        <span class="calc-select"><select name="marriage">
          <option value="no" selected>해당 없음</option>
          <option value="yes">해당 — 1억원 추가 공제</option>
        </select></span>
        <span class="calc-hint">직계존속에게 받을 때만, 혼인신고 전후 2년·출생 후 2년</span>
      </label>`,
      sliderField('rate', '차용증 약정이자율', '0', '%', 0, 5, 0.1, '무이자면 0%, 국세청 적정이자율은 4.6%', 'f-gift-rate')
    ].join('\n      '),
    how: `<li>증여세 과세가액에서 빼는 증여재산공제는 받는 사람 기준 10년 누적입니다(상속세 및 증여세법 제53조). 배우자 6억원, 직계존속 5,000만원(미성년자는 2,000만원), 직계비속 5,000만원, 기타친족(4촌 이내 혈족·3촌 이내 인척) 1,000만원입니다. 아버지·어머니·조부모는 하나의 묶음이라 각각 5,000만원씩 따로 받을 수 없습니다.</li>
        <li>혼인·출산 증여재산공제는 직계존속으로부터 혼인신고일 전후 2년, 또는 자녀의 출생일·입양일부터 2년 이내에 받을 때 기본 공제와 별도로 1억원을 더 빼 줍니다(같은 법 제53조의2). 혼인과 출산을 합쳐 평생 1억원이 한도입니다.</li>
        <li>과세표준에 10~50% 누진세율을 매기고 누진공제를 뺍니다. 1억원 이하 10%, 5억원 이하 20%−1,000만원, 10억원 이하 30%−6,000만원, 30억원 이하 40%−1억 6,000만원, 30억원 초과 50%−4억 6,000만원입니다(같은 법 제26조).</li>
        <li>같은 사람에게 10년 안에 받은 금액이 1,000만원 이상이면 합산해 세율을 다시 매기고, 이미 낸 세액과의 차액을 냅니다(같은 법 제47조·제57조). 이 계산기는 입력한 기증여 합산액에 대한 산출세액을 빼는 방식으로 계산하고, 기한 내 신고하면 산출세액의 3%를 신고세액공제로 뺍니다(같은 법 제69조 제2항).</li>
        <li>금전을 무이자 또는 적정이자율보다 낮은 이자로 빌리면 그 차액을 증여로 봅니다(같은 법 제41조의4). 적정이자율은 연 4.6%이고(시행규칙 제10조의5), 계산한 차액이 기준금액 1,000만원 <strong>미만</strong>이면 과세하지 않으며 넘으면 차액 전체가 증여재산가액입니다(시행령 제31조의4). 1,000만원 ÷ 4.6% = 2억 1,739만 1,304원이 무이자 한도입니다.</li>
        <li>상환 기한을 정하지 않으면 1년으로 보고, 기한을 1년 이상으로 정해도 1년이 되는 날 다음 날에 매년 새로 빌린 것으로 보아 다시 계산합니다(같은 법 제41조의4 제2항). 한 해만 넘기면 끝나는 문제가 아닙니다.</li>
        <li>이자를 받으면 비영업대금의 이익으로 이자소득이 되어 소득세 25%와 개인지방소득세 2.5%, 합계 27.5%를 이자를 주는 사람이 원천징수해 다음 달 10일까지 납부합니다(소득세법 제16조·제127조·제129조, 지방세법 제103조의13). 이 계산기는 원천징수액을 차용 쪽 부담으로 넣었습니다.</li>
        <li>빠진 것: 증여세 신고기한(받은 달의 말일부터 3개월)과 분납, 세대생략 할증과세(30~40%), 부담부증여의 양도소득세, 부동산·주식의 시가 평가, 이자소득의 종합소득 합산(연 2,000만원 초과), 차용증 없이 오간 돈의 증여 추정. 실제 세액은 세무서·홈택스 모의계산으로 확인하세요.</li>`,
    src:
      '근거 글: <a href="/gift-tax-family-loan-2026-2027/">가족 간 계좌이체·차용증 — 적정이자율 4.6%와 증여재산공제</a> · <a href="/temporary-two-home-capital-gains-2026/">일시적 1세대 2주택 비과세·취득세·양도세</a> · 상속세 및 증여세법 제26조·제41조의4·제47조·제53조·제53조의2·제69조, 시행령 제31조의4, 시행규칙 제10조의5, 소득세법 제16조·제127조·제129조'
  })}

  ${section({
    n: 17,
    id: 'calc-capital_gains',
    related: [
      ['/capital-gains-deduction-2028/', '장기보유특별공제 80%와 2028년 개편 — 거주 중심으로'],
      ['/one-house-capital-gains-first-home-2026/', '1세대 1주택 양도세 비과세 12억·2년']
    ],
    title: '1세대 1주택 양도소득세 · 장기보유특별공제 시뮬레이터',
    lead:
      '취득가액·양도가액·필요경비와 보유·거주 기간을 넣으면 양도차익에서 장기보유특별공제를 빼고 기본세율(6~45%)로 양도소득세를 계산합니다. 1세대 1주택은 양도가액 12억원을 넘는 비율만큼만 과세되고, 보유 연 4%와 거주 연 4%를 더해 최대 80%까지 공제합니다. 같은 집을 2027년·2028년·2029년에 팔 때의 세금을 나란히 보여 주며, 2028년 1월 1일 이후 양도분부터 보유 연 2%·거주 연 6%, 2029년부터 거주 연 8%만 인정하는 개정(2026년 12월 2일 국회 의결)을 반영합니다.',
    form: [
      `<label class="calc-field">
        <span class="calc-label">주택 유형</span>
        <span class="calc-select"><select name="mode">
          <option value="single" selected>1세대 1주택 (비과세 요건 충족)</option>
          <option value="multi">다주택 · 비과세 요건 미충족</option>
        </select></span>
        <span class="calc-hint">조정대상지역 2주택 이상 중과는 이 계산에 넣지 않았습니다</span>
      </label>`,
      sliderField('cost', '취득가액', '80000', '만원', 1000, 300000, 500, '예: 8억원 → 80000', 'f-cg-cost'),
      sliderField('amount', '양도가액', '160000', '만원', 1000, 500000, 500, '1세대 1주택은 12억원 초과분만 과세', 'f-cg-amount'),
      sliderField('expense', '필요경비(취득세·중개수수료 등)', '0', '만원', 0, 50000, 50, '자본적지출·양도비 포함', 'f-cg-expense'),
      sliderField('hold', '보유기간', '10', '년', 0, 40, 1, '취득일부터 양도일까지', 'f-cg-hold'),
      sliderField('reside', '거주기간', '10', '년', 0, 40, 1, '주민등록 전입일부터 전출일까지', 'f-cg-reside')
    ].join('\n      '),
    how: `<li>양도차익은 양도가액에서 취득가액과 필요경비(취득세·중개수수료·자본적지출 등)를 뺀 금액입니다. 여기서 장기보유특별공제와 기본공제 250만원을 빼 과세표준을 구하고, 기본세율 6~45%를 적용한 뒤 지방소득세 10%를 더합니다(소득세법 제55조·제92조·제95조·제103조).</li>
        <li>1세대 1주택 비과세는 보유 2년 이상(취득 당시 조정대상지역이면 보유기간 중 거주 2년 이상)이 요건입니다(같은 법 제89조 제1항 제3호). 양도가액이 12억원을 넘으면 전체 양도차익에 (양도가액−12억원)÷양도가액을 곱한 부분만 과세하고, 장기보유특별공제액도 같은 비율로 줄입니다(시행령 제160조 제1항).</li>
        <li>장기보유특별공제는 3년 이상 보유한 주택부터 적용합니다. 1세대 1주택이 보유기간 중 2년 이상 거주하면 표2를 써서 보유 연 4%(최대 40%)와 거주 연 4%(최대 40%)를 합산해 최대 80%까지 받습니다. 같은 1세대 1주택이라도 거주가 2년 미만이면 표1(보유 연 2%·최대 30%)로 떨어집니다(같은 법 제95조 제2항, 시행령 제159조의4).</li>
        <li>2026년 12월 2일 국회 본회의를 통과한 소득세법 일부개정(대안 의안 2223414, 법률 제22151호, 2026.12.22 공포)은 주택 공제를 '장기거주 소득공제'로 바꿔 2028년 1월 1일 이후 양도분부터 적용합니다. 2028년에는 1세대 1주택이 보유 연 2%(최대 20%)와 거주 연 6%(최대 60%)를 합산하고, 2029년부터는 거주 연 8%(최대 80%)만 인정합니다. 공제액 한도도 2028년 납세자별·주택별 각 20억원, 2029년부터 각 10억원으로 새로 생깁니다(2026.12.22 공포).</li>
        <li>다주택·비과세 요건 미충족 주택은 보유기간 공제만 받습니다(3년 6%부터 연 2%, 15년 이상 30%). 2028년에는 보유 연 1%(최대 15%)와 거주 연 2%(최대 30%) 중 높은 쪽만, 2029년부터는 거주 연 2%(최대 30%)만 적용되고 거주 2년 미만이면 공제가 없습니다.</li>
        <li>빠진 것: 조정대상지역 2주택 이상 중과(기본세율+20·30%포인트, 장기보유특별공제 배제), 다주택자의 조정대상지역 주택, 상생임대주택 특례, 이월과세(증여받은 주택), 취득 당시 조정대상지역 여부에 따른 거주요건 판정, 부담부증여, 양도소득 기본공제의 연간 1회 중복, 예정신고·분납, 조합원입주권·분양권. 실제 세액은 홈택스 모의계산이나 세무서에서 확인하세요.</li>`,
    src:
      '근거 글: <a href="/capital-gains-deduction-2028/">장기보유특별공제 80%와 2028년 개편 — 거주 중심으로</a> · <a href="/one-house-capital-gains-first-home-2026/">1세대 1주택 양도세 비과세 12억·2년</a> · 소득세법 제55조·제89조·제95조·제103조, 시행령 제159조의4·제160조, 소득세법 일부개정(대안 의안 2223414, 2026.12.2 국회 의결·12.22 공포, 법률 제22151호)'
  })}

  <section class="tools-note" aria-labelledby="tools-note-title">
    <h2 id="tools-note-title">계산기에서 뺀 것과 이유</h2>
    <ul>
      <li><strong>자녀 수에 따른 카드 공제 한도</strong>는 '기본공제 대상 자녀 수' 칸으로 반영했습니다(2026년 사용분부터 1명 350만·2명 이상 400만원, 총급여 7,000만원 초과 275만·300만원). 다만 자녀가 실제로 기본공제 대상(소득금액 100만원 또는 총급여 500만원 이하)인지는 <a href="/dependent-deduction-card-mistakes-2026/">부양가족 인적공제 글</a>의 표로 확인해야 합니다.</li>
      <li><strong>문화체육 사용분(30%)</strong>은 전통시장·대중교통과 추가한도(200만원)를 함께 쓰기 때문에 따로 입력받지 않았습니다. 총급여 7,000만원 이하에서 문화체육을 더하면 추가한도가 300만원으로 늘어납니다.</li>
      <li><strong>ISA 전환 추가공제(최대 300만원)</strong>는 연금계좌 납입액과 별도라 계산 결과에 넣지 않고 안내만 했습니다.</li>
      <li><strong>실업급여의 1일 평균임금</strong>은 월평균 임금을 30으로 나눠 어림했습니다. 실제 평균임금은 이직 전 3개월 임금총액을 그 기간의 날수로 나누고 상여·수당 포함 여부를 따지므로, 고용센터의 이직확인서·평균임금 산정 결과와 다를 수 있습니다. 7일 대기와 실업인정일 수에 따른 차이도 반영하지 않았습니다.</li>
      <li><strong>IRP 감면액</strong>은 퇴직소득세 전액을 연금으로 받는다고 가정한 값입니다. 실제 감면은 그 해에 연금으로 인출한 금액의 비율만큼만 적용되고, 한도를 넘긴 금액은 감면 없이 퇴직소득세 100%가 부과됩니다.</li>
      <li><strong>전세 vs 월세 시뮬레이터의 기회비용</strong>은 같은 돈을 예금에 넣었을 때 받을 이자(세후)로 계산했습니다. 주식·채권 등 다른 운용 수익률이나 전세보증금 반환 지연 위험은 넣지 않았습니다. 관리비·공과금·이사비·중개보수도 두 쪽 모두 빠졌습니다.</li>
      <li><strong>월세 세액공제 한도</strong>는 2026년 귀속 기준 연 1,000만원으로 계산했습니다. 2027년 1월 1일 이후 내는 월세부터는 한도가 1,400만원으로 오르고, 공제 대상 소득요건(총급여 8,000만원 이하)을 채운 청년은 총급여 구간과 상관없이 17%를 받을 수 있습니다(2026년 12월 2일 국회 통과, 12월 22일 공포).</li>
      <li><strong>주담대 갈아타기 시뮬레이터</strong>는 잔여 기간 동안 원금을 갚지 않고(이자만 내고) 금리차가 만기까지 그대로라고 가정했습니다. 원리금균등 분할상환이면 갚은 원금만큼 이자 절감이 줄어 손익분기가 길어집니다. DSR·LTV로 대환 한도가 줄거나 새 대출 우대조건이 깨지는 경우, 변동금리 전환 뒤 금리 상승은 넣지 않았습니다.</li>
      <li><strong>연봉 실수령액 시뮬레이터</strong>는 본인 기본공제와 표준세액공제, 국민연금 소득공제만 반영했습니다. 카드·의료비·월세·교육비·보장성 보험료 공제와 부양가족의 소득·나이 요건, 회사의 원천징수·연말정산 결과는 넣지 않아 실제 급여명세서와 차이가 납니다. 건강보험료는 보수월액 기준으로 계산했고, 보수 외 소득이 연 2,000만원을 넘을 때 붙는 추가 보험료는 제외했습니다.</li>
      <li><strong>매매 vs 전세 vs 월세 시뮬레이터</strong>는 보유세의 기준이 되는 공시가격을 매매가의 70%로 가정했습니다. 실제 공시가격이 다르면 보유세와 주담대 이자 소득공제(기준시가 6억원) 판정이 달라집니다. 이사비, 등기비용, 관리비·공과금, 종합부동산세, 다주택 중과 취득세, 전세보증금 반환 지연 위험은 넣지 않았고, 월세보증금이 보유 현금보다 큰 경우의 보증금 대출도 계산하지 않습니다. 집값은 매년 같은 비율로 움직인다고 가정했습니다. 중개보수는 법정 상한요율(협의로 더 낮출 수 있는 최대치)로 계산해 실제보다 조금 높게 잡힐 수 있고, 부가세는 뺐습니다.</li>
      <li><strong>건강보험 시뮬레이터</strong>는 입력한 금액을 세대 합산 금액으로 보고 계산합니다. 본인과 배우자·세대원 소득·재산을 나누어 넣지 않으므로 한 사람만 있는 세대가 아니면 합산해 넣어야 합니다. 주택금융부채 공제는 반영했지만, 전월세 평가액을 따로 받지 않고 재산 과표에 포함해 넣는다고 가정했으며, 농어촌 22% 경감·노인·장애인 경감과 소득월액 조정 신청은 넣지 않았습니다. 소득은 국세청 신고 자료로 매년 11월에 반영되므로, 지금 계산한 값과 고지서 시점의 금액은 다를 수 있습니다.</li>
      <li><strong>버팀목 vs 시중은행 시뮬레이터</strong>는 세대주·무주택·전용면적 85㎡ 요건을 충족한다고 가정하고, 원금을 만기에 갚는 만기일시상환 이자만 계산했습니다. 보증료·인지세, 기한연장 때 10% 상환 조건, 신용도에 따른 승인액 축소, 시중은행의 보증기관별 한도(보증금의 80% 안팎)는 넣지 않았습니다. 신혼부부전용의 소득 완화(합산 7,500만원 초과·신청인 5,000만원 이하)는 9차 보완에서 '신청인 본인 연소득' 입력을 받아 반영했습니다.</li>
      <li><strong>스트레스 DSR 시뮬레이터</strong>는 DSR 한도만 계산합니다. LTV·주택가격별 한도(수도권·규제지역 6억·4억·2억 등), 신용대출·전세대출에 붙는 스트레스 가산, 2금융권의 실제 금리(은행보다 높음), 정책대출(디딤돌·버팀목)은 넣지 않았습니다. 정책대출은 DSR·스트레스 금리 적용 대상이 아니므로 이 계산기와 별개로 봐야 합니다. 기존 대출의 연 원리금은 입력값 그대로 차감했고, 그 대출에 붙은 스트레스 금리는 다시 계산하지 않았습니다.</li>
      <li><strong>퇴직금·퇴직소득세 시뮬레이터</strong>는 퇴직금을 세전 금액으로 보고 비과세 소득이 없다고 가정했습니다. 평균임금 산정(상여·수당 포함 여부)과 퇴직금 중간정산, DB형·DC형 운용손익은 넣지 않았습니다. 연금은 매년 같은 금액을 받아 기간 말에 잔액이 0이 되는 방식으로 계산했고, 연금수령한도를 넘겨 꺼낸 금액은 감면 없이 퇴직소득세 100%가 붙는 것으로 반영했습니다. 55세 이전 해지와 IRP 개인 납입분의 연금소득세는 넣지 않았습니다. 감면율은 실제 수령연차 기준이라 연금 개시 시점이 늦으면 30% 구간이 그만큼 짧아집니다.</li>
      <li><strong>증여세 vs 차용증 시뮬레이터</strong>는 현금 이체만 다룹니다. 부동산·주식은 시가 평가와 부담부증여의 양도소득세가 따로 붙어 계산이 달라지고, 세대생략 할증과세(30~40%)와 신고기한·분납, 이자소득의 종합소득 합산(연 2,000만원 초과)은 넣지 않았습니다. 차용증 대여는 1년 단위로 이자 차액을 다시 계산하는 구조라, 여러 해 빌리면 그해마다 증여세가 발생할 수 있습니다. 혼인·출산 공제는 받는 사람이 자녀일 때만(직계존속에게 받을 때) 반영합니다.</li>
      <li><strong>양도소득세·장기보유특별공제 시뮬레이터</strong>는 1세대 1주택과 다주택(비과세 요건 미충족)만 다룹니다. 조정대상지역 2주택 이상은 2026년 5월 9일부터 중과가 다시 적용되어 기본세율에 20%포인트(3주택 이상 30%포인트)가 붙고 장기보유특별공제가 전부 배제되므로, 이 계산기 결과와 크게 달라집니다. 취득 당시 조정대상지역 여부는 입력받지 않아 거주 2년 요건은 '충족'으로 가정했고, 상생임대주택·이월과세·부담부증여·조합원입주권은 넣지 않았습니다. 2028년·2029년 값은 2026년 12월 2일 국회를 통과해 12월 22일 공포된 개정(법률 제22151호) 기준이라, 공포본과 시행령에 따라 세부가 달라질 수 있습니다.</li>
      <li><strong>육아휴직 급여 시뮬레이터</strong>는 월 단위로 시작해 월 단위로 끝나는 휴직을 가정했습니다. 월 중간에 시작·종료되는 달의 일할 계산, 육아기 근로시간 단축 급여, 회사가 지급하는 급여와의 정산, 특고·프리랜서 육아수당(2027년 예산 신설안)은 넣지 않았습니다. 6+6은 두 사람이 공통으로 쓴 기간에만 상한이 오르는 것으로 계산했고, 부모의 휴직 개월 수가 다르면 적게 쓴 쪽 개월까지 특례 상한이 적용됩니다. 1년 6개월 특례는 배우자도 3개월 이상 써야 합니다.</li>
    </ul>
  </section>

  <section class="faq" aria-labelledby="tools-faq-title">
    <h2 id="tools-faq-title">계산기 자주 묻는 질문</h2>
    <div class="faq-item">
      <h3>Q. 계산기 결과가 실제 신고·납부 금액과 같나요?</h3>
      <p>같지 않을 수 있습니다. 계산기는 사이트 글이 확인한 공식 산식에 입력값을 그대로 넣은 추정치입니다. 실제 금액은 부양가족 수, 다른 공제·감면, 결정세액, 지자체 조례에 따라 달라지므로 신고 전에 홈택스 모의계산이나 국세청(126), 해당 기관에서 한 번 더 확인하세요.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 카드 소득공제의 25% 문턱은 어떻게 채우나요?</h3>
      <p>총급여의 25%까지는 공제가 0원이고, 문턱은 공제율이 낮은 신용카드 사용분부터 채웁니다. 문턱을 넘긴 뒤의 결제는 공제율이 높은 체크카드·현금영수증(30%), 전통시장·대중교통(40%)이 유리합니다. 총급여 5,000만원이면 1,250만원까지는 공제가 없습니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 연금저축에 900만원을 넣으면 왜 600만원만 공제되나요?</h3>
      <p>연금저축계좌 단독 한도가 연 600만원이기 때문입니다. IRP·퇴직연금과 합쳐 900만원까지 인정되므로, 남은 300만원을 IRP에 넣으면 5,500만원 이하 기준 49만 5,000원을 더 돌려받습니다. IRP 단독으로 900만원을 채우는 것도 됩니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 고향사랑기부는 20만원이 가장 유리한가요?</h3>
      <p>세금과 답례품을 합쳐 낸 돈보다 많이 돌아오는 마지막 구간이 20만원입니다. 20만원을 내면 세액공제 14만 4,000원과 답례품 6만원으로 20만 4,000원이 돌아옵니다. 20만원을 넘는 금액에는 16.5%만 적용되어 효율이 떨어집니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 자동차세 연납 공제율이 5%가 아니라 4.58%인 이유는?</h3>
      <p>연 5% 이자율을 1년 전체가 아니라 남은 기간에만 적용하기 때문입니다. 1월 연납은 2월 1일부터 12월 31일까지 334일치라 5%×334÷365=약 4.575%가 되고, 3월은 3.77%, 6월은 2.5%, 9월은 1.25% 수준입니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. IRP 연금수령한도는 왜 연차가 쌓일수록 커지나요?</h3>
      <p>나누는 수가 11에서 연금수령연차를 뺀 값이라 연차가 오를수록 작아지기 때문입니다. 1년차에는 평가액의 12%만 연금으로 인정되지만, 5년차 20%, 10년차 120%가 되어 사실상 계좌 잔액까지 꺼낼 수 있습니다. 11년차부터는 계산식 자체를 적용하지 않습니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 2027년 실업급여는 하루 얼마인가요?</h3>
      <p>2027년 1월 1일 이후 이직이면 하한 68,480원, 상한 70,568원입니다. 상한은 고용보험법 시행령 제68조 제1항(2026. 12. 31. 대통령령 제37052호로 공포, 2027. 1. 1. 시행)이 최저임금 10,700원×8시간×1.374배(117,614원)의 60%로 정했습니다. 60% 금액이 하한보다 낮으면 고용보험법 제46조 제2항에 따라 하한을, 상한을 넘으면 상한을 받습니다. 2026년 12월 31일 이전 이직은 종전 하한 66,048원·상한 68,100원입니다(부칙 제2조).</p>
    </div>
    <div class="faq-item">
      <h3>Q. 전세가 유리한지 월세가 유리한지는 어떻게 가르나요?</h3>
      <p>같은 2년 동안 나가는 돈을 모두 더해 비교합니다. 전세는 이자·보증료·자기자본 기회비용에서 전세대출 소득공제 절세를 빼고, 월세는 24개월치 월세와 보증금 기회비용에서 월세 세액공제를 뺍니다. 전세는 목돈이 묶이고 월세는 매달 나가므로, 목돈의 예금 수익률과 대출 금리를 함께 넣어야 제대로 비교됩니다. 위 시뮬레이터의 '같아지는 월세'가 그 기준선입니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 전세대출 이자는 공제가 안 되나요?</h3>
      <p>이자만 따로 공제하는 제도는 없습니다. 무주택 세대주가 국민주택규모 이하 주택에 들어가며 임대인 계좌로 직접 입금받은 전세자금대출이라면, 갚은 원리금(이자 포함)의 40%를 연 400만원까지 소득공제합니다(소득세법 제52조). 이자만 내는 만기일시상환 대출이면 이자 전액이 원리금 상환액이 되어, 이자 1,000만원이면 공제액 400만원 한도를 채웁니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 갈아타면 유리한지는 무엇으로 판단하나요?</h3>
      <p>한 번에 나가는 돈(중도상환수수료+부대비용)을 매달 아끼는 이자로 나눈 <strong>손익분기 개월</strong>과 남은 만기를 비교합니다. 손익분기가 남은 기간보다 짧으면 이득이고, 길면 갈아타지 않는 편이 낫습니다. 잔액 3억원·금리차 0.5%포인트·월 절감 12만 5,000원에 수수료 150만원과 부대비용 40만원이면 15.2개월이고, 남은 기간이 2년이면 약 110만원이 남습니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 중도상환수수료의 '3년 룰'은 무엇인가요?</h3>
      <p>대출기간이 3년을 넘어도 수수료 계산의 기준 기간을 대출일부터 3년으로 본다는 뜻입니다(금융소비자보호법 제20조, 감독규정 제14조 제6항). 30년 만기 대출을 받고 1년 뒤 갚으면 잔존 2년분(수수료율의 3분의 2), 2년 뒤 갚으면 1년분(3분의 1)만 냅니다. 3년이 지나면 수수료가 0원입니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 버팀목이 유리한지 시중은행이 유리한지는 무엇으로 판단하나요?</h3>
      <p>같은 금액을 같은 기간 빌렸을 때 내는 이자를 비교합니다. 버팀목은 연 1.9~3.5%(2026년 10월 고시)이고, 시중은행 전세대출은 2026년 10월 신규 취급 평균이 4.63%였습니다. 1억 1,000만원을 2년 빌리면 금리 2%p 차이로 이자 440만원이 갈립니다. 다만 버팀목은 소득·순자산·보증금·세대주 요건과 보증기관 심사를 통과해야 하고, 승인액이 보증금의 70~80%와 호당 한도 중 작은 금액으로 줄어듭니다. 한도가 모자라면 남은 금액을 시중은행에서 빌리는 혼합 방식도 함께 따져 보세요.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 버팀목 금리는 왜 같은 사람인데도 달라지나요?</h3>
      <p>부부합산 소득과 임차보증금 구간으로 기본금리가 정해지고, 여기에 자녀 수·지방 주택·수급자·한부모·중소기업 취업청년 같은 우대·가산이 붙기 때문입니다. 예를 들어 일반 버팀목에서 소득 4,000만~6,000만원·보증금 1억원 초과면 3.2%인데, 1자녀 우대 0.3%p와 지방 0.2%p를 빼면 2.7%가 됩니다. 기한을 연장할 때 임차보증금이 커지면 금리 구간이 올라갈 수 있고, 자산심사에서 순자산 기준을 넘기면 가산금리가 붙거나 대출이 취소됩니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 버팀목·청년·신혼 중 어느 것을 먼저 확인해야 하나요?</h3>
      <p>연령과 혼인 상태로 갈립니다. 만 19~34세(중소기업 취업청년은 병역기간을 더해 최대 39세) 무주택 세대주라면 청년전용(보증금 3억원 이하, 최대 1억 5,000만원, 연 2.2~3.3%)이 보증금이 크지 않을 때 금리가 가장 낮습니다. 혼인 7년 이내거나 3개월 안에 결혼한다면 신혼부부전용(보증금 수도권 4억원, 최대 2억 5,000만원, 연 1.9~3.6%)이 한도가 큽니다. 둘 다 아니거나 보증금·소득이 경계에 있으면 일반 버팀목(최대 1억 2,000만원, 연 2.5~3.5%)을 봅니다. 같은 조건이라면 금리가 낮은 청년·신혼을 먼저 신청하고, 한도가 모자랄 때 일반으로 보완하는 순서가 일반적입니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 주택금융부채 공제를 신청하면 건보료가 얼마나 줄어드나요?</h3>
      <p>재산 과표에서 빼 주는 금액만큼 재산 점수가 내려가고, 그 점수에 211.5원을 곱한 만큼 월 보험료가 줄어듭니다. 1세대 1주택자는 대출 잔액에 공정시장가액비율(1주택 43~45%)을 곱해 최대 5,000만원까지, 1세대 무주택자는 전·월세 대출 잔액의 30%까지 빠집니다. 주택담보대출 3억원이면 1주택자는 1억 3,200만원이지만 상한 때문에 5,000만원만, 무주택자는 9,000만원이 빠집니다. 점수 구간이 낮을수록 줄어드는 폭이 작아 월 1만~4만원 수준인 경우가 많고, 공단에 신청한 다음 달부터 적용됩니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 퇴직금 1억원·근속 20년이면 세금이 얼마인가요?</h3>
      <p>일시금이면 퇴직소득세 112만원과 지방소득세 11만 2,000원을 합쳐 <strong>123만 2,000원</strong>입니다. 근속연수공제 4,000만원을 빼고 환산급여 3,600만원, 환산급여공제 2,480만원을 적용해 과세표준 1,120만원이 나오고, 6%를 곱한 67만 2,000원을 12로 나눠 20년을 곱하면 112만원입니다. IRP에서 10년 연금으로 받으면 86만 2,400원(30% 감면), 21년으로 받으면 79만 2,000원(50% 구간 포함)까지 줄어듭니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 연금 수령 기간이 길수록 세금이 계속 줄어드나요?</h3>
      <p>감면율이 연차마다 올라가는 구조라 기간이 길수록 평균 감면율이 높아집니다. 1~10년차 30%, 11~20년차 40%, 21년차 이후 50%이므로 10년은 30.0%, 15년은 33.3%, 21년은 35.7%가 됩니다. 다만 늘어난 폭은 10년에서 21년으로 5.7%p뿐이고, 연금을 받는 동안 운용수익이 붙으면 그 수익에도 같은 비율로 퇴직소득세가 붙어 세금 총액은 오히려 커집니다. 세금만 보지 말고 세후 총 수령액으로 비교하세요.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 입력한 금액이 서버로 전송되거나 저장되나요?</h3>
      <p>아니요. 계산은 브라우저 안에서만 이뤄지고 입력값을 서버로 보내거나 저장하지 않습니다. 페이지를 닫으면 값은 남지 않습니다. 다만 <strong>'계산 결과 링크 복사'</strong>를 누르면 입력한 값이 주소(URL)의 ?calc= 뒤에 담깁니다. 사이트에 저장되는 것은 아니지만, 그 주소를 보내면 받은 사람과 브라우저 방문 기록에서 값이 보일 수 있으니 공유에 주의하세요. 글의 체크리스트만 이 브라우저에 체크 상태를 저장하며, 저장된 값은 '체크 초기화'로 지울 수 있습니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 2027년에 월급이 그대로면 실수령은 얼마나 줄어드나요?</h3>
      <p>총급여 5,000만원·식대 없음 기준으로 월 1만 4,003원 줄어듭니다. 2027년 국민연금 보험료율이 9.5%에서 10%로, 장기요양보험료율이 0.9448%에서 0.9994%로, 고용보험 실업급여 보험료율이 1.8%에서 2.0%로 오르고 건강보험료율은 7.19%로 동결되기 때문입니다. 연금보험료가 늘어난 만큼 소득공제도 늘어 소득세는 조금 줄지만, 줄어드는 폭이 보험료 인상분보다 작습니다. 시뮬레이터에서 적용 연도를 2027년으로 바꾸면 같은 조건의 차이를 바로 볼 수 있습니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 연금계좌에 900만원을 넣으면 월 실수령이 줄어드나요?</h3>
      <p>통장에 찍히는 월 실수령은 납입액만큼 줄지만, 세액공제로 돌려받는 금액을 더하면 실제로 줄어드는 몫은 작습니다. 총급여 5,500만원 이하라면 900만원 납입으로 148만 5,000원(지방소득세 포함)을 돌려받아 실제 부담은 연 736만 6,500원입니다. 시뮬레이터 아래의 '연간 실질 가처분소득'이 납입액과 환급액을 함께 반영한 값입니다. 다만 55세 이전에 깨면 세액공제를 토해내야 하므로, 당장 쓸 돈은 넣지 마세요.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 계산 결과가 회사 급여명세서와 다른 이유는?</h3>
      <p>공제 항목을 일부만 반영했기 때문입니다. 이 계산기는 본인 기본공제·표준세액공제·국민연금 소득공제만 넣고, 카드·의료비·월세·교육비·보장성 보험료 공제와 부양가족의 소득·나이 요건은 빼고 계산합니다. 회사가 매달 떼는 금액은 간이세액표(공제대상 가족 수·자녀 수 기준)로 계산하고 연말정산에서 정산하므로, 월별 금액도 조금씩 다릅니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 매매가 유리한지 전세가 유리한지는 무엇으로 정하나요?</h3>
      <p>같은 보유 기간에 나가는 돈을 모두 더해 비교합니다. 매매는 취득세·주담대 이자·보유세·기회비용에서 이자 소득공제와 집값 변동을 빼고, 전세는 대출 이자·보증료·기회비용에서 소득공제를, 월세는 월세와 보증금 기회비용에서 세액공제를 뺍니다. 집값이 오르면 매매가, 금리가 높거나 집값이 약보합이면 전세·월세가 유리해지므로, 시뮬레이터의 <strong>손익분기 상승률</strong>을 본인 지역 전망과 비교하면 판단이 쉽습니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 집값 상승률 손익분기란 무엇인가요?</h3>
      <p>매매의 고정비용(취득세·중개보수·이자·보유세·기회비용−절세)에서 전세·월세 총비용을 뺀 금액을 매매가로 나눈 뒤 보유 연수로 연환산한 값입니다. 예를 들어 매매 고정비용이 전세보다 2,549만원 많고 매매가가 6억원이라면, 보유 기간에 집값이 4.2% 넘게 올라야 본전입니다. 2년이면 연 2.1%, 5년이면 연 1.5%입니다. 계산기가 이 값을 바로 보여 줍니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 피부양자에서 탈락하면 언제부터 지역가입자가 되나요?</h3>
      <p>기준을 넘긴 소득·재산이 공단에 확인된 달부터 자격이 바뀝니다. 소득은 국세청 신고 자료로 매년 11월에, 재산은 6월 1일 기준 재산세 과세자료로 11월부터 다음 해 10월까지 반영됩니다. 그래서 11월 고지서에서 피부양자 자격이 상실되는 경우가 몰립니다. 자격이 소급해 취소되면 그동안 낸 적은 보험료와 지역보험료의 차액을 정산합니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 임의계속가입은 누구나 신청할 수 있나요?</h3>
      <p>아닙니다. 퇴직일 이전 18개월 동안 직장가입자였던 기간이 통산 1년(365일) 이상이어야 하고, 개인사업장 대표자로 자격을 유지한 기간은 빠집니다. 최초 지역보험료를 고지받은 날부터 그 납부기한에서 2개월이 지나기 전에 신청해야 하며, 첫 임의계속보험료를 기한까지 내지 않으면 퇴직 다음 날부터 소급해 지역가입자로 돌아갑니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 지역가입자와 임의계속가입 중 어느 쪽이 유리한가요?</h3>
      <p>소득이 적고 재산 과표가 낮으면 지역가입자가, 퇴직 전 월급이 높고 재산 과표가 높으면 임의계속가입이 유리한 경우가 많습니다. 지역가입자는 소득과 재산을 모두 보지만, 임의계속가입은 퇴직 전 보수월액만 보기 때문입니다. 다만 임의계속가입은 연 2,000만원을 넘는 소득에 보수 외 소득월액보험료가 붙고 36개월까지만 유지되므로, 퇴직 후 소득이 계속 생긴다면 두 값을 함께 놓고 비교해야 합니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 중개보수를 포함하면 5년 비교 결과가 바뀌나요?</h3>
      <p>바뀔 수 있습니다. 6억원 아파트(전세 3억 6,000만원·월세 90만원·현금 2억원·집값 연 2%)를 5년으로 놓으면, 중개보수를 빼면 매매 4,575만원·월세 5,007만원으로 매매가 앞서지만, 법정 상한 중개보수(매수 240만원+매도 265만원)를 넣으면 매매 5,080만원·월세 5,043만원으로 거의 같아집니다. 2년은 어느 쪽으로 계산해도 월세가 가장 낮습니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 스트레스 DSR은 실제 이자를 더 내는 건가요?</h3>
      <p>아닙니다. 스트레스 금리는 은행이 대출 한도를 계산할 때만 더해 보는 가상의 금리입니다. 실제로 내는 이자는 약정한 기본금리로 정해집니다. 연소득 5,000만원·기본금리 4.3%·30년 원리금균등이면, 스트레스를 빼면 한도가 3억 3,679만원이지만 수도권 변동형(3.0%p)으로는 2억 4,311만원까지 줄어듭니다. 한도를 꽉 채워 빌렸을 때 내는 이자는 4.3% 기준입니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 왜 수도권은 3.0%p인데 지방은 0.75%p인가요?</h3>
      <p>2025년 10월 16일 대책으로 수도권·규제지역 주담대의 스트레스 금리 하한이 1.5%에서 3.0%로 올랐고, 지방 비규제 주담대는 3단계 적용을 유예해 1.5%의 50%인 0.75%만 붙입니다. 금융위원회는 2026년 12월 10일 이 유예를 2027년 6월 30일까지 다시 연장했습니다. 그래서 같은 소득·금리라도 지방 주택이 한도가 더 큽니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 5년 혼합형·5년 주기형은 왜 한도가 더 큰가요?</h3>
      <p>고정금리 기간이 길수록 금리 상승 위험이 작다고 보아 스트레스 금리를 덜 반영하기 때문입니다. 30년 만기에서 5년 고정은 비중이 16.7%로 30% 미만 구간이라 혼합형 80%, 주기형 40%만 곱합니다. 수도권 기준 변동형 3.0%p, 5년 혼합형 2.4%p, 5년 주기형 1.2%p가 되어 한도가 차례로 커집니다. 다만 고정형은 기본금리가 더 높게 나오는 경우가 많아, 같은 은행 상품의 실제 금리를 넣어 비교해야 합니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 2금융권은 DSR 50%인데 왜 한도가 더 큰가요?</h3>
      <p>DSR 상한이 40%에서 50%로 10%p 높아 한도가 25%가량 커지기 때문입니다. 다만 2금융권은 기본금리가 은행보다 높아 실제로 받는 한도는 표보다 줄어들 수 있습니다. 이 계산기는 같은 기본금리를 넣고 DSR 비율만 바꿔 비교하므로, 금리를 2금융권 상품의 실제 금리로 바꿔 다시 계산해 보세요.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 육아휴직 1년이면 급여가 얼마인가요?</h3>
      <p>통상임금이 월 250만원을 넘으면 250만원×3 + 200만원×3 + 160만원×6으로 <strong>2,310만원</strong>입니다. 2025년 1월 1일 이후 휴직분부터 사후지급금이 폐지되어 매달 전액이 나옵니다. 통상임금이 200만원이면 2,160만원, 150만원이면 1,620만원입니다. 부부가 6+6으로 6개월씩 쓰면 각 2,000만원, 합산 4,000만원이고, 각각 1년을 채우면 합산 5,920만원입니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 6+6 부모육아휴직제는 부부가 동시에 쉬어야 하나요?</h3>
      <p>아닙니다. 시행령 제95조의3은 부모의 육아휴직기간이 전부 또는 일부 겹치지 않은 경우도 포함한다고 정하고 있어, 엄마가 먼저 6개월을 쓰고 아빠가 나중에 써도 됩니다. 다만 상한이 오르는 기간은 두 사람이 공통으로 쓴 기간만큼입니다. 엄마 6개월·아빠 3개월이면 두 사람 모두 3개월차까지만 6+6 상한(250·250·300만원)이 적용되고, 엄마의 4~6개월차는 일반 상한 200만원으로 돌아갑니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 한부모도 6+6 부모육아휴직제를 받을 수 있나요?</h3>
      <p>6+6은 부모가 모두 육아휴직을 해야 적용되므로 한부모에게는 해당하지 않습니다. 대신 한부모가족지원법상 모 또는 부는 첫 3개월 상한이 300만원인 한부모 특례를 받고, 4개월부터는 일반과 같이 200만원·160만원이 적용됩니다(시행령 제95조의3 제3항).</p>
    </div>
    <div class="faq-item">
      <h3>Q. IRP 연금수령한도를 넘겨 받으면 세금이 어떻게 되나요?</h3>
      <p>한도를 넘긴 금액은 연금외수령으로 보아 30·40·50% 감면이 적용되지 않고 퇴직소득세 100%가 원천징수됩니다. 예를 들어 퇴직금 1억원을 IRP에서 5년에 나눠 받으면 1년차 인출액 2,000만원이 한도 1,200만원을 넘어, 초과분에 대한 감면이 회수됩니다. 위 퇴직소득세 시뮬레이터에서 수령 기간을 5년으로 바꾸면 초과 연도와 줄어드는 감면액을 바로 볼 수 있습니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 3억원을 무이자로 빌리면 증여세가 없나요?</h3>
      <p>이자 차액 1,380만원(3억원×4.6%)이 기준금액 1,000만원을 넘어 <strong>전액</strong>이 증여재산가액입니다. 증여재산공제가 남아 있으면(성년 자녀 5,000만원) 공제로 0원이 되지만, 이미 공제를 다 썼다면 138만원의 3% 신고세액공제를 뺀 133만 8,600원을 냅니다. 무이자로 빌려도 과세되지 않는 한도는 2억 1,739만원입니다. 같은 3억원을 그냥 증여하면 공제 후 2억 5,000만원에 세율이 매겨져 3,880만원입니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 혼인·출산 공제 1억원은 누가 받을 수 있나요?</h3>
      <p>직계존속(부모·조부모)에게 혼인신고일 전후 2년 또는 자녀 출생·입양 후 2년 안에 받는 경우입니다. 성년 자녀가 기본 공제 5,000만원과 합쳐 1억 5,000만원까지 증여세 없이 받을 수 있습니다. 배우자나 형제에게 받은 돈은 해당하지 않고, 혼인과 출산을 합쳐 평생 1억원이 한도입니다. 혼인 전에 공제를 받고 2년 안에 혼인하지 않으면 공제가 취소되어 이자상당액을 더해 수정신고해야 합니다.</p>
    </div>
    <div class="faq-item">
      <h3>Q. 차용증만 쓰면 증여세를 피할 수 있나요?</h3>
      <p>차용증만으로는 부족합니다. 국세청은 직계존비속 간 소비대차를 원칙적으로 인정하지 않고, 계약서·이자 지급·담보·금융거래 기록으로 실제 차입과 변제를 입증할 때만 예외를 둡니다. 문서를 돈이 오가기 전후에 쓰고 공증·확정일자로 시점을 남기며, 원금과 이자 상환을 계좌이체로 쌓아야 합니다. 소득이 없는 자녀에게 거액을 빌려주는 형태는 차입으로 인정받기 어렵습니다.</p>
    </div>
    <p class="faq-more"><a href="/faq/">주제별 질문 모두 보기</a></p>
  </section>

  <p class="disclaimer">이 계산기는 공개된 공식 자료를 정리한 정보이며 개별 상황에 대한 세무·법률 자문이 아닙니다. 신청·신고 전에 국세청(126)이나 해당 기관에서 다시 확인하세요. 계산 로직은 배포 전마다 자동 테스트로 결과를 대조합니다. 확인일: 2026년 12월 14일.</p>
</div>`;
}

/* -------------------------------------------- 15차: 계산기 허브 인덱스 + 개별 페이지 */

const GROUPS = [
  {
    key: 'tax',
    label: '연말정산·세금',
    desc: '카드·연금계좌·기부금 공제와 양도세·증여세. 12월과 1월에 결정이 몰리는 항목입니다.'
  },
  {
    key: 'home',
    label: '집·전세·대출',
    desc: '매매·전세·월세 총비용과 전세대출·주담대 한도. 목돈이 걸린 결정을 숫자로 비교합니다.'
  },
  {
    key: 'work',
    label: '일·급여·연금',
    desc: '연봉 실수령액, 4대보험, 실업급여, 퇴직금과 육아휴직 급여.'
  }
];

const CALCS = [
  {
    id: 'calc-card',
    slug: 'card',
    group: 'tax',
    name: '카드 소득공제',
    line: '총급여 25% 문턱, 2026·2027 결제수단별 공제율과 기본·추가한도',
    desc: '총급여의 25% 문턱을 넘긴 카드 사용액으로 소득공제액을 계산합니다. 신용 15%·체크 30%·전통시장 40%와 자녀 수에 따른 기본한도(1명 350만·2명 이상 400만원)·추가한도까지 반영하고, 2027년 사용분의 대중교통 40% 폐지·추가한도 200만원도 계산합니다.',
    seoTitle: '카드 소득공제 계산기 — 총급여 25% 문턱·2026·2027 한도와 대중교통 40% 폐지',
    seoDesc: '총급여 5,000만원·신용 1,400만·체크 600만·대중교통 120만이면 소득공제는 250만 5,000원. 25% 문턱과 신용 15%·체크 30%·전통시장 40%, 자녀 수별 기본한도, 2027년 대중교통 40% 폐지·추가한도 200만원을 반영합니다.',
    qa: [["카드 소득공제의 25% 문턱은 어떻게 채우나요?", "총급여의 25%까지는 공제가 0원이고, 문턱은 공제율이 낮은 신용카드 사용분부터 채웁니다. 문턱을 넘긴 뒤의 결제는 체크카드·현금영수증(30%), 전통시장(40%), 총급여 7,000만원 이하면 문화체육(30%)이 유리합니다. 총급여 5,000만원이면 1,250만원까지는 공제가 없습니다."], ["자녀가 있으면 한도가 얼마나 늘어나나요?", "2026년 사용분부터 기본공제 대상 자녀가 있으면 기본한도가 자녀 1명당 50만원(총급여 7,000만원 초과 25만원) 늘어납니다. 7,000만원 이하면 자녀 없음 300만·1명 350만·2명 이상 400만원, 초과면 250만·275만·300만원이고 자녀 3명 이상도 '2명 이상' 한도가 적용됩니다. 계산기의 '기본공제 대상 자녀 수' 칸에 넣으면 반영됩니다."], ["2027년 사용분부터 카드 소득공제는 어떻게 바뀌나요?", "2026년 12월 22일 공포된 조세특례제한법 제126조의2 개정(법률 제22152호, 2027년 1월 1일 시행)으로 대중교통의 별도 40% 공제가 없어지고 결제수단 공제율(신용 15%·체크·현금영수증 30%)로 흡수됩니다. 추가공제는 전통시장·문화체육 공제액으로 바뀌고 한도는 200만원(총급여 7,000만원 초과 100만원)으로 줄어듭니다. 문화체육 30%는 총급여 7,000만원 이하 조건이 사라집니다. 적용 연도를 2027년 사용분으로 바꾸면 새 기준으로 계산합니다."], ["문화체육 사용분은 어떻게 넣나요?", "도서·공연·영화·박물관·체육시설 사용액을 문화체육 칸에 넣습니다. 2026년 사용분은 총급여 7,000만원 이하일 때만 30%로 따로 계산하고, 7,000만원을 넘으면 결제수단 공제율(신용 15%·체크 30%)로 계산하므로 해당 결제수단 칸에 합쳐 넣습니다. 2027년 사용분부터는 소득과 관계없이 30%입니다."]],
    intro: "카드 소득공제는 쓴 금액 전부가 아니라 총급여의 25%를 넘긴 부분에만 붙습니다. 이 계산기는 결제 수단별 사용액을 넣으면 공제율이 낮은 신용카드부터 문턱을 채우는 순서와 자녀 수에 따른 기본한도, 기본한도를 넘을 때 더하는 추가한도까지 반영해 소득공제액과 세율 구간별 절세액을 계산합니다. 적용 연도를 2027년 사용분으로 바꾸면 대중교통 40% 폐지와 추가한도 축소(200만원·총급여 7,000만원 초과 100만원)를 반영한 새 기준으로 계산합니다.",
    docGuide: "총급여는 근로소득 원천징수영수증(또는 홈택스 지급명세서)의 급여(비과세 제외)에서 보고, 결제 수단별 사용액은 홈택스 연말정산 간소화 서비스의 신용카드 소득공제 자료에서 신용카드·체크카드·현금영수증·전통시장·대중교통·문화체육 사용액을 그대로 옮겨 적습니다. 자녀 수는 기본공제 대상(20세 이하 또는 장애인) 자녀만 셉니다. 2026년 사용분은 2027년 2월 연말정산에, 2027년 사용분은 2028년 초 연말정산에 적용됩니다.",
    example: {
      title: "총급여 5,000만원, 신용 1,400만·체크 600만·대중교통 120만원",
      snippet: "총급여 5,000만원·신용 1,400만 → 소득공제 250만 5,000원",
      inputs: [
        ["적용 연도", "2026년 사용분"],
        ["총급여", "5,000만원"],
        ["기본공제 대상 자녀 수", "0명"],
        ["신용카드", "1,400만원"],
        ["체크카드·현금영수증", "600만원"],
        ["전통시장", "0만원"],
        ["대중교통", "120만원"],
        ["문화체육", "0만원"],
      ],
      results: [
        ["최저사용금액(총급여 25%)", "1,250만원"],
        ["공제율 적용 전 계산", "438만원"],
        ["문턱 차감액", "187만 5,000원"],
        ["한도 적용 전 공제액", "250만 5,000원"],
        ["기본한도(300만원 이내)", "250만 5,000원"],
        ["예상 소득공제액", "250만 5,000원"],
        ["세율 15% 구간 절세액(지방소득세 포함)", "41만 3,325원"],
      ],
      note: "신용카드 1,400만×15%=210만, 체크 600만×30%=180만, 대중교통 120만×40%=48만 합이 438만원이지만, 총급여 25% 문턱 1,250만원을 신용카드 사용분으로 먼저 채우면 187만 5,000원이 빠져 한도 적용 전 공제액은 250만 5,000원입니다. 기본한도 300만원 안에 들어 그대로 소득공제액이 됩니다. 한도 적용 전 공제액이 기본한도를 넘으면 넘는 금액과 전통시장·대중교통(총급여 7,000만원 이하면 문화체육) 공제액 중 작은 금액을 추가한도 300만원까지 더합니다. 2027년 사용분은 대중교통 40%가 폐지되고 추가한도가 200만원(총급여 7,000만원 초과 100만원)으로 줄어듭니다. 자녀가 1명이면 기본한도가 350만원으로 늘어납니다. 소득공제는 과세표준을 줄이는 제도라 실제 절세액은 본인 세율 구간에 따라 달라집니다."
    },
  },
  {
    id: 'calc-pension',
    slug: 'pension',
    group: 'tax',
    name: '연금저축·IRP 세액공제',
    line: '600만·900만원 한도, 2026·2027년 공제율과 청년 15%·ISA 전환',
    desc: '연금저축 600만원, IRP와 합쳐 900만원까지 넣었을 때 돌려받는 세액공제액을 계산합니다. 총급여 5,500만원 기준 16.5%·13.2%를 지방소득세까지 반영하고, 2027년 귀속의 청년 퇴직연금 15%(지방소득세 포함 16.5%)와 ISA 전환 추가 인정(직전 2개 과세기간 합산)도 계산합니다.',
    seoTitle: '연금저축·IRP 세액공제 계산기 — 900만원 한도와 2027년 청년 15%·ISA 전환',
    seoDesc: '총급여 5,000만원·연금저축 600만+IRP 300만이면 세액공제 148만 5,000원. 총급여 5,500만원 기준 16.5%·13.2%와 900만원 한도, 2027년 귀속 청년 퇴직연금 15%·ISA 전환 300만원 추가 인정을 계산합니다.',
    docGuide: "납입액은 연금저축·IRP 운용사 앱의 개인부담금(연간 납입액)과 홈택스 연말정산 간소화의 연금저축 세액공제 자료에서, 총급여는 근로소득 원천징수영수증의 급여(비과세 제외)에서 봅니다. 회사가 넣은 DC형 부담금은 개인 납입액이 아니어서 세액공제 대상에서 빠집니다.",
    qa: [['총급여가 5,500만원을 넘으면 환급액이 얼마나 줄어드나요?', '공제율이 16.5%에서 13.2%로 내려갑니다(지방소득세 포함). 900만원을 넣으면 148만 5,000원에서 118만 8,000원으로 29만 7,000원 줄어듭니다. 기준은 과세표준이 아니라 비과세 소득을 뺀 총급여입니다.'], ['연금저축과 IRP 중 어디에 먼저 넣어야 하나요?', '세액공제 금액만 보면 차이가 없습니다. 연금저축 단독 한도가 600만원이라 900만원을 채우려면 IRP에 300만원을 나눠 넣거나 IRP만으로 900만원을 넣어야 합니다. 다만 IRP는 55세 이전 중도인출이 원칙적으로 막혀 있어, 목돈이 필요할 수 있다면 연금저축을 먼저 채우는 편이 안전합니다.'], ['ISA 만기 후 연금계좌로 옮기면 얼마나 더 돌려받나요?', 'ISA 만기 후 60일 안에 옮긴 금액의 10%, 최대 300만원이 900만원 한도와 별도로 한 번 더 인정됩니다. 총급여 5,500만원 이하면 49만 5,000원, 초과면 39만 6,000원을 더 돌려받습니다. 2027년 1월 1일 이후 납입분부터는 300만원에서 직전 2개 과세기간에 전환금액으로 공제받은 금액을 뺀 만큼만 인정됩니다.'], ['2027년 귀속부터 청년의 IRP 세액공제는 어떻게 달라지나요?', '2026년 12월 22일 공포된 소득세법 개정(법률 제22151호, 2027년 1월 1일 시행)으로 종합소득이 있는 대통령령으로 정하는 청년이 퇴직연금계좌(IRP, DC형 본인 추가납입)에 납입한 금액은 소득과 관계없이 15%(지방소득세 포함 16.5%)가 됩니다. 총급여 6,000만원인 청년이 IRP에 300만원을 넣으면 39만 6,000원에서 49만 5,000원으로 9만 9,000원 늘어납니다. 연금저축계좌 납입액은 청년이어도 13.2% 그대로입니다. 청년의 나이 기준은 아직 시행령 전이라 정부안 만 15~34세로 안내합니다.'], ['내가 청년인지는 계산기에 어떻게 넣나요?', "'적용 연도'를 2027년 귀속으로 바꾸고 '청년 여부'에서 청년을 고릅니다. 2026년 귀속에 청년을 고르면 15%는 2027년 1월 1일 이후 납입분부터라는 안내가 나오고 계산은 종전 공제율로 합니다."]],
    intro: "연금저축과 IRP에 넣은 돈은 낸 해의 세금에서 바로 빼 주는 세액공제 대상입니다. 이 계산기는 납입액을 계좌별로 나눠 넣으면 연금저축 600만원·합산 900만원 한도와 총급여 5,500만원을 기준으로 갈리는 공제율(16.5%·13.2%)을 적용해 돌려받을 금액을 계산합니다. 적용 연도를 2027년 귀속으로 바꾸면 청년의 퇴직연금계좌 15%와 ISA 전환 추가 인정(전환액의 10%·최대 300만원, 직전 2개 과세기간 합산)을 반영합니다.",
    example: {
      title: "총급여 5,000만원, 연금저축 600만·IRP 300만원",
      snippet: "총급여 5,000만원·연금저축 600만+IRP 300만 → 세액공제 148만 5,000원",
      inputs: [
        ["적용 연도", "2026년 귀속"],
        ["청년 여부", "해당 없음"],
        ["총급여", "5,000만원"],
        ["연금저축 납입액", "600만원"],
        ["IRP·DC 추가납입", "300만원"],
        ["ISA 만기 전환금액", "0만원"],
        ["전환 추가 인정으로 이미 받은 금액", "0만원"],
      ],
      results: [
        ["적용 공제율", "16.5% (지방소득세 포함)"],
        ["연금저축 인정액", "600만원"],
        ["IRP 인정액", "300만원"],
        ["공제 대상 납입액", "900만원"],
        ["예상 세액공제액", "148만 5,000원"],
      ],
      note: "총급여 5,500만원 이하면 낸 돈의 16.5%(지방소득세 포함)를 돌려받습니다. 같은 900만원을 총급여 6,000만원인 해에 넣으면 공제율이 13.2%로 내려가 118만 8,000원이 됩니다. 연금저축에 900만원을 몰아 넣으면 600만원만 인정되어 49만 5,000원을 덜 돌려받으니, 남은 300만원은 IRP에 나눠 넣습니다. 적용 연도를 2027년 귀속으로 바꾸면 청년은 퇴직연금계좌(IRP) 납입액에 소득과 관계없이 15%(지방소득세 포함 16.5%)가 적용됩니다. 총급여 6,000만원인 청년이 연금저축 600만·IRP 300만을 넣으면 118만 8,000원에서 128만 7,000원으로 늘고, 총급여 5,000만원이 연금저축 600만·IRP 300만에 ISA 만기 전환금액 3,000만원(전환액의 10% = 300만원을 900만원 한도와 별도로 추가 인정)을 더하면 198만원이 됩니다."
    },
  },
  {
    id: 'calc-hometown',
    slug: 'hometown',
    group: 'tax',
    name: '고향사랑기부 공제',
    line: '10만원 전액·20만원 44%와 2027년 권역별 55%·27.5%',
    desc: '고향사랑기부금의 세액공제와 답례품을 합쳐 실제 부담이 얼마인지 계산합니다. 10만원 이하 전액, 20만원 이하 44%, 20만원 초과 16.5% 구조이고, 적용 연도를 2027년으로 바꾸면 지방우대권역별 공제율(1·2권역 44%·16.5%, 3권역 55%·16.5%, 4권역 55%·27.5%)로 계산합니다.',
    seoTitle: '고향사랑기부 세액공제 계산기 — 10만원 전액·2027년 권역별 55%·27.5%',
    seoDesc: '고향사랑기부 20만원이면 세액공제 14만 4,000원과 답례품 6만원. 10만원 전액·20만원까지 44%·초과분 16.5%와 2027년 지방우대권역별 공제율(3권역 55%·16.5%, 4권역 55%·27.5%)을 계산합니다.',
    docGuide: "기부액은 고향사랑e음 누리집 마이페이지의 기부 내역·기부금 영수증(또는 지자체가 보낸 영수증)에서 연간 합계를 보고, 기부 지역은 기부할 때 고른 지자체의 지방우대권역(1·2권역·3권역·4권역)과 특별재난지역 해당 여부로 가립니다. 답례품은 기부 내역 화면의 답례품 선택 내역에서 확인합니다.",
    qa: [['30만원을 기부하면 실제로 얼마가 돌아오나요?', '세액공제 16만 500원과 답례품 9만원(기부액의 30%)을 합쳐 25만 500원입니다. 10만원은 전액, 다음 10만원은 44%(4만 4,000원), 남은 10만원은 16.5%(1만 6,500원)로 구간을 나눠 계산하기 때문입니다. 실제 부담은 4만 9,500원입니다. 2027년 기부분부터 3·4권역이면 다음 10만원이 55%(5만 5,000원)로 늘어 세액공제 17만 1,500원(3권역) 또는 23만 7,500원(4권역, 50만원 기준)이 됩니다.'], ['20만원을 넘겨 기부하면 손해인가요?', '손해는 아니지만 환급률이 크게 떨어집니다. 20만원을 넘는 금액에는 2026년 기부분까지 16.5%만 공제되어, 세금과 답례품을 합쳐도 낸 돈보다 적게 돌아옵니다. 2027년 기부분부터 4권역은 27.5%로 오르지만 3권역·1·2권역은 16.5% 그대로입니다. 특별재난지역으로 선포된 곳에 3개월 안에 기부하면 20만원 초과분에 33%가 적용됩니다.'], ['12월에 기부하면 올해 연말정산에 들어가나요?', '2026년 12월 31일까지 결제한 금액은 2026년 귀속으로 연말정산에서 공제됩니다. 2027년 1월 1일 이후 기부는 2027년 귀속이고, 이때부터는 기부한 지자체의 지방우대권역에 따라 10만원 초과분 공제율이 달라집니다.'], ['2027년 기부부터 권역별 공제율은 어떻게 다른가요?', '조세특례제한법 제58조(2026년 12월 22일 공포, 2027년 1월 1일 시행)에 따라 10만원 초과 20만원까지는 3·4권역 55%, 1·2권역 44%이고, 20만원 초과분은 4권역 27.5%, 3권역과 1·2권역 16.5%입니다(지방소득세 포함). 어느 지자체가 어느 권역인지는 행정안전부 지방우대지수로 정하며, 권역 지정 시행령은 아직 확인되지 않았습니다. 계산기에서 적용 연도를 2027년 기부분으로 바꾸고 권역을 고르면 바로 계산됩니다.']],
    intro: "고향사랑기부금은 10만원까지 전액, 다음 10만원은 44%, 그 위는 16.5%만 세액공제되어 구간마다 환급률이 다릅니다. 이 계산기는 기부액과 지역을 넣으면 구간별 세액공제와 답례품(기부액의 30% 한도)을 합친 실제 부담을 계산합니다. 적용 연도를 2027년 기부분으로 바꾸면 지방우대권역(1·2권역·3권역·4권역)별로 달라지는 10만원 초과분 공제율을 반영합니다.",
    example: {
      title: "20만원을 일반 지자체에 기부하면",
      snippet: "20만원 기부 → 세액공제 14만 4,000원 + 답례품 6만원",
      inputs: [
        ["적용 연도", "2026년 기부분"],
        ["기부액", "20만원"],
        ["기부 지역", "1·2권역 (지방우대지수)"],
        ["특별재난지역 여부", "일반 지자체"],
      ],
      results: [
        ["10만원까지(전액)", "10만원"],
        ["10만원 초과 20만원까지(44%)", "4만 4,000원"],
        ["20만원 초과분(16.5%)", "0원"],
        ["세액공제 합계", "14만 4,000원"],
        ["답례품(기부액의 30% 한도)", "6만원"],
        ["세액공제 + 답례품", "20만 4,000원"],
      ],
      note: "20만원까지가 환급률이 가장 높은 구간이라 세액공제 14만 4,000원과 답례품 6만원을 합치면 낸 돈보다 4,000원 많게 돌아옵니다. 30만원으로 늘리면 20만원 초과분 10만원에 16.5%(1만 6,500원)만 붙어 세액공제 16만 500원·답례품 9만원, 실제 부담 4만 9,500원이 됩니다. 적용 연도를 2027년 기부분으로 바꾸면 지방우대권역에 따라 10만원 초과분 공제율이 달라집니다. 4권역에 50만원을 기부하면 10만원 + 5만 5,000원 + 30만원의 27.5%(8만 2,500원)로 세액공제 23만 7,500원, 2,000만원을 모두 기부하면 560만원까지 공제됩니다(1·2권역 341만 1,000원, 3권역 342만 2,000원)."
    },
  },
  {
    id: 'calc-cartax',
    slug: 'cartax',
    group: 'tax',
    name: '자동차세 연납',
    line: '1·3·6·9월 시기별 할인액과 납부액',
    desc: '자동차세를 1월·3월·6월·9월에 미리 내면 얼마가 깎이는지 계산합니다. 연 5% 이자율을 남은 기간으로 나눠 1월 4.58%부터 9월 1.25%까지 적용합니다.',
    qa: [['1월에 내는 것이 무조건 유리한가요?', '깎이는 비율은 1월(4.575%)이 가장 크지만, 그만큼 세금을 1년 앞당겨 내는 것입니다. 3월은 3.77%, 6월은 2.5%, 9월은 1.25%로 줄어듭니다. 낼 돈을 1년 더 굴려 연 5% 안팎의 수익을 낼 수 있다면 서두를 이유가 크지 않습니다.'], ['6월·9월 연납은 왜 공제율이 낮나요?', '6월과 9월 연납은 이미 고지된 1기분을 뺀 2기분(7~12월분) 세액에만 할인이 붙기 때문입니다. 그래서 연세액 기준 공제율이 6월 2.5%, 9월 1.25% 수준으로 1월의 절반 이하가 됩니다.']],
    intro: "자동차세를 미리 내면 남은 기간만큼 이자를 깎아 줍니다. 1월에는 연세액 전체에, 6월·9월에는 제2기분에만 할인이 붙어 시기마다 공제율이 달라집니다. 이 계산기는 연세액과 납부 시기를 넣으면 공제액과 실제 납부액을 보여 줍니다.",
    docGuide: "연세액(자동차세+지방교육세)은 지자체가 보내는 자동차세 납세고지서의 1년치 합계나 위택스·이택스의 연세액납부 신청 화면에서 보고, 전년도 연납자는 1월 중에 오는 연세액 납부서에서 확인합니다. 배기량으로 가늠할 때는 자동차등록증의 배기량을, 차령 경감은 자동차등록증의 최초등록일을 봅니다.",
    example: {
      title: "연세액 52만원을 1월에 연납하면",
      snippet: "연세액 52만원을 1월에 연납 → 49만 6,210원",
      inputs: [
        ["자동차세 연세액", "52만원"],
        ["연납 시기", "1월 (1.16~2.1)"],
      ],
      results: [
        ["공제율", "4.58% (334일치 적용)"],
        ["공제액", "2만 3,790원"],
        ["납부액", "49만 6,210원"],
      ],
      note: "1월 연납은 연세액 전체에 334일치(연 5% 이자율)를 적용합니다. 같은 연세액을 3월에 내면 공제율 3.77%·납부액 50만 420원, 6월에는 2.50%·50만 7,000원, 9월에는 1.25%·51만 3,500원으로 할인이 줄어듭니다. 2027년 1월분 공제율을 확정한 행정안전부 공고는 2026년 12월 23일 기준 확인되지 않아 현행 시행령(지방세법 제128조·시행령 제125조)으로 계산했습니다."
    },
  },
  {
    id: 'calc-gift_tax',
    slug: 'gift_tax',
    group: 'tax',
    name: '증여세 vs 차용증',
    line: '관계별 공제와 적정이자율 4.6% 비교',
    desc: '같은 금액을 증여할 때와 가족 간 차용증으로 빌릴 때 세금이 얼마나 다른지 비교합니다. 관계별 증여재산공제와 적정이자율 4.6%, 무이자 한도를 반영합니다.',
    docGuide: "이체 금액은 통장 거래내역·송금 확인증, 10년 내 기증여 합산액은 홈택스 증여세 신고 내역이나 증여세 과세표준 신고서(증여재산공제 사용 내역), 증여 관계는 가족관계증명서, 차용증 약정이자율은 차용증에 적은 이자율에서 봅니다. 무이자·저리 차용증은 국세청 적정이자율 4.6%로 이자 차액을 계산합니다.",
    qa: [["3억원을 무이자로 빌리면 증여세가 없나요?", "이자 차액 1,380만원(3억원×4.6%)이 기준금액 1,000만원을 넘어 전액이 증여재산가액입니다. 증여재산공제가 남아 있으면 0원이 되지만, 이미 다 썼다면 138만원의 3% 신고세액공제를 뺀 133만 8,600원을 냅니다. 무이자로 빌려도 과세되지 않는 한도는 2억 1,739만원입니다."], ["차용증만 쓰면 증여세를 피할 수 있나요?", "차용증만으로는 부족합니다. 국세청은 직계존비속 간 소비대차를 원칙적으로 인정하지 않고, 계약서·이자 지급·담보·금융거래 기록으로 실제 차입과 변제를 입증할 때만 예외를 둡니다. 문서를 돈이 오가기 전후에 쓰고 공증·확정일자로 시점을 남기며, 원금과 이자 상환을 계좌이체로 쌓아야 합니다."]],
    intro: "같은 금액을 바로 증여하는 것과 차용증으로 빌리는 것은 세금 계산이 전혀 다릅니다. 이 계산기는 관계별 증여재산공제와 누진세율로 증여세를 구하고, 적정이자율 4.6%로 계산한 이자 차액이 연 1,000만원 기준을 넘는지와 약정이자에 붙는 원천징수 27.5%까지 더해 어느 쪽 부담이 적은지 나란히 보여 줍니다.",
    example: {
      title: "성년 자녀에게 3억원을 증여 vs 무이자 차용증",
      snippet: "성년 자녀 3억원 → 증여세 3,880만원 vs 차용증 0원",
      inputs: [
        ["이체(증여·대여) 금액", "30,000만원(3억원)"],
        ["증여 관계", "성년 자녀 — 공제 5,000만원"],
        ["10년 내 기증여 합산액", "0만원"],
        ["혼인·출산 증여재산공제", "해당 없음"],
        ["차용증 약정이자율", "0% (무이자)"],
      ],
      results: [
        ["증여 과세표준", "2억 5,000만원"],
        ["산출세액", "4,000만원"],
        ["신고세액공제(3%)", "120만원"],
        ["증여세", "3,880만원"],
        ["차용증 이자 차액(4.6%)", "1,380만원"],
        ["차용증 증여세", "0원 (공제로 전액 소멸)"],
        ["이자소득 원천징수(27.5%)", "0원"],
      ],
      note: "성년 자녀 증여재산공제 5,000만원을 빼면 과세표준 2억 5,000만원에 20% 세율(누진공제 1,000만원)로 산출세액 4,000만원, 기한 내 신고세액공제 3%를 빼면 3,880만원입니다. 무이자로 빌리면 3억원×4.6%=1,380만원이 기준금액 1,000만원을 넘어 전액 증여재산가액이 되지만, 남아 있는 공제 5,000만원에 덮여 증여세는 0원입니다. 무이자로 과세되지 않는 한도는 1,000만원÷4.6%=2억 1,739만 1,304원입니다."
    },
  },
  {
    id: 'calc-capital_gains',
    slug: 'capital_gains',
    group: 'tax',
    name: '양도세·장특공',
    line: '12억 초과분 과세와 보유·거주 공제 80%',
    desc: '1세대 1주택 양도소득세와 장기보유특별공제를 계산합니다. 12억원 초과분 비율 과세, 보유·거주 연 4% 최대 80%, 2028·2029년 개편까지 비교합니다.',
    docGuide: "양도가액·취득가액은 매매계약서(양도계약서·취득계약서), 필요경비는 중개보수·자본적지출 영수증, 보유·거주기간은 등기부등본과 주민등록초본에서 봅니다.",
    qa: [["2028년부터 80% 공제가 없어지나요?", "없어지지 않습니다. 2028년과 2029년에도 최대 80%는 그대로이고, 80%를 채우는 조건이 거주 중심으로 바뀝니다. 2028년은 보유 연 2%(최대 20%)와 거주 연 6%(최대 60%), 2029년부터는 거주 연 8%만으로 10년을 살아야 80%가 됩니다."], ["다주택자도 이 계산기를 쓸 수 있나요?", "조정대상지역 2주택 이상은 2026년 5월 9일부터 양도세 중과가 다시 적용됩니다. 기본세율에 20%포인트(3주택 이상 30%포인트)가 붙고 장기보유특별공제는 전부 배제되므로, 이 계산기의 공제 결과보다 세금이 훨씬 많습니다. 중과 대상이면 홈택스 모의계산으로 따로 확인하세요."]],
    intro: "집을 팔 때 세금은 양도차익 전체가 아니라 12억원을 넘는 부분에만 붙습니다. 이 계산기는 1세대 1주택의 보유·거주 연수별 장기보유특별공제율(최대 80%)을 적용해 양도소득세와 지방소득세를 계산하고, 2028년·2029년 개편 이후의 공제율과도 비교합니다.",
    example: {
      title: "양도가액 16억원·취득가액 8억원, 10년 보유·거주",
      snippet: "양도가액 16억·10년 보유·거주 → 양도소득세 480만 1,500원",
      inputs: [
        ["주택 유형", "1세대 1주택 (비과세 요건 충족)"],
        ["취득가액", "80,000만원(8억원)"],
        ["양도가액", "160,000만원(16억원)"],
        ["필요경비(취득세·중개수수료 등)", "0만원"],
        ["보유기간", "10년"],
        ["거주기간", "10년"],
      ],
      results: [
        ["양도차익", "8억원"],
        ["12억원 초과 과세비율", "25.00% (과세 양도차익 2억원)"],
        ["장기보유특별공제율", "80% (보유 40% + 거주 40%)"],
        ["장기보유특별공제액", "1억 6,000만원"],
        ["양도소득금액", "4,000만원"],
        ["과세표준", "3,750만원"],
        ["양도소득세", "436만 5,000원"],
        ["지방소득세", "43만 6,500원"],
        ["총 납부세액", "480만 1,500원"],
      ],
      note: "2028년·2029년 개편 뒤에도 공제율은 80%로 같지만 조건이 거주 중심으로 바뀝니다. 2028년 양도분부터 보유 연 2% + 거주 연 6%, 2029년부터는 거주 연 8%만 인정합니다(2026년 12월 22일 공포, 소득세법 제22151호). 조정대상지역 2주택 이상 중과는 이 계산에 넣지 않았습니다."
    },
  },
  {
    id: 'calc-jeonse_vs_rent',
    slug: 'jeonse_vs_rent',
    group: 'home',
    name: '전세 vs 월세',
    line: '2년 총비용과 같아지는 월세',
    desc: '전세와 월세 중 2년 동안 나가는 돈이 적은 쪽을 계산합니다. 전세대출 이자·보증료·기회비용과 월세 세액공제를 같은 저울에 올려 손익분기를 보여 줍니다.',
    qa: [['전세대출 소득공제와 월세 세액공제를 둘 다 받을 수 있나요?', '같은 집에 살면서 둘 다 받을 수는 없습니다. 전세대출 소득공제는 임대인 계좌로 직접 입금된 전세자금대출에, 월세 세액공제는 월세를 낸 경우에 붙습니다. 이 계산기는 한쪽을 고르는 도구가 아니라 두 조건을 같은 2년에 놓고 비용을 비교하는 도구입니다.'], ['보증금이 크면 전세가 유리한가요?', '꼭 그렇지 않습니다. 보증금이 커지면 대출 이자와 보증료, 묶인 자기자본의 기회비용이 함께 늘어납니다. 결과의 \'같아지는 월세\'와 지금 내는 월세를 비교해서, 지금 월세가 그 값보다 낮으면 월세, 높으면 전세가 2년 총비용에서 유리합니다.'], ['왜 2년(24개월)로 계산하나요?', '주택임대차 표준 계약이 2년이고, 전세대출 원리금 40%(연 400만원) 소득공제와 월세 세액공제(연 1,000만원) 한도도 해마다 새로 적용되기 때문입니다. 2년을 넘겨 살 계획이면 같은 조건을 4년으로 두 번 계산해 더하는 편이 정확합니다.']],
    intro: "전세와 월세는 매달 나가는 월세만 비교하면 답을 놓칩니다. 전세는 묶인 보증금의 기회비용과 대출 이자·보증료가, 월세는 월세 세액공제가 2년 총비용을 바꿉니다. 이 계산기는 두 조건을 같은 2년 저울에 올려 어느 쪽이 얼마나 유리한지와 같아지는 월세를 계산합니다.",
    docGuide: "전세·월세 금액은 임대차계약서의 보증금과 월세액(관리비 제외), 전세대출 금리·비중은 은행 전세대출 약정서와 실행 내역에서 봅니다. 보증료율은 전세보증금 반환보증 보증보험증권(HUG·HF·SGI), 예금금리는 거래 은행의 정기예금 금리 안내, 총급여는 근로소득 원천징수영수증(비과세 제외)에서 확인하고, 12월 31일 기준 주택 보유는 등기사항전부증명서와 가족관계증명서로 세대원까지 확인합니다.",
    example: {
      title: "전세 보증금 2억·월세 70만원, 2년 총비용",
      snippet: "보증금 2억·월세 70만원 → 전세가 2년 77만 560원 유리",
      inputs: [
        ["전세보증금", "20,000만원"],
        ["전세대출 비중", "40%"],
        ["전세대출 금리(연)", "4.6%"],
        ["보증료율(연)", "0.13%"],
        ["월세액", "70만원"],
        ["월세보증금", "2,000만원"],
        ["여유자금 예금금리(연)", "3.6%"],
        ["총급여", "5,500만원"],
        ["12월 31일 기준 주택 보유", "무주택 세대"],
      ],
      results: [
        ["전세 2년 실질 총비용", "1,439만 1,680원"],
        ["월세 2년 실질 총비용", "1,516만 2,240원"],
        ["유리한 쪽", "전세가 77만 560원 유리 (월 3만 2,107원 차이)"],
        ["같아지는 월세", "월 66만 1,317원"],
        ["지금 월세와 비교", "3만 8,683원 높음"],
      ],
      note: "전세 쪽은 대출 이자 736만원, 보증료 20만 8,000원, 자기자본 12,000만원의 예금 기회비용 730만 9,440원을 더하고 전세대출 소득공제 절세 48만 5,760원을 뺐습니다. 월세 쪽은 24개월 월세 1,680만원과 보증금 기회비용 121만 8,240원에서 월세 세액공제 285만 6,000원을 뺐습니다. 관리비·이사비·보증금 반환 위험은 넣지 않았습니다."
    },
  },
  {
    id: 'calc-buy_vs_rent',
    slug: 'buy_vs_rent',
    group: 'home',
    name: '매매 vs 전세 vs 월세',
    line: '취득세·보유세·중개보수까지 2년·5년 비교',
    desc: '매매·전세·월세 세 가지를 2년과 5년 총비용으로 비교합니다. 취득세·보유세·주담대 이자·중개보수와 집값 상승률 시나리오를 함께 넣습니다.',
    qa: [['집값이 연 몇 % 올라야 매매가 유리한가요?', '결과의 \'손익분기 상승률\'이 그 값입니다. 매매의 고정비용(취득세·중개보수·이자·보유세·기회비용에서 절세를 뺀 금액)에서 전세·월세 총비용을 뺀 금액을 매매가로 나눈 비율이라, 보유 기간 동안 집값이 그만큼 올라야 본전이 됩니다. 이보다 덜 오르면 전세나 월세가 유리합니다.'], ['중개보수는 왜 매매에만 두 번 들어가나요?', '매매는 살 때와 팔 때 각각 중개보수를 내기 때문입니다. 법정 상한요율(2억~9억원 0.4%, 9~12억원 0.5%, 12~15억원 0.6%, 15억원 이상 0.7%)을 한 번씩 두 번 적용했습니다. 전세·월세는 계약할 때 한 번만 넣었습니다.'], ['보유세는 어떻게 계산하나요?', '공시가격을 매매가의 70%로 가정하고, 1세대 1주택 공정시장가액비율(공시 3억원 이하 43%·6억원 이하 44%·초과 45%)과 특례세율(0.05~0.35%), 도시지역분 0.14%, 지방교육세 20%로 계산했습니다. 공시가격 9억원을 넘으면 표준세율(0.1~0.4%)을 씁니다. 실제 공시가격이 다르면 결과도 달라집니다.']],
    intro: "매매·전세·월세는 매달 나가는 돈만으로 우열을 가릴 수 없습니다. 이 계산기는 취득세·보유세·대출 이자·중개보수·세제혜택·기회비용과 집값 상승률 시나리오를 같은 기간에 놓고, 2년 또는 5년 뒤 어느 쪽에 가장 적게 나가는지와 매매가 유리해지는 손익분기 상승률을 계산합니다.",
    docGuide: "매매가·전세보증금·월세는 매매계약서와 임대차계약서, 보유 현금은 예적금·증권 계좌 잔액, 주담대·전세대출 금리는 은행 대출 약정서와 금리 안내, 전세 보증료율은 보증보험증권(HUG·HF·SGI)에서 봅니다. 취득세와 생애최초 감면 여부는 취득세 신고서·납부서와 지자체 안내, 보유세는 재산세 과세통지서, 총급여는 근로소득 원천징수영수증, 중개보수는 중개대상물 확인·설명서에서 확인합니다.",
    example: {
      title: "매매가 6억·전세 3억 6,000만·월세 90만원, 2년 비교",
      snippet: "매매 6억·전세 3.6억·월세 90만 → 월세 2년 2,038만 7,360원이 가장 유리",
      inputs: [
        ["매매가", "60,000만원(6억원)"],
        ["전세보증금", "36,000만원"],
        ["월세보증금", "3,000만원"],
        ["월세액", "90만원"],
        ["보유 현금(자기자본)", "20,000만원"],
        ["주담대 금리(연)", "4.3%"],
        ["전세대출 금리(연)", "4.6%"],
        ["예금금리(연)", "3.6%"],
        ["집값 연 상승률 가정", "2%"],
        ["전세 보증료율(연)", "0.13%"],
        ["총급여", "5,500만원"],
        ["비교 기간", "2년"],
        ["생애최초 취득세 감면", "받지 않음"],
        ["주담대 상환 방식", "원리금균등(30년)"],
        ["주담대 이자 소득공제 한도", "2,000만원"],
        ["중개보수 포함", "포함(법정 상한요율)"],
      ],
      results: [
        ["매매 2년 순비용", "2,867만 2,741원"],
        ["전세 2년 순비용", "2,742만 6,880원"],
        ["월세 2년 순비용", "2,038만 7,360원"],
        ["가장 유리한 쪽", "월세 (가장 비싼 쪽보다 828만 5,381원 적음)"],
        ["손익분기 상승률", "전세 대비 연 2.1%, 월세 대비 연 2.7%"],
        ["매매 취득세·지방교육세", "660만원"],
        ["매매 주담대 이자(원리금균등 30년)", "3,384만 5,391원"],
        ["매매 보유세", "97만 2,480원"],
        ["매매 주담대 이자 소득공제 절세", "558만 4,489원"],
        ["전세대출 이자", "1,472만원"],
        ["월세 세액공제", "340만원"],
      ],
      note: "매매는 취득세·지방교육세 660만원, 주담대 이자 3,384만 5,391원, 보유세 97만 2,480원, 기회비용 1,218만 2,400원, 중개보수 489만 6,960원을 더하고 이자 소득공제 절세 558만 4,489원과 집값 상승분 2,424만원을 뺐습니다. 전세는 대출 이자 1,472만원·보증료 41만 6,000원·기회비용, 월세는 24개월 월세 2,160만원에서 세액공제 340만원을 뺀 값입니다. 집값이 연 2% 오르면 월세가 가장 유리하고, 매매가 전세보다 유리해지려면 연 2.1%, 월세보다 유리해지려면 연 2.7% 이상 올라야 합니다."
    },
  },
  {
    id: 'calc-refinance',
    slug: 'refinance',
    group: 'home',
    name: '주담대 갈아타기',
    line: '중도상환수수료를 회수하는 손익분기 개월',
    desc: '주담대를 더 낮은 금리로 갈아탈 때 중도상환수수료와 부대비용을 회수하는 데 걸리는 개월을 계산합니다. 은행별 수수료율 프리셋과 3년 룰을 반영합니다.',
    qa: [['대환할 때 드는 부대비용은 얼마로 잡아야 하나요?', '인지세(1억원 초과~10억원 이하 15만원), 근저당권 설정 등록면허세(채권최고액의 0.2%), 기존 근저당 말소 15만~30만원, 감정평가 0~50만원을 합쳐 잡습니다. 은행이 대환 비용을 지원하는 상품이 많아 실제 부담은 0원에서 100만원 넘게 갈립니다.'], ['금리차가 0.2%포인트면 갈아타도 되나요?', '남은 기간과 비용으로 판단합니다. 잔액 3억원에서 0.2%포인트 차이는 월 5만원 절감이라, 수수료와 부대비용 190만원을 회수하는 데 38개월이 걸립니다. 남은 만기가 그보다 짧으면 손익분기를 넘기지 못하므로, 계산 결과의 개월 수와 남은 기간을 나란히 놓고 보세요.'], ['변동금리로 바꾸면 더 유리한가요?', '이 계산기는 두 금리가 만기까지 그대로라고 가정하므로 금리 상승 위험을 담지 않습니다. 변동금리로 갈아탄 뒤 금리가 오르면 절감액이 줄거나 손실이 됩니다. 급여이체·카드 실적 같은 우대금리 조건이 깨져 금리가 오르는 것도 따로 계산해야 합니다.']],
    intro: "주담대를 더 낮은 금리로 갈아탈 때는 중도상환수수료와 부대비용을 먼저 내고, 매달 아끼는 이자로 그 돈을 되찾는 기간이 생깁니다. 이 계산기는 잔액·두 금리·수수료율·남은 기간을 넣으면 손익분기 개월과 남은 기간 순이익, 금리차별 시나리오를 계산합니다.",
    docGuide: "대출 잔액·기존 금리·만기(남은 기간)·최초 대출일은 기존 대출 약정서나 금융사 앱의 대출 내역에서 보고, 중도상환수수료율은 약정서의 중도상환수수료 조항이나 금융사 안내(은행연합회 소비자포털 공시)에서 확인합니다. 갈아탈 금리는 새 은행의 금리 안내에서 우대조건까지 반영한 값을, 부대비용은 인지세·근저당 설정·말소 비용(법무사 견적)에서 봅니다.",
    example: {
      title: "잔액 3억원, 5.1% → 4.6%로 갈아탈 때",
      snippet: "잔액 3억원·5.1%→4.6% → 손익분기 15.2개월, 순이익 110만원",
      inputs: [
        ["대출 잔액", "30,000만원(3억원)"],
        ["기존 금리(연)", "5.1%"],
        ["갈아탈 금리(연)", "4.6%"],
        ["중도상환수수료율", "0.75%"],
        ["남은 기간", "24개월"],
        ["대출 받은 뒤 지난 기간", "12개월"],
        ["부대비용", "40만원"],
      ],
      results: [
        ["월 이자 절감액", "12만 5,000원"],
        ["중도상환수수료", "150만원"],
        ["부대비용", "40만원"],
        ["한 번에 내는 돈", "190만원"],
        ["손익분기", "15.2개월"],
        ["남은 기간 이자 절감 합계", "300만원"],
        ["남은 24개월 기준 순이익", "110만원"],
      ],
      note: "금리차 0.5%포인트면 3억원 기준 월 12만 5,000원을 아낍니다. 중도상환수수료는 3억원×0.75%×(남은 24개월÷36개월)=150만원이고 부대비용 40만원을 더한 190만원을 15.2개월에 회수합니다. 남은 24개월 동안 300만원을 아껴 110만원이 남지만, 금리차가 0.3%포인트면 24개월 안에 회수하지 못해 10만원 손해가 됩니다."
    },
  },
  {
    id: 'calc-jeonse_loan',
    slug: 'jeonse_loan',
    group: 'home',
    name: '버팀목 vs 시중은행',
    line: '자격 판정과 금리·한도, 이자 차이',
    desc: '버팀목(일반·청년·신혼) 전세대출과 시중은행 전세대출의 자격·금리·한도를 비교합니다. 같은 금액을 빌렸을 때 이자 차이를 계산합니다.',
    qa: [['자격이 되는데 한도가 계산액보다 적게 나오는 이유는?', '한도가 보증금의 70%(2자녀 이상·신혼 80%)와 호당 한도 중 작은 금액으로 정해지기 때문입니다. 일반형은 수도권 1억 2,000만원, 수도권 외 8,000만원이 상한이라 보증금이 2억원을 넘어도 대출은 그 금액까지만 나옵니다. 모자란 금액은 시중은행 전세대출로 채우는 혼합 방식이 일반적입니다.'], ['신혼인데 부부합산 소득이 7,500만원을 넘으면 신청할 수 없나요?', '2026년 10월 19일부터는 신청인 한 사람의 소득이 5,000만원 이하이면 신청할 수 있습니다. 대신 금리에 0.3%포인트가 붙고, 신청인이 매매·임대차계약서상 계약자여야 하며 DTI는 신청인 소득과 부채로만 심사합니다. 계산기에서 대상 유형을 신혼부부전용으로 고르고 신청인 본인 연소득을 넣으면 이 완화가 적용됩니다.'], ['시중은행 금리는 어떤 값을 넣어야 하나요?', '기본값 4.63%는 2026년 10월 예금은행 전세자금대출 신규 취급 평균입니다. 12월 5대 은행 창구 금리는 3.85~6.55%로 벌어져 있으니, 실제 상담받은 금리를 넣어야 비교가 맞습니다. 보증료는 이자와 별도로 나가며 보증기관 심사로 정해집니다.']],
    intro: "전세대출은 정책대출(버팀목)과 시중은행 상품의 자격·금리·한도가 서로 다릅니다. 이 계산기는 보증금과 소득·순자산으로 버팀목 자격을 먼저 판정하고, 같은 금액을 빌렸을 때 정책대출과 시중은행의 월 이자와 기간 이자 차이를 비교합니다.",
    docGuide: "임차보증금은 임대차계약서, 부부합산·본인 소득은 근로소득 원천징수영수증·소득금액증명원(사업소득자는 종합소득세 신고서), 순자산은 예적금·증권 평가액과 부동산 시세에서 대출 잔액을 뺀 값(주택도시기금은 자산·부채 확인서류로 심사)에서 봅니다. 혼인 여부·미성년 자녀 수는 가족관계증명서, 시중은행 전세대출 금리는 은행 금리 안내에서 확인합니다.",
    example: {
      title: "보증금 2억원·부부합산 소득 4,500만원, 일반 버팀목 vs 시중은행",
      snippet: "보증금 2억·소득 4,500만 → 버팀목 3.20%·2년 343만 2,000원 절감",
      inputs: [
        ["대상 유형", "일반 버팀목"],
        ["대상 주택 지역", "수도권"],
        ["임차보증금", "20,000만원(2억원)"],
        ["부부합산 연소득", "4,500만원"],
        ["신청인 본인 연소득", "4,500만원"],
        ["부부합산 순자산", "3억원"],
        ["미성년 자녀 수", "0명"],
        ["시중은행 전세대출 금리(연)", "4.63%"],
        ["대출 기간", "2년"],
      ],
      results: [
        ["버팀목 자격 판정", "신청 가능 (일반 버팀목)"],
        ["버팀목 적용 금리(연)", "3.20%"],
        ["버팀목 최대 한도", "1억 2,000만원"],
        ["월 이자 — 버팀목 / 시중은행", "32만원 / 46만 3,000원"],
        ["2년 총이자 — 버팀목 / 시중은행", "768만원 / 1,111만 2,000원"],
        ["2년 이자 차이", "버팀목이 343만 2,000원 적음"],
        ["보증료(연, 참고)", "18만원~26만 4,000원"],
      ],
      note: "소득 4,500만원·순자산 3억원·보증금 2억원이면 일반 버팀목 자격이 됩니다. 한도는 보증금의 70%(1억 4,000만원)와 호당 한도 1억 2,000만원 중 작은 1억 2,000만원이고, 적용 금리는 3.20%입니다. 같은 1억 2,000만원을 2년 만기일시상환으로 빌리면 시중은행 4.63%보다 343만 2,000원을 덜 냅니다. 보증료는 이자와 별도이고 실제 금리·한도는 공단 심사로 정해집니다."
    },
  },
  {
    id: 'calc-dsr_limit',
    slug: 'dsr_limit',
    group: 'home',
    name: '스트레스 DSR 한도',
    line: '연봉별 주담대 한도, DSR 40%·50%',
    desc: '스트레스 DSR 3단계가 적용된 주담대 최대 한도를 연봉별로 계산합니다. 수도권 3.0%·지방 0.75% 가산과 금리 유형별 반영 비율을 반영합니다.',
    docGuide: "연소득은 소득금액증명원이나 원천징수영수증(부부합산이면 두 사람 합계), 기존 대출의 잔액과 금리는 금융기관 대출 내역이나 신용정보원 '내 신용정보' 조회 결과에서 봅니다. 신규 주담대 금리·만기·상환 방식은 은행 금리 안내와 대출 상담 자료에서 확인합니다.",
    seoTitle: '스트레스 DSR 계산기 — 연봉별 주담대 한도 40%·50%',
    seoDesc: '연소득 5,000만원·금리 4.30%·30년이면 수도권 변동형 주담대 한도는 2억 4,310만원, 스트레스가 없으면 3억 3,678만원입니다. 지방 0.75%와 DSR 40%·50% 한도를 함께 비교하고, 기존 대출의 연 원리금까지 반영해 계산합니다.',
    qa: [['스트레스 금리는 실제로 내는 이자인가요?', '아닙니다. 한도를 계산할 때만 실제 금리에 더하는 값이고, 계약서에 적힌 금리대로 이자를 냅니다. 스트레스 DSR은 금리가 올랐을 때를 가정해 빌릴 수 있는 금액을 미리 줄이는 제도입니다.'], ['지방 주택은 왜 한도가 더 큰가요?', '지방 비규제 주담대는 3단계 적용이 유예되어 스트레스 금리 1.5%의 50%인 0.75%만 붙기 때문입니다. 유예는 2026년 12월 10일 금융위원회 결정으로 2027년 6월 30일까지 연장됐습니다. 유예가 끝나면 같은 소득과 금리에서도 한도가 줄어듭니다.'], ['5년 혼합형이면 가산이 왜 줄어드나요?', '금리 유형별 반영 비율이 달라서입니다. 30년 만기 기준 변동형 100%, 5년 혼합형 80%, 5년 주기형 40%를 곱하므로 수도권 5년 혼합형은 3.0%의 80%인 2.40%포인트, 5년 주기형은 1.20%포인트가 붙습니다. 만기의 70% 이상을 고정하면 가산이 0이 됩니다.']],
    intro: "스트레스 DSR은 실제로 내는 이자가 아니라 한도를 계산할 때만 더하는 가산금리입니다. 이 계산기는 연소득과 기존 대출을 넣으면 수도권·지방, 금리 유형(변동·5년 혼합·5년 주기·고정)별 심사금리와 DSR 40%·50% 최대 한도를 함께 보여 줍니다.",
    example: {
      title: "연소득 5,000만원·기존 대출 600만원, 수도권 변동형 한도",
      snippet: "연소득 5,000만원·변동형 → 한도 1억 7,017만 4,466원",
      inputs: [
        ["세전 연소득(부부합산)", "5,000만원"],
        ["기존 대출 연간 원리금 상환액", "600만원"],
        ["신규 주담대 기본 금리(연)", "4.30%"],
        ["상환 기간", "30년"],
        ["금리 유형", "변동형(주기 5년 미만)"],
        ["주택 소재지", "수도권·규제지역"],
        ["상환 방식", "원리금균등"],
      ],
      results: [
        ["심사 적용 금리(연)", "7.30% (기본 4.30% + 스트레스 3.00%p)"],
        ["월 상환 여력", "116만 6,667원"],
        ["1금융권(DSR 40%) 최대 한도", "1억 7,017만 4,466원"],
        ["2금융권(DSR 50%) 최대 한도", "2억 3,095만 1,061원"],
        ["기존 대출이 없을 때 한도", "2억 4,310만 6,380원"],
        ["한도만큼 빌렸을 때 월 상환액(기본금리)", "84만 2,145원"],
      ],
      note: "스트레스 금리는 한도 계산에만 쓰고 실제로 내는 이자는 기본금리 4.30% 그대로입니다. 같은 조건에서 금리 유형을 5년 혼합형으로 바꾸면 가산은 2.40%p, 5년 주기형은 1.20%p, 순수 고정형은 0%p가 됩니다. LTV·신용대출 가산과 정책대출은 이 계산에 넣지 않았습니다."
    },
  },
  {
    id: 'calc-take_home',
    slug: 'take_home',
    group: 'work',
    name: '연봉 실수령액',
    line: '4대보험·소득세를 뺀 월 실수령, 2026 vs 2027',
    desc: '연봉에서 4대보험료와 소득세·지방소득세를 뺀 월 실수령액을 계산합니다. 2027년 국민연금 10%·장기요양 0.9994%·고용보험 2.0% 인상 전후를 나란히 비교합니다.',
    seoTitle: '2027 연봉 실수령액 계산기 — 5,000만원은 월 346만 9,908원',
    seoDesc: '2027년 총급여 5,000만원의 월 실수령액은 346만 9,908원으로 2026년 348만 3,911원보다 1만 4,003원 적습니다. 국민연금 10%·장기요양 0.9994%·고용보험 2.0% 인상 전후를 같은 조건으로 비교하고, 식대·부양가족·연금계좌 납입까지 계산합니다.',
    qa: [['총급여 7,000만원을 넘으면 실수령이 갑자기 줄어드나요?', '아닙니다. 근로소득세액공제 한도가 총급여 7,000만원 초과분에 대해 1원당 0.5원씩 줄어드는 구조라(소득세법 제59조 제2항 제3호), 1원 차이로 17만 6,000원이 사라지지 않습니다. 7,000만~7,032만원 32만원 구간에 걸쳐 한도가 66만원에서 50만원까지 16만원(지방소득세 포함 17만 6,000원) 줄어들고, 이 구간에서는 연봉이 올라도 실수령이 거의 늘지 않습니다. 1억 2,000만~1억 2,060만원 60만원 구간에서도 한도가 50만원에서 20만원까지 30만원(지방소득세 포함 33만원) 줄어듭니다.'], ['식대 20만원은 아무 회사나 비과세인가요?', '소득세법 제12조 제3호 러목은 사내급식 등으로 식사를 제공받지 않는 근로자가 받는 월 20만원 이하의 식사대를 비과세로 정하고 있습니다. 4대보험료와 과세소득에서 함께 빠지므로, 같은 금액을 연봉으로 올리는 것보다 실수령이 조금 더 늘어납니다.'], ['연금계좌에 넣으면 이번 달 월급이 줄어드는 것 아닌가요?', '통장에 찍히는 금액은 납입액만큼 줄어드는 것이 맞습니다. 그래서 계산기는 세액공제 환급액을 더한 \'연간 실질 가처분소득\'을 따로 보여 줍니다. 총급여 5,500만원 이하에서 900만원을 넣으면 148만 5,000원을 돌려받아 실제 부담이 그만큼 줄어듭니다.']],
    intro: "연봉 계약서의 숫자와 통장에 들어오는 월급은 다릅니다. 이 계산기는 총급여에서 4대보험료(근로자 부담)와 근로소득세·지방소득세를 차례로 빼고, 2026년과 2027년 제도를 같은 조건에 나란히 적용해 봅니다. 비과세 식대·부양가족·연금계좌 납입을 넣으면 달라지는 금액도 바로 비교할 수 있습니다.",
    docGuide: "세전 연봉은 근로계약서·연봉통지서, 월 비과세 식대는 급여명세서의 식대(비과세) 항목, 부양가족·20세 이하 자녀 수는 전년도 연말정산 공제신고서나 가족관계증명서, 연금저축·IRP 납입액은 금융사 연간 납입 증명이나 홈택스 연말정산 간소화의 연금저축 자료에서 확인합니다.",
    example: {
      title: "총급여 5,000만원, 2026년과 2027년 월 실수령액",
      snippet: "총급여 5,000만원 → 2026년 월 348만 3,911원, 2027년 346만 9,908원",
      inputs: [
        ["세전 연봉(총급여)", "5,000만원"],
        ["월 비과세 식대", "0만원"],
        ["연금저축·IRP 추가 납입", "0만원"],
        ["부양가족 수(본인 포함)", "1명(본인만)"],
        ["20세 이하 자녀 수", "0명"],
        ["적용 연도", "2026년"],
      ],
      results: [
        ["2026년 월 실수령액", "348만 3,911원"],
        ["2027년 같은 조건 월 실수령액", "346만 9,908원"],
        ["2027년에 줄어드는 금액", "월 1만 4,003원"],
        ["과세표준", "3,387만 5,000원"],
        ["결정세액", "303만 1,250원"],
        ["연간 소득세·지방소득세", "333만 4,375원"],
        ["연간 4대보험료(근로자 부담)", "485만 8,692원"],
        ["실수령률(2026년)", "83.6%"],
      ],
      note: "본인 기본공제와 표준세액공제만 반영한 추정치입니다. 2026년 월 급여 416만 6,667원에서 4대보험 40만 4,891원, 소득세 25만 2,604원, 지방소득세 2만 5,260원을 뺀 금액입니다. 카드·의료비·월세·보장성 보험료 공제와 회사의 원천징수 방식에 따라 실제 급여명세서와는 달라집니다."
    },
  },
  {
    id: 'calc-unemployment',
    slug: 'unemployment',
    group: 'work',
    name: '실업급여 예상액',
    line: '2027년 하한·상한과 소정급여일수 120~270일',
    desc: '2027년 이직 기준 실업급여(구직급여) 예상 수급액을 계산합니다. 하루 하한 68,480원과 상한 70,568원, 나이·가입기간별 소정급여일수를 반영합니다.',
    docGuide: "이직 전 3개월 월평균 임금은 급여명세서 3개월분이나 고용센터에 낸 이직확인서, 1일 소정근로시간은 근로계약서, 나이는 주민등록상 이직일 현재 만 나이, 피보험기간은 고용·산재보험 토탈서비스의 피보험자격 이력 내역서에서 봅니다. 이직확인서 발급 여부는 고용24에서 확인합니다.",
    qa: [['임금이 높으면 실업급여도 더 받나요?', '네, 상한 70,568원까지 받습니다. 2027년 1월 1일 이후 이직분은 하한 68,480원, 상한 70,568원(최저임금 10,700원×8시간×1.374배의 60%, 고용보험법 시행령 제68조, 2026. 12. 31. 대통령령 제37052호로 공포)이라 임금이 높을수록 하한에서 상한 사이에서 올라갑니다. 2026년 12월 31일 이전 이직은 종전 상한 68,100원입니다.'], ['소정급여일수는 어떻게 정해지나요?', '이직일 현재 나이와 고용보험 피보험기간으로 정해집니다. 50세 미만은 120·150·180·210·240일, 50세 이상과 장애인은 120·180·210·240·270일입니다. 예상 총액은 하루 지급액에 이 일수를 곱한 값이고, 실제 수급은 7일 대기와 실업인정일 수만큼 줄어듭니다.'], ['언제까지 신청해야 받을 수 있나요?', '이직일 다음 날부터 12개월 안에 받아야 하므로 그 안에 실업인정을 모두 마쳐야 합니다. 퇴사하면 바로 워크넷 구직 등록과 수급자격 신청을 하고, 회사가 내는 이직확인서가 접수되어야 심사가 진행됩니다.']],
    intro: "2027년 1월 1일 이후 이직분은 실업급여 하한 68,480원, 상한 70,568원입니다. 상한은 고용보험법 시행령 제68조(대통령령 제37052호, 2026. 12. 31. 공포)가 최저임금×8시간×1.374배(117,614원)의 60%로 정했습니다. 이 계산기는 월 임금과 나이·고용보험 가입기간을 넣어 1일 구직급여일액과 소정급여일수(120~270일), 예상 총액을 계산합니다.",
    example: {
      title: "월 임금 300만원·5~10년 가입, 2027년 이직",
      snippet: "월 임금 300만원·5~10년 → 210일·1,438만 800원",
      inputs: [
        ["이직 전 3개월 월평균 임금", "300만원"],
        ["1일 소정근로시간", "8시간"],
        ["이직일 현재 나이", "50세 미만"],
        ["고용보험 피보험기간", "5~10년"],
        ["이직 시기", "2027년 1월 1일 이후"],
      ],
      results: [
        ["1일 평균임금(월 임금 ÷ 30)", "100,000원"],
        ["60% 금액", "60,000원"],
        ["2027년 하한·상한", "68,480원 / 70,568원"],
        ["1일 구직급여일액", "68,480원 (하한 적용)"],
        ["소정급여일수", "210일"],
        ["예상 구직급여 총액", "1,438만 800원"],
      ],
      note: "월 임금 300만원이면 1일 평균임금 100,000원의 60%가 60,000원이라 하한 68,480원을 받습니다. 상한은 70,568원(최저임금 10,700원×8시간×1.374배의 60%, 대통령령 제37052호)이라 월 450만원이면 하루 70,568원입니다. 실제 수급은 7일 대기와 실업인정일 수만큼 줄어들고, 이직일 다음 날부터 12개월 안에 받아야 합니다."
    },
  },
  {
    id: 'calc-health_insurance',
    slug: 'health_insurance',
    group: 'work',
    name: '건강보험 피부양자',
    line: '탈락 판정과 지역가입자 vs 임의계속가입',
    desc: '건강보험 피부양자 탈락 여부를 소득·재산 기준으로 판정하고, 지역가입자와 임의계속가입의 월 보험료를 36개월까지 비교합니다.',
    qa: [['부부가 둘 다 소득이 있으면 피부양자가 될 수 없나요?', '각자 소득요건(연 2,000만원 이하)을 따로 채워야 합니다. 배우자 소득이 2,000만원을 넘으면 신청자만 피부양자로 남는 경우가 있고, 둘 다 넘으면 두 사람 모두 지역가입자가 됩니다. 재산도 같은 세대의 것이 합산됩니다.'], ['임의계속가입이 항상 유리한가요?', '퇴직 전 보수월액이 높았다면 대체로 유리합니다. 보험료가 최근 12개월 보수월액 평균의 3.595%(7.19%의 50% 경감)이고, 최대 36개월까지만 유지되기 때문입니다. 최초 지역보험료 고지의 납부기한에서 2개월이 지나면 신청할 수 없으니 고지서를 받으면 바로 확인하세요.'], ['주택금융부채 공제는 자동으로 되나요?', '자동으로 반영되지 않습니다. 공단에 따로 신청해야 하고, 신청한 다음 달 보험료부터 빠집니다. 1세대 1주택(공시가격 6억원 이하)은 대출 잔액에 공정시장가액비율(43~45%)을 곱해 최대 5,000만원, 1세대 무주택은 전·월세 대출 잔액의 30%를 재산 과표에서 빼 줍니다.']],
    intro: "퇴직하거나 소득이 생기면 건강보험 피부양자 자격이 유지되는지부터 판정해야 합니다. 이 계산기는 소득·재산 요건을 대조해 탈락 여부를 가르고, 지역가입자와 임의계속가입(최대 36개월)의 월 보험료를 같은 조건에서 비교합니다.",
    docGuide: "퇴직 전 보수월액은 직장에서 받은 원천징수영수증·급여명세서의 보수월액, 연간 합산소득은 소득금액증명원(국세청 홈택스)과 연금소득 원천징수영수증·사업소득 종합소득세 신고서·주택임대소득 신고서에서 봅니다. 재산세 과세표준은 재산세 과세통지서(세대 합계), 주택금융부채는 국민건강보험공단에 제출한 대출 잔액 확인서, 가족 중 직장가입자 여부는 건강보험 자격득실확인서에서 확인합니다.",
    example: {
      title: "소득 2,400만원·재산 과표 3억원, 피부양자 탈락 여부",
      snippet: "소득 2,400만원·재산 3억원 → 지역 26만 2,230원 vs 임의계속 18만 3,020원",
      inputs: [
        ["퇴직 전 보수월액", "400만원"],
        ["퇴직 후 연간 합산소득(세대)", "2,400만원"],
        ["그중 연금·근로소득", "1,200만원"],
        ["사업자등록", "없음"],
        ["사업소득(연)", "0만원"],
        ["주택임대소득", "없음"],
        ["재산세 과세표준 합계(세대)", "30,000만원(3억원)"],
        ["주택금융부채", "0만원"],
        ["주택금융부채 공제 대상", "해당 없음"],
        ["가족 중 직장가입자", "있음(피부양자 등재 가능)"],
        ["비교 기간", "36개월(임의계속가입 최대)"],
        ["적용 연도", "2026년"],
      ],
      results: [
        ["피부양자 판정", "탈락 — 지역가입자로 전환 (소득 2,400만원, 기준 2,000만원 초과)"],
        ["지역가입자 월 합계(건강보험+장기요양)", "26만 2,230원"],
        ["임의계속가입 월 합계", "18만 3,020원"],
        ["36개월 누적 — 지역가입자", "944만 280원"],
        ["36개월 누적 — 임의계속가입", "658만 8,720원"],
        ["36개월 차이", "임의계속가입이 285만 1,560원 적음"],
      ],
      note: "지역가입자는 소득분 10만 7,850원과 재산분 586점×211.5원=12만 3,939원을 합친 23만 1,780원에 장기요양보험료 3만 450원을 더합니다. 임의계속가입은 퇴직 전 보수월액 400만원의 3.595%(50% 경감)로 16만 1,770원에 장기요양 2만 1,250원이 붙습니다. 재산·소득은 세대 합산 금액이며 실제 고지서와 다를 수 있습니다."
    },
  },
  {
    id: 'calc-severance_tax',
    slug: 'severance_tax',
    group: 'work',
    name: '퇴직금·퇴직소득세',
    line: '일시금과 IRP 연금 30·40·50% 감면',
    desc: '퇴직금을 일시금으로 받을 때와 IRP에서 연금으로 받을 때의 세후 실수령액을 비교합니다. 근속연수공제·환산급여공제와 감면율을 반영합니다.',
    docGuide: "세전 퇴직금은 퇴직금 계산서·명세서, 근속연수는 입사일과 퇴사일(근로계약서·경력증명서), IRP 계좌 평가액과 연금수령연차는 금융사 앱·연금계좌 명세서, 퇴직소득세는 퇴직금 원천징수영수증의 퇴직소득세와 지방소득세를 합쳐 넣습니다.",
    seoTitle: '퇴직소득세 계산기 — 퇴직금 1억·근속 20년이면 123만 2,000원',
    seoDesc: '근속 20년·퇴직금 1억원이면 퇴직소득세는 123만 2,000원, 세후 9,876만 8,000원입니다. IRP에서 10년 연금으로 받으면 세금이 86만 2,400원으로 줄어 36만 9,600원이 남습니다. 근속연수·환산급여 공제로 바로 계산해 보세요.',
    qa: [['퇴직금을 5년에 나눠 받으면 감면이 왜 회수되나요?', '연금수령한도(평가액÷(11−연금수령연차)×120%)를 넘겨 인출하면 초과분이 연금외수령이 되어 30·40·50% 감면이 사라지기 때문입니다. 1년차 한도는 평가액의 12%라, 퇴직금 1억원을 5년으로 나누면 첫해 2,000만원이 한도 1,200만원을 넘습니다. 계산기는 초과하는 연도와 회수되는 감면액을 경고로 보여 줍니다.'], ['IRP로 옮기기만 하면 세금이 없나요?', '옮길 때는 퇴직소득세를 내지 않지만(과세 이연), 연금으로 받을 때 수령연차에 따라 30·40·50%를 덜 낸 세금을 냅니다. 55세 이전에 해지하거나 한도를 넘겨 인출하면 감면 없이 퇴직소득세 100%가 붙습니다.'], ['근속연수공제는 어떻게 계산하나요?', '2023년 1월 1일 이후 퇴직분 기준으로 5년 이하는 근속연수×100만원, 6~10년은 500만원+200만원×(근속−5), 11~20년은 1,500만원+250만원×(근속−10), 20년 초과는 4,000만원+300만원×(근속−20)입니다. 20년 근속이면 4,000만원이 공제됩니다.']],
    intro: "퇴직금을 한 번에 받을지, IRP로 옮겨 연금으로 나눠 받을지에 따라 세금이 크게 달라집니다. 이 계산기는 근속연수공제·환산급여공제 5단계로 일시금 퇴직소득세를 먼저 구하고, 같은 퇴직금을 5·10·15·21년 연금으로 받을 때의 30·40·50% 감면과 연금수령한도 초과 여부까지 함께 보여 줍니다.",
    example: {
      title: "퇴직금 1억원·근속 20년, 일시금과 IRP 연금 10년",
      snippet: "퇴직금 1억·근속 20년 → 일시금 123만 2,000원, 연금 10년 86만 2,400원",
      inputs: [
        ["세전 퇴직금", "10,000만원(1억원)"],
        ["근속연수", "20년"],
        ["IRP 연금 수령 기간", "10년(1~10년차 30% 감면)"],
        ["예상 운용수익률(연)", "0%"],
      ],
      results: [
        ["근속연수공제", "4,000만원"],
        ["환산급여", "3,600만원"],
        ["환산급여공제", "2,480만원"],
        ["과세표준", "1,120만원"],
        ["일시금 퇴직소득세(지방소득세 포함)", "123만 2,000원"],
        ["일시금 세후 실수령액", "9,876만 8,000원"],
        ["IRP 연금 10년 수령 시 세금", "86만 2,400원"],
        ["IRP 연금 10년 절세액", "36만 9,600원"],
        ["IRP 연금 10년 세후 총 수령액", "9,913만 7,600원"],
        ["1년차 연금수령한도(평가액의 12%)", "1,200만원"],
      ],
      note: "10년 연금은 매년 세전 1,000만원씩 나눠 받는 계획이며 평균 감면율 30.0%가 적용됩니다. 1년차 인출액 1,000만원은 한도 1,200만원 안이지만, 5년에 나눠 받으면 1년차 인출액 2,000만원이 한도를 넘어 초과분의 감면이 회수됩니다. 운용수익률 0% 기준 세금만 비교한 값입니다."
    },
  },
  {
    id: 'calc-irp',
    slug: 'irp',
    group: 'work',
    name: 'IRP 연금수령한도',
    line: '연차별 한도와 초과 인출 경고',
    desc: 'IRP 연금수령한도를 연차별로 계산합니다. 한도를 넘겨 인출하면 30·40·50% 감면이 사라지므로, 받을 수 있는 금액을 먼저 확인하게 합니다.',
    docGuide: "IRP 계좌 평가액은 그해 1월 1일(개시 신청한 해에는 신청일) 기준 계좌 평가액을 금융사 앱의 잔액이나 연금계좌 명세서에서 보고, 연금수령연차는 최초로 연금을 받을 수 있는 날이 속한 해를 1년차로 세어 셉니다. 퇴직소득세는 퇴직금 원천징수영수증의 퇴직소득세와 지방소득세를 합쳐 넣습니다.",
    qa: [["IRP 연금수령한도를 넘겨 받으면 세금이 어떻게 되나요?", "한도를 넘긴 금액은 연금외수령으로 보아 30·40·50% 감면이 적용되지 않고 퇴직소득세 100%가 원천징수됩니다. 퇴직금 1억원을 5년에 나눠 받으면 1년차 인출액 2,000만원이 한도 1,200만원을 넘어 초과분의 감면이 회수됩니다."], ["IRP에 개인 돈을 더 넣어도 되나요?", "됩니다. 세액공제 한도(연금저축과 합쳐 900만원)와 별도로 연 1,800만원까지 납입할 수 있습니다. 다만 개인 납입분을 나중에 꺼내면 퇴직소득세가 아니라 연금소득세(3.3~5.5%, 지방소득세 포함)가 붙고, 55세 이전에 깨면 16.5%로 올라갑니다."]],
    intro: "IRP에서 연금을 받는 해에는 평가액과 연금수령연차로 정해지는 연금수령한도가 있습니다. 이 계산기는 올해 받아도 감면이 유지되는 금액(한도)과 한도를 넘겼을 때 되돌려지는 감면액을 계산합니다. 퇴직금과 퇴직소득세를 넣으면 감면 후 세금이 얼마인지 바로 나옵니다.",
    example: {
      title: "평가액 12,000만원, 1년차 연금수령한도",
      snippet: "평가액 12,000만원 1년차 → 연금수령한도 1,440만원",
      inputs: [
        ["IRP 계좌 평가액", "12,000만원"],
        ["연금수령연차", "1년차"],
        ["퇴직소득세(지방소득세 포함)", "123.2만원"],
      ],
      results: [
        ["1년차 연금수령한도", "1,440만원"],
        ["한도 비율", "12% (÷ 10 × 120%)"],
        ["퇴직소득세 감면율", "30% (10년 이하)"],
        ["감면액", "36만 9,600원"],
        ["감면 후 퇴직소득세", "86만 2,400원"],
      ],
      note: "연금수령한도는 그해 1월 1일 평가액 ÷ (11 − 연금수령연차) × 120%이고, 11년차부터는 계산식을 적용하지 않습니다. 한도를 넘겨 인출한 금액은 연금외수령으로 보아 감면 없이 퇴직소득세 100%가 부과됩니다. 이 계산은 퇴직소득세 전액을 연금으로 받는다고 가정한 값입니다."
    },
  },
  {
    id: 'calc-parental_leave',
    slug: 'parental_leave',
    group: 'work',
    name: '육아휴직 급여·6+6',
    line: '부부 합산 수령액과 월별 급여',
    desc: '육아휴직 급여와 6+6 부모육아휴직제 수령액을 계산합니다. 1~3개월 250만·4~6개월 200만·7개월부터 160만원 상한과 부부 합산액을 보여 줍니다.',
    docGuide: "월 통상임금은 급여명세서의 기본급과 매월 나오는 수당, 휴직 개월 수는 회사 인사팀에 확인한 휴직 기간에서 봅니다. 6+6 부모육아휴직제는 부부가 함께 쓴 기간을 각각 넣습니다.",
    qa: [["육아휴직 급여에 사후지급금이 남아 있나요?", "2025년 1월 1일 이후 휴직분부터 사후지급금이 폐지되어 매달 전액이 지급됩니다. 2025년 이전에 시작한 휴직은 종전 규정이 적용될 수 있으므로 고용센터에서 확인하세요."], ["6+6 부모육아휴직제는 부부가 동시에 쉬어야 하나요?", "아닙니다. 부모의 육아휴직기간이 일부만 겹쳐도 되고, 엄마가 먼저 6개월을 쓰고 아빠가 나중에 써도 됩니다. 다만 상한이 오르는 기간은 두 사람이 공통으로 쓴 기간만큼입니다."]],
    intro: "육아휴직 급여는 휴직 개월 수에 따라 상한이 250만·200만·160만원으로 내려갑니다. 이 계산기는 본인과 배우자의 월 통상임금·휴직 개월 수를 넣어 월별 수령액과 부부 합산액을 계산하고, 6+6 부모육아휴직제와 한부모 특례도 함께 반영합니다.",
    example: {
      title: "부부 통상임금 400만원, 본인 12개월·배우자 6개월",
      snippet: "부부 통상임금 400만원 → 합산 3,660만원",
      inputs: [
        ["본인 월 통상임금", "400만원"],
        ["배우자 월 통상임금", "400만원"],
        ["본인 휴직 개월 수", "12개월"],
        ["배우자 휴직 개월 수", "6개월"],
        ["적용 유형", "일반 (250·200·160만원)"],
      ],
      results: [
        ["본인 12개월 수령액", "2,310만원 (월평균 192만 5,000원)"],
        ["배우자 6개월 수령액", "1,350만원 (월평균 225만원)"],
        ["부부 합산 육아휴직 급여", "3,660만원"],
        ["1개월차 수령액(본인+배우자)", "500만원 (250만원 + 250만원)"],
        ["7개월차 이후 본인 월 수령액", "160만원"],
      ],
      note: "1~3개월은 통상임금 100%·상한 250만원, 4~6개월은 100%·상한 200만원, 7개월부터는 통상임금 80%·상한 160만원이고 월 70만원 아래로는 내려가지 않습니다. 2025년 1월 1일 이후 육아휴직분부터 사후지급금이 폐지되어 매달 전액이 지급되며, 이 급여는 소득세법상 비과세 소득입니다."
    }
  }
];

const FAQ = [
  {
    q: '계산 결과가 실제 신고·납부 금액과 같나요?',
    a: '같지 않을 수 있습니다. 계산기는 사이트 글이 확인한 공식 산식에 입력값을 넣은 추정치입니다. 실제 금액은 부양가족 수, 다른 공제·감면, 결정세액, 지자체 조례에 따라 달라지므로 신고 전에 홈택스 모의계산이나 국세청(126)에서 한 번 더 확인하세요.',
  },
  {
    q: '입력한 금액이 서버로 전송되거나 저장되나요?',
    a: '아니요. 계산은 브라우저 안에서만 이뤄지고 입력값을 서버로 보내거나 저장하지 않습니다. 다만 계산 결과 링크 복사를 누르면 입력값이 주소(?calc=)에 담기므로, 그 주소를 보낼 때는 값이 보일 수 있음을 감안하세요.'
  },
  {
    q: '계산 근거는 어디서 확인하나요?',
    a: '계산기마다 아래 계산 방법과 근거를 펼치면 조문·고시와 계산식을 확인할 수 있고, 같은 숫자를 표와 계산 예시로 풀어 쓴 글도 함께 연결해 두었습니다. 확인일은 2026년 12월 14일입니다.'
  },
  {
    q: '결과를 저장하거나 나중에 다시 볼 수 있나요?',
    a: '핵심만 짧게 복사를 누르면 제목과 핵심 숫자, 주소 3줄만 복사되어 카톡에 바로 붙일 수 있고, 결과 요약 복사는 표까지 전부 담습니다. 계산 결과 링크 복사로 같은 입력값의 화면 주소를 남길 수도 있습니다. 서버나 계정에 저장하지는 않습니다.'
  }
];

function ensureSections() {
  if (!SECTIONS.length) toolsBody();
  return SECTIONS;
}

function indexBody() {
  ensureSections();
  const groupBlock = (g) => {
    const items = CALCS.filter((c) => c.group === g.key);
    return `<section class="calc-hub-group" data-group="${g.key}" aria-labelledby="grp-${g.key}">
    <h2 id="grp-${g.key}">${g.label} <small>${items.length}종</small></h2>
    <p>${g.desc}</p>
    <div class="calc-hub-grid">
      ${items
        .map(
          (c) => `<a class="calc-hub-card" id="${c.id}" href="/tools/${c.slug}/">
        <strong>${c.name}</strong>
        <span>${c.line}</span>
        <em>계산기 열기 →</em>
      </a>`
        )
        .join('\n      ')}
    </div>
  </section>`;
  };
  return `<div class="wrap page tools-page">
  <nav class="crumbs" aria-label="위치"><a href="/">홈</a><span class="sep" aria-hidden="true">/</span><span>계산기</span></nav>
  <header class="page-head">
    <p class="kicker">계산기</p>
    <h1>숫자만 넣으면 바로 — 생활경제 계산기 17종</h1>
    <p class="lead">세금·집·일, 세 묶음으로 나눴습니다. 필요한 계산기 하나만 골라 들어가면 숫자 몇 개로 끝납니다. 계산은 브라우저 안에서만 하고 입력값은 서버로 보내지 않습니다.</p>
  </header>

  <div class="calc-tabs" role="group" aria-label="계산기 묶음 고르기">
    <button type="button" class="calc-tab" data-calc-filter="all" aria-pressed="true">전체 <strong>17</strong></button>
    ${GROUPS.map(
      (g) =>
        `<button type="button" class="calc-tab" data-calc-filter="${g.key}" aria-pressed="false">${g.label} <strong>${CALCS.filter((c) => c.group === g.key).length}</strong></button>`
    ).join('\n    ')}
  </div>
  <p class="calc-hub-lead">묶음을 고르면 그 계산기만 남습니다. 주소 끝에 #calc-이름을 붙이면 그 계산기로 바로 갈 수 있습니다.</p>

  ${GROUPS.map(groupBlock).join('\n\n  ')}

  ${compareHubSection({
    id: 'tools-compare-title',
    note: '계산기로 내 경우를 확인하기 전에, 이름이 비슷해 헷갈리는 제도를 같은 조건에서 비교한 표 8종입니다. 표를 본 뒤 각 글의 숫자를 계산기로 옮겨 확인합니다.',
    className: 'hub-compare compare-hub'
  })}

  ${examplesHub()}

  <section class="tools-note tools-doc-guide" aria-labelledby="tools-doc-guide-title">
    <h2 id="tools-doc-guide-title">어느 서류에서 어떤 숫자를 보고 넣나</h2>
    <p>계산기마다 필요한 숫자는 공식 자료에 적혀 있습니다. 계산기를 열기 전에 아래 서류에서 숫자를 먼저 찾아 두면 헤매지 않습니다.</p>
    <ul>
      <li><a href="/tools/card/">카드 소득공제</a> — 총급여는 근로소득 원천징수영수증(또는 홈택스 지급명세서)의 급여, 결제 수단별 사용액은 홈택스 연말정산 간소화 서비스의 신용카드 소득공제 자료(신용카드·체크카드·현금영수증·전통시장·대중교통·문화체육)에서 봅니다.</li>
      <li><a href="/tools/take_home/">연봉 실수령액</a> — 세전 연봉은 근로계약서·연봉통지서, 비과세 식대는 급여명세서의 식대(비과세) 항목, 부양가족·자녀 수는 전년도 연말정산 공제신고서나 가족관계증명서, 연금계좌 납입액은 금융사 연간 납입 증명이나 홈택스 연말정산 간소화의 연금저축 자료에서 봅니다.</li>
      <li><a href="/tools/pension/">연금저축·IRP 세액공제</a> — 납입액은 연금저축·IRP 운용사 앱의 개인부담금(연간 납입액)과 홈택스 연말정산 간소화의 연금저축 자료, 총급여는 원천징수영수증의 급여에서 확인합니다.</li>
      <li><a href="/tools/hometown/">고향사랑기부 공제</a> — 기부액은 고향사랑e음 마이페이지의 기부 내역·기부금 영수증(또는 지자체 영수증)에서 연간 합계를, 기부 지역은 기부할 때 고른 지자체(일반·특별재난지역·2027년 우대지역)에서 확인합니다.</li>
      <li><a href="/tools/gift_tax/">증여세·차용증</a> — 이체 금액은 통장 거래내역·송금 확인증, 10년 내 기증여 합산액은 홈택스 증여세 신고 내역이나 증여세 과세표준 신고서(증여재산공제 사용 내역), 관계는 가족관계증명서, 차용증 약정이자율은 차용증에서 확인합니다.</li>
      <li><a href="/tools/irp/">IRP 연금수령한도</a> — 계좌 평가액은 그해 1월 1일(개시 신청한 해에는 신청일) 기준 잔액을 금융사 앱·연금계좌 명세서에서, 연금수령연차는 최초로 연금을 받을 수 있는 날이 속한 해를 1년차로 세어 확인하고, 퇴직소득세는 퇴직금 원천징수영수증의 퇴직소득세·지방소득세를 합쳐 봅니다.</li>
      <li><a href="/tools/capital_gains/">양도소득세·장특공</a> — 양도가액·취득가액은 매매계약서(양도계약서·취득계약서), 필요경비는 중개보수·자본적지출 영수증, 보유·거주기간은 등기부등본과 주민등록초본에서 봅니다.</li>
      <li><a href="/tools/dsr_limit/">스트레스 DSR</a> — 연소득은 소득금액증명원이나 원천징수영수증, 기존 대출 잔액과 금리는 금융기관 대출 내역이나 신용정보원 '내 신용정보' 조회 결과에서 봅니다.</li>
      <li><a href="/tools/parental_leave/">육아휴직 급여</a> — 월 통상임금은 급여명세서의 기본급과 매월 나오는 수당, 휴직 개월 수는 회사 인사팀에 확인한 휴직 기간에서 봅니다.</li>
      <li><a href="/tools/unemployment/">실업급여 예상액</a> — 이직 전 3개월 월평균 임금은 급여명세서 3개월분이나 고용센터에 낸 이직확인서, 1일 소정근로시간은 근로계약서, 나이는 주민등록상 이직일 현재 만 나이, 피보험기간은 고용·산재보험 토탈서비스의 피보험자격 이력 내역서에서 확인합니다.</li>
      <li><a href="/tools/severance_tax/">퇴직금·퇴직소득세</a> — 세전 퇴직금은 퇴직금 계산서·명세서, 근속연수는 입사일과 퇴사일(근로계약서·경력증명서), IRP 계좌 평가액과 연금수령연차는 금융사 앱·연금계좌 명세서, 퇴직소득세는 퇴직금 원천징수영수증에서 확인합니다.</li>
      <li><a href="/tools/cartax/">자동차세 연납</a> — 연세액은 자동차세 납세고지서의 1년치 합계나 위택스·이택스의 연세액납부 신청 화면, 전년도 연납자는 1월 중 오는 연세액 납부서에서 보고, 배기량·최초등록일은 자동차등록증에서 확인합니다.</li>
      <li><a href="/tools/jeonse_vs_rent/">전세 vs 월세</a> — 보증금·월세는 임대차계약서, 전세대출 금리·비중은 은행 약정서와 실행 내역, 보증료율은 보증보험증권, 예금금리는 은행 금리 안내, 총급여는 원천징수영수증, 무주택 여부는 등기사항전부증명서·가족관계증명서에서 확인합니다.</li>
      <li><a href="/tools/buy_vs_rent/">매매 vs 전세 vs 월세</a> — 매매가·보증금·월세는 매매계약서·임대차계약서, 자기자본은 예적금·증권 잔액, 대출 금리는 은행 약정서, 취득세 감면은 취득세 신고서·납부서, 보유세는 재산세 과세통지서, 중개보수는 중개대상물 확인·설명서에서 확인합니다.</li>
      <li><a href="/tools/refinance/">주담대 갈아타기</a> — 대출 잔액·금리·만기·최초 대출일은 기존 대출 약정서나 금융사 앱 대출 내역, 중도상환수수료율은 약정서 조항과 금융사 공시, 새 금리는 은행 금리 안내, 부대비용은 인지세·근저당 설정·말소 비용 견적에서 확인합니다.</li>
      <li><a href="/tools/jeonse_loan/">버팀목 vs 시중은행</a> — 임차보증금은 임대차계약서, 소득은 원천징수영수증·소득금액증명원, 순자산은 자산 평가액에서 부채를 뺀 값, 혼인·미성년 자녀는 가족관계증명서, 시중은행 금리는 은행 금리 안내에서 확인합니다.</li>
      <li><a href="/tools/health_insurance/">건강보험 피부양자</a> — 퇴직 전 보수월액은 원천징수영수증·급여명세서, 연간 합산소득은 소득금액증명원·연금소득 원천징수영수증·종합소득세 신고서, 재산세 과세표준은 재산세 과세통지서, 주택금융부채는 공단에 낸 대출 잔액 확인서, 직장가입자 여부는 자격득실확인서에서 확인합니다.</li>
    </ul>
    <p>2026년 귀속 연말정산 간소화 서비스는 2027년 1월 15일 개통 예정입니다. 원천징수영수증·등기부등본·소득금액증명원은 홈택스·정부24·금융사 앱에서 본인 인증만으로 내려받을 수 있습니다.</p>
  </section>

  <section class="tools-note">
    <h2>계산기 쓰는 법</h2>
    <ul>
      <li>예시 값이 들어 있습니다. 본인 숫자로 바꾸면 결과가 바로 바뀝니다.</li>
      <li>핵심만 짧게 복사는 제목·핵심 숫자·주소 3줄만, 결과 요약 복사는 표까지 전부 복사합니다. 계산 결과 링크 복사는 같은 입력값의 화면을 다시 엽니다.</li>
      <li>각 계산기 아래 '계산 방법과 근거'를 펼치면 조문·고시와 계산식이 나옵니다.</li>
    </ul>
  </section>

  <section class="faq" aria-labelledby="tools-faq-title">
    <h2 id="tools-faq-title">계산기 자주 묻는 질문</h2>
    ${FAQ.map(
      (f) => `<details class="faq-item"><summary>${f.q}</summary><p>${f.a}</p></details>`
    ).join('\n    ')}
    <p class="faq-more"><a href="/faq/">자주 묻는 질문 모두 보기</a></p>
  </section>

  <p class="disclaimer">이 계산기는 공개된 공식 자료를 정리한 정보이며 개별 상황에 대한 세무·법률 자문이 아닙니다. 신청·신고 전에 국세청(126)이나 해당 기관에서 다시 확인하세요. 계산 로직은 배포 전마다 자동 테스트로 결과를 대조합니다. 확인일: 2026년 12월 14일.</p>
</div>`;
}

function toolMeta(slug) {
  return CALCS.find((c) => c.slug === slug || c.id === slug);
}

// 86차: 계산기 허브에서 대표 예시 결과를 링크 문구에 함께 적어 문맥 링크로 건다.
function examplesHub() {
  const items = CALCS.filter((c) => c.example);
  if (!items.length) return '';
  return `<section class="tools-note tools-examples" aria-labelledby="tools-examples-title">
    <h2 id="tools-examples-title">계산 예시로 결과 미리 보기</h2>
    <p>계산기를 열기 전에 대표 예시로 결과를 확인할 수 있습니다. 각 예시는 계산기의 기본값 그대로이며, 계산기 페이지 아래에 입력값→결과 표로 정리되어 있습니다.</p>
    <ul class="tools-example-links">
      ${items.map((c) => `<li><a href="/tools/${c.slug}/">${esc(c.name)} — ${esc(c.example.snippet)}</a></li>`).join('\n      ')}
    </ul>
  </section>`;
}

// 86차: 계산기 정적 계산 예시 블록 — 자바스크립트 없이도 읽고 색인될 수 있는 입력→결과 표.
function exampleHtml(meta) {
  const ex = meta.example;
  if (!ex) return '';
  const inRow = ([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`;
  const outRow = ([k, v]) => `<tr><th scope="row">${k}</th><td><strong>${v}</strong></td></tr>`;
  const table = (caption, rows, map) =>
    `<div class="table-wrap" role="region" aria-label="본문 표" tabindex="0"><table class="calc-example-table"${rows.length >= 4 ? ' data-sortable' : ''}>
      <caption>${caption}</caption>
      <tbody>
        ${rows.map(map).join('\n        ')}
      </tbody>
    </table></div>`;
  return `<section class="calc-example" aria-labelledby="${meta.id}-example">
  <h2 id="${meta.id}-example">계산 예시 — ${ex.title}</h2>
  <p class="calc-example-lead">계산기에 처음 들어 있는 예시 값 그대로입니다. 자바스크립트가 실행되지 않는 환경에서도 이 표의 입력값과 결과를 그대로 읽을 수 있고, 계산기를 열면 같은 숫자가 자동으로 계산됩니다.</p>
  <div class="calc-example-tables">
    ${table('입력값', ex.inputs, inRow)}
    ${table('계산 결과', ex.results, outRow)}
  </div>
  <p class="calc-example-note">${ex.note}</p>
  ${meta.docGuide ? `<p class="calc-doc-guide"><strong>어느 서류에서 보고 넣나</strong> — ${meta.docGuide}</p>` : ''}
  <p class="calc-example-more">위 <a href="#${meta.id}">${esc(meta.name)} 입력 칸</a>에 본인 숫자를 넣어 바꿔 보거나, <a href="/tools/">계산기 17종 전체</a>에서 다른 계산기를 고릅니다.</p>
</section>`;
}

function toolBody(slug) {
  ensureSections();
  const meta = toolMeta(slug);
  const sec = SECTIONS.find((s) => s.id === meta.id);
  const group = GROUPS.find((g) => g.key === meta.group);
  const others = CALCS.filter((c) => c.group === meta.group && c.slug !== meta.slug);
  const inner = sec.html.replace(
    /<div class="calc-head">\s*<p class="calc-kicker">[\s\S]*?<\/p>\s*<h2 id="([^"]+)">([\s\S]*?)<\/h2>\s*<p class="calc-lead">([\s\S]*?)<\/p>\s*<\/div>/,
    (m, hid, title, lead) =>
      `<header class="tool-single-head">\n    <p class="kicker">${group.label}</p>\n    <h1 id="${hid}">${title}</h1>\n    <p>${lead}</p>${meta.intro ? `\n    <p class="tool-intro">${meta.intro}</p>` : ''}\n  </header>`
  );
  return `<div class="wrap page tools-page tool-single">
  <nav class="crumbs" aria-label="위치"><a href="/">홈</a><span class="sep" aria-hidden="true">/</span><a href="/tools/">계산기</a><span class="sep" aria-hidden="true">/</span><span>${meta.name}</span></nav>

  ${inner}

  ${exampleHtml(meta)}

  ${meta.qa ? `<section class="faq" aria-labelledby="${meta.id}-faq">\n    <h2 id="${meta.id}-faq">자주 묻는 질문</h2>\n    ${meta.qa.map(([q, a]) => `<details class="faq-item"><summary>${q}</summary><p>${a}</p></details>`).join('\n    ')}\n  </section>` : ''}

  <div class="tool-jump" aria-label="같은 묶음의 다른 계산기">
    ${others
      .map((c) => `<a href="/tools/${c.slug}/">${c.name}</a>`)
      .join('\n    ')}
    <a href="/tools/">계산기 17종 전체</a>
  </div>

  <p class="disclaimer">이 계산기는 공개된 공식 자료를 정리한 정보이며 개별 상황에 대한 세무·법률 자문이 아닙니다. 신청·신고 전에 국세청(126)이나 해당 기관에서 다시 확인하세요. 계산 로직은 배포 전마다 자동 테스트로 결과를 대조합니다. 확인일: 2026년 12월 14일.</p>
</div>`;
}

module.exports = {
  CALCS,
  GROUPS,
  toolMeta,
  toolBody,
  indexBody,
  faq: FAQ,
  title: '생활경제 계산기 17종 — 양도세·장특공·증여세·차용증·육아휴직·DSR | 실속노트',
  description:
    '양도소득세·장기보유특별공제(2027~2029년 양도 비교), 증여세 vs 가족 간 차용증, 육아휴직·6+6, 퇴직금·IRP 연금, 스트레스 DSR, 버팀목 전세대출, 매매·전세·월세 3-way, 연봉 실수령액까지 17종 계산기.',
  body: indexBody(),
  features: [
    '신용·체크카드 소득공제 계산(25% 문턱·자녀 수별 기본한도 350만·400만원·추가한도)',
    '연금저축·IRP 세액공제 계산(600만·900만 한도)',
    '고향사랑기부 세액공제·답례품 계산',
    '자동차세 연납 공제액·납부액 계산',
    'IRP 연금수령한도와 퇴직소득세 30·40·50% 감면 계산',
    '2027년 실업급여(구직급여) 하한·상한 적용 하루 지급액과 예상 총액 계산',
    '전세 vs 월세 2년 실질 총비용 시뮬레이션(전세대출 이자·보증료·기회비용·소득공제 vs 월세·월세 세액공제, 슬라이더·비교 차트·손익분기)',
    '주담대 갈아타기 vs 중도상환수수료 손익분기 시뮬레이션(3년 룰 수수료·부대비용·금리차별 월 이자 절감, 은행 수수료율 프리셋, 비용선과 누적 절감선 교차 그래프)',
    '2026~2027 연봉 실수령액 시뮬레이션(4대보험·소득세·지방소득세 항목별 계산, 비과세 식대·부양가족·자녀·연금계좌 세액공제 반영, 2026 vs 2027 비교, 월 급여 구성·연봉 구간별 한계 실수령률 차트)',
    '내 집 마련(매매) vs 전세 vs 월세 2년·5년 총비용 3-way 시뮬레이션(취득세·지방교육세·생애최초 감면·주담대 이자와 소득공제·재산세·기회비용·집값 변동 vs 전세대출 이자·보증료·소득공제 vs 월세·월세 세액공제, 집값 0%·+2%·+4%·−2% 시나리오와 손익분기 상승률, 법정 상한 중개보수 포함·제외)',
    '건강보험 피부양자 탈락 판정과 지역가입자 vs 임의계속가입 보험료 비교 시뮬레이션(소득 2,000만원·사업소득·재산 과표 5.4억원 기준, 소득월액 7.19%·재산 점수 211.5원·1억원 공제, 장기요양 13.14%·13.90%, 임의계속 50% 경감과 36개월 누적)',
    '버팀목(일반·청년·신혼) vs 시중은행 전세대출 비교 시뮬레이션(소득 5,000만·순자산 3.45억·보증금 3억원 기준 자격 판정, 소득·보증금 구간별 2.2~3.5% 금리, 자녀·지방 우대, 보증금 70·80% 한도, 월·연·기간 이자와 절감액, 월별 누적 이자 차이 차트)',
    '스트레스 DSR 3단계 주담대 최대 한도 시뮬레이션(수도권·규제지역 3.0%·지방 0.75% 가산, 변동·5년 혼합·5년 주기 반영 비율, DSR 40%·50% 한도와 월 상환액, 기존 대출 차감과 한도 감소액, 금리 유형별 비교·막대 차트)',
    '퇴직금·퇴직소득세 실수령액과 IRP 연금 수령 절세 시뮬레이션(근속연수공제·환산급여공제 5단계 계산, 지방소득세 포함 세후 실수령액, 연금 5·10·15·21년 30·40·50% 감면과 절세액·세후 총 수령액, 연금수령한도 초과 경고, 운용수익률 반영, 막대·기간별 절세 차트)',
    '육아휴직 급여·6+6 부모육아휴직제 실수령액 시뮬레이션(본인·배우자 월 통상임금과 휴직 개월 수, 1~3개월 250만·4~6개월 200만·7개월부터 160만원 상한과 하한 70만원, 6+6 250~450만원, 한부모 300만원, 부부 합산·월별 수령액·막대 차트)',
    '증여세 vs 가족 간 차용증(적정이자율 4.6%) 비교 시뮬레이션(관계별 증여재산공제 6억·5,000만·2,000만·1,000만원과 혼인·출산 1억원, 10년 합산·10~50% 누진세율·신고세액공제 3%, 이자 차액 1,000만원 기준과 무이자 한도 2억 1,739만원, 원천징수 27.5%, 막대 차트)',
    '1세대 1주택 양도소득세·장기보유특별공제 시뮬레이션(양도가액 12억원 초과분 비율 과세, 보유 연 4%+거주 연 4% 최대 80%와 거주 2년 미달 시 표1 30%, 보유·거주 연수별 공제율, 2028년 보유 2%·거주 6%·한도 20억, 2029년 거주 8%만·한도 10억 비교, 양도소득세·지방소득세와 막대 차트)',
    '계산 결과 요약을 카톡·메모에 바로 붙여넣는 텍스트 복사'
  ],
  faqDetail: [
    {
      q: '계산기 결과가 실제 신고·납부 금액과 같나요?',
      a: '같지 않을 수 있습니다. 계산기는 사이트 글이 확인한 공식 산식에 입력값을 그대로 넣은 추정치입니다. 실제 금액은 부양가족 수, 다른 공제·감면, 결정세액, 지자체 조례에 따라 달라지므로 신고 전에 홈택스 모의계산이나 국세청(126), 해당 기관에서 한 번 더 확인하세요.'
    },
    {
      q: '카드 소득공제의 25% 문턱은 어떻게 채우나요?',
      a: '총급여의 25%까지는 공제가 0원이고, 문턱은 공제율이 낮은 신용카드 사용분부터 채웁니다. 문턱을 넘긴 뒤의 결제는 공제율이 높은 체크카드·현금영수증(30%), 전통시장·대중교통(40%)이 유리합니다. 총급여 5,000만원이면 1,250만원까지는 공제가 없습니다.'
    },
    {
      q: '연금저축에 900만원을 넣으면 왜 600만원만 공제되나요?',
      a: '연금저축계좌 단독 한도가 연 600만원이기 때문입니다. IRP·퇴직연금과 합쳐 900만원까지 인정되므로, 남은 300만원을 IRP에 넣으면 5,500만원 이하 기준 49만 5,000원을 더 돌려받습니다. IRP 단독으로 900만원을 채우는 것도 됩니다.'
    },
    {
      q: '고향사랑기부는 20만원이 가장 유리한가요?',
      a: '세금과 답례품을 합쳐 낸 돈보다 많이 돌아오는 마지막 구간이 20만원입니다. 20만원을 내면 세액공제 14만 4,000원과 답례품 6만원으로 20만 4,000원이 돌아옵니다. 20만원을 넘는 금액에는 16.5%만 적용되어 효율이 떨어집니다.'
    },
    {
      q: '자동차세 연납 공제율이 5%가 아니라 4.58%인 이유는?',
      a: '연 5% 이자율을 1년 전체가 아니라 남은 기간에만 적용하기 때문입니다. 1월 연납은 2월 1일부터 12월 31일까지 334일치라 5%×334÷365=약 4.575%가 되고, 3월은 3.77%, 6월은 2.5%, 9월은 1.25% 수준입니다.'
    },
    {
      q: 'IRP 연금수령한도는 왜 연차가 쌓일수록 커지나요?',
      a: '나누는 수가 11에서 연금수령연차를 뺀 값이라 연차가 오를수록 작아지기 때문입니다. 1년차에는 평가액의 12%만 연금으로 인정되지만, 5년차 20%, 10년차 120%가 되어 사실상 계좌 잔액까지 꺼낼 수 있습니다. 11년차부터는 계산식 자체를 적용하지 않습니다.'
    },
    {
      q: '2027년 실업급여는 왜 모두 하루 68,480원인가요?',
      a: '2027년 1월 1일 이후 이직이면 하한 68,480원, 상한 70,568원입니다. 상한은 고용보험법 시행령 제68조 제1항(2026. 12. 31. 대통령령 제37052호로 공포, 2027. 1. 1. 시행)이 최저임금 10,700원×8시간×1.374배(117,614원)의 60%로 정했습니다. 60% 금액이 하한보다 낮으면 고용보험법 제46조 제2항에 따라 하한을, 상한을 넘으면 상한을 받습니다. 2026년 12월 31일 이전 이직은 종전 하한 66,048원·상한 68,100원입니다(부칙 제2조).'
    },
    {
      q: '전세가 유리한지 월세가 유리한지는 어떻게 가르나요?',
      a: '같은 2년 동안 나가는 돈을 모두 더해 비교합니다. 전세는 이자·보증료·자기자본 기회비용에서 전세대출 소득공제 절세를 빼고, 월세는 24개월치 월세와 보증금 기회비용에서 월세 세액공제를 뺍니다. 전세는 목돈이 묶이고 월세는 매달 나가므로, 목돈의 예금 수익률과 대출 금리를 함께 넣어야 제대로 비교됩니다. 계산기의 같아지는 월세가 그 기준선입니다.'
    },
    {
      q: '전세대출 이자는 공제가 안 되나요?',
      a: '이자만 따로 공제하는 제도는 없습니다. 무주택 세대주가 국민주택규모 이하 주택에 들어가며 임대인 계좌로 직접 입금받은 전세자금대출이라면, 갚은 원리금(이자 포함)의 40%를 연 400만원까지 소득공제합니다(소득세법 제52조). 이자만 내는 만기일시상환 대출이면 이자 전액이 원리금 상환액이 되어, 이자 1,000만원이면 공제액 400만원 한도를 채웁니다.'
    },
    {
      q: '갈아타면 유리한지는 무엇으로 판단하나요?',
      a: '한 번에 나가는 돈(중도상환수수료+부대비용)을 매달 아끼는 이자로 나눈 손익분기 개월과 남은 만기를 비교합니다. 손익분기가 남은 기간보다 짧으면 이득이고, 길면 갈아타지 않는 편이 낫습니다. 잔액 3억원·금리차 0.5%포인트·월 절감 12만 5,000원에 수수료 150만원과 부대비용 40만원이면 15.2개월이고, 남은 기간이 2년이면 약 110만원이 남습니다.'
    },
    {
      q: '중도상환수수료의 3년 룰은 무엇인가요?',
      a: '대출기간이 3년을 넘어도 수수료 계산의 기준 기간을 대출일부터 3년으로 본다는 뜻입니다(금융소비자보호법 제20조, 감독규정 제14조 제6항). 30년 만기 대출을 받고 1년 뒤 갚으면 잔존 2년분(수수료율의 3분의 2), 2년 뒤 갚으면 1년분(3분의 1)만 냅니다. 3년이 지나면 수수료가 0원입니다.'
    },
    {
      q: '연간 실질 가처분소득은 어떻게 계산하나요?',
      a: '세전 연봉에서 4대보험료와 소득세·지방소득세를 빼고, 연금계좌 납입액을 뺀 뒤 세액공제 환급액을 더한 금액입니다. 연금계좌 납입액은 쓴 돈이 아니라 55세 이후를 위한 저축이므로 가처분소득에서 빼고, 그 납입으로 돌려받는 세액공제만 다시 더했습니다. 납입액을 0으로 두면 연봉−4대보험−세금과 같습니다.'
    },
    {
      q: '버팀목이 유리한지 시중은행이 유리한지는 무엇으로 판단하나요?',
      a: '같은 금액을 같은 기간 빌렸을 때 내는 이자를 비교합니다. 버팀목은 연 1.9~3.5%(2026년 10월 고시)이고 시중은행 전세대출은 2026년 10월 신규 취급 평균이 4.63%였습니다. 1억 1,000만원을 2년 빌리면 금리 2%p 차이로 이자 440만원이 갈립니다. 다만 버팀목은 소득·순자산·보증금·세대주 요건과 보증기관 심사를 통과해야 하고, 승인액이 보증금의 70~80%와 호당 한도 중 작은 금액으로 줄어듭니다.'
    },
    {
      q: '버팀목 금리는 왜 같은 사람인데도 달라지나요?',
      a: '부부합산 소득과 임차보증금 구간으로 기본금리가 정해지고, 여기에 자녀 수·지방 주택·수급자·한부모·중소기업 취업청년 같은 우대·가산이 붙기 때문입니다. 일반 버팀목에서 소득 4,000만~6,000만원·보증금 1억원 초과면 3.2%인데, 1자녀 우대 0.3%p와 지방 0.2%p를 빼면 2.7%가 됩니다. 기한을 연장할 때 보증금이 커지면 금리 구간이 올라갈 수 있고, 자산심사에서 순자산 기준을 넘기면 가산금리가 붙거나 대출이 취소됩니다.'
    },
    {
      q: '버팀목·청년·신혼 중 어느 것을 먼저 확인해야 하나요?',
      a: '연령과 혼인 상태로 갈립니다. 만 19~34세 무주택 세대주라면 청년전용(보증금 3억원 이하, 최대 1억 5,000만원, 연 2.2~3.3%)이 보증금이 크지 않을 때 금리가 가장 낮습니다. 혼인 7년 이내라면 신혼부부전용(보증금 수도권 4억원, 최대 2억 5,000만원, 연 1.9~3.6%)이 한도가 큽니다. 둘 다 아니면 일반 버팀목(최대 1억 2,000만원, 연 2.5~3.5%)을 보고, 한도가 모자라면 금리가 낮은 쪽을 먼저 신청하고 일반으로 보완하는 순서가 일반적입니다.'
    },
    {
      q: '주택금융부채 공제를 신청하면 건보료가 얼마나 줄어드나요?',
      a: '재산 과표에서 빼 주는 금액만큼 재산 점수가 내려가고, 그 점수에 211.5원을 곱한 만큼 월 보험료가 줄어듭니다. 1세대 1주택자는 대출 잔액에 공정시장가액비율(1주택 43~45%)을 곱해 최대 5,000만원까지, 1세대 무주택자는 전·월세 대출 잔액의 30%까지 빠집니다. 주택담보대출 3억원이면 1주택자는 1억 3,200만원이지만 상한 때문에 5,000만원만, 무주택자는 9,000만원이 빠집니다. 공단에 신청한 다음 달부터 적용됩니다.'
    },
    {
      q: '퇴직금 1억원·근속 20년이면 세금이 얼마인가요?',
      a: '일시금이면 퇴직소득세 112만원과 지방소득세 11만 2,000원을 합쳐 123만 2,000원입니다. 근속연수공제 4,000만원을 빼고 환산급여 3,600만원, 환산급여공제 2,480만원을 적용해 과세표준 1,120만원이 나오고, 6%를 곱한 67만 2,000원을 12로 나눠 20년을 곱하면 112만원입니다. IRP에서 10년 연금으로 받으면 86만 2,400원(30% 감면), 21년으로 받으면 79만 2,000원까지 줄어듭니다.'
    },
    {
      q: '연금 수령 기간이 길수록 세금이 계속 줄어드나요?',
      a: '감면율이 연차마다 올라가는 구조라 기간이 길수록 평균 감면율이 높아집니다. 1~10년차 30%, 11~20년차 40%, 21년차 이후 50%이므로 10년은 30.0%, 15년은 33.3%, 21년은 35.7%가 됩니다. 다만 늘어난 폭은 10년에서 21년으로 5.7%p뿐이고, 연금을 받는 동안 운용수익이 붙으면 그 수익에도 같은 비율로 퇴직소득세가 붙어 세금 총액은 오히려 커집니다. 세금만 보지 말고 세후 총 수령액으로 비교하세요.'
    },
    {
      q: '육아휴직 1년이면 급여가 얼마인가요?',
      a: '통상임금이 월 250만원을 넘으면 250만원×3 + 200만원×3 + 160만원×6으로 2,310만원입니다. 2025년 1월 1일 이후 휴직분부터 사후지급금이 폐지되어 매달 전액이 나옵니다. 통상임금이 200만원이면 2,160만원, 150만원이면 1,620만원입니다. 부부가 6+6으로 6개월씩 쓰면 각 2,000만원, 합산 4,000만원이고, 각각 1년을 채우면 합산 5,920만원입니다.'
    },
    {
      q: '6+6 부모육아휴직제는 부부가 동시에 쉬어야 하나요?',
      a: '아닙니다. 시행령 제95조의3은 부모의 육아휴직기간이 전부 또는 일부 겹치지 않은 경우도 포함한다고 정하고 있어, 엄마가 먼저 6개월을 쓰고 아빠가 나중에 써도 됩니다. 다만 상한이 오르는 기간은 두 사람이 공통으로 쓴 기간만큼입니다. 엄마 6개월·아빠 3개월이면 두 사람 모두 3개월차까지만 6+6 상한(250·250·300만원)이 적용되고, 엄마의 4~6개월차는 일반 상한 200만원으로 돌아갑니다.'
    },
    {
      q: '한부모도 6+6 부모육아휴직제를 받을 수 있나요?',
      a: '6+6은 부모가 모두 육아휴직을 해야 적용되므로 한부모에게는 해당하지 않습니다. 대신 한부모가족지원법상 모 또는 부는 첫 3개월 상한이 300만원인 한부모 특례를 받고, 4개월부터는 일반과 같이 200만원·160만원이 적용됩니다(시행령 제95조의3 제3항).'
    },
    {
      q: 'IRP 연금수령한도를 넘겨 받으면 세금이 어떻게 되나요?',
      a: '한도를 넘긴 금액은 연금외수령으로 보아 30·40·50% 감면이 적용되지 않고 퇴직소득세 100%가 원천징수됩니다. 예를 들어 퇴직금 1억원을 IRP에서 5년에 나눠 받으면 1년차 인출액 2,000만원이 한도 1,200만원을 넘어, 초과분에 대한 감면이 회수됩니다. 퇴직소득세 시뮬레이터에서 수령 기간을 5년으로 바꾸면 초과 연도와 줄어드는 감면액을 바로 볼 수 있습니다.'
    },
    {
      q: '입력한 금액이 서버로 전송되거나 저장되나요?',
      a: '아니요. 계산은 브라우저 안에서만 이뤄지고 입력값을 서버로 보내거나 저장하지 않습니다. 페이지를 닫으면 값은 남지 않습니다. 다만 계산 결과 링크 복사를 누르면 입력한 값이 주소(URL)의 ?calc= 뒤에 담깁니다. 사이트에 저장되는 것은 아니지만, 그 주소를 보내면 받은 사람과 브라우저 방문 기록에서 값이 보일 수 있으니 공유에 주의하세요. 글의 체크리스트만 이 브라우저에 체크 상태를 저장하며, 저장된 값은 체크 초기화로 지울 수 있습니다.'
    },
    {
      q: '매매가 유리한지 전세가 유리한지는 무엇으로 정하나요?',
      a: '같은 보유 기간에 나가는 돈을 모두 더해 비교합니다. 매매는 취득세·주담대 이자·보유세·기회비용에서 이자 소득공제와 집값 변동을 빼고, 전세는 대출 이자·보증료·기회비용에서 소득공제를, 월세는 월세와 보증금 기회비용에서 세액공제를 뺍니다. 집값이 오르면 매매가, 금리가 높거나 집값이 약보합이면 전세·월세가 유리해지므로, 시뮬레이터의 손익분기 상승률을 본인 지역 전망과 비교하면 판단이 쉽습니다.'
    },
    {
      q: '임의계속가입은 누구나 신청할 수 있나요?',
      a: '아닙니다. 퇴직일 이전 18개월 동안 직장가입자였던 기간이 통산 1년(365일) 이상이어야 하고, 개인사업장 대표자로 자격을 유지한 기간은 빠집니다. 최초 지역보험료를 고지받은 날부터 그 납부기한에서 2개월이 지나기 전에 신청해야 하며, 첫 임의계속보험료를 기한까지 내지 않으면 퇴직 다음 날부터 소급해 지역가입자로 돌아갑니다.'
    },
    {
      q: '지역가입자와 임의계속가입 중 어느 쪽이 유리한가요?',
      a: '소득이 적고 재산 과표가 낮으면 지역가입자가, 퇴직 전 월급이 높고 재산 과표가 높으면 임의계속가입이 유리한 경우가 많습니다. 지역가입자는 소득과 재산을 모두 보지만 임의계속가입은 퇴직 전 보수월액만 보기 때문입니다. 다만 임의계속가입은 연 2,000만원을 넘는 소득에 보수 외 소득월액보험료가 붙고 36개월까지만 유지되므로, 퇴직 후 소득이 계속 생긴다면 두 값을 함께 놓고 비교해야 합니다.'
    },
    {
      q: '중개보수를 포함하면 5년 비교 결과가 바뀌나요?',
      a: '바뀔 수 있습니다. 6억원 아파트(전세 3억 6,000만원·월세 90만원·현금 2억원·집값 연 2%)를 5년으로 놓으면, 중개보수를 빼면 매매 4,575만원·월세 5,007만원으로 매매가 앞서지만, 법정 상한 중개보수(매수 240만원+매도 265만원)를 넣으면 매매 5,080만원·월세 5,043만원으로 거의 같아집니다. 2년은 어느 쪽으로 계산해도 월세가 가장 낮습니다.'
    },
    {
      q: '집값 상승률 손익분기란 무엇인가요?',
      a: '매매의 고정비용(취득세·중개보수·이자·보유세·기회비용−절세)에서 전세·월세 총비용을 뺀 금액을 매매가로 나눈 뒤 보유 연수로 연환산한 값입니다. 예를 들어 매매 고정비용이 전세보다 2,549만원 많고 매매가가 6억원이라면 보유 기간에 집값이 4.2% 넘게 올라야 본전이고, 2년이면 연 2.1%, 5년이면 연 1.5%입니다.'
    }
  ]
};
