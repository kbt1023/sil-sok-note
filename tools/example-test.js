#!/usr/bin/env node
/* 계산기 정적 '계산 예시' 검증 (86차 신설, 87차 17종 확대)
 *
 * 계산기 17종의 정적 계산 예시 블록(lib/tools-page.js의 example)에 적은 숫자가
 * assets/tools.js의 실제 계산 함수 출력과 1원·소수점 단위까지 같은지 대조한다.
 * 예시 입력값은 각 계산기 폼의 기본값과 같아야 하며, 계산 함수에 그 기본값을 넣어
 * 결과 문자열에서 예시 표의 숫자(토큰)가 모두 나타나는지 확인한다.
 * 실행: node tools/example-test.js   (실패하면 종료코드 1)
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const code = fs.readFileSync(path.join(ROOT, 'assets/tools.js'), 'utf8');
const stubDoc = {
  querySelectorAll: () => [],
  querySelector: () => null,
  getElementById: () => null,
  addEventListener() {},
  createElement: () => ({}),
  documentElement: { style: {}, setAttribute() {}, getAttribute: () => null },
  body: { appendChild() {}, removeChild() {} }
};
const mod = { exports: {} };
const ctx = {
  document: stubDoc,
  window: { setTimeout, clearTimeout },
  location: { search: '' },
  navigator: {},
  URLSearchParams,
  console,
  setTimeout,
  clearTimeout,
  module: mod
};
vm.createContext(ctx);
vm.runInContext(code, ctx);
const T = mod.exports;
const TP = require(path.join(ROOT, 'lib', 'tools-page.js'));

const strip = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
function form(fields, selects) {
  const els = {};
  for (const [name, val] of Object.entries(fields)) {
    els[name] = { value: String(val), tagName: selects && selects[name] ? 'SELECT' : 'INPUT' };
  }
  return { elements: els };
}

/* 각 계산기 폼 기본값(계산 예시의 입력값과 같아야 한다)과 결과에서 확인할 숫자 토큰 */
const CASES = {
  take_home: {
    fn: 'calcTakeHome',
    fields: { salary: '5000', meal: '0', pension: '0', deps: '1', kids: '0', year: '2026' },
    selects: { deps: 1, kids: 1, year: 1 },
    tokens: ['348만 3,911원', '346만 9,908원', '1만 4,003원', '3,387만 5,000원', '303만 1,250원', '333만 4,375원', '485만 8,692원', '83.6%', '416만 6,667원', '40만 4,891원', '25만 2,604원', '2만 5,260원']
  },
  cartax: {
    fn: 'calcCartax',
    fields: { annual: '52', when: 'jan' },
    selects: { when: 1 },
    tokens: ['4.58%', '334일치', '2만 3,790원', '49만 6,210원'],
    variants: [
      { fields: { annual: '52', when: 'mar' }, tokens: ['3.77%', '50만 420원'] },
      { fields: { annual: '52', when: 'jun' }, tokens: ['2.50%', '50만 7,000원'] },
      { fields: { annual: '52', when: 'sep' }, tokens: ['1.25%', '51만 3,500원'] }
    ]
  },
  irp: {
    fn: 'calcIrp',
    fields: { balance: '12000', year: '1', retire_tax: '123.2' },
    selects: {},
    tokens: ['1,440만원', '12%', '30%', '36만 9,600원', '86만 2,400원']
  },
  capital_gains: {
    fn: 'calcCapitalGains',
    fields: { cost: '80000', amount: '160000', expense: '0', hold: '10', reside: '10', mode: 'single' },
    selects: { mode: 1 },
    tokens: ['8억원', '25.00%', '80%', '보유 40% + 거주 40%', '1억 6,000만원', '4,000만원', '3,750만원', '436만 5,000원', '43만 6,500원', '480만 1,500원', '보유 연 2%', '거주 연 6%', '거주 연 8%']
  },
  health_insurance: {
    fn: 'calcHealthInsurance',
    fields: { retire_pay: '400', income: '2400', pension: '1200', biz_income: '0', property: '30000', housing_debt: '0', business: 'no', rent: 'no', housing_kind: 'none', family: 'yes', months: '36', year: '2026' },
    selects: { business: 1, rent: 1, housing_kind: 1, family: 1, months: 1, year: 1 },
    tokens: ['2,400만원', '2,000만원 초과', '10만 7,850원', '586점', '211.5원', '12만 3,939원', '23만 1,780원', '16만 1,770원', '3만 450원', '2만 1,250원', '26만 2,230원', '18만 3,020원', '944만 280원', '658만 8,720원', '285만 1,560원']
  },
  jeonse_vs_rent: {
    fn: 'calcJeonse',
    fields: { deposit: '20000', loan_share: '40', loan_rate: '4.6', guarantee_fee: '0.13', rent: '70', rent_deposit: '2000', save_rate: '3.6', salary: '5500', homes: 'none' },
    selects: { homes: 1 },
    tokens: ['1,439만 1,680원', '1,516만 2,240원', '77만 560원', '3만 2,107원', '66만 1,317원', '3만 8,683원', '736만원', '20만 8,000원', '730만 9,440원', '48만 5,760원', '1,680만원', '121만 8,240원', '285만 6,000원']
  },
  dsr_limit: {
    fn: 'calcDsrLimit',
    fields: { income: '5000', existing: '600', rate: '4.30', term: '30', kind: 'variable', region: 'cap', method: 'equal' },
    selects: { term: 1, kind: 1, region: 1, method: 1 },
    tokens: ['7.30%', '4.30%', '3.00%p', '116만 6,667원', '1억 7,017만 4,466원', '2억 3,095만 1,061원', '2억 4,310만 6,380원', '84만 2,145원', '2.40%p', '1.20%p']
  },
  unemployment: {
    fn: 'calcUnemployment',
    fields: { wage: '300', hours: '8', age: 'under50', period: 'y5to10', when: '2027' },
    selects: { age: 1, period: 1, when: 1 },
    tokens: ['100,000원', '60,000원', '68,480원', '68,100원', '210일', '1,438만 800원', '70,568원']
  },
  severance_tax: {
    fn: 'calcSeveranceTax',
    fields: { pay: '10000', years: '20', rate: '0', period: '10' },
    selects: { period: 1 },
    tokens: ['4,000만원', '3,600만원', '2,480만원', '1,120만원', '123만 2,000원', '9,876만 8,000원', '86만 2,400원', '36만 9,600원', '9,913만 7,600원', '1,200만원', '30.0%']
  },
  parental_leave: {
    fn: 'calcParentalLeave',
    fields: { wage: '400', spouse_wage: '400', months: '12', spouse_months: '6', type: 'general' },
    selects: { type: 1 },
    tokens: ['2,310만원', '192만 5,000원', '1,350만원', '225만원', '3,660만원', '500만원', '160만원']
  },
  card: {
    fn: 'calcCard',
    fields: { year: '2026', salary: '5000', kids: '0', credit: '1400', check: '600', market: '0', transit: '120', culture: '0' },
    selects: { year: 1 },
    tokens: ['250만 5,000원', '1,250만원', '438만원', '187만 5,000원', '한도 적용 전 공제액 250만 5,000원', '기본한도(300만원 이내)', '41만 3,325원'],
    variants: [
      { fields: { year: '2026', salary: '5000', kids: '0', credit: '2000', check: '0', market: '1000', transit: '500', culture: '0' }, tokens: ['600만원', '712만 5,000원', '기본한도 초과분 412만 5,000원', '추가공제(300만원 이내) 300만원'] },
      { fields: { year: '2027', salary: '5000', kids: '0', credit: '2200', check: '600', market: '300', transit: '0', culture: '100' }, tokens: ['450만원', '472만 5,000원', '기본한도 초과분 172만 5,000원', '추가공제(200만원 이내) 150만원'] },
      { fields: { year: '2027', salary: '8000', kids: '0', credit: '3000', check: '0', market: '300', transit: '0', culture: '100' }, tokens: ['300만원', '250만원', '추가공제(100만원 이내) 50만원'] }
    ]
  },
  pension: {
    fn: 'calcPension',
    fields: { year: '2026', youth: 'no', salary: '5000', saving: '600', irp: '300', isa: '0', isa_used: '0' },
    selects: { year: 1, youth: 1 },
    tokens: ['16.5%', '600만원', '300만원', '900만원', '148만 5,000원'],
    variants: [
      { fields: { salary: '6000', saving: '600', irp: '300' }, tokens: ['13.2%', '118만 8,000원'] },
      { fields: { year: '2027', youth: 'yes', salary: '6000', saving: '600', irp: '300' }, tokens: ['128만 7,000원', '퇴직연금·IRP 공제율(청년 15%)', '연금저축 공제율(총급여 5,500만원 초과)'] },
      { fields: { year: '2027', youth: 'no', salary: '5000', saving: '600', irp: '300', isa: '3000', isa_used: '0' }, tokens: ['198만원', 'ISA 전환 추가 인정액', '1,200만원'] },
      { fields: { year: '2027', youth: 'no', salary: '5000', saving: '600', irp: '300', isa: '3000', isa_used: '200' }, tokens: ['165만원', '100만원까지만 인정됩니다'] }
    ]
  },
  hometown: {
    fn: 'calcHometown',
    fields: { year: '2026', gift: '20', region: 'r12', disaster: 'no' },
    selects: { year: 1, region: 1, disaster: 1 },
    tokens: ['10만원', '4만 4,000원', '14만 4,000원', '6만원', '20만 4,000원', '0원'],
    variants: [
      { fields: { gift: '30', disaster: 'no' }, tokens: ['16만 500원', '9만원', '25만 500원', '4만 9,500원'] },
      { fields: { year: '2027', region: 'r3', gift: '30', disaster: 'no' }, tokens: ['17만 1,500원', '55%'] },
      { fields: { year: '2027', region: 'r4', gift: '50', disaster: 'no' }, tokens: ['23만 7,500원', '27.5%', '38만 7,500원'] },
      { fields: { year: '2027', region: 'r4', gift: '2000', disaster: 'no' }, tokens: ['560만원', '1,160만원'] },
      { fields: { year: '2027', region: 'r12', gift: '50', disaster: 'no' }, tokens: ['19만 3,500원', '16.5%'] }
    ]
  },
  gift_tax: {
    fn: 'calcGiftTax',
    fields: { amount: '30000', relation: 'adult_child', prior: '0', marriage: 'no', rate: '0' },
    selects: { relation: 1, marriage: 1 },
    tokens: ['3,880만원', '2억 5,000만원', '4,000만원', '120만원', '1,380만원', '2억 1,739만 1,304원', '0원']
  },
  buy_vs_rent: {
    fn: 'calcBuyVsRent',
    fields: { price: '60000', deposit: '36000', rent_deposit: '3000', rent: '90', cash: '20000', mortgage: '4.3', jeonse_rate: '4.6', save: '3.6', grow: '2', fee: '0.13', salary: '5500', years: '2', first: 'no', payoff: 'amort', ded: '2000', broker: 'yes' },
    selects: { years: 1, first: 1, payoff: 1, ded: 1, broker: 1 },
    tokens: ['2,867만 2,741원', '2,742만 6,880원', '2,038만 7,360원', '828만 5,381원', '2.1%', '2.7%', '660만원', '3,384만 5,391원', '97만 2,480원', '558만 4,489원', '1,472만원', '340만원']
  },
  refinance: {
    fn: 'calcRefinance',
    fields: { balance: '30000', rate_old: '5.1', rate_new: '4.6', fee_rate: '0.75', remain: '24', elapsed: '12', extra: '40' },
    selects: {},
    tokens: ['12만 5,000원', '150만원', '40만원', '190만원', '15.2개월', '300만원', '110만원']
  },
  jeonse_loan: {
    fn: 'calcJeonseLoan',
    fields: { type: 'normal', region: 'cap', deposit: '20000', income: '4500', own_income: '4500', asset: '3', kids: '0', bank_rate: '4.63', term: '2' },
    selects: { type: 1, region: 1, kids: 1, term: 1 },
    tokens: ['3.20%', '1억 2,000만원', '32만원', '46만 3,000원', '768만원', '1,111만 2,000원', '343만 2,000원', '18만원~26만 4,000원']
  }
};

let pass = 0;
let fail = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) pass++;
  else {
    fail++;
    failures.push(msg);
  }
}

for (const [slug, c] of Object.entries(CASES)) {
  const meta = TP.CALCS.find((x) => x.slug === slug);
  ok(meta && meta.example, `${slug}: lib/tools-page.js에 example 없음`);
  if (!meta || !meta.example) continue;

  const out = strip(T[c.fn](form(c.fields, c.selects)));
  for (const tok of c.tokens) {
    ok(out.includes(tok), `${slug}: 계산 함수 출력에 '${tok}' 없음`);
  }
  for (const v of (c.variants || [])) {
    const vo = strip(T[c.fn](form(v.fields, c.selects)));
    for (const tok of v.tokens) ok(vo.includes(tok), `${slug}: 변형 출력에 '${tok}' 없음`);
  }

  /* 배포된 정적 HTML에 예시 블록과 같은 숫자가 들어 있는지 */
  const htmlPath = path.join(ROOT, 'dist', 'tools', slug, 'index.html');
  ok(fs.existsSync(htmlPath), `${slug}: dist/tools/${slug}/index.html 없음`);
  if (!fs.existsSync(htmlPath)) continue;
  const html = fs.readFileSync(htmlPath, 'utf8');
  ok(html.includes('class="calc-example"'), `${slug}: 정적 계산 예시 블록 없음`);
  ok(html.includes(meta.example.title), `${slug}: 예시 제목이 HTML에 없음`);
  ok(html.includes('class="tool-intro"'), `${slug}: 고유 도입부 없음`);
  for (const [k, v] of meta.example.inputs) {
    ok(html.includes(`<th scope="row">${k}</th><td>${v}</td>`), `${slug}: 입력값 행 없음 — ${k}`);
  }
  for (const [k, v] of meta.example.results) {
    ok(html.includes(`<th scope="row">${k}</th><td><strong>${v}</strong></td>`), `${slug}: 결과 행 없음 — ${k}`);
  }
}

/* 계산기 허브(/tools/)의 문맥 링크에 예시 17종이 모두 걸렸는지 */
const hub = fs.readFileSync(path.join(ROOT, 'dist', 'tools', 'index.html'), 'utf8');
ok(hub.includes('tools-example-links'), '허브: 계산 예시 문맥 링크 목록 없음');
for (const slug of Object.keys(CASES)) {
  const meta = TP.CALCS.find((x) => x.slug === slug);
  ok(hub.includes(`href="/tools/${slug}/">${meta.name} — `), `허브: ${slug} 문맥 링크 없음`);
}

/* 89차 신설 --- 노출 상위 글 본문 중간 '10초 미니 계산' 숫자가 계산기 함수 출력과 같은지.
 * 글을 읽다 말고 계산기로 넘어가는 전환점이라, 글에 적은 숫자가 계산기와 1원이라도
 * 어긋나면 독자가 이탈한다. 같은 입력값을 calc 함수에 넣어 출력 토큰을 대조한다. */
const MINI = [
  {
    post: 'salary-take-home-2026-2027',
    heading: '10초 미니 계산 — 총급여 5,000만원에 식대 20만원을 비과세로 받으면',
    href: '/tools/take_home/',
    runs: [
      { fn: 'calcTakeHome', fields: { salary: '5000', meal: '0', pension: '0', deps: '1', kids: '0', year: '2026' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['348만 3,911원', '346만 9,908원'] },
      { fn: 'calcTakeHome', fields: { salary: '5000', meal: '20', pension: '0', deps: '1', kids: '0', year: '2026' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['353만 3,128원', '351만 9,798원'] }
    ],
    htmlTokens: ['348만 3,911원', '346만 9,908원', '353만 3,128원', '351만 9,798원', '4만 9,890원']
  },
  {
    post: 'tax-payment-card-fee-2026',
    heading: '10초 미니 계산 — 세금 300만원을 신용카드 사용액에 넣으면',
    href: '/tools/card/',
    runs: [
      { fn: 'calcCard', fields: { salary: '5000', kids: '0', credit: '1400', check: '600', market: '0', transit: '120' }, selects: {}, tokens: ['250만 5,000원'] },
      { fn: 'calcCard', fields: { salary: '5000', kids: '0', credit: '1700', check: '600', market: '0', transit: '120' }, selects: {}, tokens: ['295만 5,000원'] }
    ],
    htmlTokens: ['250만 5,000원', '295만 5,000원', '45만원']
  },
  {
    post: 'isa-tax-free-2026-2027',
    heading: '10초 미니 계산 — ISA 만기 3,000만원과 연금계좌 900만원',
    href: '/tools/pension/',
    runs: [
      { fn: 'calcPension', fields: { salary: '5000', saving: '900', irp: '0' }, selects: {}, tokens: ['99만원'] },
      { fn: 'calcPension', fields: { salary: '5000', saving: '600', irp: '300' }, selects: {}, tokens: ['148만 5,000원'] }
    ],
    htmlTokens: ['99만원', '148만 5,000원', '49만 5,000원']
  },
  {
    post: 'four-insurances-rates-2027',
    heading: '10초 미니 계산 — 연봉 3,600만원(월 300만원)이면 4대보험이 얼마나 오르나',
    href: '/tools/take_home/',
    runs: [
      { fn: 'calcTakeHome', fields: { salary: '3600', meal: '0', pension: '0', deps: '1', kids: '0', year: '2026' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['349만 8,258원', '29만 1,521원', '259만 7,104원'] },
      { fn: 'calcTakeHome', fields: { salary: '3600', meal: '0', pension: '0', deps: '1', kids: '0', year: '2027' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['363만 4,094원', '30만 2,841원', '258만 7,021원', '1만 82원'] }
    ],
    htmlTokens: ['29만 1,521원', '30만 2,841원', '349만 8,258원', '363만 4,094원', '259만 7,104원', '258만 7,021원', '1만 82원']
  },
  {
    post: 'severance-vs-retirement-pension-irp-2026',
    heading: '10초 미니 계산 — 퇴직금 5,000만원·근속 10년, 일시금과 연금',
    href: '/tools/severance_tax/',
    runs: [
      { fn: 'calcSeveranceTax', fields: { pay: '5000', years: '10', rate: '0', period: '10' }, selects: { period: 1 }, tokens: ['74만 8,000원', '52만 3,600원', '4,925만 2,000원', '4,947만 6,400원', '22만 4,400원'] }
    ],
    htmlTokens: ['74만 8,000원', '52만 3,600원', '4,925만 2,000원', '4,947만 6,400원', '22만 4,400원']
  },
  {
    post: 'didimdol-vs-newborn-special-loan-2026',
    heading: '10초 미니 계산 — 같은 소득 6,000만원, 시중은행 주담대는 얼마까지',
    href: '/tools/dsr_limit/',
    runs: [
      { fn: 'calcDsrLimit', fields: { income: '6000', existing: '0', rate: '4.30', term: '30', kind: 'variable', region: 'cap', method: 'equal' }, selects: { term: 1, kind: 1, region: 1, method: 1 }, tokens: ['2억 9,172만 7,656원', '7.30%', '4.30%', '3.00%p', '200만원'] }
    ],
    htmlTokens: ['2억 9,172만 7,656원', '7.30%', '4.30%', '3.00%p', '200만원', '2,327만 2,344원']
  },
  {
    post: 'national-pension-premium-10-percent-2027',
    heading: '10초 미니 계산 — 총급여 5,000만원 직장인이면 2027년 월 실수령이 얼마나 줄어드나',
    href: '/tools/take_home/',
    runs: [
      { fn: 'calcTakeHome', fields: { salary: '5000', meal: '0', pension: '0', deps: '1', kids: '0', year: '2026' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['348만 3,911원', '485만 8,692원'] },
      { fn: 'calcTakeHome', fields: { salary: '5000', meal: '0', pension: '0', deps: '1', kids: '0', year: '2027' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['346만 9,908원', '504만 7,353원', '1만 4,003원'] }
    ],
    htmlTokens: ['348만 3,911원', '485만 8,692원', '346만 9,908원', '504만 7,353원', '1만 4,003원']
  },
  {
    post: 'minimum-wage-2027-hourly-monthly',
    heading: '10초 미니 계산 — 최저임금 월급(2,236,300원)을 받다가 그만두면 실업급여는 하루 얼마',
    href: '/tools/unemployment/',
    runs: [
      { fn: 'calcUnemployment', fields: { wage: '223.63', hours: '8', age: 'under50', period: 'y5to10', when: '2027' }, selects: { age: 1, period: 1, when: 1 }, tokens: ['74,543원', '68,480원', '70,568원', '210일', '1,438만 800원'] }
    ],
    htmlTokens: ['74,543원', '68,480원', '70,568원', '210일', '1,438만 800원']
  },
  {
    post: 'year-end-tax-2026-december-checklist',
    heading: '10초 미니 계산 — 고향사랑기부 20만원이면 돌려받는 돈',
    href: '/tools/hometown/',
    runs: [
      { fn: 'calcHometown', fields: { gift: '20', disaster: 'no' }, selects: { disaster: 1 }, tokens: ['14만 4,000원', '4만 4,000원', '6만원', '20만 4,000원', '4,000원'] }
    ],
    htmlTokens: ['14만 4,000원', '4만 4,000원', '6만원', '20만 4,000원', '4,000원']
  },
  {
    post: 'unemployment-benefit-2027-limits-guide',
    heading: '10초 미니 계산 — 월 300만원·8시간·피보험기간 6년이면 2027년 하루 얼마, 총 얼마',
    href: '/tools/unemployment/',
    runs: [
      { fn: 'calcUnemployment', fields: { wage: '300', hours: '8', age: 'under50', period: 'y5to10', when: '2027' }, selects: { age: 1, period: 1, when: 1 }, tokens: ['100,000원', '60,000원', '68,480원', '68,100원', '210일', '1,438만 800원', '70,568원'] },
      { fn: 'calcUnemployment', fields: { wage: '300', hours: '8', age: 'under50', period: 'y5to10', when: '2026' }, selects: { age: 1, period: 1, when: 1 }, tokens: ['66,048원', '1,387만 80원'] }
    ],
    htmlTokens: ['100,000원', '60,000원', '68,480원', '68,100원', '380원', '210일', '1,438만 800원', '1,387만 80원', '51만 720원', '66,048원', '70,568원']
  },
  {
    post: 'pension-savings-irp-tax-credit-2026',
    heading: '10초 미니 계산 — 총급여 5,000만원이면 900만원을 어떻게 나눠 넣어야 하나',
    href: '/tools/pension/',
    runs: [
      { fn: 'calcPension', fields: { salary: '5000', saving: '900', irp: '0' }, selects: {}, tokens: ['99만원', '16.5%', '600만원', '900만원'] },
      { fn: 'calcPension', fields: { salary: '5000', saving: '600', irp: '300' }, selects: {}, tokens: ['148만 5,000원', '900만원'] },
      { fn: 'calcPension', fields: { salary: '6000', saving: '600', irp: '300' }, selects: {}, tokens: ['118만 8,000원', '13.2%'] }
    ],
    htmlTokens: ['99만원', '148만 5,000원', '49만 5,000원', '118만 8,000원', '29만 7,000원', '16.5%', '13.2%']
  },
  {
    post: 'health-insurance-premium-cut-2026',
    heading: '10초 미니 계산 — 퇴직 후 보수월액 400만원이면 지역가입자와 임의계속가입, 36개월에 얼마가 갈리나',
    href: '/tools/health_insurance/',
    runs: [
      { fn: 'calcHealthInsurance', fields: { retire_pay: '400', income: '2400', pension: '1200', biz_income: '0', property: '30000', housing_debt: '0', business: 'no', rent: 'no', housing_kind: 'none', family: 'yes', months: '36', year: '2026' }, selects: { business: 1, rent: 1, housing_kind: 1, family: 1, months: 1, year: 1 }, tokens: ['26만 2,230원', '23만 1,780원', '3만 450원', '944만 280원', '18만 3,020원', '14만 3,800원', '1만 7,975원', '2만 1,250원', '658만 8,720원', '285만 1,560원', '3.595%'] }
    ],
    htmlTokens: ['26만 2,230원', '23만 1,780원', '3만 450원', '944만 280원', '18만 3,020원', '14만 3,800원', '1만 7,975원', '2만 1,250원', '658만 8,720원', '285만 1,560원', '3.595%']
  },
  {
    post: 'monthly-rent-tax-credit-vs-cash-receipt',
    heading: '10초 미니 계산 — 월세 960만원을 현금영수증으로 올리면 세금이 얼마나 줄어드나',
    href: '/tools/card/',
    runs: [
      { fn: 'calcCard', fields: { salary: '5000', kids: '0', credit: '0', check: '960', market: '0', transit: '0' }, selects: {}, tokens: ['290만원', '1,250만원', '960만원', '0원'] },
      { fn: 'calcCard', fields: { salary: '5000', kids: '0', credit: '1250', check: '960', market: '0', transit: '0' }, selects: {}, tokens: ['288만원', '43만 2,000원', '47만 5,200원', '1,250만원', '475만 5,000원'] }
    ],
    htmlTokens: ['290만원', '1,250만원', '960만원', '0원', '288만원', '43만 2,000원', '47만 5,200원', '163만 2,000원']
  },
  {
    post: 'retirement-pension-withdrawal-tax-2027',
    heading: '10초 미니 계산 — 퇴직금 1억원·근속 20년, 일시금과 연금 10년 수령',
    href: '/tools/severance_tax/',
    runs: [
      { fn: 'calcSeveranceTax', fields: { pay: '10000', years: '20', rate: '0', period: '10' }, selects: { period: 1 }, tokens: ['112만원', '11만 2,000원', '123만 2,000원', '9,876만 8,000원', '86만 2,400원', '36만 9,600원', '9,913만 7,600원', '1,200만원', '1,000만원'] }
    ],
    htmlTokens: ['112만원', '11만 2,000원', '123만 2,000원', '9,876만 8,000원', '86만 2,400원', '36만 9,600원', '9,913만 7,600원', '1,200만원', '1,000만원']
  },
  {
    post: 'youth-support-2026-2027-comparison',
    heading: '10초 미니 계산 — 월세 70만원을 내던 청년이 청년월세 월 20만원을 받으면',
    href: '/tools/jeonse_vs_rent/',
    runs: [
      { fn: 'calcJeonse', fields: { deposit: '20000', loan_share: '40', loan_rate: '4.6', guarantee_fee: '0.13', rent: '70', rent_deposit: '2000', save_rate: '3.6', salary: '5500', homes: 'none' }, selects: { homes: 1 }, tokens: ['1,516만 2,240원', '285만 6,000원'] },
      { fn: 'calcJeonse', fields: { deposit: '20000', loan_share: '40', loan_rate: '4.6', guarantee_fee: '0.13', rent: '50', rent_deposit: '2000', save_rate: '3.6', salary: '5500', homes: 'none' }, selects: { homes: 1 }, tokens: ['1,117만 8,240원', '204만원'] }
    ],
    htmlTokens: ['1,516만 2,240원', '1,117만 8,240원', '285만 6,000원', '204만원', '398만 4,000원', '480만원', '81만 6,000원', '2,000만원', '5,500만원']
  },
  {
    post: 'child-tax-credit-childcare-allowance-2026',
    heading: '10초 미니 계산 — 총급여 5,000만원·신용카드 2,200만원이면 자녀 1명이 한도를 얼마나 늘려 주나',
    href: '/tools/card/',
    runs: [
      { fn: 'calcCard', fields: { salary: '5000', kids: '0', credit: '2200', check: '600', market: '0', transit: '120' }, selects: {}, tokens: ['348만원', '기본한도(300만원 이내)', '기본한도 초과분 70만 5,000원', '추가공제(300만원 이내) 48만원'] },
      { fn: 'calcCard', fields: { salary: '5000', kids: '1', credit: '2200', check: '600', market: '0', transit: '120' }, selects: {}, tokens: ['370만 5,000원', '350만원', '20만 5,000원'] },
      { fn: 'calcCard', fields: { salary: '5000', kids: '1', credit: '2500', check: '600', market: '0', transit: '120' }, selects: {}, tokens: ['398만원', '350만원'] }
    ],
    htmlTokens: ['348만원', '370만 5,000원', '22만 5,000원', '398만원', '50만원', '2,200만원', '2,500만원']
  },
  {
    post: 'hometown-donation-2026-2027-tax-credit',
    heading: '10초 미니 계산 — 같은 50만원, 특별재난지역이면 세액공제가 얼마나 커지나',
    href: '/tools/hometown/',
    runs: [
      { fn: 'calcHometown', fields: { gift: '50', disaster: 'no' }, selects: { disaster: 1 }, tokens: ['19만 3,500원', '15만원', '34만 3,500원'] },
      { fn: 'calcHometown', fields: { gift: '50', disaster: 'yes' }, selects: { disaster: 1 }, tokens: ['24만 3,000원', '15만원', '39만 3,000원', '33%'] }
    ],
    htmlTokens: ['19만 3,500원', '34만 3,500원', '24만 3,000원', '39만 3,000원', '4만 9,500원']
  },
  {
    post: 'gift-tax-family-loan-2026-2027',
    heading: '10초 미니 계산 — 3억원을 무이자로 빌리면 바로 증여와 차용증이 얼마나 갈리나',
    href: '/tools/gift_tax/',
    runs: [
      { fn: 'calcGiftTax', fields: { amount: '30000', relation: 'adult_child', prior: '5000', marriage: 'no', rate: '0' }, selects: { relation: 1, marriage: 1 }, tokens: ['133만 8,600원', '4,850만원', '4,716만 1,400원', '1,380만원'] },
      { fn: 'calcGiftTax', fields: { amount: '30000', relation: 'adult_child', prior: '0', marriage: 'no', rate: '0' }, selects: { relation: 1, marriage: 1 }, tokens: ['3,880만원', '0원', '1,380만원', '2억 1,739만 1,304원'] }
    ],
    htmlTokens: ['133만 8,600원', '4,850만원', '4,716만 1,400원', '3,880만원', '2억 1,739만 1,304원']
  },
  {
    post: 'jeonse-loan-bultimmok-vs-bank-2026',
    heading: '10초 미니 계산 — 같은 1억 2,000만원을 2년 빌리면 버팀목이 얼마나 싼가',
    href: '/tools/jeonse_loan/',
    runs: [
      { fn: 'calcJeonseLoan', fields: { type: 'normal', region: 'cap', deposit: '20000', income: '4500', own_income: '4500', asset: '3', kids: '1', bank_rate: '4.63', term: '2' }, selects: { type: 1, region: 1, kids: 1, term: 1 }, tokens: ['2.90%', '1억 2,000만원', '696만원', '1,111만 2,000원', '415만 2,000원', '29만원', '46만 3,000원', '17만 3,000원'] },
      { fn: 'calcJeonseLoan', fields: { type: 'youth', region: 'local', deposit: '20000', income: '3000', own_income: '3000', asset: '3', kids: '0', bank_rate: '4.63', term: '2' }, selects: { type: 1, region: 1, kids: 1, term: 1 }, tokens: ['2.30%', '1억 5,000만원', '690만원', '1,389만원', '699만원'] }
    ],
    htmlTokens: ['2.90%', '696만원', '1,111만 2,000원', '415만 2,000원', '29만원', '46만 3,000원', '17만 3,000원', '2.30%', '690만원', '1,389만원', '699만원']
  },
  {
    post: 'mortgage-refinance-prepayment-fee-2027',
    heading: '10초 미니 계산 — 3억원을 0.5%포인트 낮춰 1년 뒤 갈아타면',
    href: '/tools/refinance/',
    runs: [
      { fn: 'calcRefinance', fields: { balance: '30000', rate_old: '5.1', rate_new: '4.6', fee_rate: '0.75', remain: '24', elapsed: '12', extra: '40' }, selects: {}, tokens: ['150만원', '40만원', '190만원', '12만 5,000원', '15.2개월', '110만원'] },
      { fn: 'calcRefinance', fields: { balance: '30000', rate_old: '5.1', rate_new: '4.6', fee_rate: '0.75', remain: '12', elapsed: '24', extra: '40' }, selects: {}, tokens: ['75만원', '115만원', '9.2개월', '35만원'] },
      { fn: 'calcRefinance', fields: { balance: '30000', rate_old: '5.1', rate_new: '4.6', fee_rate: '0.75', remain: '24', elapsed: '12', extra: '120' }, selects: {}, tokens: ['270만원', '21.6개월', '30만원'] }
    ],
    htmlTokens: ['150만원', '190만원', '12만 5,000원', '15.2개월', '110만원', '75만원', '115만원', '9.2개월', '35만원', '270만원', '21.6개월', '30만원']
  },
  {
    post: 'car-tax-prepayment-january-2027',
    heading: '10초 미니 계산 — 연세액 52만원, 1월과 9월 연납 공제가 얼마나 갈리나',
    href: '/tools/cartax/',
    runs: [
      { fn: 'calcCartax', fields: { annual: '52', when: 'jan' }, selects: { when: 1 }, tokens: ['4.58%', '334일치', '2만 3,790원', '49만 6,210원'] },
      { fn: 'calcCartax', fields: { annual: '52', when: 'mar' }, selects: { when: 1 }, tokens: ['3.77%', '275일치', '1만 9,580원', '50만 420원'] },
      { fn: 'calcCartax', fields: { annual: '52', when: 'jun' }, selects: { when: 1 }, tokens: ['2.50%', '1만 3,000원', '50만 7,000원'] },
      { fn: 'calcCartax', fields: { annual: '52', when: 'sep' }, selects: { when: 1 }, tokens: ['1.25%', '92일치', '6,500원', '51만 3,500원'] }
    ],
    htmlTokens: ['4.58%', '2만 3,790원', '49만 6,210원', '3.77%', '1만 9,580원', '50만 420원', '2.50%', '1만 3,000원', '50만 7,000원', '1.25%', '6,500원', '51만 3,500원']
  },
  {
    post: 'year-end-tax-deduction-limits-2026',
    heading: '10초 미니 계산 — 총급여 5,000만원, 신용 1,400만·체크 600만·대중교통 120만원이면',
    href: '/tools/card/',
    runs: [
      { fn: 'calcCard', fields: { salary: '5000', kids: '0', credit: '1400', check: '600', market: '0', transit: '120' }, selects: {}, tokens: ['250만 5,000원', '1,250만원', '438만원', '187만 5,000원', '한도 적용 전 공제액 250만 5,000원', '300만원', '37만 5,750원', '41만 3,325원'] }
    ],
    htmlTokens: ['250만 5,000원', '1,250만원', '438만원', '187만 5,000원', '37만 5,750원', '41만 3,325원']
  },
  {
    post: 'dual-income-couple-deduction-allocation-2026',
    heading: '10초 미니 계산 — 같은 카드 2,500만원, 남편 8,000만원 카드면 75만원·아내 3,500만원 카드면 243만 7,500원',
    href: '/tools/card/',
    runs: [
      { fn: 'calcCard', fields: { salary: '8000', kids: '0', credit: '2500', check: '0', market: '0', transit: '0' }, selects: {}, tokens: ['75만원', '2,000만원', '375만원', '300만원', '250만원'] },
      { fn: 'calcCard', fields: { salary: '3500', kids: '0', credit: '2500', check: '0', market: '0', transit: '0' }, selects: {}, tokens: ['243만 7,500원', '875만원', '131만 2,500원', '375만원', '300만원'] }
    ],
    htmlTokens: ['75만원', '243만 7,500원', '168만 7,500원', '36만 5,625원', '18만원', '2,000만원', '875만원']
  },
  {
    post: 'dependent-deduction-card-mistakes-2026',
    heading: '10초 미니 계산 — 같은 2,000만원, 남편 카드 75만원 vs 아내 카드 187만 5,000원',
    href: '/tools/card/',
    runs: [
      { fn: 'calcCard', fields: { salary: '6000', kids: '0', credit: '2000', check: '0', market: '0', transit: '0' }, selects: {}, tokens: ['75만원', '1,500만원', '300만원', '225만원'] },
      { fn: 'calcCard', fields: { salary: '3000', kids: '0', credit: '2000', check: '0', market: '0', transit: '0' }, selects: {}, tokens: ['187만 5,000원', '750만원', '112만 5,000원'] },
      { fn: 'calcCard', fields: { salary: '6000', kids: '0', credit: '1000', check: '0', market: '0', transit: '0' }, selects: {}, tokens: ['0원', '500만원', '1,500만원', '1,000만원'] },
      { fn: 'calcCard', fields: { salary: '3000', kids: '0', credit: '1000', check: '0', market: '0', transit: '0' }, selects: {}, tokens: ['37만 5,000원', '750만원', '112만 5,000원'] }
    ],
    htmlTokens: ['75만원', '187만 5,000원', '37만 5,000원', '1,500만원', '750만원', '500만원', '150만원']
  },
  {
    post: 'buy-vs-jeonse-vs-rent-2026',
    heading: '10초 미니 계산 — 매매 6억·전세 3억 6,000만·월세 90만원이면 2년 뒤 어디가 유리한가',
    href: '/tools/buy_vs_rent/',
    runs: [
      { fn: 'calcBuyVsRent', fields: { price: '60000', deposit: '36000', rent_deposit: '3000', rent: '90', cash: '20000', mortgage: '4.3', jeonse_rate: '4.6', save: '3.6', grow: '2', fee: '0.13', salary: '5500', years: '2', first: 'no', payoff: 'amort', ded: '2000', broker: 'yes' }, selects: { years: 1, first: 1, payoff: 1, ded: 1, broker: 1 }, tokens: ['2,867만 2,741원', '2,742만 6,880원', '2,038만 7,360원', '828만 5,381원', '2.1%', '2.7%'] },
      { fn: 'calcBuyVsRent', fields: { price: '60000', deposit: '36000', rent_deposit: '3000', rent: '90', cash: '20000', mortgage: '4.3', jeonse_rate: '4.6', save: '3.6', grow: '2', fee: '0.13', salary: '5500', years: '5', first: 'no', payoff: 'amort', ded: '2000', broker: 'yes' }, selects: { years: 1, first: 1, payoff: 1, ded: 1, broker: 1 }, tokens: ['5,079만 5,059원', '5,042만 8,400원', '6,694만 7,200원'] },
      { fn: 'calcBuyVsRent', fields: { price: '60000', deposit: '36000', rent_deposit: '3000', rent: '90', cash: '20000', mortgage: '4.3', jeonse_rate: '4.6', save: '3.6', grow: '4', fee: '0.13', salary: '5500', years: '2', first: 'no', payoff: 'amort', ded: '2000', broker: 'yes' }, selects: { years: 1, first: 1, payoff: 1, ded: 1, broker: 1 }, tokens: ['405만 1,621원', '2,337만 5,259원'] },
      { fn: 'calcBuyVsRent', fields: { price: '60000', deposit: '36000', rent_deposit: '3000', rent: '90', cash: '20000', mortgage: '4.3', jeonse_rate: '4.6', save: '3.6', grow: '-2', fee: '0.13', salary: '5500', years: '2', first: 'no', payoff: 'amort', ded: '2000', broker: 'yes' }, selects: { years: 1, first: 1, payoff: 1, ded: 1, broker: 1 }, tokens: ['7,648만 741원', '5,609만 3,381원'] }
    ],
    htmlTokens: ['2,867만 2,741원', '2,742만 6,880원', '2,038만 7,360원', '828만 5,381원', '2.1%', '2.7%', '5,079만 5,059원', '5,042만 8,400원', '405만 1,621원', '7,648만 741원']
  },
  {
    post: 'yellow-umbrella-vs-irp-tax-2026',
    heading: '10초 미니 계산 — 사업소득 3,500만원이면 노란우산 600만원 + 연금저축 600만·IRP 300만으로 247만 5,000원',
    href: '/tools/pension/',
    runs: [
      { fn: 'calcPension', fields: { salary: '3500', saving: '900', irp: '0' }, selects: {}, tokens: ['99만원', '16.5%', '600만원', '900만원', '49만 5,000원'] },
      { fn: 'calcPension', fields: { salary: '3500', saving: '600', irp: '300' }, selects: {}, tokens: ['148만 5,000원', '900만원', '300만원'] },
      { fn: 'calcPension', fields: { salary: '8000', saving: '600', irp: '300' }, selects: {}, tokens: ['118만 8,000원', '13.2%'] }
    ],
    htmlTokens: ['99만원', '148만 5,000원', '49만 5,000원', '118만 8,000원', '247만 5,000원', '16.5%', '13.2%']
  },
  {
    post: 'temporary-two-home-capital-gains-2026',
    heading: '10초 미니 계산 — 양도가액 15억원, 취득가액 11억원이면 과세되는 8,000만원의 세금은',
    href: '/tools/capital_gains/',
    runs: [
      { fn: 'calcCapitalGains', fields: { cost: '110000', amount: '150000', expense: '0', hold: '10', reside: '10', mode: 'single' }, selects: { mode: 1 }, tokens: ['4억원', '20.00%', '8,000만원', '80%', '보유 40% + 거주 40%', '6,400만원', '1,600만원', '250만원', '1,350만원', '81만원', '8만 1,000원', '89만 1,000원'] }
    ],
    htmlTokens: ['4억원', '20.00%', '8,000만원', '6,400만원', '1,600만원', '1,350만원', '81만원', '8만 1,000원', '89만 1,000원']
  },
  {
    post: 'donation-tax-credit-2026',
    heading: '10초 미니 계산 — 고향사랑기부 30만원이면 세액공제 16만 500원, 답례품까지 25만 500원',
    href: '/tools/hometown/',
    runs: [
      { fn: 'calcHometown', fields: { gift: '30', disaster: 'no' }, selects: { disaster: 1 }, tokens: ['10만원', '4만 4,000원', '1만 6,500원', '16만 500원', '9만원', '25만 500원', '4만 9,500원'] },
      { fn: 'calcHometown', fields: { gift: '20', disaster: 'no' }, selects: { disaster: 1 }, tokens: ['14만 4,000원', '6만원', '20만 4,000원'] }
    ],
    htmlTokens: ['16만 500원', '4만 4,000원', '1만 6,500원', '9만원', '25만 500원', '4만 9,500원', '14만 4,000원', '20만 4,000원']
  },
  {
    post: 'card-discount-vs-spending-requirement-2026',
    heading: '10초 미니 계산 — 총급여 5,000만원·신용카드 1,500만원이면 소득공제 37만 5,000원',
    href: '/tools/card/',
    runs: [
      { fn: 'calcCard', fields: { salary: '5000', kids: '0', credit: '1500', check: '0', market: '0', transit: '0' }, selects: {}, tokens: ['37만 5,000원', '1,250만원', '5만 6,250원', '6만 1,875원'] },
      { fn: 'calcCard', fields: { salary: '5000', kids: '0', credit: '2000', check: '0', market: '0', transit: '0' }, selects: {}, tokens: ['112만 5,000원', '16만 8,750원', '18만 5,625원'] },
      { fn: 'calcCard', fields: { salary: '5000', kids: '0', credit: '1000', check: '1000', market: '0', transit: '0' }, selects: {}, tokens: ['225만원', '78만 7,500원', '86만 6,250원'] }
    ],
    htmlTokens: ['37만 5,000원', '1,250만원', '5만 6,250원', '6만 1,875원', '112만 5,000원', '16만 8,750원', '18만 5,625원', '225만원', '78만 7,500원', '86만 6,250원']
  },
  {
    post: 'mid-year-resignation-tax-refund-2026',
    heading: '10초 미니 계산 — 퇴직금 3,000만원·근속 5년이면 일시금 퇴직소득세 85만 2,500원',
    href: '/tools/severance_tax/',
    runs: [
      { fn: 'calcSeveranceTax', fields: { pay: '3000', years: '5', rate: '0', period: '10' }, selects: { period: 1 }, tokens: ['500만원', '6,000만원', '3,920만원', '2,080만원', '186만원', '77만 5,000원', '7만 7,500원', '85만 2,500원', '2,914만 7,500원', '59만 6,750원', '25만 5,750원', '2,940만 3,250원'] }
    ],
    htmlTokens: ['500만원', '6,000만원', '3,920만원', '2,080만원', '186만원', '77만 5,000원', '7만 7,500원', '85만 2,500원', '2,914만 7,500원', '59만 6,750원', '25만 5,750원', '2,940만 3,250원']
  },
  {
    post: 'parental-leave-benefit-2026-2027',
    heading: '10초 미니 계산 — 통상임금 400만원이면 혼자 1년 2,310만원, 배우자 6개월 함께 쓰면 3,660만원',
    href: '/tools/parental_leave/',
    runs: [
      { fn: 'calcParentalLeave', fields: { wage: '400', spouse_wage: '400', months: '12', spouse_months: '6', type: 'general' }, selects: { type: 1 }, tokens: ['2,310만원', '1,350만원', '3,660만원', '192만 5,000원', '225만원'] },
      { fn: 'calcParentalLeave', fields: { wage: '450', spouse_wage: '450', months: '6', spouse_months: '6', type: 'six' }, selects: { type: 1 }, tokens: ['4,000만원', '2,000만원', '333만 3,333원'] }
    ],
    htmlTokens: ['2,310만원', '1,350만원', '3,660만원', '4,000만원', '2,000만원', '192만 5,000원', '225만원', '333만 3,333원']
  },
  {
    post: 'wage-total-report-2027-four-insurances',
    heading: '10초 미니 계산 — 연봉 3,900만원이면 2026년 월 실수령 278만 7,507원, 2027년 277만 6,585원',
    href: '/tools/take_home/',
    runs: [
      { fn: 'calcTakeHome', fields: { salary: '3900', meal: '0', pension: '0', deps: '1', kids: '0', year: '2026' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['278만 7,507원', '31만 5,815원', '378만 9,779원', '140만 2,050원', '185만 2,500원'] },
      { fn: 'calcTakeHome', fields: { salary: '3900', meal: '0', pension: '0', deps: '1', kids: '0', year: '2027' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['277만 6,585원', '32만 8,078원', '393만 6,935원', '1만 922원', '195만원', '19만 4,885원'] }
    ],
    htmlTokens: ['278만 7,507원', '31만 5,815원', '378만 9,779원', '277만 6,585원', '32만 8,078원', '393만 6,935원', '1만 922원', '195만원', '19만 4,885원']
  },
  {
    post: 'jeonse-loan-vs-rent-credit-2026',
    heading: '10초 미니 계산 — 전세 2억·대출 40%·4.6%면 2년 1,439만 1,680원, 월세 70만원은 1,516만 2,240원',
    href: '/tools/jeonse_vs_rent/',
    runs: [
      { fn: 'calcJeonse', fields: { deposit: '20000', loan_share: '40', loan_rate: '4.6', guarantee_fee: '0.13', rent: '70', rent_deposit: '2000', save_rate: '3.6', salary: '5500', homes: 'none' }, selects: { homes: 1 }, tokens: ['736만원', '20만 8,000원', '730만 9,440원', '48만 5,760원', '1,439만 1,680원', '1,680만원', '121만 8,240원', '285만 6,000원', '1,516만 2,240원', '77만 560원'] },
      { fn: 'calcJeonse', fields: { deposit: '30000', loan_share: '70', loan_rate: '4.6', guarantee_fee: '0.13', rent: '80', rent_deposit: '3000', save_rate: '3.6', salary: '5500', homes: 'none' }, selects: { homes: 1 }, tokens: ['2,407만 2,960원', '1,776만 3,360원', '630만 9,600원'] }
    ],
    htmlTokens: ['736만원', '20만 8,000원', '730만 9,440원', '48만 5,760원', '1,439만 1,680원', '1,680만원', '121만 8,240원', '285만 6,000원', '1,516만 2,240원', '2,407만 2,960원', '1,776만 3,360원', '630만 9,600원', '77만 560원']
  },
  {
    post: 'capital-gains-deduction-2028',
    heading: '10초 미니 계산 — 8억에 사 16억에 팔고 10년 보유·2년 거주면 2027년 2,209만 3,500원, 2028년 3,441만 3,500원',
    href: '/tools/capital_gains/',
    runs: [
      { fn: 'calcCapitalGains', fields: { cost: '80000', amount: '160000', expense: '0', hold: '10', reside: '2', mode: 'single' }, selects: { mode: 1 }, tokens: ['2,209만 3,500원', '1억 150만원', '9,600만원', '1억 3,350만원', '1억 6,550만원', '2,008만 5,000원', '3,128만 5,000원', '4,295만원', '3,441만 3,500원', '4,724만 5,000원', '48%', '32%', '16%', '25.00%'] },
      { fn: 'calcCapitalGains', fields: { cost: '80000', amount: '160000', expense: '0', hold: '10', reside: '10', mode: 'single' }, selects: { mode: 1 }, tokens: ['480만 1,500원', '1억 6,000만원', '3,750만원', '436만 5,000원', '80%'] }
    ],
    htmlTokens: ['2,209만 3,500원', '3,441만 3,500원', '4,724만 5,000원', '480만 1,500원', '1억 150만원', '9,600만원', '6,400만원', '3,200만원', '1억 6,000만원', '32%', '16%', '80%']
  },
  {
    post: 'credit-score-dsr-loan-rate-2026',
    heading: '10초 미니 계산 — 연소득 5,000만원·4.3%·30년이면 순수 고정형 3억 3,678만 7,805원, 수도권 변동형은 2억 4,310만 6,380원',
    href: '/tools/dsr_limit/',
    runs: [
      { fn: 'calcDsrLimit', fields: { income: '5000', existing: '0', rate: '4.30', term: '30', kind: 'fixed', region: 'cap', method: 'equal' }, selects: { term: 1, kind: 1, region: 1, method: 1 }, tokens: ['3억 3,678만 7,805원', '4.30%', '0.00%p', '2,000만원', '166만 6,667원', '4억 2,098만 4,756원'] },
      { fn: 'calcDsrLimit', fields: { income: '5000', existing: '0', rate: '4.30', term: '30', kind: 'variable', region: 'cap', method: 'equal' }, selects: { term: 1, kind: 1, region: 1, method: 1 }, tokens: ['2억 4,310만 6,380원', '7.30%', '3.00%p', '120만 3,064원', '3억 388만 2,975원'] }
    ],
    htmlTokens: ['3억 3,678만 7,805원', '2억 4,310만 6,380원', '9,368만 1,425원', '166만 6,667원', '2,000만원', '7.30%', '4.30%', '3.00%p', '3억 388만 2,975원']
  },
  {
    post: 'year-end-tax-schedule-2027',
    heading: '10초 미니 계산 — 연금저축 600만원+IRP 300만원이면 총급여 5,000만원은 148만 5,000원, 6,000만원은 118만 8,000원',
    href: '/tools/pension/',
    runs: [
      { fn: 'calcPension', fields: { salary: '5000', saving: '600', irp: '300' }, selects: {}, tokens: ['148만 5,000원', '16.5%', '600만원', '300만원', '900만원'] },
      { fn: 'calcPension', fields: { salary: '6000', saving: '600', irp: '300' }, selects: {}, tokens: ['118만 8,000원', '13.2%', '900만원'] }
    ],
    htmlTokens: ['148만 5,000원', '118만 8,000원', '16.5%', '13.2%', '29만 7,000원', '600만원', '300만원', '900만원']
  },
  {
    post: 'one-home-jeonse-loan-2027',
    heading: '10초 미니 계산 — 연소득 5,000만원·4.6%·30년이면 DSR 40% 상환 여력 2,000만원, 50%는 2,500만원',
    href: '/tools/dsr_limit/',
    runs: [
      { fn: 'calcDsrLimit', fields: { income: '5000', existing: '0', rate: '4.60', term: '30', kind: 'fixed', region: 'cap', method: 'equal' }, selects: { term: 1, kind: 1, region: 1, method: 1 }, tokens: ['3억 2,511만 1,670원', '4억 638만 9,588원', '2,000만원', '2,500만원', '166만 6,667원', '208만 3,333원', '4.60%', '0.00%p'] }
    ],
    htmlTokens: ['2,000만원', '166만 6,667원', '2,500만원', '208만 3,333원', '3억 2,511만 1,670원', '4억 638만 9,588원']
  },
  {
    post: 'health-insurance-dependent-voluntary-2026',
    heading: '10초 미니 계산 — 소득 1,200만원·재산 과표 3억원이면 보수월액 500만원에서 지역 20만 1,230원, 임의계속 20만 3,360원',
    href: '/tools/health_insurance/',
    runs: [
      { fn: 'calcHealthInsurance', fields: { retire_pay: '300', income: '1200', pension: '600', biz_income: '0', property: '30000', housing_debt: '0', business: 'no', rent: 'no', housing_kind: 'none', family: 'yes', months: '36', year: '2026' }, selects: { business: 1, rent: 1, housing_kind: 1, family: 1, months: 1, year: 1 }, tokens: ['20만 1,230원', '12만 2,020원', '7만 9,210원'] },
      { fn: 'calcHealthInsurance', fields: { retire_pay: '500', income: '1200', pension: '600', biz_income: '0', property: '30000', housing_debt: '0', business: 'no', rent: 'no', housing_kind: 'none', family: 'yes', months: '36', year: '2026' }, selects: { business: 1, rent: 1, housing_kind: 1, family: 1, months: 1, year: 1 }, tokens: ['20만 1,230원', '20만 3,360원', '2,130원'] },
      { fn: 'calcHealthInsurance', fields: { retire_pay: '600', income: '1200', pension: '600', biz_income: '0', property: '30000', housing_debt: '0', business: 'no', rent: 'no', housing_kind: 'none', family: 'yes', months: '36', year: '2026' }, selects: { business: 1, rent: 1, housing_kind: 1, family: 1, months: 1, year: 1 }, tokens: ['20만 1,230원', '24만 4,040원', '4만 2,810원'] }
    ],
    htmlTokens: ['12만 2,020원', '7만 9,210원', '20만 1,230원', '20만 3,360원', '2,130원', '24만 4,040원', '4만 2,810원']
  },
  {
    post: '2027-changes-summary',
    heading: '10초 미니 계산 — 연봉 3,000만원이면 2027년 월 실수령 220만 4,159원, 2026년보다 8,711원 줄어든다',
    href: '/tools/take_home/',
    runs: [
      { fn: 'calcTakeHome', fields: { salary: '3000', meal: '0', pension: '0', deps: '1', kids: '0', year: '2026' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['221만 2,871원', '142만 5,000원', '107만 8,500원', '14만 1,715원', '27만원'] },
      { fn: 'calcTakeHome', fields: { salary: '3000', meal: '0', pension: '0', deps: '1', kids: '0', year: '2027' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['220만 4,159원', '150만원', '14만 9,912원', '8,711원', '30만원'] }
    ],
    htmlTokens: ['221만 2,871원', '220만 4,159원', '8,711원', '142만 5,000원', '150만원', '14만 1,715원', '14만 9,912원', '107만 8,500원', '27만원', '30만원']
  },
  {
    post: 'one-house-capital-gains-first-home-2026',
    heading: '10초 미니 계산 — 5억에 사 15억에 팔아 10년 보유·10년 거주하면 480만 1,500원, 거주 2년 미만은 4,390만 1,000원',
    href: '/tools/capital_gains/',
    runs: [
      { fn: 'calcCapitalGains', fields: { cost: '50000', amount: '150000', expense: '0', hold: '10', reside: '10', mode: 'single' }, selects: { mode: 1 }, tokens: ['20.00%', '2억원', '1억 6,000만원', '4,000만원', '3,750만원', '250만원', '436만 5,000원', '43만 6,500원', '480만 1,500원'] },
      { fn: 'calcCapitalGains', fields: { cost: '50000', amount: '150000', expense: '0', hold: '10', reside: '1', mode: 'single' }, selects: { mode: 1 }, tokens: ['4,390만 1,000원', '4,000만원', '20%'] }
    ],
    htmlTokens: ['480만 1,500원', '4,390만 1,000원', '1억 6,000만원', '4,000만원', '3,750만원', '436만 5,000원', '43만 6,500원', '3,909만 9,500원', '20.00%', '2억원']
  },
  {
    post: 'childbirth-parental-allowance-2026-2027',
    heading: '10초 미니 계산 — 통상임금 300만원 부부가 6+6을 6개월씩 쓰면 각 1,700만원, 합산 3,400만원',
    href: '/tools/parental_leave/',
    runs: [
      { fn: 'calcParentalLeave', fields: { wage: '300', spouse_wage: '300', months: '6', spouse_months: '6', type: 'six' }, selects: { type: 1 }, tokens: ['3,400만원', '1,700만원', '283만 3,333원', '250만원', '300만원'] },
      { fn: 'calcParentalLeave', fields: { wage: '300', spouse_wage: '300', months: '12', spouse_months: '0', type: 'general' }, selects: { type: 1 }, tokens: ['2,310만원', '192만 5,000원', '250만원', '200만원', '160만원'] }
    ],
    htmlTokens: ['1,700만원', '283만 3,333원', '3,400만원', '2,310만원', '192만 5,000원', '250만원', '200만원', '160만원']
  },
  {
    post: 'tax-changes-2027-household',
    heading: '10초 미니 계산 — 연금저축 400만원·IRP 300만원이면 총급여 5,000만원은 115만 5,000원, 6,000만원은 92만 4,000원',
    href: '/tools/pension/',
    runs: [
      { fn: 'calcPension', fields: { salary: '5000', saving: '400', irp: '300' }, selects: {}, tokens: ['115만 5,000원', '16.5%', '400만원', '300만원', '700만원', '200만원', '33만원'] },
      { fn: 'calcPension', fields: { salary: '6000', saving: '400', irp: '300' }, selects: {}, tokens: ['92만 4,000원', '13.2%', '26만 4,000원'] }
    ],
    htmlTokens: ['115만 5,000원', '92만 4,000원', '33만원', '26만 4,000원', '16.5%', '13.2%']
  },
  {
    post: 'side-job-freelancer-tax-health-2026',
    heading: '10초 미니 계산 — 소득금액 3,000만원·재산 과표 1억원 이하면 지역가입자 월 20만 3,360원',
    href: '/tools/health_insurance/',
    runs: [
      { fn: 'calcHealthInsurance', fields: { retire_pay: '300', income: '3000', pension: '0', biz_income: '0', property: '0', housing_debt: '0', business: 'no', rent: 'no', housing_kind: 'none', family: 'yes', months: '36', year: '2026' }, selects: { business: 1, rent: 1, housing_kind: 1, family: 1, months: 1, year: 1 }, tokens: ['20만 3,360원', '17만 9,750원', '2만 3,610원', '18만 9,800원', '1만 3,560원'] }
    ],
    htmlTokens: ['20만 3,360원', '17만 9,750원', '2만 3,610원', '18만 9,800원', '1만 3,560원']
  },
  {
    post: 'jeonse-guarantee-hug-hf-sgi-2026',
    heading: '10초 미니 계산 — 전세보증금 2억원이면 버팀목과 시중은행의 2년 이자 차이 415만 2,000원',
    href: '/tools/jeonse_loan/',
    runs: [
      { fn: 'calcJeonseLoan', fields: { type: 'normal', region: 'cap', deposit: '20000', income: '4500', own_income: '4500', asset: '3', kids: '1', bank_rate: '4.63', term: '2' }, selects: { type: 1, region: 1, kids: 1, term: 1 }, tokens: ['2.90%', '1억 2,000만원', '696만원', '1,111만 2,000원', '415만 2,000원', '29만원', '46만 3,000원', '17만 3,000원', '18만원~26만 4,000원'] }
    ],
    htmlTokens: ['2.90%', '696만원', '1,111만 2,000원', '415만 2,000원', '29만원', '46만 3,000원', '17만 3,000원']
  },
  {
    post: 'sme-employment-income-tax-credit-2026',
    heading: '10초 미니 계산 — 연봉 3,000만원 청년이면 산출세액 133만 8,750원의 90%인 120만 4,875원, 4,000만원이면 200만원 한도',
    href: '/tools/take_home/',
    runs: [
      { fn: 'calcTakeHome', fields: { salary: '3000', meal: '0', pension: '0', deps: '1', kids: '0', year: '2026' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['133만 8,750원', '221만 2,871원'] },
      { fn: 'calcTakeHome', fields: { salary: '4000', meal: '0', pension: '0', deps: '1', kids: '0', year: '2026' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['254만 2,500원', '285만 975원'] }
    ],
    htmlTokens: ['133만 8,750원', '120만 4,875원', '254만 2,500원', '228만 8,250원', '200만원', '221만 2,871원', '285만 975원']
  },
  {
    post: 'housing-deduction-2026-comparison',
    heading: '10초 미니 계산 — 전세대출 1억 2,000만원의 연 이자 348만원이면 전세 공제 139만 2,000원, 청약과 합쳐 259만 2,000원',
    href: '/tools/jeonse_loan/',
    runs: [
      { fn: 'calcJeonseLoan', fields: { type: 'normal', region: 'cap', deposit: '20000', income: '5000', own_income: '5000', asset: '3', kids: '1', bank_rate: '4.63', term: '2' }, selects: { type: 1, region: 1, kids: 1, term: 1 }, tokens: ['2.90%', '1억 2,000만원', '348만원', '29만원'] }
    ],
    htmlTokens: ['1억 2,000만원', '348만원', '29만원', '139만 2,000원', '259만 2,000원', '42만 7,680원', '120만원', '400만원']
  },
  {
    post: 'earned-child-tax-credit-2026',
    heading: '10초 미니 계산 — 홑벌이 총급여 1,500만원·자녀 2명이면 469만 2,000원, 맞벌이 3,000만원·자녀 1명이면 265만 7,000원',
    href: '/tools/take_home/',
    runs: [
      { fn: 'calcTakeHome', fields: { salary: '1500', meal: '0', pension: '0', deps: '2', kids: '1', year: '2026' }, selects: { deps: 1, kids: 1, year: 1 }, tokens: ['112만 8,533원'] }
    ],
    htmlTokens: ['469만 2,000원', '265만 7,000원', '132만 8,500원', '112만 8,533원', '269만 2,000원', '200만원', '171만 2,000원', '94만 5,000원']
  },
  {
    post: 'inheritance-tax-deduction-2026-2027',
    heading: '10초 미니 계산 — 성인 자녀에게 1억원 증여하면 485만원, 혼인·출산 공제를 더하면 1억 5,000만원까지 0원',
    href: '/tools/gift_tax/',
    runs: [
      { fn: 'calcGiftTax', fields: { amount: '10000', relation: 'adult_child', prior: '0', marriage: 'no', rate: '0' }, selects: { relation: 1, marriage: 1 }, tokens: ['5,000만원', '500만원', '15만원', '485만원'] },
      { fn: 'calcGiftTax', fields: { amount: '15000', relation: 'adult_child', prior: '0', marriage: 'yes', rate: '0' }, selects: { relation: 1, marriage: 1 }, tokens: ['1억 5,000만원', '0원'] },
      { fn: 'calcGiftTax', fields: { amount: '20000', relation: 'adult_child', prior: '0', marriage: 'no', rate: '0' }, selects: { relation: 1, marriage: 1 }, tokens: ['1억 5,000만원', '2,000만원', '60만원', '1,940만원'] }
    ],
    htmlTokens: ['500만원', '15만원', '485만원', '1억 5,000만원', '1,940만원']
  },
  {
    post: 'newborn-jeonse-loan-vs-guarantee-2026',
    heading: '10초 미니 계산 — 소득 5,000만원·보증금 3억원·자녀 1명이면 신혼부부전용 버팀목 연 2.60%·2억 4,000만원, 시중은행보다 2년 이자 974만 4,000원 적음',
    href: '/tools/jeonse_loan/',
    runs: [
      { fn: 'calcJeonseLoan', fields: { type: 'newlywed', region: 'cap', deposit: '30000', income: '5000', own_income: '5000', asset: '3', kids: '1', bank_rate: '4.63', term: '2' }, selects: { type: 1, region: 1, kids: 1, term: 1 }, tokens: ['2.60%', '2억 4,000만원', '52만원', '92만 6,000원', '1,248만원', '2,222만 4,000원', '974만 4,000원'] }
    ],
    htmlTokens: ['2.60%', '2억 4,000만원', '2,222만 4,000원', '1,248만원', '974만 4,000원', '2.20%', '0.40%포인트']
  },
  {
    post: 'year-end-tax-2026-bulk-service-guide',
    heading: '10초 미니 계산 — 총급여 4,000만원·신용카드 1,500만원이면 소득공제 75만원, 15% 구간이면 12만 3,750원',
    href: '/tools/card/',
    runs: [
      { fn: 'calcCard', fields: { salary: '4000', kids: '0', credit: '1500', check: '0', market: '0', transit: '0' }, selects: {}, tokens: ['75만원', '1,000만원', '11만 2,500원', '12만 3,750원'] },
      { fn: 'calcCard', fields: { salary: '4000', kids: '0', credit: '1400', check: '600', market: '0', transit: '0' }, selects: {}, tokens: ['240만원'] }
    ],
    htmlTokens: ['75만원', '1,000만원', '11만 2,500원', '12만 3,750원', '240만원', '30%']
  }
]
for (const c of MINI) {
  for (const run of c.runs) {
    const out = strip(T[run.fn](form(run.fields, run.selects)));
    for (const tok of run.tokens) ok(out.includes(tok), `${c.post}: 미니 계산 계산기 출력에 '${tok}' 없음`);
  }
  const p = path.join(ROOT, 'dist', c.post, 'index.html');
  ok(fs.existsSync(p), `${c.post}: dist HTML 없음`);
  if (!fs.existsSync(p)) continue;
  const htmlRaw = fs.readFileSync(p, 'utf8');
  const html = htmlRaw.replace(/\u00a0/g, ' '); // 금액 단위는 NBSP로 묶인다(build bindNumberUnits)
  ok(html.includes(c.heading), `${c.post}: '${c.heading}' 제목 없음`);
  ok(html.includes(`href="${c.href}"`), `${c.post}: 미니 계산 계산기 링크 ${c.href} 없음`);
  for (const tok of c.htmlTokens) ok(html.includes(tok), `${c.post}: 미니 계산 숫자 '${tok}' 없음`);
}

console.log(`계산기 정적 예시 검증: ${pass} 통과 · ${fail} 실패`);
if (fail) {
  for (const f of failures.slice(0, 40)) console.log('  ✗ ' + f);
  process.exit(1);
}
