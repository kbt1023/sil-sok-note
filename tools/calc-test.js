#!/usr/bin/env node
/* 계산기 17종 회귀·경계 테스트 (2026-12-19 63차 신설)
 *
 * assets/tools.js를 문서 객체 스텁과 함께 Node vm에서 불러(같은 파일이 module.exports를 제공한다)
 * 각 계산 함수에 빈 값·0·음수·큰 값·경계값을 넣어 ① 예외 없이 결과 HTML을 내는지
 * ② NaN·Infinity·undefined가 찍히지 않는지 ③ 공식 경계에서 값이 맞는지 본다.
 * 실행: node tools/calc-test.js   (실패하면 종료코드 1)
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

// 각 계산기의 입력 칸 이름·기본값·선택지 — dist/tools/*/index.html의 폼에서 뽑은 것과 같은 정의
const SPEC = {
  card: { fn: 'calcCard', fields: { year: '2026', salary: '5000', kids: '0', credit: '1400', check: '600', market: '0', transit: '120', culture: '0' }, selects: { year: ['2026', '2027'] } },
  pension: { fn: 'calcPension', fields: { year: '2026', youth: 'no', salary: '5000', saving: '600', irp: '300', isa: '0', isa_used: '0' }, selects: { year: ['2026', '2027'], youth: ['no', 'yes'] } },
  hometown: { fn: 'calcHometown', fields: { year: '2026', gift: '20', region: 'r12', disaster: 'no' }, selects: { year: ['2026', '2027'], region: ['r12', 'r3', 'r4'], disaster: ['no', 'yes'] } },
  cartax: { fn: 'calcCartax', fields: { annual: '52', when: 'jan' }, selects: { when: ['jan', 'mar', 'jun', 'sep'] } },
  irp: { fn: 'calcIrp', fields: { balance: '12000', year: '1', retire_tax: '123.2' } },
  unemployment: { fn: 'calcUnemployment', fields: { wage: '300', hours: '8', age: 'under50', period: 'y5to10', when: '2027' }, selects: { age: ['under50', 'over50'], period: ['lt1', 'y1to3', 'y3to5', 'y5to10', 'y10'], when: ['2027', '2026'] } },
  jeonse_vs_rent: { fn: 'calcJeonse', fields: { deposit: '20000', loan_share: '40', loan_rate: '4.6', guarantee_fee: '0.13', rent: '70', rent_deposit: '2000', save_rate: '3.6', salary: '5500', homes: 'none' }, selects: { homes: ['none', 'own'] } },
  refinance: { fn: 'calcRefinance', fields: { balance: '30000', rate_old: '5.1', rate_new: '4.6', fee_rate: '0.75', remain: '24', elapsed: '12', extra: '40' } },
  take_home: { fn: 'calcTakeHome', fields: { salary: '5000', meal: '0', pension: '0', deps: '1', kids: '0', year: '2026' }, selects: { deps: ['1', '2', '3', '4', '5', '6', '7', '8'], kids: ['0', '1', '2', '3'], year: ['2026', '2027'] } },
  buy_vs_rent: { fn: 'calcBuyVsRent', fields: { price: '60000', deposit: '36000', rent_deposit: '3000', rent: '90', cash: '20000', mortgage: '4.3', jeonse_rate: '4.6', save: '3.6', grow: '2', fee: '0.13', salary: '5500', years: '2', first: 'no', payoff: 'amort', ded: '2000', broker: 'yes' }, selects: { years: ['2', '5'], first: ['no', 'yes'], payoff: ['amort', 'interest'], ded: ['2000', '1800', '800', '600'], broker: ['yes', 'no'] } },
  health_insurance: { fn: 'calcHealthInsurance', fields: { retire_pay: '400', income: '2400', pension: '1200', biz_income: '0', property: '30000', housing_debt: '0', business: 'no', rent: 'no', housing_kind: 'none', family: 'yes', months: '36', year: '2026' }, selects: { business: ['no', 'yes'], rent: ['no', 'yes'], housing_kind: ['none', 'own', 'rent'], family: ['yes', 'no'], months: ['12', '24', '36'], year: ['2026', '2027'] } },
  jeonse_loan: { fn: 'calcJeonseLoan', fields: { deposit: '20000', income: '4500', own_income: '4500', asset: '3', bank_rate: '4.63', type: 'normal', region: 'cap', kids: '0', term: '2' }, selects: { type: ['normal', 'youth', 'newlywed'], region: ['cap', 'local'], kids: ['0', '1', '2', '3'], term: ['2', '4'] } },
  dsr_limit: { fn: 'calcDsrLimit', fields: { income: '5000', existing: '600', rate: '4.30', term: '30', kind: 'variable', region: 'cap', method: 'equal' }, selects: { term: ['30', '40'], kind: ['variable', 'mixed', 'cycle', 'fixed'], region: ['cap', 'local'], method: ['equal', 'principal'] } },
  severance_tax: { fn: 'calcSeveranceTax', fields: { pay: '10000', years: '20', rate: '0', period: '10' }, selects: { period: ['5', '10', '15', '21'] } },
  parental_leave: { fn: 'calcParentalLeave', fields: { wage: '400', spouse_wage: '400', months: '12', spouse_months: '6', type: 'general' }, selects: { type: ['general', 'six', 'single'] } },
  gift_tax: { fn: 'calcGiftTax', fields: { amount: '30000', prior: '0', rate: '0', relation: 'adult_child', marriage: 'no' }, selects: { relation: ['spouse', 'adult_child', 'minor_child', 'parent', 'other'], marriage: ['no', 'yes'] } },
  capital_gains: { fn: 'calcCapitalGains', fields: { cost: '80000', amount: '160000', expense: '0', hold: '10', reside: '10', mode: 'single' }, selects: { mode: ['single', 'multi'] } }
};

function form(key, override) {
  const spec = SPEC[key];
  const els = {};
  for (const [name, val] of Object.entries(spec.fields)) {
    const v = override && Object.prototype.hasOwnProperty.call(override, name) ? override[name] : val;
    els[name] = { value: v == null ? '' : String(v), tagName: spec.selects && spec.selects[name] ? 'SELECT' : 'INPUT' };
  }
  return { elements: els };
}
const strip = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
let pass = 0;
let fail = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) pass++;
  else { fail++; failures.push(msg); }
}

/* ① 모든 계산기: 기본값은 숫자 결과를 내고, 빈 값·0·음수·아주 큰 값·문자열에도 예외 없이 안전한 문구/결과 */
const BAD = /(NaN|Infinity|undefined|\bnull\b|\[object)/;
for (const key of Object.keys(SPEC)) {
  const spec = SPEC[key];
  let html;
  try { html = T[spec.fn](form(key)); ok(html && html.length > 20, `${key}: 기본 결과 없음`); }
  catch (e) { fail++; failures.push(`${key}: 기본값에서 예외 ${e.message}`); continue; }
  ok(!BAD.test(strip(html)), `${key}: 기본 결과에 NaN/Infinity/undefined (${(strip(html).match(BAD) || [])[0]})`);

  const empty = {};
  for (const n of Object.keys(spec.fields)) empty[n] = spec.selects && spec.selects[n] ? spec.selects[n][0] : '';
  const zeros = {};
  for (const n of Object.keys(spec.fields)) zeros[n] = spec.selects && spec.selects[n] ? spec.selects[n][0] : '0';
  const negs = {};
  for (const n of Object.keys(spec.fields)) negs[n] = spec.selects && spec.selects[n] ? spec.selects[n][0] : '-5';
  const junk = {};
  for (const n of Object.keys(spec.fields)) junk[n] = spec.selects && spec.selects[n] ? spec.selects[n][0] : 'abc';
  const huge = {};
  for (const n of Object.keys(spec.fields)) huge[n] = spec.selects && spec.selects[n] ? spec.selects[n][spec.selects[n].length - 1] : '999999999';
  const cases = { empty, zeros, negs, junk, huge, decimals: Object.fromEntries(Object.keys(spec.fields).map((n) => [n, spec.selects && spec.selects[n] ? spec.selects[n][0] : '1.5'])) };
  for (const [cname, ov] of Object.entries(cases)) {
    try {
      const out = strip(T[spec.fn](form(key, ov)));
      ok(out.length > 0, `${key}/${cname}: 빈 결과`);
      ok(!BAD.test(out), `${key}/${cname}: ${(out.match(BAD) || [])[0]} 표시 — ${out.slice(0, 80)}`);
    } catch (e) { fail++; failures.push(`${key}/${cname}: 예외 ${e.message}`); }
  }
}

/* ② 회귀: 63차에 고친 것 — 연봉 실수령액 부양가족 수가 6·7·8명 선택에서 5명으로 잘리던 문제 */
{
  const row = (deps) => strip(T.calcTakeHome(form('take_home', { salary: '5000', deps: String(deps), kids: '0', year: '2026' })));
  ok(row(5).includes('기본공제(5명)') && row(5).includes('750만원'), 'take_home deps=5 기본공제 750만원');
  ok(row(6).includes('기본공제(6명)') && row(6).includes('900만원'), 'take_home deps=6 기본공제 900만원 — 5명으로 잘림');
  ok(row(7).includes('기본공제(7명)') && row(7).includes('1,050만원'), 'take_home deps=7 기본공제 1,050만원');
  ok(row(8).includes('기본공제(8명)') && row(8).includes('1,200만원'), 'take_home deps=8 기본공제 1,200만원');
  const m5 = row(5).match(/월 실수령액 · \d{4}년 ([0-9,만원]+)/);
  const m8 = row(8).match(/월 실수령액 · \d{4}년 ([0-9,만원]+)/);
  ok(m5 && m8 && m5[1] !== m8[1], 'take_home deps=8이 deps=5보다 실수령이 달라야 한다');
}

/* ②-2 회귀: 139차 — 근로소득세액공제 한도를 소득세법 제59조 제2항의 차등 축소식으로 고침
 * 2023년부터 3,300만→7,000만원 구간 74만→66만원(×0.008), 7,000만→1억 2,000만원 66만→50만원(×0.5),
 * 1억 2,000만원 초과 50만→20만원(×0.5)으로 1원마다 줄어든다. 예전에는 경계에서 단번에 떨어뜨렸다. */
{
  const capOf = (sal) => {
    const row = strip(T.calcTakeHome(form('take_home', { salary: String(sal), deps: '1', kids: '0', year: '2026' })));
    const m = row.match(/근로소득세액공제\(한도 ([^)]+)\)/);
    return m ? m[1] : null;
  };
  ok(capOf(3300) === '74만원', 'take_home 139차 한도: 총급여 3,300만원 74만원');
  ok(capOf(3400) === '73만 2,000원', 'take_home 139차 한도: 3,400만원 73만 2,000원(74만 − 100만×0.008)');
  ok(capOf(4000) === '68만 4,000원', 'take_home 139차 한도: 4,000만원 68만 4,000원(74만 − 700만×0.008)');
  ok(capOf(4300) === '66만원', 'take_home 139차 한도: 4,300만원 66만원(최소)');
  ok(capOf(5000) === '66만원', 'take_home 139차 한도: 5,000만원 66만원');
  ok(capOf(7000) === '66만원', 'take_home 139차 한도: 7,000만원 66만원');
  ok(capOf(7001) === '65만 5,000원', 'take_home 139차 한도: 7,001만원 65만 5,000원(1원당 0.5원)');
  ok(capOf(7032) === '50만원', 'take_home 139차 한도: 7,032만원 50만원(최소)');
  ok(capOf(12001) === '49만 5,000원', 'take_home 139차 한도: 1억 2,001만원 49만 5,000원');
  ok(capOf(12060) === '20만원', 'take_home 139차 한도: 1억 2,060만원 20만원(최소)');
  ok(capOf(13000) === '20만원', 'take_home 139차 한도: 1억 3,000만원 20만원');
  const w7000 = strip(T.calcTakeHome(form('take_home', { salary: '7010', deps: '1', kids: '0', year: '2026' })));
  ok(w7000.includes('7,032만원에 50만원'), 'take_home 139차 경계 안내: 7,010만원은 7,032만원에 50만원 안내');
  ok(!w7000.includes('17만 6,000원 줄어듭니다'), 'take_home 139차 경계 안내: 옛 1원 절벽 문구 없음');
  const w12000 = strip(T.calcTakeHome(form('take_home', { salary: '12010', deps: '1', kids: '0', year: '2026' })));
  ok(w12000.includes('1억 2,060만원에 20만원'), 'take_home 139차 경계 안내: 1억 2,010만원은 1억 2,060만원에 20만원 안내');
  const r4000 = strip(T.calcTakeHome(form('take_home', { salary: '4000', deps: '1', kids: '0', year: '2026' })));
  ok(r4000.includes('285만 975원'), 'take_home 139차 실수령: 4,000만원 2026년 월 285만 975원');
  const r4000b = strip(T.calcTakeHome(form('take_home', { salary: '4000', deps: '1', kids: '0', year: '2027' })));
  ok(r4000b.includes('283만 9,772원'), 'take_home 139차 실수령: 4,000만원 2027년 월 283만 9,772원(고용보험 1.0%)');
}

/* ③ 공식 경계값 */
{
  const p = (o) => strip(T.calcPension(form('pension', o)));
  ok(p({ salary: '5500', saving: '600', irp: '300' }).includes('16.5%'), 'pension 총급여 5,500만원은 16.5%');
  ok(p({ salary: '5501', saving: '600', irp: '300' }).includes('13.2%'), 'pension 총급여 5,501만원은 13.2%');
  ok(p({ salary: '5000', saving: '900', irp: '900' }).includes('900만원 한도 초과'), 'pension 합산 900만원 초과 안내');
  /* 143차: 2027년 1월 1일 시행 소득세법 제59조의3(법률 제22151호) — 청년 퇴직연금계좌 15%(지방소득세 포함 16.5%),
     ISA 전환 추가 인정(전환액의 10%·최대 300만원)은 2027년부터 직전 2개 과세기간에 받은 금액 합계를 차감. */
  const py = (o) => strip(T.calcPension(form('pension', { year: '2027', youth: 'no', salary: '6000', saving: '600', irp: '300', isa: '0', isa_used: '0', ...o })));
  ok(py({ youth: 'yes' }).includes('128만 7,000원'), 'pension 143차: 2027년 청년·총급여 6,000만원 → 연금저축 600만 13.2%(79만 2,000원) + IRP 300만 16.5%(49만 5,000원) = 128만 7,000원');
  ok(py({ youth: 'yes' }).includes('연금저축 공제율(총급여 5,500만원 초과)') && py({ youth: 'yes' }).includes('퇴직연금·IRP 공제율(청년 15%)') && py({ youth: 'yes' }).includes('16.5%'), 'pension 143차: 청년은 계좌별 공제율을 나눠 표시(연금저축 13.2%·IRP 16.5%)');
  ok(py({ youth: 'no' }).includes('118만 8,000원') && !py({ youth: 'no' }).includes('퇴직연금·IRP 공제율(청년 15%)'), 'pension 143차: 2027년 비청년·총급여 6,000만원은 종전 13.2% 118만 8,000원');
  ok(py({ youth: 'no' }).includes('2027년 1월 1일 시행 소득세법 제59조의3(법률 제22151호)') && py({ youth: 'no' }).includes('직전 2개 과세기간에 받은 금액을 뺍니다'), 'pension 143차: 2027년 귀속 안내 문구(청년 15%·ISA 2년 합산)');
  ok(py({ youth: 'yes', salary: '5000' }).includes('148만 5,000원'), 'pension 143차: 총급여 5,500만원 이하 청년은 148만 5,000원 그대로(16.5% 동일)');
  ok(py({ youth: 'yes', salary: '5000' }).includes('ISA 만기 후 60일 안에 연금계좌로 옮기면 전환액의 10%(최대 300만원 · 직전 2개 과세기간에 받은 금액은 차감)'), 'pension 143차: 2027년 ISA 전환 안내에 2년 합산 차감 표시');
  const p26y = strip(T.calcPension(form('pension', { year: '2026', youth: 'yes', salary: '6000', saving: '600', irp: '300' })));
  ok(p26y.includes('118만 8,000원') && p26y.includes('2027년 1월 1일 이후 납입분부터 적용됩니다'), 'pension 143차: 2026년 귀속에 청년을 고르면 종전 공제율 + 2027년부터 적용 경고');
  const pIsa = (o) => py({ youth: 'no', salary: '5000', ...o });
  ok(pIsa({ isa: '3000', isa_used: '0' }).includes('예상 세액공제액 198만원') && pIsa({ isa: '3000', isa_used: '0' }).includes('공제 대상 납입액 1,200만원'), 'pension 143차: ISA 전환 3,000만원 → 추가 인정 300만원, 1,200만원 인정·198만원(148.5만 + 49.5만)');
  ok(pIsa({ isa: '1000', isa_used: '0' }).includes('예상 세액공제액 165만원'), 'pension 143차: ISA 전환 1,000만원 → 전환액의 10% 100만원 추가(165만원)');
  ok(pIsa({ isa: '3000', isa_used: '200' }).includes('예상 세액공제액 165만원') && pIsa({ isa: '3000', isa_used: '200' }).includes('100만원까지만 인정됩니다'), 'pension 143차: 이미 받은 200만원 차감 → 추가 인정 100만원(165만원)');
  ok(pIsa({ isa: '3000', isa_used: '300' }).includes('예상 세액공제액 148만 5,000원') && pIsa({ isa: '3000', isa_used: '300' }).includes('0원까지만 인정됩니다'), 'pension 143차: 300만원을 이미 받았으면 추가 인정 0원(148만 5,000원)');
  const p26isa = strip(T.calcPension(form('pension', { year: '2026', youth: 'no', salary: '5000', saving: '600', irp: '300', isa: '3000', isa_used: '0' })));
  ok(p26isa.includes('예상 세액공제액 198만원'), 'pension 143차: 2026년 귀속도 ISA 전환 추가 인정 300만원을 계산한다');
  const c = (o) => strip(T.calcCard(form('card', { salary: '5000', credit: '0', check: '0', market: '0', transit: '0', ...o })));
  ok(c({ credit: '1250' }).includes('예상 소득공제액 0원'), 'card 총급여 25% 정확히 쓰면 공제 0원');
  ok(!c({ credit: '1251' }).includes('예상 소득공제액 0원'), 'card 25% 초과분부터 공제');
  ok(c({ credit: '5000', kids: '1' }).includes('예상 소득공제액 350만원'), 'card 자녀 1명·총급여 5,000만원 기본한도 350만원(2026 개정)');
  ok(c({ credit: '5000', kids: '2' }).includes('예상 소득공제액 400만원'), 'card 자녀 2명 이상 기본한도 400만원');
  ok(c({ credit: '5000', kids: '3' }).includes('예상 소득공제액 400만원'), 'card 자녀 3명도 2명 이상 한도 400만원');
  ok(c({ salary: '7500', credit: '8000', kids: '1' }).includes('예상 소득공제액 275만원'), 'card 총급여 7,000만원 초과·자녀 1명 275만원');
  ok(c({ salary: '7500', credit: '8000', kids: '2' }).includes('예상 소득공제액 300만원'), 'card 총급여 7,000만원 초과·자녀 2명 이상 300만원');
  ok(c({ salary: '7500', credit: '8000' }).includes('기본한도(250만원 이내)'), 'card 총급여 7,000만원 초과·자녀 0명 기본한도 250만원');
  ok(c({ credit: '1251' }).includes('기본한도(300만원 이내)'), 'card 자녀 0명 기본한도 300만원 그대로');
  /* 142차: 한도 구조를 조문(조특법 제126조의2 제2항·제10항·제11항)대로 고치고 2027년 개정을 반영.
     한도 적용 전 공제액 = 공제율 적용액 − 문턱 차감액. 기본한도를 넘으면 '넘는 금액'과 '추가공제 대상 공제액' 중 작은 금액을
     추가한도(2026년 300만·7,000만원 초과 200만 / 2027년 200만·초과 100만)까지 더한다. */
  // 국세청 연말정산 안내 산식 예시: 총급여 5,000만원, 신용 2,000만·전통시장 1,000만·대중교통 500만 → 712.5만 − 문턱 187.5만 = 712.5만? (아래에서 확인)
  const nts = c({ credit: '2000', market: '1000', transit: '500' });
  ok(nts.includes('예상 소득공제액 600만원'), 'card 142차: 국세청 산식 예시(신용 2,000·전통시장 1,000·대중교통 500) → 기본한도 300 + 추가 300 = 600만원');
  ok(nts.includes('한도 적용 전 공제액 712만 5,000원'), 'card 142차: 한도 적용 전 공제액 712만 5,000원(900만 − 187만 5,000원)');
  ok(nts.includes('기본한도 초과분 412만 5,000원') && nts.includes('추가공제(300만원 이내) 300만원'), 'card 142차: 초과분 412.5만과 추가대상 600만 중 한도 300만');
  ok(c({ credit: '1250', market: '800' }).includes('예상 소득공제액 320만원'), 'card 142차: 신용 1,250만(문턱 꽉)·전통시장 800만 → 320만원(300+20) — 옛 계산은 200만원');
  ok(c({ credit: '1250', market: '1000' }).includes('예상 소득공제액 400만원'), 'card 142차: 신용 1,250만·전통시장 1,000만 → 400만원(300+100) — 옛 계산은 200만원');
  ok(c({ salary: '7500', credit: '8000', market: '3000' }).includes('추가공제(200만원 이내) 200만원'), 'card 142차: 2026년 총급여 7,000만원 초과 추가한도는 200만원');
  ok(c({ salary: '5000', credit: '1400', check: '600', market: '0', transit: '0', culture: '100' }).includes('예상 소득공제액 232만 5,000원'), 'card 142차: 2026년 문화체육 100만(총급여 7,000만원 이하) → 30% 반영 232만 5,000원');
  ok(c({ salary: '7500', credit: '2000', check: '500', culture: '100' }).includes('결제수단 공제율(신용 15%·체크 30%)로 계산합니다'), 'card 142차: 2026년 총급여 7,000만원 초과 문화체육은 별도 30% 없음 안내');
  // 2027년 1월 1일 시행 개정(법률 제22152호): 대중교통 40% 삭제, 추가공제 전통시장·문화체육 200만(초과 100만), 문화체육 30% 소득요건 폐지
  const y27 = (o) => c({ year: '2027', transit: '0', ...o });
  ok(y27({ credit: '2200', check: '600', market: '300', culture: '100' }).includes('예상 소득공제액 450만원'), 'card 2027: 신용 2,200·체크 600·전통시장 300·문화체육 100 → 300 + 150 = 450만원');
  ok(y27({ credit: '2200', market: '800', culture: '300' }).includes('추가공제(200만원 이내) 200만원'), 'card 2027: 총급여 7,000만원 이하 추가한도 200만원');
  ok(y27({ salary: '8000', credit: '3000', market: '300', culture: '100' }).includes('추가공제(100만원 이내) 50만원'), 'card 2027: 총급여 7,000만원 초과 추가한도 100만원');
  ok(y27({ salary: '8000', credit: '3000', check: '500', culture: '100' }).includes('예상 소득공제액 280만원'), 'card 2027: 총급여 7,000만원 초과도 문화체육 30% 적용(3,000×15%+500×30%+100×30%−300=330만 → 250+30=280만)');
  const tr = c({ year: '2027', credit: '1400', check: '600', transit: '120' });
  ok(tr.includes('대중교통의 별도 40% 공제가 없어졌습니다') && tr.includes('예상 소득공제액 202만 5,000원'), 'card 2027: 대중교통 칸은 빼고 계산하고 경고한다(1400×15%+600×30%−187.5=202.5만)');
  ok(c({ year: '2026', credit: '1400', check: '600', transit: '120' }).includes('예상 소득공제액 250만 5,000원'), 'card 2026 기본 예시는 그대로 250만 5,000원');
  const buy = (o) => strip(T.calcBuyVsRent(form('buy_vs_rent', o)));
  ok(buy({ cash: '60000' }).includes('2년 순비용이 가장 낮은 쪽'), 'buy_vs_rent 전액 현금 매수(현금=매매가)도 결과를 낸다 — 63차 회귀');
  ok(buy({ cash: '80000' }).includes('2년 순비용이 가장 낮은 쪽'), 'buy_vs_rent 현금이 매매가보다 많아도 결과를 낸다 — 63차 회귀');
  ok(buy({ price: '10000', deposit: '5000', rent: '50', cash: '20000' }).includes('순비용'), 'buy_vs_rent 저가 주택 전액 현금 매수 — 63차 회귀');
  const h = (g) => strip(T.calcHometown(form('hometown', { gift: String(g) })));
  ok(h(10).includes('세액공제 합계 10만원'), 'hometown 10만원 전액 공제');
  ok(h(20).includes('14만 4,000원'), 'hometown 20만원 44% 구간 = 14만 4,000원');
  ok(h(20.1).includes('14만 4,165원'), 'hometown 20만 1,000원 16.5% 구간');
  ok(h(2000).includes('341만 1,000원') && !h(2000).includes('한도인 2,000만원까지만'), 'hometown 2,000만원은 한도 내라 경고 없음');
  const hOver = h(3000);
  ok(hOver.includes('연간 2,000만원(지역 합산) 한도') && hOver.includes('3,000만원 가운데 한도인 2,000만원까지만'), 'hometown 2,000만원 초과 시 한도 경고 — 64차 회귀');
  ok(hOver.includes('세액공제 합계 341만 1,000원') && hOver.includes('600만원'), 'hometown 초과 입력도 2,000만원까지만 계산');
  /* 143차: 조세특례제한법 제58조 [시행 2027.1.1.] 법률 제22152호 — 2027년 기부분부터 지방우대권역별 차등
     1·2권역 40%·15%(지방세 포함 44%·16.5%), 3권역 10~20만 50%·20만 초과 15%(55%·16.5%), 4권역 50%·25%(55%·27.5%). */
  const hy = (o) => strip(T.calcHometown(form('hometown', { year: '2027', gift: '30', region: 'r12', disaster: 'no', ...o })));
  ok(hy({ gift: '30', region: 'r12' }).includes('16만 500원'), 'hometown 143차: 2027년 1·2권역 30만원 → 16만 500원(2026년과 같음)');
  ok(hy({ gift: '30', region: 'r3' }).includes('17만 1,500원'), 'hometown 143차: 2027년 3권역 30만원 → 10만 + 55%(5.5만) + 16.5%(1.65만) = 17만 1,500원');
  ok(hy({ gift: '30', region: 'r4' }).includes('18만 2,500원'), 'hometown 143차: 2027년 4권역 30만원 → 10만 + 55%(5.5만) + 27.5%(2.75만) = 18만 2,500원');
  ok(hy({ gift: '50', region: 'r4' }).includes('23만 7,500원'), 'hometown 143차: 2027년 4권역 50만원 → 23만 7,500원(행정안전부 예시)');
  ok(hy({ gift: '50', region: 'r3' }).includes('20만 4,500원'), 'hometown 143차: 2027년 3권역 50만원 → 10만 + 5.5만 + 4.95만 = 20만 4,500원');
  ok(hy({ gift: '50', region: 'r12' }).includes('19만 3,500원'), 'hometown 143차: 2027년 1·2권역 50만원 → 19만 3,500원');
  ok(hy({ gift: '20', region: 'r4' }).includes('세액공제 합계 15만 5,000원'), 'hometown 143차: 2027년 4권역 20만원 → 10만 + 55% 5.5만 = 15만 5,000원');
  ok(hy({ gift: '2000', region: 'r4' }).includes('세액공제 합계 560만원'), 'hometown 143차: 2027년 4권역 2,000만원 → 최대 560만원');
  ok(hy({ gift: '2000', region: 'r3' }).includes('세액공제 합계 342만 2,000원'), 'hometown 143차: 2027년 3권역 2,000만원 → 10만 + 5.5만 + 326.7만 = 342만 2,000원');
  ok(hy({ gift: '50', region: 'r4', disaster: 'yes' }).includes('세액공제 합계 25만 4,000원'), 'hometown 143차: 2027년 특별재난지역은 권역과 관계없이 20만원 초과분 33%');
  const h26r4 = strip(T.calcHometown(form('hometown', { year: '2026', gift: '50', region: 'r4', disaster: 'no' })));
  ok(h26r4.includes('19만 3,500원') && h26r4.includes('2026년 기부분 기준입니다'), 'hometown 143차: 2026년 기부분은 권역 선택과 관계없이 전국 동일 19만 3,500원');
  const g = (o) => strip(T.calcGiftTax(form('gift_tax', o)));
  ok(g({ amount: '30000', rate: '0', relation: 'adult_child' }).includes('차용증으로 빌리면 증여세 0원'), 'gift_tax 성인자녀 3억 무이자(차액 1,380만)');
  ok(g({ amount: '1000', rate: '0', relation: 'spouse' }).includes('바로 증여하면 증여세 0원'), 'gift_tax 배우자 1,000만원 비과세');
  const cg = (o) => strip(T.calcCapitalGains(form('capital_gains', o)));
  ok(cg({ cost: '80000', amount: '120000', hold: '10', reside: '10' }).includes('12억원 이하라 1세대 1주택 비과세'), 'capital_gains 12억원 이하 비과세');
  ok(cg({ cost: '80000', amount: '160000', hold: '10', reside: '10' }).includes('장기보유특별공제 80%'), 'capital_gains 보유10·거주10 80%');
  const irp = (y) => strip(T.calcIrp(form('irp', { balance: '12000', year: String(y), retire_tax: '100' })));
  ok(irp(1).includes('1,440만원'), 'irp 1년차 한도 1,440만원(12,000÷10×120%)');
  ok(irp(11).includes('계산식 없음'), 'irp 11년차부터 한도 계산식 없음');
  const un = (o) => strip(T.calcUnemployment(form('unemployment', o)));
  ok(un({ when: '2027' }).includes('68,480원'), 'unemployment 2027 하한 68,480원');
  ok(un({ when: '2027' }).includes('70,568원'), 'unemployment 2027 상한 70,568원(대통령령 제37052호)');
  ok(un({ when: '2027', wage: '450' }).includes('117,614원'), 'unemployment 2027 기초일액 상한 117,614원(10,700×8×1.374)');
  ok(un({ when: '2027', wage: '350' }).includes('70,000원'), 'unemployment 2027 월 350만원 → 60% 70,000원');
  ok(un({ when: '2026' }).includes('68,100원'), 'unemployment 2026 상한 68,100원(부칙 제2조 종전 규정)');
  ok(un({ when: '2026' }).includes('66,048원'), 'unemployment 2026 하한 66,048원');
  ok(un({ hours: '0' }).includes('1시간으로 계산'), 'unemployment hours=0은 1시간으로 막고 경고한다 — 64차 회귀');
  ok(!un({ hours: '0' }).includes('8시간 근로자'), 'unemployment hours=0을 8시간으로 바꿔 읽지 않는다');
  ok(!un({ hours: '' }).includes('1시간으로 계산'), 'unemployment hours 빈 칸은 8시간 기본값(경고 없음)');
  ok(un({ wage: '100', hours: '4', when: '2027' }).includes('34,240원'), 'unemployment 4시간 하한 34,240원(10,700×4×80%)');
  const sev = strip(T.calcSeveranceTax(form('severance_tax', { pay: '10000', years: '20', rate: '0', period: '10' })));
  ok(sev.includes('123만 2,000원'), 'severance_tax 퇴직금 1억·근속 20년 일시금 123만 2,000원');
  const ct = (w) => strip(T.calcCartax(form('cartax', { annual: '52', when: w })));
  ok(ct('jan').includes('4.58%'), 'cartax 1월 연납 4.58%');
  const jl = strip(T.calcJeonseLoan(form('jeonse_loan')));
  ok(/버팀목|자격/.test(jl), 'jeonse_loan 결과 문구');
}

console.log(`계산기 테스트: 통과 ${pass} · 실패 ${fail}`);
if (fail) {
  failures.slice(0, 30).forEach((f) => console.log('  ✗ ' + f));
  process.exit(1);
}
