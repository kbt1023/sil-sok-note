/**
 * /tools/ 계산기 허브 페이지 본문.
 * 계산 로직은 assets/tools.js, 산식과 근거는 사이트 글에서 가져왔다.
 */

'use strict';

function field(name, label, value, unit, hint) {
  return `<label class="calc-field">
        <span class="calc-label">${label}</span>
        <span class="calc-input"><input type="number" name="${name}" inputmode="numeric" min="0" step="10" value="${value}" autocomplete="off"> <em>${unit}</em></span>
        ${hint ? `<span class="calc-hint">${hint}</span>` : ''}
      </label>`;
}

function jumpChip(id, label) {
  return `<a class="fchip" href="#${id}">${label}</a>`;
}

function section({ n, id, title, lead, form, how, src }) {
  return `<section class="calc" id="${id}" aria-labelledby="${id}-title">
  <div class="calc-head">
    <p class="calc-kicker">계산기 ${n}</p>
    <h2 id="${id}-title">${title}</h2>
    <p class="calc-lead">${lead}</p>
  </div>
  <form class="calc-form" data-calc="${id.replace('calc-', '')}" novalidate>
    <div class="calc-fields">
${form}
    </div>
    <p class="calc-nojs">자바스크립트가 꺼져 있어 자동 계산이 되지 않습니다. 아래 <strong>계산 방법과 근거</strong>의 공식으로 직접 계산하시고, 계산 예시가 담긴 근거 글을 함께 보세요.</p>
    <div class="calc-result" data-result="${id.replace('calc-', '')}">
      <p class="calc-placeholder">값을 넣으면 바로 계산됩니다.</p>
    </div>
    <p class="sr-only" data-live="${id.replace('calc-', '')}" role="status" aria-live="polite"></p>
  </form>
  <details class="calc-how">
    <summary>계산 방법과 근거</summary>
    <div class="calc-how-body">
      <ol>${how}</ol>
      <p class="calc-src">${src}</p>
    </div>
  </details>
</section>`;
}

function toolsBody() {
  return `<div class="wrap page tools-page">
  <nav class="crumbs" aria-label="위치"><a href="/">홈</a><span class="sep" aria-hidden="true">/</span><span>계산기</span></nav>
  <header class="page-head">
    <p class="kicker">계산기</p>
    <h1>숫자만 넣으면 바로 — 생활경제 계산기 4종</h1>
    <p class="lead">연말정산 카드 소득공제, 연금저축·IRP 세액공제, 고향사랑기부 공제와 답례품, 자동차세 연납 할인을 페이지 안에서 바로 계산합니다. 사이트 글이 쓴 공식 산식과 근거 조문을 그대로 옮겼고, 입력한 값은 서버로 보내지 않고 브라우저 안에서만 계산합니다. 예시 값이 들어 있으니 숫자만 바꿔 보세요.</p>
  </header>

  <nav class="filter-chips calc-jump" aria-label="계산기 바로 가기">
    ${jumpChip('calc-card', '카드 소득공제')}
    ${jumpChip('calc-pension', '연금저축·IRP')}
    ${jumpChip('calc-hometown', '고향사랑기부')}
    ${jumpChip('calc-cartax', '자동차세 연납')}
  </nav>

  ${section({
    n: 1,
    id: 'calc-card',
    title: '신용·체크카드 소득공제',
    lead:
      '총급여의 25%를 넘긴 사용액에 결제 수단별 공제율(신용 15%, 체크·현금영수증 30%, 전통시장·대중교통 40%)을 적용하고, 기본한도와 전통시장·대중교통 추가한도까지 반영합니다. 2026년 사용분 기준입니다.',
    form: [
      field('salary', '총급여', '5000', '만원', '연간 근로소득 총급여'),
      field('credit', '신용카드', '1400', '만원', ''),
      field('check', '체크카드·현금영수증', '600', '만원', ''),
      field('market', '전통시장', '0', '만원', ''),
      field('transit', '대중교통', '120', '만원', '')
    ].join('\n      '),
    how: `<li>최저사용금액은 총급여의 25%입니다. 이 금액까지는 소득공제가 0원입니다.</li>
        <li>문턱은 공제율이 낮은 신용카드 사용분부터 채우고, 남은 사용액에 결제 수단별 공제율을 곱합니다.</li>
        <li>기본한도는 총급여 7,000만원 이하 300만원, 초과 250만원입니다. 2026년 사용분부터 자녀가 기본공제 대상이면 자녀 1명당 50만원(7,000만원 초과는 25만원)이 늘어 최대 400만원입니다. 이 계산기는 자녀 수를 반영하지 않은 기본값입니다.</li>
        <li>전통시장·대중교통 공제액은 기본한도와 별도로 연 200만원까지 더 인정됩니다(총급여 7,000만원 이하에서 문화체육 사용분을 더하면 300만원).</li>
        <li>소득공제는 과세표준을 줄이는 제도라, 절세액은 공제액에 본인 세율을 곱한 만큼입니다.</li>`,
    src:
      '근거 글: <a href="/year-end-tax-2026-december-checklist/">2026년 연말정산 12월 체크리스트</a> · <a href="/dependent-deduction-card-mistakes-2026/">부양가족 인적공제 실수 TOP 4</a> · 조세특례제한법 제126조의2'
  })}

  ${section({
    n: 2,
    id: 'calc-pension',
    title: '연금저축·IRP 세액공제',
    lead:
      '총급여 5,500만원 이하 16.5%, 초과 13.2%(지방소득세 포함)를 낸 돈에 곱해 산출세액에서 바로 빼 줍니다. 연금저축은 600만원, IRP와 합치면 900만원까지 인정됩니다.',
    form: [
      field('salary', '총급여', '5000', '만원', '5,500만원 기준으로 공제율이 갈립니다'),
      field('saving', '연금저축 납입액', '600', '만원', '단독 한도 600만원'),
      field('irp', 'IRP·DC 추가납입', '300', '만원', '합산 900만원 한도')
    ].join('\n      '),
    how: `<li>공제율은 총급여 5,500만원 이하 16.5%, 초과 13.2%입니다(지방소득세 10% 포함).</li>
        <li>연금저축계좌는 연 600만원까지만 인정되고, IRP·퇴직연금과 합쳐 900만원까지 공제 대상입니다. IRP 단독으로도 900만원을 채울 수 있습니다.</li>
        <li>연금저축에 900만원을 몰아 넣으면 600만원만 인정되어, IRP에 300만원을 나눠 넣을 때보다 49만 5,000원(5,500만원 이하 기준) 적게 돌려받습니다.</li>
        <li>ISA 만기 후 60일 안에 연금계좌로 옮긴 금액은 전환액의 10%, 최대 300만원이 한 번 더 인정됩니다.</li>`,
    src:
      '근거 글: <a href="/pension-savings-irp-tax-credit-2026/">연금저축·IRP 세액공제 900만원</a> · <a href="/tax-changes-2027-household/">2027년 달라지는 연말정산</a> · 소득세법 제59조의3'
  })}

  ${section({
    n: 3,
    id: 'calc-hometown',
    title: '고향사랑기부 세액공제·답례품',
    lead:
      '2026년 기부분은 10만원까지 전액, 10만원 초과 20만원까지 44%, 20만원 초과분 16.5%(지방소득세 포함)를 공제하고, 기부액의 30% 한도로 답례품을 받습니다.',
    form: [
      field('gift', '기부액', '20', '만원', '개인 연간 2,000만원 한도'),
      `<label class="calc-field">
        <span class="calc-label">기부 지역</span>
        <span class="calc-select"><select name="disaster">
          <option value="no">일반 지자체</option>
          <option value="yes">특별재난지역(선포일부터 3개월)</option>
        </select></span>
        <span class="calc-hint">특별재난지역은 20만원 초과분 33%</span>
      </label>`
    ].join('\n      '),
    how: `<li>공제율은 기부금 전체에 한 비율을 곱하지 않고 구간별로 나눠 계산합니다. 10만원 이하 전액, 10만원 초과~20만원 이하 44%, 20만원 초과~2,000만원 이하 16.5%입니다.</li>
        <li>특별재난지역에 선포일부터 3개월 안에 기부한 금액은 20만원 초과분에 33%가 적용됩니다.</li>
        <li>답례품은 기부액의 30%를 한도로 지자체가 정한 비율만큼 포인트로 들어오고, 유효기간은 5년입니다.</li>
        <li>2026년 12월 31일 결제분까지 2026년 귀속입니다. 2027년 1월 1일 이후 기부분은 기부 지역(지방우대지수)에 따라 10만원 초과분 공제율이 55%·27.5%로 달라집니다.</li>`,
    src:
      '근거 글: <a href="/hometown-donation-2026-2027-tax-credit/">고향사랑기부제 2026~2027 세액공제</a> · 조세특례제한법 제58조'
  })}

  ${section({
    n: 4,
    id: 'calc-cartax',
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
        <li>2027년 1월분 공제율을 확정한 행정안전부 공고는 2026년 12월 13일 기준 나오지 않아 현행 시행령(지방세법 제128조·시행령 제125조)으로 계산했습니다.</li>`,
    src:
      '근거 글: <a href="/car-tax-prepayment-january-2027/">자동차세 1월 연납, 5%가 아니라 4.58%인 이유</a> · <a href="/january-2027-calendar-benefit-tax/">2027년 1월 신고·신청 달력</a>'
  })}

  <section class="tools-note" aria-labelledby="tools-note-title">
    <h2 id="tools-note-title">계산기에서 뺀 것과 이유</h2>
    <ul>
      <li><strong>자녀 수에 따른 카드 공제 한도</strong>는 넣지 않았습니다. 자녀가 기본공제 대상인지에 따라 한도가 갈려, 계산기보다 <a href="/dependent-deduction-card-mistakes-2026/">부양가족 인적공제 글</a>의 표로 확인하는 편이 정확합니다.</li>
      <li><strong>문화체육 사용분(30%)</strong>은 전통시장·대중교통과 추가한도(200만원)를 함께 쓰기 때문에 따로 입력받지 않았습니다. 총급여 7,000만원 이하에서 문화체육을 더하면 추가한도가 300만원으로 늘어납니다.</li>
      <li><strong>ISA 전환 추가공제(최대 300만원)</strong>는 연금계좌 납입액과 별도라 계산 결과에 넣지 않고 안내만 했습니다.</li>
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
      <h3>Q. 입력한 금액이 서버로 전송되거나 저장되나요?</h3>
      <p>아니요. 계산은 브라우저 안에서만 이뤄지고 입력값을 서버로 보내거나 저장하지 않습니다. 페이지를 닫으면 값은 남지 않습니다. 글의 체크리스트만 이 브라우저에 체크 상태를 저장하며, 저장된 값은 '체크 초기화'로 지울 수 있습니다.</p>
    </div>
    <p class="faq-more"><a href="/faq/">주제별 질문 모두 보기</a></p>
  </section>

  <p class="disclaimer">이 계산기는 공개된 공식 자료를 정리한 정보이며 개별 상황에 대한 세무·법률 자문이 아닙니다. 신청·신고 전에 국세청(126)이나 해당 기관에서 다시 확인하세요. 확인일: 2026년 12월 13일.</p>
</div>`;
}

module.exports = {
  title: '생활경제 계산기 4종 — 카드 소득공제·연금·고향사랑·자동차세 | 실속노트',
  description:
    '총급여와 사용액만 넣으면 연말정산 카드 소득공제, 연금저축·IRP 세액공제, 고향사랑기부 공제와 답례품, 자동차세 연납 할인을 바로 계산합니다. 실속노트 글이 확인한 공식 산식 그대로이고 계산은 브라우저 안에서만 이뤄집니다. 2026년 기준.',
  body: toolsBody(),
  features: [
    '신용·체크카드 소득공제 계산(25% 문턱·기본한도·추가한도)',
    '연금저축·IRP 세액공제 계산(600만·900만 한도)',
    '고향사랑기부 세액공제·답례품 계산',
    '자동차세 연납 공제액·납부액 계산'
  ],
  faq: [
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
      q: '입력한 금액이 서버로 전송되거나 저장되나요?',
      a: '아니요. 계산은 브라우저 안에서만 이뤄지고 입력값을 서버로 보내거나 저장하지 않습니다. 페이지를 닫으면 값은 남지 않습니다. 글의 체크리스트만 이 브라우저에 체크 상태를 저장하며, 저장된 값은 체크 초기화로 지울 수 있습니다.'
    }
  ]
};
