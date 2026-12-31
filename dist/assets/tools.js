/* 실속노트 계산기 — 페이지의 공식 산식대로 입력값을 바로 계산해 보여 준다.
   자바스크립트가 없으면 각 계산기의 '계산 방법과 근거'와 근거 글 링크만 남는다. */
(function () {
  /* ---------- 숫자 표기 ---------- */

  function comma(n) {
    return Math.round(n)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  // 2505000 → '250만 5,000원', 495000 → '49만 5,000원', 6840 → '6,840원'
  function won(n) {
    n = Math.round(n);
    if (!isFinite(n)) return '—';
    if (n < 0) return '-' + won(-n);
    if (n < 10000) return comma(n) + '원';
    var man = Math.floor(n / 10000);
    var rest = n % 10000;
    return comma(man) + '만' + (rest ? ' ' + comma(rest) + '원' : '원');
  }

  function pct(rate, digits) {
    var v = rate * 100;
    return (digits ? v.toFixed(digits) : String(Math.round(v * 100) / 100)) + '%';
  }

  // 하루 금액은 '68,480원'처럼 쉼표로만 적는다(만 단위로 묶으면 읽기 어렵다).
  function wonDay(n) {
    return comma(Math.round(n)) + '원';
  }

  // 3억원·3억 5,000만원처럼 큰 금액을 읽기 쉽게 적는다.
  function wonBig(n) {
    n = Math.round(n);
    if (!isFinite(n)) return '—';
    if (n < 0) return '-' + wonBig(-n);
    if (n < 100000000) return won(n);
    var eok = Math.floor(n / 100000000);
    var rest = n % 100000000;
    return comma(eok) + '억' + (rest ? ' ' + won(rest) : '원');
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ---------- 입력값 ---------- */

  // 입력 칸은 '만원' 단위다. 비어 있거나 범위를 벗어난 값은 0으로 본다.
  function man(form, name) {
    var el = form.elements[name];
    if (!el) return 0;
    var v = parseFloat(String(el.value).replace(/,/g, ''));
    if (!isFinite(v) || v < 0) return 0;
    return Math.round(v * 10000);
  }

  function pick(form, name, fallback) {
    var el = form.elements[name];
    return el ? el.value : fallback;
  }

  // '년차'·'시간'처럼 만원 단위가 아닌 칸은 그대로 읽는다.
  function num(form, name) {
    var el = form.elements[name];
    if (!el) return 0;
    var v = parseFloat(String(el.value).replace(/,/g, ''));
    return isFinite(v) && v > 0 ? v : 0;
  }

  /* ---------- ① 신용·체크카드 소득공제 ---------- */

  // 2026년 사용분(현행 조특법 제126조의2): 신용 15%·체크 30%·전통시장 40%·대중교통 40%, 총급여 7,000만원 이하 문화체육 30%.
  var CARD_RATES = { credit: 0.15, check: 0.3, culture: 0.3, market: 0.4, transit: 0.4 };
  var CARD_ORDER = ['credit', 'check', 'culture', 'market', 'transit'];
  // 2027년 1월 1일 시행 조특법 제126조의2 개정(법률 제22152호): 제2항 제2호 대중교통 40% 삭제(결제수단 공제율로 흡수),
  // 추가공제는 전통시장 40%·문화체육 30%로 바꾸고 한도 200만원(총급여 7,000만원 초과 100만원).
  var CARD_RATES_2027 = { credit: 0.15, check: 0.3, culture: 0.3, market: 0.4 };
  var CARD_ORDER_2027 = ['credit', 'check', 'culture', 'market'];

  function calcCard(form) {
    var salary = man(form, 'salary');
    // 2026년 사용분부터 자녀가 기본공제 대상이면 기본한도가 자녀 1명 50만원(7,000만원 초과 25만원) 늘어난다.
    // 자녀 3명 이상도 '2명 이상' 한도(7,000만원 이하 400만원·초과 300만원)가 적용된다(제10항, 둘 다 해에서 같다).
    var kids = Math.min(9, Math.round(num(form, 'kids')));
    // 142차: 고른 해의 조문으로 계산한다. 2026년 사용분은 2027년 2월 연말정산에 그대로 적용되고,
    // 2027년 사용분부터 12월 22일 공포된 개정(제126조의2 [시행 2027.1.1.] 법률 제22152호)이 적용된다.
    var year = pick(form, 'year', '2026') === '2027' ? '2027' : '2026';
    var transitIn = man(form, 'transit');
    var cultureIn = man(form, 'culture');
    // 2026년 문화체육 30%는 총급여 7,000만원 이하만 별도 구분한다(초과자는 결제수단 공제율로 계산).
    var cultureEligible = year === '2027' || salary <= 70000000;
    var use = {
      credit: man(form, 'credit'),
      check: man(form, 'check'),
      market: man(form, 'market'),
      transit: year === '2026' ? transitIn : 0,
      culture: cultureEligible ? cultureIn : 0
    };
    var total = use.credit + use.check + use.market + use.transit + use.culture;
    if (!salary || !total) {
      return '<p class="calc-placeholder">총급여와 카드 사용액을 넣으면 소득공제액과 세율 구간별 절세액을 계산합니다.</p>';
    }

    var rates = year === '2026' ? CARD_RATES : CARD_RATES_2027;
    var order = year === '2026' ? CARD_ORDER : CARD_ORDER_2027;

    var threshold = salary * 0.25;
    var rawDeduction = 0;
    order.forEach(function (k) {
      rawDeduction += use[k] * rates[k];
    });

    // 문턱(최저사용금액)은 공제율이 낮은 결제 수단부터 채운다(제2항 제6호).
    var need = threshold;
    var subtracted = 0;
    order.forEach(function (k) {
      var take = Math.min(use[k], need);
      subtracted += take * rates[k];
      need -= take;
    });

    if (need > 0) {
      return (
        '<p class="calc-big"><span>예상 소득공제액</span><strong>0원</strong></p>' +
        '<p class="calc-warn">카드 사용액이 총급여의 25% 문턱에 ' +
        won(need) +
        ' 모자랍니다. 문턱을 넘지 못하면 소득공제는 0원입니다.</p>' +
        '<dl class="calc-rows"><div><dt>최저사용금액(총급여 25%)</dt><dd>' +
        won(threshold) +
        '</dd></div><div><dt>넣은 사용액 합계</dt><dd>' +
        won(total) +
        '</dd></div></dl>' +
        '<p class="calc-tip">문턱까지 남은 금액은 공제율이 낮은 신용카드로 채우는 것이 계산상 유리합니다. 문턱을 넘긴 뒤의 결제는 체크카드·현금영수증(30%)이 낫습니다.</p>'
      );
    }

    // 한도 적용 전 공제액 = 공제율 적용액 − 문턱 차감액 (제2항).
    var beforeLimit = Math.max(0, rawDeduction - subtracted);

    var baseLimit =
      salary <= 70000000
        ? kids >= 2
          ? 4000000
          : kids === 1
            ? 3500000
            : 3000000
        : kids >= 2
          ? 3000000
          : kids === 1
            ? 2750000
            : 2500000;

    // 추가공제(제11항): 기본한도를 초과하는 금액과 추가공제 대상 공제액 중 작은 금액을 더한다.
    // 추가공제 대상과 한도는 해마다 다르다 —
    // 2026년: 전통시장·대중교통(+총급여 7,000만원 이하 문화체육) 공제액, 한도 300만원(7,000만원 초과 200만원).
    // 2027년: 전통시장·문화체육 공제액, 한도 200만원(7,000만원 초과 100만원).
    var extraGross =
      year === '2026'
        ? use.market * 0.4 + use.transit * 0.4 + use.culture * 0.3
        : use.market * 0.4 + use.culture * 0.3;
    var extraCap =
      year === '2026'
        ? salary <= 70000000
          ? 3000000
          : 2000000
        : salary <= 70000000
          ? 2000000
          : 1000000;
    var extraLabel = year === '2026' ? '전통시장·대중교통·문화체육' : '전통시장·문화체육';

    var capped = Math.min(beforeLimit, baseLimit);
    var over = Math.max(0, beforeLimit - baseLimit);
    var added = Math.min(over, extraGross, extraCap);
    var deduction = capped + added;

    var rows = [
      ['최저사용금액(총급여 25%)', won(threshold)],
      ['공제율 적용 전 계산', won(rawDeduction)],
      ['문턱 차감액', '−' + won(subtracted)],
      ['한도 적용 전 공제액', won(beforeLimit)],
      [
        '기본한도(' + won(baseLimit) + ' 이내' + (kids ? ' · 자녀 ' + (kids >= 2 ? '2명 이상' : '1명') : '') + ')',
        won(capped)
      ]
    ];
    if (over > 0) {
      rows.push(['기본한도 초과분', won(over)]);
      rows.push([extraLabel + ' 추가공제(' + won(extraCap) + ' 이내)', won(added)]);
    }

    var html =
      '<p class="calc-big"><span>예상 소득공제액</span><strong>' +
      won(deduction) +
      '</strong></p>' +
      '<dl class="calc-rows">' +
      rows
        .map(function (r) {
          return '<div><dt>' + esc(r[0]) + '</dt><dd>' + r[1] + '</dd></div>';
        })
        .join('') +
      '</dl>';

    if (year === '2027' && transitIn > 0) {
      html +=
        '<p class="calc-warn">2027년 사용분부터 대중교통의 별도 40% 공제가 없어졌습니다(조특법 제126조의2 제2항 제2호 삭제). 대중교통을 신용카드로 냈다면 신용카드 칸에, 체크카드·현금영수증으로 냈다면 체크카드 칸에 합쳐 넣으세요. 위 대중교통 칸의 ' +
        won(transitIn) +
        '은 2027년 계산에서 빼고 계산했습니다.</p>';
    }
    if (year === '2026' && salary > 70000000 && cultureIn > 0) {
      html +=
        '<p class="calc-warn">총급여 7,000만원이 넘으면 2026년 사용분의 문화체육 사용분은 30% 별도 구분이 없어 결제수단 공제율(신용 15%·체크 30%)로 계산합니다. 문화체육 칸을 비우고 해당 결제수단 칸에 합쳐 넣으세요.</p>';
    }
    if (year === '2027') {
      html +=
        '<p class="calc-tip">2027년 사용분 기준입니다 — 대중교통 40% 폐지로 결제수단 공제율(신용 15%·체크 30%)이 되고, 추가공제는 전통시장·문화체육(한도 200만원·총급여 7,000만원 초과 100만원)으로 바뀝니다. 문화체육 30%는 총급여 7,000만원 이하 조건이 없어집니다. 2027년 2월 연말정산은 2026년 칸으로 보세요.</p>';
    }
    if (over > 0 && added >= extraCap && added < over) {
      html +=
        '<p class="calc-tip">' +
        extraLabel +
        ' 추가한도(' +
        won(extraCap) +
        ')를 다 채웠습니다. 추가공제는 기본한도와 별도로 이 한도까지만 더 받습니다.</p>';
    } else if (over === 0) {
      html +=
        '<p class="calc-tip">한도 적용 전 공제액(' +
        won(beforeLimit) +
        ')이 기본한도(' +
        won(baseLimit) +
        ') 안에 들어 한도에 걸리지 않았습니다. 한도를 넘으면 ' +
        extraLabel +
        ' 공제액을 추가한도(' +
        won(extraCap) +
        ')까지 더 받습니다.</p>';
    }
    if (kids > 0) {
      html +=
        '<p class="calc-tip">자녀 ' +
        (kids >= 2 ? '2명 이상' : '1명') +
        '을 기본공제 대상으로 보고 기본한도 ' +
        won(baseLimit) +
        '을 적용했습니다. 자녀가 실제로 기본공제 대상인지(' +
        (year === '2027' ? '2027년 소득분부터 소득금액 300만원 또는 총급여 750만원 이하' : '소득금액 100만원 또는 총급여 500만원 이하') +
        ')는 부양가족 인적공제 글의 표로 확인하세요.</p>';
    }

    // 소득공제는 과세표준을 줄이는 제도라, 실제 절세액은 적용 세율만큼만 줄어든다.
    var taxRates = [0.06, 0.15, 0.24, 0.35, 0.38, 0.4, 0.42, 0.45];
    html +=
      '<table class="calc-table"><caption>세율 구간별 예상 절세액</caption><thead><tr><th scope="col">과세표준 구간 세율</th><th scope="col">소득세 감소</th><th scope="col">지방소득세 포함</th></tr></thead><tbody>' +
      taxRates
        .map(function (r) {
          return (
            '<tr><td>' +
            pct(r) +
            '</td><td>' +
            won(deduction * r) +
            '</td><td>' +
            won(deduction * r * 1.1) +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table>' +
      '<p class="calc-tip">실제 절세액은 본인의 과세표준 구간에 따라 위 표에서 하나를 고르면 됩니다. 소득공제라서 공제액 전부가 세금에서 빠지는 것은 아닙니다.</p>';
    return html;
  }

  /* ---------- ② 연금저축·IRP 세액공제 ---------- */

  var PENSION_LIMIT = 9000000;
  var PENSION_SAVING_LIMIT = 6000000;

  function calcPension(form) {
    var salary = man(form, 'salary');
    var saving = man(form, 'saving');
    var irp = man(form, 'irp');
    var isa = man(form, 'isa');
    var isaUsed = man(form, 'isa_used');
    if (!salary) {
      return '<p class="calc-placeholder">총급여와 납입액을 넣으면 세액공제액을 계산합니다.</p>';
    }
    // 143차: 2027년 1월 1일 시행 소득세법 제59조의3(법률 제22151호) —
    // ① 종합소득이 있는 대통령령으로 정하는 청년의 퇴직연금계좌 납입액은 소득과 관계없이 15%(지방소득세 포함 16.5%),
    //    연금저축계좌 납입액은 청년이어도 종전 공제율(16.5%·13.2%) 그대로다.
    // ② ISA 전환금액 추가 인정(전환액의 10%·최대 300만원)은 직전 2개 과세기간에 이 호로 공제받은 금액 합계를 300만원에서 뺀다.
    var year = pick(form, 'year', '2026') === '2027' ? '2027' : '2026';
    var youth = year === '2027' && pick(form, 'youth', 'no') === 'yes';
    var baseRate = salary <= 55000000 ? 0.165 : 0.132;
    var savingRate = baseRate;
    var irpRate = youth ? 0.165 : baseRate;
    var savingOk = Math.min(saving, PENSION_SAVING_LIMIT);
    var irpOk = Math.min(irp, Math.max(0, PENSION_LIMIT - savingOk));
    var eligible = savingOk + irpOk;
    var paid = saving + irp;
    var unused = Math.max(0, PENSION_LIMIT - eligible);
    // ISA 전환 추가 인정: 전환액의 10%와 (300만원 − 이미 받은 금액) 중 작은 금액.
    var isaCap = Math.max(0, 3000000 - isaUsed);
    var isaExtra = isa > 0 ? Math.min(isa * 0.1, isaCap) : 0;
    var refund = savingOk * savingRate + irpOk * irpRate + isaExtra * baseRate;

    var html =
      '<p class="calc-big"><span>예상 세액공제액</span><strong>' +
      won(refund) +
      '</strong></p>' +
      '<dl class="calc-rows">' +
      (youth
        ? '<div><dt>연금저축 공제율(' +
          (salary <= 55000000 ? '총급여 5,500만원 이하' : '총급여 5,500만원 초과') +
          ')</dt><dd>' +
          pct(savingRate, 1) +
          ' (지방소득세 포함)</dd></div>' +
          '<div><dt>퇴직연금·IRP 공제율(청년 15%)</dt><dd>' +
          pct(irpRate, 1) +
          ' (지방소득세 포함)</dd></div>'
        : '<div><dt>적용 공제율(' +
          (salary <= 55000000 ? '총급여 5,500만원 이하' : '총급여 5,500만원 초과') +
          ')</dt><dd>' +
          pct(baseRate, 1) +
          ' (지방소득세 포함)</dd></div>') +
      '<div><dt>연금저축 인정액</dt><dd>' +
      won(savingOk) +
      (saving > PENSION_SAVING_LIMIT ? ' <span class="calc-mark">연금저축 단독 한도 600만원</span>' : '') +
      '</dd></div>' +
      '<div><dt>IRP 인정액</dt><dd>' +
      won(irpOk) +
      (irp > irpOk ? ' <span class="calc-mark">합산 900만원 한도 초과</span>' : '') +
      '</dd></div>' +
      (isa > 0
        ? '<div><dt>ISA 전환 추가 인정액</dt><dd>' +
          won(isaExtra) +
          ' <span class="calc-mark">전환액의 10%</span></dd></div>'
        : '') +
      '<div><dt>공제 대상 납입액</dt><dd>' +
      won(eligible + isaExtra) +
      ' / 낸 돈 ' +
      won(paid + isa) +
      '</dd></div></dl>';

    if (isa > 0 && isaUsed > 0 && isa * 0.1 > isaCap) {
      html +=
        '<p class="calc-tip">ISA 전환 추가 인정은 300만원 한도라서 이미 받은 ' +
        won(isaUsed) +
        '을 빼면 ' +
        won(isaCap) +
        '까지만 인정됩니다. 전환액의 10%는 ' +
        won(isa * 0.1) +
        '입니다.</p>';
    }
    if (year === '2026' && pick(form, 'youth', 'no') === 'yes') {
      html +=
        '<p class="calc-warn">청년 퇴직연금계좌 15% 세액공제는 2027년 1월 1일 이후 납입분부터 적용됩니다. 2026년 귀속은 소득 구간 공제율(' +
        pct(baseRate, 1) +
        ')로 계산했습니다.</p>';
    }
    if (saving > PENSION_SAVING_LIMIT && irp === 0) {
      html +=
        '<p class="calc-warn">연금저축에 ' +
        won(saving) +
        '을 넣어도 600만원까지만 인정됩니다. 초과분 ' +
        won(Math.min(saving - PENSION_SAVING_LIMIT, 3000000)) +
        '을 IRP로 옮기면 세액공제가 ' +
        won(Math.min(saving - PENSION_SAVING_LIMIT, 3000000) * irpRate) +
        ' 늘어납니다.</p>';
    }
    if (unused > 0) {
      html +=
        '<p class="calc-tip">900만원 한도까지 ' +
        won(unused) +
        '이 남아 있습니다. ' +
        (youth
          ? '퇴직연금계좌(IRP)로 넣으면 최대 ' +
            won(unused * irpRate) +
            '을 더 돌려받습니다(청년 15%, 지방소득세 포함 ' +
            pct(irpRate, 1) +
            ').'
          : '더 넣으면 ' +
            won(unused * baseRate) +
            '을 더 돌려받습니다. 연금저축 600만원을 먼저 채우고 IRP에 넣는 순서가 중도 인출에 유리합니다.') +
        '</p>';
    } else {
      html +=
        '<p class="calc-tip">900만원 한도를 모두 채웠습니다. ISA 만기 후 60일 안에 연금계좌로 옮기면 전환액의 10%(최대 300만원' +
        (year === '2027' ? ' · 직전 2개 과세기간에 받은 금액은 차감' : '') +
        ')가 한 번 더 인정됩니다.</p>';
    }
    html +=
      '<p class="calc-note-inline">' +
      (year === '2027'
        ? '2027년 귀속(2028년 초 연말정산) 기준입니다. 2027년 1월 1일 시행 소득세법 제59조의3(법률 제22151호): 청년의 퇴직연금계좌 납입액은 소득과 관계없이 15%(지방소득세 포함 16.5%)이고, ISA 전환 추가 인정은 직전 2개 과세기간에 받은 금액을 뺍니다. 청년의 나이 등 기준은 대통령령에서 정할 사항으로 아직 공포 전입니다(정부안 만 15~34세).'
        : '12월 31일까지 금융사 마감 전 입금분이 그해 귀속입니다. 납입 시점이 아니라 연간 합계로 계산합니다. 적용 연도를 2027년 귀속으로 바꾸면 청년 퇴직연금 15%와 ISA 전환 2년 합산을 반영합니다.') +
      '</p>' +
      '<p class="calc-src">근거: <a href="/pension-savings-irp-tax-credit-2026/">연금저축·IRP 900만원 세액공제</a> · 소득세법 제59조의3</p>';
    return html;
  }

  /* ---------- ③ 고향사랑기부 세액공제·답례품 ---------- */

  function calcHometown(form) {
    var rawGift = man(form, 'gift');
    var disaster = pick(form, 'disaster', 'no') === 'yes';
    if (!rawGift) {
      return '<p class="calc-placeholder">기부액을 넣으면 세액공제액과 답례품을 함께 계산합니다.</p>';
    }
    // 143차: 조세특례제한법 제58조 [시행 2027.1.1.] (2026. 12. 22. 공포, 법률 제22152호) — 2027년 1월 1일 이후 기부분부터
    // 10만원 초과분 공제율이 지방우대권역에 따라 갈린다. 1·2권역 40%·15%(지방소득세 포함 44%·16.5%),
    // 3권역 10~20만원 50%·20만원 초과 15%(55%·16.5%), 4권역 50%·25%(55%·27.5%). 특별재난지역은 20만원 초과분 30%(33%).
    var year = pick(form, 'year', '2026') === '2027' ? '2027' : '2026';
    var region = pick(form, 'region', 'r12');
    if (region !== 'r3' && region !== 'r4') region = 'r12';
    var overLimit = rawGift > 20000000;
    var gift = overLimit ? 20000000 : rawGift;
    var first = Math.min(gift, 100000);
    var second = Math.max(0, Math.min(gift, 200000) - 100000);
    var third = Math.max(0, gift - 200000);
    var secondRate = year === '2027' && region !== 'r12' ? 0.55 : 0.44;
    var thirdRate = disaster ? 0.33 : year === '2027' && region === 'r4' ? 0.275 : 0.165;
    var credit = first + second * secondRate + third * thirdRate;
    var reward = gift * 0.3;
    var totalBack = credit + reward;
    var net = gift - totalBack;

    var html =
      '<p class="calc-big"><span>세액공제 + 답례품</span><strong>' +
      won(totalBack) +
      '</strong></p>' +
      (overLimit
        ? '<p class="calc-warn">고향사랑기부금은 개인당 연간 2,000만원(지역 합산) 한도입니다. 입력한 ' +
          won(rawGift) +
          ' 가운데 한도인 2,000만원까지만 계산했습니다. 한도를 넘는 금액은 기부할 수 없습니다.</p>'
        : '') +
      '<dl class="calc-rows">' +
      '<div><dt>10만원까지(전액)</dt><dd>' +
      won(first) +
      '</dd></div>' +
      '<div><dt>10만원 초과 20만원까지(' +
      pct(secondRate) +
      ')</dt><dd>' +
      won(second * secondRate) +
      '</dd></div>' +
      '<div><dt>20만원 초과분(' +
      (disaster ? '특별재난지역 33%' : pct(thirdRate)) +
      ')</dt><dd>' +
      won(third * thirdRate) +
      '</dd></div>' +
      '<div><dt>세액공제 합계</dt><dd>' +
      won(credit) +
      '</dd></div>' +
      '<div><dt>답례품(기부액의 30% 한도)</dt><dd>' +
      won(reward) +
      '</dd></div></dl>' +
      '<p class="calc-tip">' +
      (net > 0
        ? '실제 부담은 ' + won(net) + '입니다. '
        : '돌아오는 금액이 낸 돈보다 ' + won(-net) + ' 많습니다. ') +
      (gift > 200000
        ? '20만원을 넘는 금액은 ' + pct(thirdRate) + '만 공제되어 효율이 떨어집니다.'
        : '20만원까지가 가장 효율이 높은 구간입니다.') +
      '</p>' +
      '<p class="calc-note-inline">' +
      (year === '2027'
        ? '2027년 기부분 기준입니다(2028년 초 연말정산). 조세특례제한법 제58조 [시행 2027.1.1.] 법률 제22152호: 지방우대권역별 10만원 초과 20만원까지·20만원 초과분 공제율(지방소득세 포함)은 1·2권역 44%·16.5%, 3권역 55%·16.5%, 4권역 55%·27.5%입니다. 지자체별 권역 지정 시행령은 아직 확인되지 않았습니다.'
        : '2026년 기부분 기준입니다. 2027년 1월 1일 이후 기부분은 기부 지역의 지방우대권역에 따라 10만원 초과분 공제율이 달라집니다(1·2권역 44%·16.5%, 3권역 55%·16.5%, 4권역 55%·27.5%, 지방소득세 포함). 적용 연도를 2027년으로 바꾸면 지역별 공제율로 계산합니다.') +
      '</p>' +
      '<p class="calc-src">근거: <a href="/hometown-donation-2026-2027-tax-credit/">고향사랑기부제 2026~2027</a> · 조세특례제한법 제58조</p>';
    return html;
  }

  /* ---------- ④ 자동차세 연납 할인 ---------- */

  var CART_TABLE = {
    jan: { label: '1월(1.16~2.1)', days: 334, rate: (334 / 365) * 0.05, note: '연세액 전체에 334일치 적용' },
    mar: { label: '3월(3.16~31)', days: 275, rate: (275 / 365) * 0.05, note: '4월 1일~12월 31일 275일치 적용' },
    jun: { label: '6월(6.16~30)', days: 183, rate: 0.025, note: '제2기분(7~12월분)에만 5% 적용' },
    sep: { label: '9월(9.16~30)', days: 92, rate: 0.0125, note: '제2기분에 92일치 적용' }
  };

  function calcCartax(form) {
    var annual = man(form, 'annual');
    var when = pick(form, 'when', 'jan');
    var row = CART_TABLE[when] || CART_TABLE.jan;
    if (!annual) {
      return '<p class="calc-placeholder">연세액을 넣으면 시기별 공제액과 납부액을 계산합니다.</p>';
    }
    var discount = Math.floor((annual * row.rate) / 10) * 10; // 10원 미만은 버린다(글의 표와 같은 기준)
    var pay = annual - discount;

    var html =
      '<p class="calc-big"><span>' +
      esc(row.label) +
      ' 연납 시 납부액</span><strong>' +
      won(pay) +
      '</strong></p>' +
      '<dl class="calc-rows">' +
      '<div><dt>연세액</dt><dd>' +
      won(annual) +
      '</dd></div>' +
      '<div><dt>공제율(연 5% 이자율을 남은 기간에 적용)</dt><dd>' +
      pct(row.rate, 2) +
      ' · ' +
      row.note +
      '</dd></div>' +
      '<div><dt>공제액</dt><dd>−' +
      won(discount) +
      '</dd></div></dl>' +
      '<p class="calc-tip">1월에 낼수록 공제가 큽니다. 6월·9월 연납은 제2기분 세액에만 적용되어 연세액 기준으로는 2.5%·1.25% 수준입니다.</p>' +
      '<p class="calc-note-inline">2027년 1월분 공제율을 확정한 행정안전부 공고는 2026년 12월 13일 기준 확인되지 않아 현행 시행령(지방세법 제128조·시행령 제125조)으로 계산했습니다. 지자체 고지서 금액과 다를 수 있습니다.</p>' +
      '<p class="calc-src">근거: <a href="/car-tax-prepayment-january-2027/">자동차세 1월 연납 계산과 신청</a></p>';
    return html;
  }

  /* ---------- ⑤ IRP 연금수령 감면·연금수령한도 ---------- */

  function calcIrp(form) {
    var balance = man(form, 'balance');
    var year = Math.max(1, Math.round(num(form, 'year')));
    var tax = man(form, 'retire_tax');
    if (!balance) {
      return '<p class="calc-placeholder">계좌 평가액을 넣으면 올해 연금수령한도와 퇴직소득세 감면액을 계산합니다.</p>';
    }

    // 한도 = 평가액 ÷ (11 − 연금수령연차) × 120%. 11년차부터는 계산식이 없다.
    var ratio = year <= 10 ? 1.2 / (11 - year) : null;
    var limit = ratio === null ? balance : balance * ratio;
    var limitOverBalance = ratio !== null && limit >= balance;
    var cut = year <= 10 ? 0.3 : year <= 20 ? 0.4 : 0.5;
    var saved = tax * cut;

    var html =
      '<p class="calc-big"><span>' +
      year +
      '년차 연금수령한도</span><strong>' +
      won(limit) +
      '</strong></p>' +
      '<dl class="calc-rows">' +
      '<div><dt>계좌 평가액</dt><dd>' +
      won(balance) +
      '</dd></div>' +
      '<div><dt>연금수령연차</dt><dd>' +
      year +
      '년차</dd></div>' +
      '<div><dt>한도 비율</dt><dd>' +
      (ratio === null ? '계산식 없음(잔액까지)' : pct(ratio, 0) + ' (÷ ' + (11 - year) + ' × 120%)') +
      '</dd></div>' +
      '<div><dt>퇴직소득세 감면율</dt><dd>' +
      pct(cut, 0) +
      (year <= 10 ? ' (10년 이하)' : year <= 20 ? ' (11~20년차)' : ' (21년차 이후)') +
      '</dd></div>';
    if (tax > 0) {
      html +=
        '<div><dt>감면액</dt><dd>−' +
        won(saved) +
        '</dd></div>' +
        '<div><dt>감면 후 퇴직소득세</dt><dd>' +
        won(tax - saved) +
        '</dd></div>';
    }
    html += '</dl>';

    if (limitOverBalance) {
      html +=
        '<p class="calc-tip">' +
        year +
        '년차에는 계산상 한도(' +
        won(limit) +
        ')가 계좌 잔액을 넘으므로, 잔액 ' +
        won(balance) +
        '까지 연금으로 받을 수 있습니다.</p>';
    } else if (ratio !== null) {
      html +=
        '<p class="calc-tip">이 금액을 넘겨 인출하면 초과분만 연금외수령으로 보아 퇴직소득세 100%가 부과되고 감면은 없습니다. 올해는 ' +
        won(limit) +
        '까지가 감면 대상입니다.</p>';
    } else {
      html += '<p class="calc-tip">11년차부터는 연금수령한도 계산식을 적용하지 않아 계좌 잔액까지 연금으로 받을 수 있습니다.</p>';
    }
    html +=
      '<p class="calc-note-inline">감면은 그 해에 실제로 연금으로 받은 금액의 비율만큼 적용됩니다. 이 계산은 퇴직소득세 전액을 연금으로 받는다고 가정한 값입니다. 세액공제 받은 개인 납입금과 운용수익에는 연금소득세 3.3~5.5%가 따로 붙습니다.</p>' +
      '<p class="calc-src">근거: <a href="/retirement-pension-withdrawal-tax-2027/">퇴직연금 수령 — 30·40·50% 감면과 연금수령한도</a> · 소득세법 제129조·시행령 제40조의2</p>';
    return html;
  }

  /* ---------- ⑥ 실업급여(구직급여) 예상 수급액 ---------- */

  // 고용보험법 별표 1: 이직일 현재 50세 미만 / 50세 이상·장애인
  var BENEFIT_DAYS = {
    lt1: { label: '1년 미만', under: 120, over: 120 },
    y1to3: { label: '1~3년', under: 150, over: 180 },
    y3to5: { label: '3~5년', under: 180, over: 210 },
    y5to10: { label: '5~10년', under: 210, over: 240 },
    y10: { label: '10년 이상', under: 240, over: 270 }
  };

  function calcUnemployment(form) {
    var wage = man(form, 'wage');
    // 빈 칸은 8시간으로 보되, 0·음수 시간을 8시간으로 바꿔 읽지 않고 1시간으로 막는다.
    var hoursEl = form.elements.hours;
    var hoursRaw = hoursEl ? parseFloat(String(hoursEl.value).replace(/,/g, '')) : NaN;
    var hours = isFinite(hoursRaw) ? Math.min(24, Math.max(1, hoursRaw)) : 8;
    var hoursClamped = isFinite(hoursRaw) && hoursRaw < 1;
    var over50 = pick(form, 'age', 'under50') === 'over50';
    var period = BENEFIT_DAYS[pick(form, 'period', 'y5to10')] || BENEFIT_DAYS.y5to10;
    var is2027 = pick(form, 'when', '2027') === '2027';
    if (!wage) {
      return '<p class="calc-placeholder">월평균 임금을 넣으면 2027년 기준 하루 지급액과 예상 총액을 계산합니다.</p>';
    }

    var minWage = is2027 ? 10700 : 10320;
    var minBase = minWage * hours;
    var minDaily = Math.floor(minBase * 0.8);
    // 2027년 1월 1일 시행 고용보험법 시행령 제68조 제1항(대통령령 제37052호): 상한 = 최저임금×8시간×1.374배
    // 10,700×8×1.374 = 117,614.4 → 117,614원, 그 60% = 70,568원. 2026년 이직자는 종전 113,500원·68,100원(부칙 제2조).
    var capBase = is2027 ? Math.floor(minWage * 8 * 1.374) : 113500;
    var capDaily = is2027 ? Math.floor(capBase * 0.6) : 68100;

    var avgDaily = Math.round(wage / 30);
    var base = Math.min(avgDaily, capBase);
    var floored = base < minBase;
    if (floored) base = minBase;
    var sixty = Math.floor(base * 0.6);
    var daily = sixty;
    if (daily > capDaily) daily = capDaily;
    var raised = daily < minDaily;
    if (raised) daily = minDaily;

    var days = over50 ? period.over : period.under;
    var total = daily * days;
    var reversal = minDaily > capDaily;

    var html =
      '<p class="calc-big"><span>예상 구직급여 총액</span><strong>' +
      won(total) +
      '</strong></p>' +
      '<dl class="calc-rows">' +
      '<div><dt>1일 평균임금(월 임금 ÷ 30)</dt><dd>' +
      wonDay(avgDaily) +
      '</dd></div>' +
      '<div><dt>기초일액' +
      (avgDaily > capBase ? '(상한 ' +
          comma(capBase) +
          '원 적용)' : floored ? '(최저기초일액 적용)' : '') +
      '</dt><dd>' +
      wonDay(base) +
      '</dd></div>' +
      '<div><dt>60% 금액</dt><dd>' +
      wonDay(sixty) +
      '</dd></div>' +
      '<div><dt>' +
      (is2027 ? '2027년' : '2026년') +
      ' 하한·상한</dt><dd>' +
      wonDay(minDaily) +
      ' / ' +
      wonDay(capDaily) +
      '</dd></div>' +
      '<div><dt>1일 구직급여일액</dt><dd>' +
      wonDay(daily) +
      (raised ? ' <span class="calc-mark">하한 적용</span>' : daily === capDaily ? ' <span class="calc-mark">상한 적용</span>' : '') +
      '</dd></div>' +
      '<div><dt>소정급여일수(' +
      esc(period.label) +
      ' · ' +
      (over50 ? '50세 이상·장애인' : '50세 미만') +
      ')</dt><dd>' +
      days +
      '일</dd></div></dl>';

    if (hoursClamped) {
      html +=
        '<p class="calc-warn">1일 소정근로시간은 1시간 이상이어야 해서 1시간으로 계산했습니다. 실제 근로시간을 넣어 다시 계산하세요.</p>';
    }

    if (reversal) {
      html +=
        '<p class="calc-warn">' +
        (is2027 ? '2027년' : '2026년') +
        '에는 하한 ' +
        wonDay(minDaily) +
        '이 상한 ' +
        wonDay(capDaily) +
        '보다 ' +
        comma(minDaily - capDaily) +
        '원 높습니다. 고용보험법 제46조 제2항에 따라 하한을 지급하므로, ' +
        hours +
        '시간 근로자는 임금 수준과 관계없이 하루 ' +
        wonDay(daily) +
        '을 받습니다.</p>';
    }

    html +=
      '<p class="calc-tip">예상 총액은 하루 지급액 × 소정급여일수입니다. 실제 수급은 7일 대기와 실업인정일 수에 따라 달라지고, 이직일 다음 날부터 12개월 안에 받아야 합니다. 잔여 소정급여일수의 1/2 이상을 남기고 재취업하면 조기재취업수당을 따로 받을 수 있습니다.</p>' +
      '<p class="calc-note-inline">' +
      (is2027
        ? '2027년 1월 1일 이후 이직 기준입니다. 고용보험법 시행령 제68조 제1항(대통령령 제37052호, 2026. 12. 31. 공포, 2027. 1. 1. 시행)이 상한을 최저임금×8시간×1.374배로 바꿔 기초일액 상한 117,614원, 하루 상한 70,568원이 적용됩니다. 이 영 시행 전에 이직한 사람은 종전 상한 68,100원입니다(부칙 제2조).'
        : '2026년 12월 31일 이전 이직 기준(하한 66,048원·상한 68,100원)입니다. 2027년 1월 1일 이후 이직하면 하한 68,480원, 상한 70,568원이 적용됩니다.') +
      '</p>' +
      '<p class="calc-src">근거: <a href="/unemployment-benefit-2027-limits-guide/">실업급여 2027년 — 하한·상한과 소정급여일수</a> · 고용보험법 제45조·제46조·제50조·별표 1</p>';
    return html;
  }

  /* ---------- ⑦ 전세 vs 월세 2년 총비용·절세 ---------- */

  // 예금 이자에는 이자소득세 15.4%가 붙으므로 기회비용은 세후로 계산한다.
  var DEPOSIT_TAX = 0.154;
  var RENT_CAP_YEAR = 10000000; // 월세 세액공제 대상 월세액 연 1,000만원(2026년 귀속)

  // 전세대출 소득공제는 소득공제라서, 절세액은 한계세율을 곱한 만큼이다.
  // 총급여로 과세표준 구간을 어림한다(지방소득세 10% 포함).
  function marginalRate(salary) {
    if (salary <= 55000000) return 0.165;
    if (salary <= 80000000) return 0.264;
    return 0.385;
  }

  function rentCreditRate(salary) {
    if (salary <= 55000000) return 0.17; // 총급여 5,500만원 이하(종합소득 4,500만원 이하)
    if (salary <= 80000000) return 0.15; // 총급여 8,000만원 이하
    return 0;
  }

  // 한 조건에서 2년 실질 총비용을 계산한다. 24개월 누적 그래프용으로 월별 값도 돌려준다.
  function jeonseScenario(opt) {
    var loan = opt.deposit * opt.share;
    var equity = opt.deposit - loan;
    var interestY = loan * opt.loanRate;
    var feeY = loan * opt.feeRate;
    var oppJY = equity * opt.saveRate * (1 - DEPOSIT_TAX);
    // 전세자금대출 원리금 상환액의 40%, 연 400만원 한도(청약 공제와 합산). 무주택 요건을 못 갖추면 0원.
    var dedJY = opt.nohome ? Math.min(interestY * 0.4, 4000000) : 0;
    var creditJY = dedJY * marginalRate(opt.salary);
    var costJY = interestY + feeY + oppJY - creditJY;

    var rentY = opt.rent * 12;
    var oppRY = opt.rentDeposit * opt.saveRate * (1 - DEPOSIT_TAX);
    var rRate = opt.nohome ? rentCreditRate(opt.salary) : 0;
    var creditRY = Math.min(rentY, RENT_CAP_YEAR) * rRate;
    var costRY = rentY + oppRY - creditRY;

    return {
      loan: loan,
      equity: equity,
      interest2: interestY * 2,
      fee2: feeY * 2,
      oppJ2: oppJY * 2,
      dedJY: dedJY,
      creditJ2: creditJY * 2,
      grossJ2: (interestY + feeY + oppJY) * 2,
      costJ2: costJY * 2,
      rent2: rentY * 2,
      oppR2: oppRY * 2,
      creditR2: creditRY * 2,
      grossR2: (rentY + oppRY) * 2,
      rentRate: rRate,
      creditRY: creditRY,
      rentCapHit: rentY > RENT_CAP_YEAR,
      costR2: costRY * 2,
      monthJ: costJY / 12,
      monthR: costRY / 12
    };
  }

  // 24개월 누적 비용. 세액공제·소득공제 절세는 연말정산 뒤(12·24개월)에 한 번에 반영한다.
  function cumulative(monthCost, creditYear) {
    var pts = [];
    for (var m = 0; m <= 24; m++) {
      var v = monthCost * m;
      if (m >= 12) v -= creditYear;
      if (m >= 24) v -= creditYear;
      pts.push(v < 0 ? 0 : v);
    }
    return pts;
  }

  function jeonseChart(a) {
    var max = Math.max(a.costJ2, a.costR2, 1);
    var w = 250;
    var jw = Math.max(4, Math.round((w * a.costJ2) / max));
    var rw = Math.max(4, Math.round((w * a.costR2) / max));
    var jHi = a.costJ2 <= a.costR2 ? ' is-hi' : '';
    var rHi = a.costR2 < a.costJ2 ? ' is-hi' : '';
    var man = function (n) {
      return comma(n / 10000) + '만원';
    };
    return (
      '<figure class="calc-chart">' +
      '<figcaption>2년 실질 총비용</figcaption>' +
      '<svg viewBox="0 0 420 132" role="img" aria-label="전세 2년 실질 총비용 ' +
      esc(man(a.costJ2)) +
      ', 월세 ' +
      esc(man(a.costR2)) +
      '">' +
      '<text class="cc-label" x="0" y="30">전세</text>' +
      '<rect class="cc-track" x="52" y="12" width="' +
      w +
      '" height="28" rx="6"/>' +
      '<rect class="cc-bar' +
      jHi +
      '" x="52" y="12" width="' +
      jw +
      '" height="28" rx="6"/>' +
      '<text class="cc-value" x="' +
      (52 + jw + 10) +
      '" y="31">' +
      esc(man(a.costJ2)) +
      '</text>' +
      '<text class="cc-label" x="0" y="88">월세</text>' +
      '<rect class="cc-track" x="52" y="70" width="' +
      w +
      '" height="28" rx="6"/>' +
      '<rect class="cc-bar' +
      rHi +
      '" x="52" y="70" width="' +
      rw +
      '" height="28" rx="6"/>' +
      '<text class="cc-value" x="' +
      (52 + rw + 10) +
      '" y="89">' +
      esc(man(a.costR2)) +
      '</text>' +
      '<text class="cc-axis" x="52" y="124">월 환산 ' +
      esc(man(a.costJ2 / 24)) +
      ' / ' +
      esc(man(a.costR2 / 24)) +
      '</text>' +
      '</svg></figure>'
    );
  }

  // 24개월 누적 손익 그래프. 두 선이 뒤집히면 그 개월을 짚어 준다.
  function jeonseLine(a) {
    var j = cumulative(a.grossJ2 / 24, a.creditJ2 / 2);
    var r = cumulative(a.grossR2 / 24, a.creditR2 / 2);
    var max = Math.max(j[24], r[24], 1);
    var x0 = 40;
    var x1 = 400;
    var y0 = 150;
    var y1 = 22;
    var X = function (m) {
      return x0 + ((x1 - x0) * m) / 24;
    };
    var Y = function (v) {
      return y0 - ((y0 - y1) * v) / max;
    };
    var path = function (arr) {
      return arr
        .map(function (v, m) {
          return X(m).toFixed(1) + ',' + Y(v).toFixed(1);
        })
        .join(' ');
    };
    // 어느 달에 누적 우열이 바뀌는지 찾는다.
    var cross = null;
    for (var m = 1; m <= 24; m++) {
      var d0 = j[m - 1] - r[m - 1];
      var d1 = j[m] - r[m];
      if (d0 === 0) continue;
      if (d0 * d1 < 0) {
        cross = m - 1 + Math.abs(d0) / (Math.abs(d0) + Math.abs(d1));
        break;
      }
    }
    var labels = [0, 6, 12, 18, 24]
      .map(function (m) {
        return '<text class="cc-axis" x="' + X(m).toFixed(1) + '" y="168" text-anchor="middle">' + (m === 0 ? '계약' : m + '개월') + '</text>';
      })
      .join('');
    var crossMark = '';
    if (cross !== null) {
      crossMark =
        '<circle class="cc-dot" cx="' +
        X(cross).toFixed(1) +
        '" cy="' +
        Y((j[Math.round(cross)] + r[Math.round(cross)]) / 2).toFixed(1) +
        '" r="4.5"/>';
    }
    return (
      '<figure class="calc-chart">' +
      '<figcaption>24개월 누적 실질비용 — 연말정산 환급은 12·24개월에 반영</figcaption>' +
      '<svg viewBox="0 0 420 180" role="img" aria-label="24개월 누적 실질비용 비교 선 그래프">' +
      '<text class="cc-axis" x="0" y="' +
      (y1 + 4) +
      '">' +
      esc(comma(max / 10000)) +
      '만</text>' +
      '<text class="cc-axis" x="0" y="' +
      (y0 + 4) +
      '">0</text>' +
      '<line class="cc-grid" x1="' +
      x0 +
      '" y1="' +
      y1 +
      '" x2="' +
      x1 +
      '" y2="' +
      y1 +
      '"/>' +
      '<line class="cc-grid" x1="' +
      x0 +
      '" y1="' +
      y0 +
      '" x2="' +
      x1 +
      '" y2="' +
      y0 +
      '"/>' +
      '<polyline class="cc-line is-jeonse" points="' +
      path(j) +
      '"/>' +
      '<polyline class="cc-line is-rent" points="' +
      path(r) +
      '"/>' +
      crossMark +
      labels +
      '<text class="cc-legend is-jeonse" x="40" y="14">전세</text>' +
      '<text class="cc-legend is-rent" x="88" y="14">월세</text>' +
      '</svg></figure>'
    );
  }

  function calcJeonse(form) {
    var dep = man(form, 'deposit');
    var share = Math.min(1, Math.max(0, num(form, 'loan_share') / 100));
    var loanRate = Math.min(0.2, Math.max(0, num(form, 'loan_rate') / 100));
    var feeRate = Math.min(0.01, Math.max(0, num(form, 'guarantee_fee') / 100));
    var rent = man(form, 'rent');
    var rentDep = man(form, 'rent_deposit');
    var saveRate = Math.min(0.15, Math.max(0, num(form, 'save_rate') / 100));
    var salary = man(form, 'salary');
    var nohome = pick(form, 'homes', 'none') === 'none';

    if (!dep || !rent) {
      return '<p class="calc-placeholder">전세보증금과 월세액을 넣으면 세제혜택까지 반영한 2년 실질 총비용을 비교합니다.</p>';
    }

    var opt = {
      deposit: dep,
      share: share,
      loanRate: loanRate,
      feeRate: feeRate,
      rent: rent,
      rentDeposit: rentDep,
      saveRate: saveRate,
      salary: salary,
      nohome: nohome
    };
    var a = jeonseScenario(opt);
    var diff = a.costR2 - a.costJ2; // +면 전세가 유리
    var winner = diff > 0 ? '전세' : diff < 0 ? '월세' : '같음';
    var absDiff = Math.abs(diff);
    var manWon = function (n) {
      return won(Math.round(n));
    };

    var head =
      '<p class="calc-big"><span>2년 실질 총비용 차이</span><strong>' +
      (diff === 0 ? '두 조건이 같습니다' : winner + '가 ' + manWon(absDiff) + ' 유리') +
      '</strong></p>' +
      '<p class="calc-sub">전세 ' +
      manWon(a.costJ2) +
      ' · 월세 ' +
      manWon(a.costR2) +
      ' · 월 ' +
      manWon(absDiff / 24) +
      ' 차이</p>';

    var rowsJ =
      '<div><dt>전세대출 이자(2년)</dt><dd>' +
      manWon(a.interest2) +
      '</dd></div>' +
      '<div><dt>보증료(2년)</dt><dd>' +
      manWon(a.fee2) +
      '</dd></div>' +
      '<div><dt>자기자본 ' +
      manWon(a.equity) +
      '의 예금 기회비용(세후)</dt><dd>' +
      manWon(a.oppJ2) +
      '</dd></div>' +
      '<div><dt>전세대출 원리금 40% 소득공제 절세</dt><dd>' +
      (a.creditJ2 ? '−' + manWon(a.creditJ2) : a.loan === 0 ? '0원(대출 없음)' : '0원(무주택 요건 미충족)') +
      '</dd></div>' +
      '<div><dt><strong>전세 2년 합계</strong></dt><dd><strong>' +
      manWon(a.costJ2) +
      '</strong></dd></div>';

    var rowsR =
      '<div><dt>월세 24개월</dt><dd>' +
      manWon(a.rent2) +
      '</dd></div>' +
      '<div><dt>월세보증금 ' +
      manWon(rentDep) +
      '의 예금 기회비용(세후)</dt><dd>' +
      manWon(a.oppR2) +
      '</dd></div>' +
      '<div><dt>월세 세액공제(' +
      (a.rentRate ? pct(a.rentRate, 0) : '0%') +
      ', 2년)</dt><dd>' +
      (a.creditR2 ? '−' + manWon(a.creditR2) : '0원(요건 미충족)') +
      '</dd></div>' +
      '<div><dt><strong>월세 2년 합계</strong></dt><dd><strong>' +
      manWon(a.costR2) +
      '</strong></dd></div>';

    var html =
      head +
      '<div class="calc-grid2">' +
      '<dl class="calc-rows"><div class="is-head"><dt>전세</dt><dd>대출 ' +
      pct(share, 0) +
      ' · 금리 ' +
      (loanRate * 100).toFixed(1) +
      '%</dt></div>' +
      rowsJ +
      '</dl>' +
      '<dl class="calc-rows"><div class="is-head"><dt>월세</dt><dd>월 ' +
      manWon(rent) +
      ' · 보증금 ' +
      manWon(rentDep) +
      '</dt></div>' +
      rowsR +
      '</dl></div>' +
      jeonseChart(a) +
      jeonseLine(a);

    // 월세 손익분기: 이 조건과 같아지는 월세액을 구한다.
    var be = null;
    if (a.rentRate > 0) {
      var capMonth = RENT_CAP_YEAR / 12;
      var m1 = (a.costJ2 - a.oppR2) / (24 * (1 - a.rentRate));
      if (m1 <= capMonth) be = m1;
      else be = (a.costJ2 - a.oppR2 + 2 * RENT_CAP_YEAR * a.rentRate) / 24;
    } else {
      be = (a.costJ2 - a.oppR2) / 24;
    }
    if (be < 0) be = 0;
    var near = Math.abs(be - rent) < 1000;

    html +=
      '<p class="calc-tip">같은 전세 조건과 2년 총비용이 같아지는 월세는 <strong>월 ' +
      manWon(be) +
      '</strong>입니다. 지금 월세(' +
      manWon(rent) +
      ')가 그보다 ' +
      (near
        ? '같아 두 조건이 비슷합니다.'
        : be > rent
        ? manWon(be - rent) + ' 낮아 월세가 유리합니다.'
        : manWon(rent - be) + ' 높아 전세가 유리합니다.') +
      '</p>';

    // 시나리오 비교: 금리·예금금리·월세가 움직이면 우열이 바뀌는지.
    var scenarios = [
      ['지금 조건', {}],
      ['전세대출 금리 +1%p', { loanRate: loanRate + 0.01 }],
      ['예금금리 +1%p', { saveRate: saveRate + 0.01 }],
      ['월세 5% 오르면', { rent: rent * 1.05 }]
    ];
    var sRows = scenarios
      .map(function (sc) {
        var o = {};
        for (var k in opt) o[k] = opt[k];
        for (var k2 in sc[1]) o[k2] = sc[1][k2];
        var s = jeonseScenario(o);
        var d = s.costR2 - s.costJ2;
        var w = Math.abs(d) < 10000 ? '비슷함' : (d > 0 ? '전세' : '월세') + ' ' + comma(Math.abs(d) / 10000) + '만원';
        return (
          '<tr><td>' +
          esc(sc[0]) +
          '</td><td>' +
          manWon(s.costJ2) +
          '</td><td>' +
          manWon(s.costR2) +
          '</td><td>' +
          w +
          '</td></tr>'
        );
      })
      .join('');
    html +=
      '<table class="calc-table"><caption>조건이 바뀌면 어느 쪽이 유리한가 (2년 실질 총비용)</caption><thead><tr><th scope="col">시나리오</th><th scope="col">전세</th><th scope="col">월세</th><th scope="col">유리한 쪽</th></tr></thead><tbody>' +
      sRows +
      '</tbody></table>';

    if (!nohome) {
      html +=
        '<p class="calc-warn">12월 31일 현재 1주택 이상이면 전세대출 소득공제와 월세 세액공제를 모두 받을 수 없습니다(무주택 세대 요건). 이 계산은 두 혜택을 0원으로 두었습니다.</p>';
    } else if (a.rentCapHit) {
      html +=
        '<p class="calc-tip">월세가 연 ' +
        manWon(RENT_CAP_YEAR) +
        '을 넘어, 넘는 금액은 세액공제 대상에서 빠졌습니다. 2027년 1월 1일 이후 내는 월세부터는 한도가 1,400만원으로 올라 공제가 더 커집니다.</p>';
    }
    html +=
      '<p class="calc-note-inline">전세대출 소득공제는 원리금 상환액의 40%(연 400만원 한도)를 소득에서 빼 주는 제도라, 절세액은 총급여로 어림한 한계세율(' +
      pct(marginalRate(salary), 1) +
      ', 지방소득세 포함)을 곱해 계산했습니다. 이자는 만기일시상환(원금 상환 없음)을 가정했고, 기회비용은 예금 이자소득세 15.4%를 뺀 세후 값입니다. 전세보증금 반환보증 보증료율은 HUG 0.097~0.211% 범위에서 넣으세요.</p>' +
      '<p class="calc-src">근거: <a href="/jeonse-loan-vs-rent-credit-2026/">전세대출 이자 vs 월세 세액공제 2년 손익 비교</a> · <a href="/housing-deduction-2026-comparison/">주택 공제 3종 비교</a> · 소득세법 제52조, 조세특례제한법 제95조의2</p>';

    return html;
  }

  /* ---------- ⑧ 주담대 갈아타기 vs 중도상환수수료 손익분기 ---------- */

  // 금융소비자보호법 제20조·감독규정: 대출기간이 3년을 넘어도 수수료 계산의 기준 기간은
  // 대출일부터 3년(36개월)이다. 그 뒤에 갚으면 수수료가 없다.
  var FEE_RULE_MONTHS = 36;

  // 한 조건에서 손익분기를 계산한다. 잔여 기간 동안 원금은 갚지 않고(이자만 낸다) 가정한다.
  function refinanceScenario(opt) {
    var feeMonths = Math.max(0, Math.min(FEE_RULE_MONTHS - opt.elapsed, opt.remain));
    var fee = Math.round((opt.balance * (opt.feeRate / 100) * (feeMonths / FEE_RULE_MONTHS)) / 1000) * 1000;
    var oneTime = fee + opt.extraCost;
    var gap = opt.rateOld - opt.rateNew; // %포인트
    var monthSave = gap > 0 ? (opt.balance * (gap / 100)) / 12 : 0;
    var be = monthSave > 0 ? oneTime / monthSave : Infinity;
    var saveTotal = monthSave * opt.remain;
    var profit = saveTotal - oneTime;
    return {
      feeMonths: feeMonths,
      fee: fee,
      oneTime: oneTime,
      gap: gap,
      monthSave: monthSave,
      saveTotal: saveTotal,
      be: be,
      profit: profit,
      feeZero: opt.elapsed >= FEE_RULE_MONTHS
    };
  }

  // 비용선(한 번에 내는 돈)과 누적 이자 절감선이 만나는 개월을 보여 주는 선 그래프.
  function refinanceLine(a, remain) {
    var x0 = 44;
    var x1 = 396;
    var y0 = 150;
    var y1 = 20;
    var maxY = Math.max(a.oneTime, a.monthSave * remain, 1);
    var X = function (m) {
      return x0 + ((x1 - x0) * m) / remain;
    };
    var Y = function (v) {
      return y0 - ((y0 - y1) * v) / maxY;
    };
    var man = function (n) {
      return n >= 10000 ? comma(Math.round(n / 10000)) + '만' : comma(Math.round(n));
    };
    var cross = a.be <= remain ? a.be : null;
    var ticks = [0, remain / 2, remain]
      .map(function (m) {
        return (
          '<text class="cc-axis" x="' +
          X(m).toFixed(1) +
          '" y="166" text-anchor="middle">' +
          (m === 0 ? '지금' : comma(Math.round(m)) + '개월') +
          '</text>'
        );
      })
      .join('');
    var mark = '';
    if (cross !== null) {
      mark =
        '<line class="cc-grid" x1="' +
        X(cross).toFixed(1) +
        '" y1="' +
        y1 +
        '" x2="' +
        X(cross).toFixed(1) +
        '" y2="' +
        y0 +
        '" stroke-dasharray="3 3"/>' +
        '<circle class="cc-dot" cx="' +
        X(cross).toFixed(1) +
        '" cy="' +
        Y(a.oneTime).toFixed(1) +
        '" r="4.5"/>' +
        '<text class="cc-value" x="' +
        Math.min(X(cross) + 8, x1 - 70).toFixed(1) +
        '" y="' +
        (Y(a.oneTime) - 9).toFixed(1) +
        '">' +
        (cross < 100 ? cross.toFixed(1) : comma(Math.round(cross))) +
        '개월</text>';
    }
    return (
      '<figure class="calc-chart">' +
      '<figcaption>누적 이자 절감과 한 번에 내는 돈 — 선이 만나는 곳이 손익분기</figcaption>' +
      '<svg viewBox="0 0 420 180" role="img" aria-label="누적 이자 절감선과 비용선의 손익분기 그래프">' +
      '<text class="cc-axis" x="0" y="' +
      (y1 + 4) +
      '">' +
      esc(man(maxY)) +
      '원</text>' +
      '<text class="cc-axis" x="0" y="' +
      (y0 + 4) +
      '">0</text>' +
      '<line class="cc-grid" x1="' +
      x0 +
      '" y1="' +
      y1 +
      '" x2="' +
      x1 +
      '" y2="' +
      y1 +
      '"/>' +
      '<line class="cc-grid" x1="' +
      x0 +
      '" y1="' +
      y0 +
      '" x2="' +
      x1 +
      '" y2="' +
      y0 +
      '"/>' +
      '<polyline class="cc-line is-jeonse" points="' +
      X(0).toFixed(1) +
      ',' +
      Y(0).toFixed(1) +
      ' ' +
      X(remain).toFixed(1) +
      ',' +
      Y(a.monthSave * remain).toFixed(1) +
      '"/>' +
      '<line class="cc-line is-rent" x1="' +
      x0 +
      '" y1="' +
      Y(a.oneTime).toFixed(1) +
      '" x2="' +
      x1 +
      '" y2="' +
      Y(a.oneTime).toFixed(1) +
      '"/>' +
      mark +
      ticks +
      '<text class="cc-legend is-jeonse" x="' +
      x0 +
      '" y="14">누적 절감</text>' +
      '<text class="cc-legend is-rent" x="' +
      (x0 + 74) +
      '" y="14">한 번에 내는 돈</text>' +
      '</svg></figure>'
    );
  }

  function calcRefinance(form) {
    var balance = man(form, 'balance');
    var rateOld = num(form, 'rate_old');
    var rateNew = num(form, 'rate_new');
    var feeRate = Math.max(0, num(form, 'fee_rate'));
    var remain = Math.round(num(form, 'remain')) || 0;
    var elapsed = Math.max(0, Math.round(num(form, 'elapsed')) || 0);
    var extraCost = man(form, 'extra');

    if (!balance || !remain) {
      return '<p class="calc-placeholder">대출 잔액과 남은 기간을 넣으면 중도상환수수료를 회수하는 데 걸리는 개월과 총 순이익을 계산합니다.</p>';
    }
    if (!rateOld || !rateNew) {
      return '<p class="calc-placeholder">기존 금리와 갈아탈 금리를 넣으면 손익분기를 계산합니다.</p>';
    }

    var opt = {
      balance: balance,
      rateOld: rateOld,
      rateNew: rateNew,
      feeRate: feeRate,
      remain: remain,
      elapsed: elapsed,
      extraCost: extraCost
    };
    var a = refinanceScenario(opt);
    var beText =
      a.monthSave === 0
        ? '이자 절감 없음'
        : a.oneTime <= 0
        ? '비용 없음 — 바로 이득'
        : a.be > remain
        ? '회수 못함(' + (a.be < 1000 ? a.be.toFixed(1) : comma(Math.round(a.be))) + '개월)'
        : a.be.toFixed(1) + '개월';

    var head =
      '<p class="calc-big"><span>손익분기</span><strong>' +
      beText +
      '</strong></p>' +
      '<p class="calc-sub">남은 ' +
      remain +
      '개월 기준 순' +
      (a.profit >= 0 ? '이익 ' : '손실 ') +
      wonBig(Math.abs(a.profit)) +
      (a.monthSave > 0 ? ' · 월 ' + won(a.monthSave) + ' 절감' : '') +
      '</p>';

    var rows =
      '<div><dt>대출 잔액</dt><dd>' +
      wonBig(balance) +
      '</dd></div>' +
      '<div><dt>금리차(' +
      rateOld +
      '% → ' +
      rateNew +
      '%)</dt><dd>' +
      (a.gap > 0 ? String(Number(a.gap.toFixed(2))) + '%p 낮아짐' : '0 이하 — 이자 절감 없음') +
      '</dd></div>' +
      '<div><dt>월 이자 절감액</dt><dd>' +
      won(a.monthSave) +
      '</dd></div>' +
      '<div><dt>중도상환수수료(' +
      feeRate +
      '% × 잔존 ' +
      a.feeMonths +
      '/36개월)</dt><dd>' +
      (a.fee > 0 ? wonBig(a.fee) : '0원(3년 경과)') +
      '</dd></div>' +
      '<div><dt>부대비용(인지세·근저당 등)</dt><dd>' +
      wonBig(extraCost) +
      '</dd></div>' +
      '<div><dt><strong>한 번에 내는 돈</strong></dt><dd><strong>' +
      wonBig(a.oneTime) +
      '</strong></dd></div>' +
      '<div><dt>남은 기간 이자 절감 합계</dt><dd>' +
      wonBig(a.saveTotal) +
      '</dd></div>';

    var html = head + '<dl class="calc-rows">' + rows + '</dl>' + refinanceLine(a, remain);

    // 금리차 시나리오: 새 금리만 움직였을 때 손익분기가 어떻게 바뀌는지.
    var gaps = [0.1, 0.2, 0.3, 0.5, 0.7];
    var sRows = gaps
      .map(function (g) {
        var o = {};
        for (var k in opt) o[k] = opt[k];
        o.rateNew = opt.rateOld - g;
        if (o.rateNew < 0) return '';
        var s = refinanceScenario(o);
        var be = s.be > remain ? '회수 못함' : (s.be < 100 ? s.be.toFixed(1) : comma(Math.round(s.be))) + '개월';
        return (
          '<tr' +
          (Math.abs(g - Math.max(0, opt.rateOld - opt.rateNew)) < 0.001 ? ' class="is-now"' : '') +
          '><td>' +
          g.toFixed(1) +
          '%p</td><td>' +
          o.rateNew.toFixed(2) +
          '%</td><td>' +
          be +
          '</td><td>' +
          (s.profit >= 0 ? '+' : '−') +
          comma(Math.abs(s.profit) / 10000) +
          '만원</td></tr>'
        );
      })
      .join('');
    html +=
      '<table class="calc-table"><caption>금리차별 손익분기와 남은 기간 순이익(수수료·부대비용은 그대로)</caption><thead><tr><th scope="col">금리차</th><th scope="col">새 금리</th><th scope="col">손익분기</th><th scope="col">순이익</th></tr></thead><tbody>' +
      sRows +
      '</tbody></table>';

    if (a.monthSave === 0) {
      html +=
        '<p class="calc-warn">갈아탈 금리가 기존 금리보다 낮지 않아 이자 절감이 0원입니다. 이 상태로는 수수료와 부대비용만 내고 끝나므로, 갈아타기를 다시 검토하세요.</p>';
    } else if (a.profit < 0) {
      html +=
        '<p class="calc-warn">한 번에 내는 돈(' +
        wonBig(a.oneTime) +
        ')을 남은 기간 이자 절감(' +
        wonBig(a.saveTotal) +
        ')으로 회수하지 못합니다. 손익분기 ' +
        (a.be > 999 ? comma(Math.round(a.be)) : a.be.toFixed(1)) +
        '개월보다 남은 기간이 ' +
        wonBig((a.be - remain) * a.monthSave) +
        '만큼 짧습니다. 남은 기간이 ' +
        (a.be < 999 ? comma(Math.round(a.be)) : '—') +
        '개월보다 길 때만 이득입니다.</p>';
    } else {
      html +=
        '<p class="calc-tip">남은 ' +
        remain +
        '개월 동안 ' +
        wonBig(a.saveTotal) +
        '을 아끼고 ' +
        wonBig(a.oneTime) +
        '을 먼저 내므로, 최종적으로 ' +
        wonBig(a.profit) +
        '이 남습니다. 손익분기 ' +
        a.be.toFixed(1) +
        '개월을 넘기면 그 뒤로는 아끼는 금액이 그대로 이익입니다.</p>';
    }
    if (a.feeZero) {
      html +=
        '<p class="calc-tip">대출을 받은 지 ' +
        elapsed +
        '개월이 지나 3년이 넘었습니다. 중도상환수수료는 0원이고, 남은 부대비용만 회수하면 됩니다.</p>';
    } else if (a.feeMonths < remain) {
      html +=
        '<p class="calc-tip">지금 갚으면 잔존 ' +
        a.feeMonths +
        '개월분 수수료가 붙습니다. 3년째 되는 달까지 ' +
        (FEE_RULE_MONTHS - elapsed - a.feeMonths) +
        '개월을 더 기다리면 수수료가 0원이 되지만, 그동안 이자를 더 냅니다.</p>';
    }

    html +=
      '<p class="calc-note-inline">금리차는 만기까지 같다고 보고, 잔여 기간 동안 원금은 갚지 않는(이자만 내는) 조건으로 계산했습니다. 원리금균등 분할상환이면 갚은 만큼 이자 절감액도 줄어 손익분기가 조금 길어집니다. DSR·LTV 규제로 대환 한도가 줄거나, 새 대출에 인지세·근저당 설정·말소 비용이 더 붙을 수 있으니 상품별로 확인하세요. 수수료율은 2026년 계약분 공시 기준입니다.</p>' +
      '<p class="calc-src">근거: <a href="/mortgage-refinance-prepayment-fee-2027/">주담대 갈아타기 vs 중도상환수수료 손익분기</a> · <a href="/jeonse-loan-vs-rent-credit-2026/">전세대출 이자 vs 월세 세액공제</a> · 금융소비자보호법 제20조, 감독규정 제14조 제6항</p>';
    return html;
  }

  /* ---------- ⑨ 2026~2027 연봉 실수령액·비과세·절세 시뮬레이터 ---------- */

  // 4대보험 근로자 부담 요율. 2026년과 2027년은 국민연금·장기요양만 다르다.
  var INS_RATES = {
    2026: { np: 0.0475, hi: 0.03595, ltc: 0.1314, ei: 0.009 },
    2027: { np: 0.05, hi: 0.03595, ltc: 0.139, ei: 0.01 } // 2027년 실업급여 보험료율 2.0%(노사 각 1.0%) — 대통령령 제37053호
  };
  var NP_CAP = 6590000; // 기준소득월액 상한(2026.7.1~2027.6.30), 하한 41만원
  var NP_FLOOR = 410000;
  var PENSION_CAP = 9000000; // 연금저축·IRP 합산 세액공제 한도

  function workDeduction(total) {
    var d;
    if (total <= 5000000) d = total * 0.7;
    else if (total <= 15000000) d = 3500000 + (total - 5000000) * 0.4;
    else if (total <= 45000000) d = 7500000 + (total - 15000000) * 0.15;
    else if (total <= 100000000) d = 12000000 + (total - 45000000) * 0.05;
    else d = 14750000 + (total - 100000000) * 0.02;
    return Math.min(d, 20000000);
  }

  // 2026년 기본세율 8구간(소득세법 제55조)
  var TAX_BRACKETS = [
    [14000000, 0.06, 0],
    [50000000, 0.15, 1260000],
    [88000000, 0.24, 5760000],
    [150000000, 0.35, 15440000],
    [300000000, 0.38, 19940000],
    [500000000, 0.4, 25940000],
    [1000000000, 0.42, 35940000],
    [Infinity, 0.45, 65940000]
  ];

  function baseTax(base) {
    if (base <= 0) return 0;
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (base <= TAX_BRACKETS[i][0]) return base * TAX_BRACKETS[i][1] - TAX_BRACKETS[i][2];
    }
    return 0;
  }

  function childCredit(kids) {
    if (kids <= 0) return 0;
    if (kids === 1) return 250000;
    if (kids === 2) return 550000;
    return 550000 + (kids - 2) * 400000;
  }

  function marginalRateBySalary(salary) {
    return salary <= 55000000 ? 0.165 : 0.132;
  }

  // 근로소득세액공제 한도 — 소득세법 제59조 제2항(2023년부터 차등 축소).
  // 총급여 3,300만원 초과 7,000만원 이하: 74만원 − (총급여 − 3,300만원)×0.008 (최소 66만원)
  // 7,000만원 초과 1억 2,000만원 이하: 66만원 − (총급여 − 7,000만원)×0.5 (최소 50만원)
  // 1억 2,000만원 초과: 50만원 − (총급여 − 1억 2,000만원)×0.5 (최소 20만원)
  function wcLimit(gross) {
    if (gross <= 33000000) return 740000;
    if (gross <= 70000000) return Math.max(660000, 740000 - (gross - 33000000) * 0.008);
    if (gross <= 120000000) return Math.max(500000, 660000 - (gross - 70000000) * 0.5);
    return Math.max(200000, 500000 - (gross - 120000000) * 0.5);
  }

  // 한 해의 급여를 4대보험·소득세·지방소득세로 나눠 계산한다.
  // 비과세 식대는 4대보험료와 과세소득 양쪽에서 빠진다.
  function salaryScenario(o) {
    var r = INS_RATES[o.year];
    var taxable = o.total - o.meal * 12;
    var month = taxable / 12;
    var npBase = Math.min(Math.max(month, NP_FLOOR), NP_CAP);
    var np = npBase * r.np * 12;
    var hi = month * r.hi * 12;
    var ltc = hi * r.ltc;
    var ei = month * r.ei * 12;
    var ins = np + hi + ltc + ei;

    var workDed = workDeduction(taxable);
    var workIncome = taxable - workDed;
    var basic = 1500000 * o.deps;
    var pensionDed = np; // 국민연금 보험료는 전액 소득공제
    var taxBase = Math.max(0, workIncome - basic - pensionDed);
    var calcTax = baseTax(taxBase);

    // 근로소득세액공제: 130만원 이하는 55%, 초과분은 30%, 총급여별 한도(차등 축소)
    var wcRaw = calcTax <= 1300000 ? calcTax * 0.55 : 1300000 * 0.55 + (calcTax - 1300000) * 0.3;
    var wcCap = wcLimit(o.total);
    var wc = Math.min(wcRaw, wcCap);
    var child = childCredit(o.kids);
    var std = 130000;
    var penBase = Math.min(o.pension, PENSION_CAP);
    var penCredit = penBase * marginalRateBySalary(o.total);

    var decided = Math.max(0, calcTax - wc - child - std - penCredit);
    var local = decided * 0.1;
    var taxTotal = decided + local;
    var cash = o.total - ins - taxTotal; // 비과세 식대는 총급여에 이미 들어 있다
    return {
      total: o.total,
      taxable: taxable,
      mealYear: o.meal * 12,
      month: month,
      np: np,
      hi: hi,
      ltc: ltc,
      ei: ei,
      ins: ins,
      workDed: workDed,
      workIncome: workIncome,
      basic: basic,
      taxBase: taxBase,
      calcTax: calcTax,
      wcRaw: wcRaw,
      wcCap: wcCap,
      wc: wc,
      child: child,
      std: std,
      penBase: penBase,
      penCredit: penCredit,
      decided: decided,
      local: local,
      taxTotal: taxTotal,
      cash: cash,
      monthly: cash / 12
    };
  }

  function merge(a, b) {
    var o = {};
    for (var k in a) o[k] = a[k];
    for (var j in b) o[j] = b[j];
    return o;
  }

  function manShort(n) {
    return (Math.round(n / 1000) / 10).toFixed(1).replace(/\.0$/, '') + '만';
  }

  // 월 급여가 실수령·4대보험·세금으로 나뉘는 비중
  // 월 급여가 실수령·4대보험·세금으로 나뉘는 비중 — 라벨과 값을 바 위에 두어 겹치지 않게 한다.
  function takeHomeSplit(a, label) {
    var gross = a.total / 12;
    var items = [
      ['실수령', a.monthly, true],
      ['4대보험', a.ins / 12, false],
      ['소득세', a.decided / 12, false],
      ['지방소득세', a.local / 12, false]
    ];
    var barMax = 404;
    var parts = items
      .map(function (it, i) {
        var y = 8 + i * 36;
        var w = Math.max(3, Math.round((barMax * it[1]) / gross));
        return (
          '<text class="cc-label" x="6" y="' +
          (y + 11) +
          '">' +
          it[0] +
          '</text>' +
          '<text class="cc-value" x="414" y="' +
          (y + 11) +
          '" text-anchor="end" style="font-size:12px">' +
          esc(won(it[1])) +
          '</text>' +
          '<rect class="cc-track" x="6" y="' +
          (y + 17) +
          '" width="' +
          barMax +
          '" height="9" rx="4"/>' +
          '<rect class="cc-bar' +
          (it[2] ? ' is-hi' : '') +
          '" x="6" y="' +
          (y + 17) +
          '" width="' +
          w +
          '" height="9" rx="4"/>'
        );
      })
      .join('');
    return (
      '<figure class="calc-chart"><figcaption>' +
      esc(label) +
      ' — 월 급여 ' +
      esc(won(gross)) +
      '의 구성</figcaption>' +
      '<svg viewBox="0 0 420 168" role="img" aria-label="월 급여에서 실수령·4대보험·소득세·지방소득세가 차지하는 비중">' +
      parts +
      '<text class="cc-axis" x="6" y="162">공제 합계 ' +
      esc(won((a.ins + a.taxTotal) / 12)) +
      ' · 실수령률 ' +
      esc(pct(a.monthly / gross, 1)) +
      '</text>' +
      '</svg></figure>'
    );
  }

  // 연봉 100만원 인상분 가운데 손에 남는 비율(한계 실수령률)
  function marginalKeep(base, o) {
    var a = salaryScenario(merge(o, { total: base }));
    var b = salaryScenario(merge(o, { total: base + 1000000 }));
    return (b.cash - a.cash) / 1000000;
  }

  function marginalChart(o, labels) {
    var brackets = [30000000, 40000000, 50000000, 60000000, 70000000, 80000000, 100000000];
    var barMax = 230;
    var active = -1;
    brackets.forEach(function (s, i) {
      if (o.total >= s && o.total < s + 1000000) active = i;
    });
    var parts = brackets
      .map(function (s, i) {
        var keep = marginalKeep(s, o);
        var y = 10 + i * 30;
        var w = Math.max(3, Math.round(barMax * keep));
        return (
          '<text class="cc-label" x="6" y="' +
          (y + 13) +
          '">' +
          esc(labels(s)) +
          '</text>' +
          '<rect class="cc-track" x="124" y="' +
          y +
          '" width="' +
          barMax +
          '" height="18" rx="4"/>' +
          '<rect class="cc-bar' +
          (i === active ? ' is-hi' : '') +
          '" x="124" y="' +
          y +
          '" width="' +
          w +
          '" height="18" rx="4"/>' +
          '<text class="cc-value" x="' +
          (124 + w + 8) +
          '" y="' +
          (y + 13) +
          '" font-size:11px">' +
          pct(keep, 1) +
          '</text>'
        );
      })
      .join('');
    return (
      '<figure class="calc-chart"><figcaption>연봉 100만원이 오를 때 손에 남는 비율(한계 실수령률)</figcaption>' +
      '<svg viewBox="0 0 420 226" role="img" aria-label="연봉 구간별 한계 실수령률 막대 그래프, 7,000만원 구간이 가장 낮음">' +
      parts +
      '<text class="cc-axis" x="6" y="222">7,000만원을 넘으면 32만원에 걸쳐 근로소득세액공제 한도가 66만→50만원으로 줄어듭니다.</text>' +
      '</svg></figure>'
    );
  }

  function calcTakeHome(form) {
    var total = man(form, 'salary');
    var meal = man(form, 'meal');
    // 선택지가 8명 이상까지 있다(2026-12-19 63차). 5로 자르면 6~8명 선택이 5명으로 계산된다.
    var deps = Math.min(8, Math.max(1, Math.round(num(form, 'deps') || 1)));
    var kids = Math.min(3, Math.max(0, Math.round(num(form, 'kids') || 0)));
    var pension = man(form, 'pension');
    var year = pick(form, 'year', '2026') === '2027' ? 2027 : 2026;

    if (!total) {
      return '<p class="calc-placeholder">세전 연봉을 넣으면 4대보험·소득세를 뺀 월 실수령액과 2026·2027년 차이를 계산합니다.</p>';
    }
    if (meal > 200000) meal = 200000;

    var opt = { total: total, meal: Math.min(meal, 200000), deps: deps, kids: kids, pension: pension, year: year };
    var a = salaryScenario(opt);
    var b = salaryScenario(merge(opt, { year: year === 2026 ? 2027 : 2026 }));
    var otherYear = year === 2026 ? 2027 : 2026;
    var diff = a.monthly - b.monthly;

    var head =
      '<p class="calc-big"><span>월 실수령액 · ' +
      year +
      '년</span><strong>' +
      won(a.monthly) +
      '</strong></p>' +
      '<p class="calc-sub">' +
      otherYear +
      '년 같은 조건 ' +
      won(b.monthly) +
      ' · ' +
      (Math.abs(diff) < 1
        ? '차이 없음'
        : diff > 0
        ? year + '년이 월 ' + won(diff) + ' 더 받음'
        : otherYear + '년이 월 ' + won(-diff) + ' 더 받음') +
      '</p>';

    var insRows =
      '<div class="is-head"><dt>4대보험(근로자 부담)</dt><dd>' +
      year +
      '년</dd></div>' +
      '<div><dt>국민연금(' +
      pct(INS_RATES[year].np) +
      ')</dt><dd>' +
      won(a.np) +
      '</dd></div>' +
      '<div><dt>건강보험(3.595%)</dt><dd>' +
      won(a.hi) +
      '</dd></div>' +
      '<div><dt>장기요양(건보의 ' +
      pct(INS_RATES[year].ltc) +
      ')</dt><dd>' +
      won(a.ltc) +
      '</dd></div>' +
      '<div><dt>고용보험(' +
      pct(INS_RATES[year].ei) +
      ')</dt><dd>' +
      won(a.ei) +
      '</dd></div>' +
      '<div><dt><strong>합계</strong></dt><dd><strong>' +
      won(a.ins) +
      '</strong> (' +
      won(a.ins / 12) +
      '/월)</dd></div>';

    var taxRows =
      '<div class="is-head"><dt>과세소득과 세금</dt><dd>연간</dd></div>' +
      '<div><dt>총급여</dt><dd>' +
      won(total) +
      '</dd></div>' +
      '<div><dt>비과세 식대</dt><dd>−' +
      won(a.mealYear) +
      '</dd></div>' +
      '<div><dt>근로소득공제</dt><dd>−' +
      won(a.workDed) +
      '</dd></div>' +
      '<div><dt>기본공제(' +
      deps +
      '명)</dt><dd>−' +
      won(a.basic) +
      '</dd></div>' +
      '<div><dt>국민연금 소득공제</dt><dd>−' +
      won(a.np) +
      '</dd></div>' +
      '<div><dt>과세표준</dt><dd>' +
      won(a.taxBase) +
      '</dd></div>' +
      '<div><dt>산출세액(기본세율)</dt><dd>' +
      won(a.calcTax) +
      '</dd></div>' +
      '<div><dt>근로소득세액공제(한도 ' +
      won(a.wcCap) +
      ')</dt><dd>−' +
      won(a.wc) +
      '</dd></div>' +
      (kids ? '<div><dt>자녀세액공제(' + kids + '명)</dt><dd>−' + won(a.child) + '</dd></div>' : '') +
      '<div><dt>표준세액공제</dt><dd>−' +
      won(a.std) +
      '</dd></div>' +
      (a.penBase ? '<div><dt>연금계좌 세액공제</dt><dd>−' + won(a.penCredit) + '</dd></div>' : '') +
      '<div><dt><strong>결정세액</strong></dt><dd><strong>' +
      won(a.decided) +
      '</strong></dd></div>' +
      '<div><dt>지방소득세(10%)</dt><dd>' +
      won(a.local) +
      '</dd></div>' +
      '<div><dt>소득세 합계</dt><dd>' +
      won(a.taxTotal) +
      '</dd></div>';

    var html =
      head +
      '<div class="calc-grid2"><dl class="calc-rows">' +
      insRows +
      '</dl><dl class="calc-rows">' +
      taxRows +
      '</dl></div>' +
      takeHomeSplit(a, year + '년') +
      marginalChart(opt, function (s) {
        return comma(s / 10000) + '→' + comma((s + 1000000) / 10000) + '만';
      });

    // 공제 항목과 월 단위 안내
    html +=
      '<p class="calc-sub">세전 연봉 ' +
      won(total) +
      ' − 4대보험 ' +
      won(a.ins) +
      ' − 소득세·지방세 ' +
      won(a.taxTotal) +
      ' = 연 ' +
      won(a.cash) +
      ' (월 ' +
      won(a.monthly) +
      ')</p>';

    if (pension) {
      var real = a.cash - pension + a.penCredit;
      html +=
        '<dl class="calc-rows"><div><dt>연금계좌 납입</dt><dd>−' +
        won(pension) +
        '</dd></div><div><dt>세액공제 환급(공제율 ' +
        pct(a.total <= 55000000 ? 0.165 : 0.132) +
        ')</dt><dd>+' +
        won(a.penCredit) +
        '</dd></div><div><dt><strong>연간 실질 가처분소득</strong></dt><dd><strong>' +
        won(real) +
        '</strong> (' +
        won(real / 12) +
        '/월)</dd></div></dl>' +
        '<p class="calc-tip">연금계좌 납입액은 쓴 돈이 아니라 55세 이후를 위한 저축입니다. 900만원을 넣으면 당장 현금은 ' +
        won(pension) +
        ' 줄지만 세액공제로 ' +
        won(a.penCredit) +
        '을 돌려받아, 실제로 줄어드는 몫은 ' +
        won(pension - a.penCredit) +
        '입니다.</p>';
    } else {
      html +=
        '<dl class="calc-rows"><div><dt>연간 실질 가처분소득</dt><dd><strong>' +
        won(a.cash) +
        '</strong> (' +
        won(a.monthly) +
        '/월)</dd></div></dl>' +
        '<p class="calc-tip">연금저축·IRP에 ' +
        won(Math.min(9000000, total * 0.18)) +
        ' 안팎을 넣으면 세액공제로 ' +
        won(Math.min(9000000, total * 0.18) * (total <= 55000000 ? 0.165 : 0.132)) +
        '을 더 돌려받습니다. 납입액을 넣으면 실질 가처분소득까지 계산합니다.</p>';
    }

    // 근로소득세액공제 한도가 줄어드는 구간 안내(소득세법 제59조 제2항 — 1원마다 0.5원씩 차등 축소)
    if (total > 69000000 && total <= 70500000) {
      html +=
        '<p class="calc-warn">총급여 7,000만원을 넘으면 근로소득세액공제 한도가 66만원에서 1원당 0.5원씩 줄어 7,032만원에 50만원이 됩니다. 이 32만원 구간에서는 연봉이 올라도 실수령이 거의 늘지 않으니, 상여·성과급으로 이 선을 넘길지 미리 확인하세요.</p>';
    } else if (total > 119400000 && total <= 121500000) {
      html +=
        '<p class="calc-warn">총급여 1억 2,000만원을 넘으면 근로소득세액공제 한도가 50만원에서 1원당 0.5원씩 줄어 1억 2,060만원에 20만원이 됩니다. 이 60만원 구간에서는 연봉이 올라도 실수령이 거의 늘지 않습니다.</p>';
    }
    if (total > 55000000 && total <= 56000000) {
      html +=
        '<p class="calc-warn">총급여 5,500만원 경계입니다. 넘기면 연금계좌 세액공제율이 16.5%에서 13.2%로 내려가, 900만원을 넣을 때 환급액이 29만 7,000원 줄어듭니다.</p>';
    }

    html +=
      '<p class="calc-note-inline">본인 기본공제와 표준세액공제, 국민연금 소득공제만 반영한 추정치입니다. 카드·의료비·월세·보장성 보험료 공제, 회사의 원천징수 방식, 부양가족의 소득·나이 요건에 따라 실제 금액은 달라집니다. 국민연금은 기준소득월액 상한(월 659만원)·하한(월 41만원)을 적용했고, 건강보험료는 보수월액 기준으로 계산했습니다. 2027년 요율은 건보 7.19% 동결, 장기요양 0.9994%(대통령령 제37003호), 국민연금 10%, 고용보험 2.0%(대통령령 제37053호)입니다.</p>' +
      '<p class="calc-src">근거: <a href="/salary-take-home-2026-2027/">2026~2027 연봉별 실수령액</a> · <a href="/retirement-pension-withdrawal-tax-2027/">퇴직연금 수령과 퇴직소득세</a> · 소득세법 제12조 제3호 러목(식대)·제47조(근로소득공제)·제51조의3(연금보험료공제)·제55조(세율)·제59조(근로소득세액공제)·제59조의3(연금계좌)·제59조의4 제9항(표준세액공제), 지방세법 제103조의15(지방소득세 10%), 국민건강보험법 시행령 제44조</p>';
    return html;
  }

  /* ---------- ⑩ 내 집 마련(매매) vs 전세 vs 월세 3-way ---------- */

  var DEPOSIT_TAX_RATE = 0.154; // 예금 이자소득세(지방소득세 포함) — 기회비용은 세후로 본다.

  // 부호가 있는 비율 입력(집값 상승률 −2~+5%)은 음수를 그대로 읽는다.
  function signed(form, name) {
    var el = form.elements[name];
    if (!el) return 0;
    var v = parseFloat(String(el.value).replace(/,/g, ''));
    return isFinite(v) ? v : 0;
  }

  // 주택 중개보수 법정 상한요율(공인중개사법 시행규칙 별표 1, 2021.10.19. 시행본).
  // [거래금액 상한(원), 상한요율, 한도액] — 한도액이 0이면 한도 없음. 부가가치는 별도다.
  var BROKER_SALE = [
    [50000000, 0.006, 250000],
    [200000000, 0.005, 800000],
    [900000000, 0.004, 0],
    [1200000000, 0.005, 0],
    [1500000000, 0.006, 0],
    [Infinity, 0.007, 0]
  ];
  var BROKER_RENT = [
    [50000000, 0.005, 200000],
    [100000000, 0.004, 300000],
    [600000000, 0.003, 0],
    [1200000000, 0.004, 0],
    [1500000000, 0.005, 0],
    [Infinity, 0.006, 0]
  ];

  // 한쪽(매수인·임차인)이 내는 중개보수 상한. 전세·월세는 임대차 요율을 쓴다.
  function brokerFee(amount, isRent) {
    var table = isRent ? BROKER_RENT : BROKER_SALE;
    for (var i = 0; i < table.length; i++) {
      if (amount < table[i][0] || i === table.length - 1) {
        var fee = Math.round(amount * table[i][1]);
        if (table[i][2] && fee > table[i][2]) fee = table[i][2];
        return fee;
      }
    }
    return 0;
  }

  // 월세의 거래금액 = 보증금 + 월세×100. 이 금액이 5,000만원 미만이면 월세×70으로 다시 계산한다.
  function rentDealAmount(deposit, rent) {
    var amt = deposit + rent * 100;
    if (amt < 50000000) amt = deposit + rent * 70;
    return amt;
  }

  // 취득세: 6억 이하 1%, 6억 초과~9억 (가액÷3억×2−3)%, 9억 초과 3%(지방세법 제11조 제1항 제8호).
  // 지방교육세는 취득세의 10%다(같은 법 제151조).
  function acquisitionTax(price, firstHome) {
    var eok = price / 100000000;
    var rate;
    if (price <= 600000000) rate = 0.01;
    else if (price <= 900000000) rate = Math.round((eok / 3 * 2 - 3) * 10000) / 1000000;
    else rate = 0.03;
    var tax = Math.round(price * rate);
    var edu = Math.round(tax * 0.1);
    var cut = 0;
    if (firstHome && price <= 1200000000) {
      // 생애최초 취득세 감면: 산출세액에서 200만원(소형·인구감소지역 300만원)을 뺀다.
      if (tax <= 2000000) {
        cut = tax;
        tax = 0;
        edu = 0;
      } else {
        cut = 2000000;
        tax -= 2000000;
      }
    }
    return { rate: rate, tax: tax, edu: edu, cut: cut, total: tax + edu };
  }

  // 재산세(주택): 공시가격(매매가의 70%로 가정) × 공정시장가액비율 × 누진세율 + 도시지역분 0.14% + 지방교육세 20%.
  // 1세대 1주택은 공시 9억 이하까지 공정시장가액비율 43~45%·특례세율 0.05~0.35%를 적용한다(2026년).
  function propertyTax(price) {
    var appraised = price * 0.7;
    var ratio = appraised <= 300000000 ? 0.43 : appraised <= 600000000 ? 0.44 : 0.45;
    var base = appraised * ratio;
    var oneHome = appraised <= 900000000;
    var tax;
    if (oneHome) {
      if (base <= 60000000) tax = base * 0.0005;
      else if (base <= 150000000) tax = 30000 + (base - 60000000) * 0.001;
      else if (base <= 300000000) tax = 120000 + (base - 150000000) * 0.002;
      else tax = 420000 + (base - 300000000) * 0.0035;
    } else {
      if (base <= 60000000) tax = base * 0.001;
      else if (base <= 150000000) tax = 60000 + (base - 60000000) * 0.0015;
      else if (base <= 300000000) tax = 195000 + (base - 150000000) * 0.0025;
      else tax = 570000 + (base - 300000000) * 0.004;
    }
    var urban = base * 0.0014;
    var edu = tax * 0.2;
    return { appraised: appraised, base: base, tax: tax, urban: urban, edu: edu, total: tax + urban + edu, oneHome: oneHome };
  }

  // 원리금균등(30년) 상환이면 연도별 이자와 1년치 원금 상환액이 달라진다.
  function amortYears(loan, ratePct, years) {
    var out = [];
    if (!loan) return out;
    var i = ratePct / 100 / 12;
    var n = 360;
    var pay = i > 0 ? (loan * i) / (1 - Math.pow(1 + i, -n)) : loan / n;
    var bal = loan;
    for (var y = 0; y < years; y++) {
      var start = bal;
      for (var m = 0; m < 12; m++) {
        var it = bal * i;
        bal = bal + it - pay;
        if (bal < 0) bal = 0;
      }
      out.push({ interest: 12 * pay - (start - bal), end: bal });
    }
    return out;
  }

  // 한 조건의 매매 총비용. 집값 변동은 보유 기간 말의 평가차익으로 반영한다.
  function bvBuy(o) {
    var equity = Math.min(o.cash, o.price);
    var loan = Math.max(0, o.price - equity);
    var acq = acquisitionTax(o.price, o.firstHome);
    // 현금이 매매가 이상이면 대출이 0이라 amortYears가 빈 배열을 돌려준다.
    // 빈 배열을 그대로 쓰면 yearsArr[y].interest에서 예외가 나 계산기가 아무 결과도 못 보여 준다(63차).
    var amort = o.payoff === 'amort' ? amortYears(loan, o.mortgage, o.years) : [];
    var yearsArr = amort.length ? amort : null;
    var interest = 0;
    var principalPaid = 0;
    var yInt = [];
    for (var y = 0; y < o.years; y++) {
      var it = yearsArr ? yearsArr[y].interest : (loan * o.mortgage) / 100;
      yInt.push(it);
      interest += it;
    }
    if (yearsArr) principalPaid = loan - yearsArr[o.years - 1].end;
    var pt = propertyTax(o.price);
    var propYears = pt.total * o.years;
    var opp = equity * o.saveRate * (1 - DEPOSIT_TAX_RATE) * o.years;
    // 장기주택저당차입금 이자상환액 소득공제: 취득 당시 기준시가 6억 이하 + 무주택·1주택 세대주.
    var dedOk = loan > 0 && pt.appraised <= 600000000;
    var dedTotal = 0;
    if (dedOk) {
      for (var k = 0; k < yInt.length; k++) dedTotal += Math.min(yInt[k], o.dedLimit);
    }
    var credit = dedTotal * marginalRate(o.salary);
    var appreciation = o.price * (Math.pow(1 + o.grow, o.years) - 1);
    // 중개보수는 살 때(매매가)와 팔 때(보유 기간 말 평가액) 각각 한 번씩, 법정 상한으로 잡는다.
    var salePrice = Math.round(o.price * Math.pow(1 + o.grow, o.years));
    var broker = o.broker ? brokerFee(o.price, false) + brokerFee(salePrice, false) : 0;
    var total = acq.total + interest + propYears + opp - credit - appreciation + broker;
    return {
      broker: broker,
      salePrice: salePrice,
      equity: equity,
      loan: loan,
      acq: acq,
      interest: interest,
      principalPaid: principalPaid,
      propYears: propYears,
      propYear: pt.total,
      opp: opp,
      dedOk: dedOk,
      dedTotal: dedTotal,
      credit: credit,
      appreciation: appreciation,
      total: total,
      yInt: yInt,
      endBalance: yearsArr ? yearsArr[o.years - 1].end : loan
    };
  }

  function bvJeonse(o) {
    var loan = Math.max(0, o.deposit - o.cash);
    var equity = Math.min(o.cash, o.deposit);
    var interest = (loan * o.jeonseRate * o.years) / 100;
    var fee = loan * o.feeRate * o.years;
    var opp = equity * o.saveRate * (1 - DEPOSIT_TAX_RATE) * o.years;
    // 전세자금대출 원리금 상환액의 40%, 연 400만원 한도(무주택 세대주). 만기일시상환이면 이자가 원리금이 된다.
    var dedY = Math.min((interest / o.years) * 0.4, 4000000);
    var credit = dedY * marginalRate(o.salary) * o.years;
    var broker = o.broker ? brokerFee(o.deposit, true) : 0;
    return {
      broker: broker,
      loan: loan,
      equity: equity,
      interest: interest,
      fee: fee,
      opp: opp,
      dedY: dedY,
      credit: credit,
      total: interest + fee + opp - credit + broker
    };
  }

  function bvRent(o) {
    var dep = Math.min(o.cash, o.rentDeposit);
    var rentY = o.rent * 12;
    var opp = dep * o.saveRate * (1 - DEPOSIT_TAX_RATE) * o.years;
    var rate = rentCreditRate(o.salary);
    var credit = Math.min(rentY, RENT_CAP_YEAR) * rate * o.years;
    var broker = o.broker ? brokerFee(rentDealAmount(o.rentDeposit, o.rent), true) : 0;
    return {
      broker: broker,
      rentDeal: rentDealAmount(o.rentDeposit, o.rent),
      rentYears: rentY * o.years,
      deposit: dep,
      opp: opp,
      rate: rate,
      credit: credit,
      total: rentY * o.years + opp - credit + broker
    };
  }

  // 월별 누적 비용. 매매는 집값 변동을 매월 평가액으로 나눠 반영하고, 세제혜택은 연말에 한 번 반영한다.
  function bvSeries(o, b, j, r) {
    var months = o.years * 12;
    var buy = [b.acq.total];
    var jeon = [0];
    var rent = [0];
    var buyMonthFixed = (b.interest + b.propYears + b.opp) / months;
    var jeonMonth = (j.interest + j.fee + j.opp) / months;
    var rentMonth = r.rentYears / months + r.opp / months;
    var cumB = b.acq.total + b.broker;
    var cumJ = j.broker;
    var cumR = r.broker;
    // 매매는 팔 때 내는 중개보수를 기간 말에 한 번 더한다(팔 때 가격 기준).
    var buySaleFee = b.broker ? brokerFee(b.salePrice, false) : 0;
    for (var m = 1; m <= months; m++) {
      cumB += buyMonthFixed - b.appreciation / months;
      if (m % 12 === 0) cumB -= b.credit / o.years;
      buy.push(m === months ? cumB + buySaleFee : cumB);
      cumJ += jeonMonth;
      if (m % 12 === 0) cumJ -= j.credit / o.years;
      jeon.push(cumJ);
      cumR += rentMonth;
      if (m % 12 === 0) cumR -= r.credit / o.years;
      rent.push(cumR);
    }
    return { buy: buy, jeon: jeon, rent: rent, months: months };
  }

  function bvBar(a, years) {
    var items = [
      ['매매', a.buy.total, a.buy.total <= a.jeonse.total && a.buy.total <= a.rent.total],
      ['전세', a.jeonse.total, a.jeonse.total < a.buy.total && a.jeonse.total <= a.rent.total],
      ['월세', a.rent.total, a.rent.total < a.buy.total && a.rent.total < a.jeonse.total]
    ];
    var max = 1;
    items.forEach(function (it) {
      max = Math.max(max, Math.abs(it[1]));
    });
    var w = 250;
    var bars = items
      .map(function (it, idx) {
        var bw = Math.max(4, Math.round((w * Math.abs(it[1])) / max));
        var y = 12 + idx * 56;
        return (
          '<text class="cc-label" x="0" y="' +
          (y + 19) +
          '">' +
          it[0] +
          '</text>' +
          '<rect class="cc-track" x="52" y="' +
          y +
          '" width="' +
          w +
          '" height="28" rx="6"/>' +
          '<rect class="cc-bar' +
          (it[2] ? ' is-hi' : '') +
          '" x="52" y="' +
          y +
          '" width="' +
          bw +
          '" height="28" rx="6"/>' +
          '<text class="cc-value" x="' +
          Math.min(52 + bw + 10, 306) +
          '" y="' +
          (y + 19) +
          '">' +
          esc(wonBig(it[1])) +
          '</text>'
        );
      })
      .join('');
    return (
      '<figure class="calc-chart">' +
      '<figcaption>' +
      years +
      '년 순비용 비교 — 집값 변동·세제혜택 반영</figcaption>' +
      '<svg viewBox="0 0 420 190" role="img" aria-label="매매·전세·월세 ' +
      years +
      '년 순비용 막대 비교">' +
      bars +
      '</svg></figure>'
    );
  }

  function bvLine(o, s) {
    var max = 1;
    var min = 0;
    [s.buy, s.jeon, s.rent].forEach(function (arr) {
      arr.forEach(function (v) {
        max = Math.max(max, v);
        min = Math.min(min, v);
      });
    });
    var x0 = 44;
    var x1 = 402;
    var y0 = 152;
    var y1 = 30;
    var X = function (m) {
      return x0 + ((x1 - x0) * m) / s.months;
    };
    var Y = function (v) {
      return y0 - ((y0 - y1) * (v - min)) / (max - min);
    };
    var path = function (arr) {
      var out = [];
      for (var m = 0; m < arr.length; m++) out.push(X(m).toFixed(1) + ',' + Y(arr[m]).toFixed(1));
      return out.join(' ');
    };
    // 매매와 다른 쪽의 누적 비용이 처음 뒤집히는 달을 짚어 준다.
    var cross = function (a, b) {
      for (var m = 1; m < a.length; m++) {
        var d0 = a[m - 1] - b[m - 1];
        var d1 = a[m] - b[m];
        if (d0 === 0) continue;
        if (d0 * d1 < 0) return m;
      }
      return null;
    };
    var dots = '';
    var cb = cross(s.buy, s.jeon);
    var cr = cross(s.buy, s.rent);
    if (cb !== null)
      dots +=
        '<circle class="cc-dot" cx="' +
        X(cb).toFixed(1) +
        '" cy="' +
        Y((s.buy[cb] + s.jeon[cb]) / 2).toFixed(1) +
        '" r="4"/>';
    if (cr !== null)
      dots +=
        '<circle class="cc-dot" cx="' +
        X(cr).toFixed(1) +
        '" cy="' +
        Y((s.buy[cr] + s.rent[cr]) / 2).toFixed(1) +
        '" r="4"/>';
    var step = s.months === 24 ? 6 : 12;
    var labels = [];
    for (var m = 0; m <= s.months; m += step) {
      labels.push(
        '<text class="cc-axis" x="' + X(m).toFixed(1) + '" y="170" text-anchor="middle">' + (m === 0 ? '계약' : m + '개월') + '</text>'
      );
    }
    return (
      '<figure class="calc-chart">' +
      '<figcaption>' +
      s.months +
      '개월 누적 순비용 — 집값 변동은 매월, 세제혜택은 연말정산 뒤에 반영</figcaption>' +
      '<svg viewBox="0 0 420 186" role="img" aria-label="매매·전세·월세 누적 비용 선 그래프">' +
      '<text class="cc-axis" x="0" y="' +
      (y1 + 4) +
      '">' +
      esc(comma(max / 10000)) +
      '만</text>' +
      '<text class="cc-axis" x="0" y="' +
      (y0 + 4) +
      '">' +
      (min === 0 ? '0' : esc(comma(min / 10000)) + '만') +
      '</text>' +
      '<line class="cc-grid" x1="' +
      x0 +
      '" y1="' +
      y1 +
      '" x2="' +
      x1 +
      '" y2="' +
      y1 +
      '"/>' +
      '<line class="cc-grid" x1="' +
      x0 +
      '" y1="' +
      y0 +
      '" x2="' +
      x1 +
      '" y2="' +
      y0 +
      '"/>' +
      '<polyline class="cc-line is-buy" points="' +
      path(s.buy) +
      '"/>' +
      '<polyline class="cc-line is-jeonse" points="' +
      path(s.jeon) +
      '"/>' +
      '<polyline class="cc-line is-rent" points="' +
      path(s.rent) +
      '"/>' +
      dots +
      labels.join('') +
      '<text class="cc-legend is-buy" x="44" y="20">매매</text>' +
      '<text class="cc-legend is-jeonse" x="92" y="20">전세</text>' +
      '<text class="cc-legend is-rent" x="140" y="20">월세</text>' +
      '</svg></figure>'
    );
  }

  function calcBuyVsRent(form) {
    var price = man(form, 'price');
    var deposit = man(form, 'deposit');
    var rentDeposit = man(form, 'rent_deposit');
    var rent = man(form, 'rent');
    var cash = man(form, 'cash');
    if (!price || !deposit || !rent) {
      return '<p class="calc-placeholder">매매가·전세보증금·월세액을 넣으면 세제혜택과 집값 변동까지 반영한 2년·5년 순비용을 비교합니다.</p>';
    }
    var years = pick(form, 'years', '2') === '5' ? 5 : 2;
    var o = {
      price: price,
      deposit: deposit,
      rentDeposit: rentDeposit,
      rent: rent,
      cash: cash,
      mortgage: Math.min(15, Math.max(0, num(form, 'mortgage'))),
      jeonseRate: Math.min(15, Math.max(0, num(form, 'jeonse_rate'))),
      saveRate: Math.min(15, Math.max(0, num(form, 'save') / 100)),
      feeRate: Math.min(1, Math.max(0, num(form, 'fee') / 100)),
      grow: Math.max(-0.3, Math.min(0.3, signed(form, 'grow') / 100)),
      years: years,
      firstHome: pick(form, 'first', 'no') === 'yes',
      payoff: pick(form, 'payoff', 'amort'),
      dedLimit: man(form, 'ded'),
      salary: man(form, 'salary'),
      broker: pick(form, 'broker', 'yes') === 'yes'
    };

    var b = bvBuy(o);
    var j = bvJeonse(o);
    var r = bvRent(o);
    var s = bvSeries(o, b, j, r);
    var rows = [
      ['매매', b.total],
      ['전세', j.total],
      ['월세', r.total]
    ].sort(function (x, y) {
      return x[1] - y[1];
    });
    var best = rows[0];
    var gap = rows[2][1] - rows[0][1];
    var a = { buy: b, jeonse: j, rent: r };

    var head =
      '<p class="calc-big"><span>' +
      years +
      '년 순비용이 가장 낮은 쪽</span><strong>' +
      best[0] +
      (gap > 0 ? ' (' + wonBig(best[1]) + ', 가장 비싼 쪽보다 ' + wonBig(gap) + ' 적음)' : '') +
      '</strong></p>' +
      '<p class="calc-sub">매매 ' +
      wonBig(b.total) +
      ' · 전세 ' +
      wonBig(j.total) +
      ' · 월세 ' +
      wonBig(r.total) +
      ' · 월 환산 ' +
      wonBig(b.total / (years * 12)) +
      ' / ' +
      wonBig(j.total / (years * 12)) +
      ' / ' +
      wonBig(r.total / (years * 12)) +
      '</p>';

    var row = function (label, value, strong) {
      if (label === ' ') return '<div class="is-blank" aria-hidden="true"><dt></dt><dd></dd></div>';
      return '<div><dt>' + label + '</dt><dd>' + (strong ? '<strong>' + value + '</strong>' : value) + '</dd></div>';
    };
    var growLabel = (o.grow < 0 ? '−' : '') + Math.abs(o.grow * 100).toFixed(1) + '%';
    var apprText = b.appreciation === 0
      ? '0원'
      : b.appreciation > 0
      ? '−' + wonBig(b.appreciation)
      : '+' + wonBig(-b.appreciation);
    var colBuy =
      row('취득세·지방교육세' + (b.acq.cut ? ' (생애최초 −' + wonBig(b.acq.cut) + ')' : ''), wonBig(b.acq.total)) +
      row('주담대 이자(' + (o.payoff === 'amort' ? '원리금균등 30년' : '이자만') + ')', wonBig(b.interest)) +
      row('보유세(재산세·도시지역분·교육세)', wonBig(b.propYears)) +
      row('자기자본 ' + wonBig(b.equity) + ' 기회비용(세후)', wonBig(b.opp)) +
      row('주담대 이자 소득공제 절세', b.credit ? '−' + wonBig(b.credit) : b.loan ? '0원(요건 미충족)' : '0원(대출 없음)') +
      row('집값 변동(' + growLabel + '씩)', apprText) +
      row('중개보수(매수+매도, 상한)', o.broker ? wonBig(b.broker) : '0원(미포함)') +
      row(years + '년 합계', wonBig(b.total), true);
    var colJeonse =
      row('전세대출 이자', wonBig(j.interest)) +
      row('보증료(연 ' + (o.feeRate * 100).toFixed(2) + '%)', wonBig(j.fee)) +
      row('자기자본 ' + wonBig(j.equity) + ' 기회비용(세후)', wonBig(j.opp)) +
      row('전세대출 40% 소득공제 절세', j.credit ? '−' + wonBig(j.credit) : '0원(대출 없음)') +
      row('중개보수(전세, 상한)', o.broker ? wonBig(j.broker) : '0원(미포함)') +
      row(' ', '') +
      row(' ', '') +
      row(years + '년 합계', wonBig(j.total), true);
    var colRent =
      row('월세 ' + years * 12 + '개월', wonBig(r.rentYears)) +
      row('보증금 ' + wonBig(r.deposit) + ' 기회비용(세후)', wonBig(r.opp)) +
      row('월세 세액공제(' + pct(r.rate, 0) + ')', r.credit ? '−' + wonBig(r.credit) : '0원(요건 미충족)') +
      row('중개보수(월세, 환산 ' + wonBig(r.rentDeal) + ' 기준)', o.broker ? wonBig(r.broker) : '0원(미포함)') +
      row(' ', '') +
      row(' ', '') +
      row(' ', '') +
      row(years + '년 합계', wonBig(r.total), true);

    var html =
      head +
      '<div class="calc-grid3">' +
      '<dl class="calc-rows"><div class="is-head"><dt>매매</dt><dd>' +
      wonBig(price) +
      ' · 대출 ' +
      wonBig(b.loan) +
      ' · ' +
      (b.acq.rate * 100).toFixed(2) +
      '%</dd></div>' +
      colBuy +
      '</dl>' +
      '<dl class="calc-rows"><div class="is-head"><dt>전세</dt><dd>' +
      wonBig(deposit) +
      ' · 대출 ' +
      wonBig(j.loan) +
      ' · ' +
      (o.jeonseRate).toFixed(1) +
      '%</dd></div>' +
      colJeonse +
      '</dl>' +
      '<dl class="calc-rows"><div class="is-head"><dt>월세</dt><dd>월 ' +
      wonBig(rent) +
      ' · 보증금 ' +
      wonBig(rentDeposit) +
      '</dd></div>' +
      colRent +
      '</dl></div>' +
      bvBar(a, years) +
      bvLine(o, s);

    // 손익분기 상승률: 매매가 전세·월세와 같아지는 연 집값 상승률(중개보수는 현재 가정값으로 고정).
    var fixedBuy = b.acq.total + b.broker + b.interest + b.propYears + b.opp - b.credit;
    var breakEven = function (other) {
      var x = 1 + (fixedBuy - other) / price;
      if (x <= 0) return null;
      return Math.pow(x, 1 / years) - 1;
    };
    var beJ = breakEven(j.total);
    var beR = breakEven(r.total);
    var beText = function (v) {
      if (v === null) return '집값이 내려도 매매가 유리';
      return '연 ' + (v * 100).toFixed(1) + '% 이상';
    };
    html +=
      '<p class="calc-tip">집값 상승률 <strong>손익분기</strong> — 매매가 전세보다 유리해지려면 집값이 ' +
      beText(beJ) +
      ' 올라야 하고, 월세보다 유리해지려면 ' +
      beText(beR) +
      ' 올라야 합니다. 지금 넣은 가정은 연 ' +
      growLabel +
      '입니다.</p>';

    // 집값 변동 시나리오
    var scen = [0, 0.02, 0.04, -0.02];
    var sRows = scen
      .map(function (g) {
        var oo = {};
        for (var k in o) oo[k] = o[k];
        oo.grow = g;
        var bb = bvBuy(oo);
        var list = [
          ['매매', bb.total],
          ['전세', j.total],
          ['월세', r.total]
        ].sort(function (x, y) {
          return x[1] - y[1];
        });
        var win = Math.abs(list[2][1] - list[0][1]) < 10000 ? '비슷함' : list[0][0] + ' ' + comma((list[2][1] - list[0][1]) / 10000) + '만원 유리';
        return (
          '<tr' +
          (Math.abs(g - o.grow) < 0.0001 ? ' class="is-now"' : '') +
          '><td>' +
          (g === 0 ? '0%' : (g > 0 ? '+' : '−') + Math.abs(g * 100) + '%') +
          '</td><td>' +
          wonBig(bb.total) +
          '</td><td>' +
          wonBig(j.total) +
          '</td><td>' +
          wonBig(r.total) +
          '</td><td>' +
          win +
          '</td></tr>'
        );
      })
      .join('');
    html +=
      '<table class="calc-table"><caption>집값이 이렇게 움직이면 어느 쪽이 유리한가 (' +
      years +
      '년 순비용)</caption><thead><tr><th scope="col">연 상승률</th><th scope="col">매매</th><th scope="col">전세</th><th scope="col">월세</th><th scope="col">가장 유리한 쪽</th></tr></thead><tbody>' +
      sRows +
      '</tbody></table>';

    if (!b.dedOk && b.loan > 0) {
      html +=
        '<p class="calc-warn">공시가격을 매매가의 70%(' +
        wonBig(propertyTax(price).appraised) +
        ')로 보면 기준시가 6억원을 넘어, 장기주택저당차입금 이자 소득공제를 0원으로 두었습니다. 실제 공시가격이 6억원 이하라면 공제를 받을 수 있습니다.</p>';
    }
    if (o.payoff === 'amort' && b.loan > 0) {
      html +=
        '<p class="calc-note-inline">원리금균등은 ' +
        years +
        '년 동안 원금 ' +
        wonBig(b.principalPaid) +
        '을 갚고 남은 잔액이 ' +
        wonBig(b.endBalance) +
        '이 되는 조건입니다. 갚은 원금은 자산으로 남지만, 이 계산은 순수하게 나간 돈과 집값 변동만 비교합니다.</p>';
    }
    html +=
      '<p class="calc-note-inline">매매의 보유세는 공시가격을 매매가의 70%로 가정해 1세대 1주택 공정시장가액비율(43~45%)과 특례세율(0.05~0.35%), 도시지역분 0.14%, 지방교육세 20%로 계산했습니다. 취득세는 지방세법 제11조 세율에 지방교육세 10%를 더했고, 생애최초 감면은 12억원 이하 주택에 200만원을 뺀다. 기회비용은 예금 이자소득세 15.4%를 뺀 세후 값입니다. 중개보수는 공인중개사법 시행규칙 별표 1의 법정 상한요율(매매 0.4~0.7%, 임대차 0.3~0.6%, 월세는 보증금+월세×100 환산)로 매수·매도 각각, 전세·월세는 계약할 때 한 번 반영했고 부가세는 별도입니다.</p>' +
      '<p class="calc-src">근거: <a href="/buy-vs-jeonse-vs-rent-2026/">매매 vs 전세·월세 총비용 손익분기</a> · <a href="/housing-deduction-2026-comparison/">주택 공제 3종 비교</a> · 지방세법 제11조·제111조·제151조, 소득세법 제52조, 조세특례제한법 제87조·제95조의2</p>';
    return html;
  }

  /* ---------- ⑪ 건강보험 피부양자·지역가입자 vs 임의계속가입 ---------- */

  // 2026년 건강보험료율 7.19%, 2027년 같은 값으로 동결(2026.9.8. 건정심).
  // 장기요양보험료율은 소득 대비 0.9448%(2026) → 0.9994%(2027).
  var HI_RATE = 0.0719;
  var HI_POINT = 211.5; // 지역가입자 재산보험료 부과점수당 금액(2026·2027 동결)
  var HI_FLOOR = 20160; // 지역가입자 월 보험료 하한(보건복지부고시 제2025-222호)
  var HI_CAP = 4591740; // 지역가입자 월 보험료 상한

  // 국민건강보험법 시행령 별표 4 재산등급별 점수 60등급. [구간 상한(만원), 점수]
  // 재산세 과세표준 합계에서 기본공제 1억원을 뺀 금액을 넣는다.
  var REALTY_GRADES = [
    [450, 22], [900, 44], [1350, 66], [1800, 97], [2250, 122], [2700, 146], [3150, 171], [3600, 195],
    [4050, 219], [4500, 244], [5020, 268], [5590, 294], [6220, 320], [6930, 344], [7710, 365], [8590, 386],
    [9570, 412], [10700, 439], [11900, 465], [13300, 490], [14800, 516], [16400, 535], [18300, 559],
    [20400, 586], [22700, 611], [25300, 637], [28100, 659], [31300, 681], [34900, 706], [38800, 731],
    [43200, 757], [48100, 785], [53600, 812], [59700, 841], [66500, 881], [74000, 921], [82400, 961],
    [91800, 1001], [103000, 1041], [114000, 1091], [127000, 1141], [142000, 1191], [158000, 1241],
    [176000, 1291], [196000, 1341], [218000, 1391], [242000, 1451], [270000, 1511], [300000, 1571],
    [330000, 1641], [363000, 1711], [399300, 1781], [439230, 1851], [483153, 1921], [531468, 1991],
    [584615, 2061], [643077, 2131], [707385, 2201], [778124, 2271], [Infinity, 2341]
  ];

  function hiPoint(netMan) {
    if (!(netMan > 0)) return 0;
    for (var i = 0; i < REALTY_GRADES.length; i++) {
      if (netMan <= REALTY_GRADES[i][0]) return REALTY_GRADES[i][1];
    }
    return REALTY_GRADES[REALTY_GRADES.length - 1][1];
  }

  // 월 보험료 막대: 지역가입자와 임의계속가입을 나란히
  function hiBar(regionTotal, volTotal) {
    var items = [
      ['지역가입자', regionTotal, regionTotal <= volTotal],
      ['임의계속가입', volTotal, volTotal < regionTotal]
    ];
    var max = Math.max(regionTotal, volTotal, 1);
    var w = 200;
    var bars = items
      .map(function (it, idx) {
        var bw = Math.max(6, Math.round((w * it[1]) / max));
        var y = 12 + idx * 56;
        return (
          '<text class="cc-label" x="6" y="' +
          (y + 19) +
          '">' +
          it[0] +
          '</text>' +
          '<rect class="cc-track" x="86" y="' +
          y +
          '" width="' +
          w +
          '" height="28" rx="6"/>' +
          '<rect class="cc-bar' +
          (it[2] ? ' is-hi' : '') +
          '" x="86" y="' +
          y +
          '" width="' +
          bw +
          '" height="28" rx="6"/>' +
          '<text class="cc-value" x="' +
          Math.min(86 + bw + 8, 330) +
          '" y="' +
          (y + 19) +
          '">' +
          esc(won(it[1])) +
          '</text>'
        );
      })
      .join('');
    return (
      '<figure class="calc-chart">' +
      '<figcaption>월 보험료(건강보험+장기요양) 비교 — 피부양자로 남으면 0원</figcaption>' +
      '<svg viewBox="0 0 420 132" role="img" aria-label="지역가입자와 임의계속가입 월 보험료 막대 비교">' +
      bars +
      '</svg></figure>'
    );
  }

  // 36개월 누적선: 고른 기간에서 두 선이 얼마나 벌어지는지 한눈에
  function hiLine(regionTotal, volTotal, months) {
    var maxM = 36;
    var maxV = Math.max(regionTotal, volTotal) * maxM;
    var x0 = 52;
    var x1 = 398;
    var y0 = 148;
    var y1 = 26;
    var X = function (m) {
      return x0 + ((x1 - x0) * m) / maxM;
    };
    var Y = function (v) {
      return y0 - ((y0 - y1) * v) / (maxV || 1);
    };
    var path = function (total) {
      var out = [];
      for (var m = 0; m <= maxM; m++) out.push(X(m).toFixed(1) + ',' + Y(total * m).toFixed(1));
      return out.join(' ');
    };
    var labels = [0, 12, 24, 36]
      .map(function (m) {
        return (
          '<text class="cc-axis" x="' +
          X(m).toFixed(1) +
          '" y="166" text-anchor="middle">' +
          (m === 0 ? '퇴직' : m + '개월') +
          '</text>'
        );
      })
      .join('');
    return (
      '<figure class="calc-chart">' +
      '<figcaption>36개월 누적 보험료 — 점선은 고른 비교 기간(' + months + '개월)</figcaption>' +
      '<svg viewBox="0 0 420 182" role="img" aria-label="지역가입자와 임의계속가입 36개월 누적 보험료 선 그래프">' +
      '<text class="cc-axis" x="2" y="' +
      (y1 + 4) +
      '">' +
      esc(comma(maxV / 10000)) +
      '만</text>' +
      '<text class="cc-axis" x="2" y="' +
      (y0 + 4) +
      '">0</text>' +
      '<line class="cc-grid" x1="' +
      x0 +
      '" y1="' +
      y1 +
      '" x2="' +
      x1 +
      '" y2="' +
      y1 +
      '"/>' +
      '<line class="cc-grid" x1="' +
      x0 +
      '" y1="' +
      y0 +
      '" x2="' +
      x1 +
      '" y2="' +
      y0 +
      '"/>' +
      '<line class="cc-grid" x1="' +
      X(months).toFixed(1) +
      '" y1="' +
      y1 +
      '" x2="' +
      X(months).toFixed(1) +
      '" y2="' +
      y0 +
      '" stroke-dasharray="4 4"/>' +
      '<polyline class="cc-line is-buy" points="' +
      path(regionTotal) +
      '"/>' +
      '<polyline class="cc-line is-jeonse" points="' +
      path(volTotal) +
      '"/>' +
      '<circle class="cc-dot is-region" cx="' +
      X(months).toFixed(1) +
      '" cy="' +
      Y(regionTotal * months).toFixed(1) +
      '" r="4"/>' +
      '<circle class="cc-dot is-vol" cx="' +
      X(months).toFixed(1) +
      '" cy="' +
      Y(volTotal * months).toFixed(1) +
      '" r="4"/>' +
      labels +
      '<text class="cc-legend is-buy" x="52" y="18">지역가입자</text>' +
      '<text class="cc-legend is-jeonse" x="132" y="18">임의계속가입</text>' +
      '</svg></figure>'
    );
  }

  function calcHealthInsurance(form) {
    var retirePay = man(form, 'retire_pay');
    var income = man(form, 'income');
    var pension = Math.min(income, man(form, 'pension'));
    var bizIncome = man(form, 'biz_income');
    var bizReg = pick(form, 'business', 'no') === 'yes';
    var rentIncome = pick(form, 'rent', 'no') === 'yes';
    var property = man(form, 'property');
    var months = parseInt(pick(form, 'months', '36'), 10);
    if (months !== 12 && months !== 24 && months !== 36) months = 36;
    var family = pick(form, 'family', 'yes') === 'yes';
    var year = pick(form, 'year', '2026') === '2027' ? '2027' : '2026';
    var housingDebt = man(form, 'housing_debt');
    var housingKind = pick(form, 'housing_kind', 'none');
    if (housingKind !== 'own' && housingKind !== 'rent') housingKind = 'none';
    // 노인장기요양보험법 제9조 제1항(2026-11-27 시행): 건강보험료율 대비 장기요양보험료율 비율을 소수점 이하 다섯째자리에서 반올림한다.
    // 2026년 0.9448÷7.19=0.1314047…→0.1314(13.14%), 2027년 0.9994÷7.19=0.1389986…→0.1390(13.90%). 나누기의 부동소수점 오차로 10원이 어긋나지 않게 반올림 값을 그대로 쓴다.
    var careRate = year === '2027' ? 0.139 : 0.1314;

    if (!retirePay) {
      return '<p class="calc-placeholder">퇴직 전 보수월액과 퇴직 후 소득·재산을 넣으면 피부양자 유지 여부와 지역가입자·임의계속가입 보험료를 함께 계산합니다.</p>';
    }

    // --- 피부양자 판정 (국민건강보험법 시행규칙 별표 1의2)
    var reasons = [];
    if (!family) reasons.push('가족 중 직장가입자가 없으면 피부양자로 등재할 수 없습니다');
    if (income > 20000000) reasons.push('연간 합산소득 ' + won(income) + ' — 기준 2,000만원 초과');
    if (rentIncome) reasons.push('주택임대소득이 있으면 사업자등록 여부와 관계없이 피부양자에서 빠집니다');
    if (bizReg && bizIncome > 0) reasons.push('사업자등록이 있는데 사업소득 ' + won(bizIncome) + ' — 사업소득은 0원이어야 합니다');
    if (!bizReg && bizIncome > 5000000) reasons.push('사업자등록 없이 사업소득 ' + won(bizIncome) + ' — 기준 500만원 초과');
    if (property > 900000000) reasons.push('재산세 과세표준 ' + wonBig(property) + ' — 기준 9억원 초과');
    else if (property > 540000000 && income > 10000000)
      reasons.push('재산 과표 ' + wonBig(property) + '은 소득 1,000만원 이하일 때만 인정 — 소득 ' + won(income));
    var dependentOk = reasons.length === 0;

    // --- 주택금융부채 공제: 1세대 1주택은 잔액×공정시장가액비율(최대 5,000만원·과표 이내), 무주택 임차는 잔액×30%
    var debtDed = 0;
    if (housingKind === 'own') debtDed = Math.min(housingDebt * 0.44, 50000000, property);
    else if (housingKind === 'rent') debtDed = housingDebt * 0.3;
    debtDed = Math.floor(debtDed / 10000) * 10000;

    // --- 지역가입자: 소득월액×7.19% + 재산점수×211.5원, 장기요양은 건보료의 13.14%
    var other = Math.max(0, income - pension);
    var evalYear = other + pension * 0.5;
    var monthlyEval = evalYear / 12;
    var incomePremium = monthlyEval <= 280000 ? HI_FLOOR : monthlyEval * HI_RATE;
    var netProperty = Math.max(0, property - 100000000 - debtDed);
    var point = hiPoint(netProperty / 10000);
    var propertyPremium = point * HI_POINT;
    var regionHealth = Math.max(HI_FLOOR, Math.min(HI_CAP, incomePremium + propertyPremium));
    regionHealth = Math.floor(regionHealth / 10) * 10;
    var regionCare = Math.floor((regionHealth * careRate) / 10) * 10;
    var regionTotal = regionHealth + regionCare;

    // --- 임의계속가입: 보수월액 평균×7.19%의 50%(경감고시 제9조) + 보수 외 소득월액보험료
    var volBase = retirePay * HI_RATE * 0.5;
    var excess = Math.max(0, income - 20000000);
    var excessMonth = income > 0 ? (excess / 12) * ((other + pension * 0.5) / income) : 0;
    var volExtra = excessMonth * HI_RATE;
    var volHealth = Math.floor((volBase + volExtra) / 10) * 10;
    var volCare = Math.floor((volHealth * careRate) / 10) * 10;
    var volTotal = volHealth + volCare;

    var volCheaper = volTotal < regionTotal;
    var diff = Math.abs(regionTotal - volTotal);
    var cumDiff = diff * months;

    var html = '';
    if (dependentOk) {
      html +=
        '<p class="calc-big"><span>피부양자 판정</span><strong>유지 가능 — 보험료 0원</strong></p>' +
        '<p class="calc-sub">가족 직장가입자의 피부양자로 등재되면 건강보험료를 내지 않습니다. 탈락하면 지역가입자 ' +
        won(regionTotal) +
        '/월, 임의계속가입 ' +
        won(volTotal) +
        '/월입니다.</p>';
    } else {
      html +=
        '<p class="calc-big"><span>피부양자 판정</span><strong>탈락 — 지역가입자로 전환</strong></p>' +
        '<ul class="calc-reasons">' +
        reasons
          .map(function (r) {
            return '<li>' + esc(r) + '</li>';
          })
          .join('') +
        '</ul>';
    }

    html +=
      '<p class="calc-big"><span>' +
      (dependentOk ? '탈락했을 때 ' : '') +
      months +
      '개월 누적 보험료가 더 적은 쪽</span><strong>' +
      (volCheaper ? '임의계속가입' : '지역가입자') +
      ' — 월 ' +
      won(diff) +
      ', ' +
      months +
      '개월 ' +
      won(cumDiff) +
      ' 적음</strong></p>' +
      '<p class="calc-sub">월 합계 지역 ' +
      won(regionTotal) +
      ' · 임의계속 ' +
      won(volTotal) +
      ' · 36개월 누적 지역 ' +
      won(regionTotal * 36) +
      ' / 임의계속 ' +
      won(volTotal * 36) +
      '</p>';

    var row = function (label, a, b) {
      return '<tr><td>' + label + '</td><td>' + a + '</td><td>' + b + '</td></tr>';
    };
    html +=
      '<table class="calc-table"><caption>' +
      year +
      '년 요율로 계산한 월 보험료 — 지역가입자 vs 임의계속가입</caption>' +
      '<thead><tr><th scope="col">항목</th><th scope="col">지역가입자</th><th scope="col">임의계속가입</th></tr></thead><tbody>' +
      row('기준', '소득 ' + won(income) + ' + 재산 과표 ' + wonBig(property), '퇴직 전 보수월액 ' + won(retirePay)) +
      (debtDed
        ? row(
            '주택금융부채 공제',
            '−' + won(debtDed) + (housingKind === 'own' ? ' (잔액×공정시장가액비율, 최대 5,000만원)' : ' (잔액×30%)'),
            '— (재산을 부과하지 않음)'
          )
        : '') +
      row(
        '소득분',
        won(incomePremium) + (monthlyEval <= 280000 ? ' (최저보험료)' : ''),
        won(volBase) + ' (보수월액의 3.595%)'
      ) +
      row(
        '재산분',
        point ? point + '점 × 211.5원 = ' + won(propertyPremium) : '0원 (과표 1억원 이하)',
        '— (재산은 부과하지 않음)'
      ) +
      row('보수 외 소득분', '— (소득분에 포함)', volExtra ? won(volExtra) : '0원 (2,000만원 이하)') +
      row('건강보험료', won(regionHealth), won(volHealth)) +
      row('장기요양보험료', won(regionCare), won(volCare)) +
      row('월 합계', '<strong>' + won(regionTotal) + '</strong>', '<strong>' + won(volTotal) + '</strong>') +
      row(months + '개월 누적', won(regionTotal * months), won(volTotal * months)) +
      (months === 36 ? '' : row('36개월 누적', won(regionTotal * 36), won(volTotal * 36))) +
      '</tbody></table>' +
      hiBar(regionTotal, volTotal) +
      hiLine(regionTotal, volTotal, months);

    html +=
      '<p class="calc-note-inline">지역가입자 보험료는 세대 단위로 매깁니다. 소득월액(사업·이자·배당·기타 100%, 근로·연금 50%)×7.19%에 재산등급 점수×211.5원을 더하고, 월 20,160원에서 4,591,740원 사이로 맞춘 뒤 장기요양보험료(건보료의 ' +
      (careRate * 100).toFixed(2) +
      '%)를 붙입니다. 재산은 과세표준에서 기본공제 1억원과 주택금융부채 공제액을 뺀 금액으로 점수를 정합니다. 임의계속가입은 퇴직 전 12개월 보수월액 평균의 7.19%에서 경감 50%를 적용해 3.595%만 내고, 연 2,000만원을 넘는 소득에는 보수 외 소득월액보험료가 따로 붙습니다.</p>' +
      '<p class="calc-src">근거: <a href="/health-insurance-dependent-voluntary-2026/">건강보험 피부양자 탈락 · 지역 vs 임의계속가입</a> · <a href="/health-insurance-premium-cut-2026/">건강보험료 연말정산·지역가입자 조정 신청</a> · 국민건강보험법 제69조·제71조·제110조, 시행령 제41조·제42조·별표 4, 시행규칙 별표 1의2, 보험료 경감고시 제9조</p>';
    return html;
  }

  /* ---------- ⑫ 버팀목(일반·청년·신혼) vs 시중은행 전세대출 ---------- */

  // 순자산 기준은 통계청 가계금융복지조사 소득 3분위 전체가구 평균값(2026년 3억 4,500만원).
  var JL_ASSET_CAP = 345000000;
  var JL_MIN_RATE = 0.01;
  // 정책대출 보증료 참고 범위(연) — 비교표에는 넣지 않고 안내만 한다.
  var JL_FEE_NOTE = 'HF 0.12%(보증금 1억 이하)·0.15~0.22%(1억 초과~4억) · HUG 0.05%+반환보증 0.128~0.154%';

  // 국토교통부 고시 변동금리(2026년 10월 19일 기준). 소득·보증금 구간으로 기본금리가 갈린다.
  function jlBaseRate(type, income, deposit) {
    var m = income / 10000;
    var d = deposit / 10000;
    if (type === 'youth') {
      if (m <= 2000) return 0.022;
      if (m <= 4000) return 0.025;
      if (m <= 6000) return 0.029;
      return 0.033;
    }
    if (type === 'newlywed') {
      var add = d <= 5000 ? 0 : d <= 10000 ? 0.001 : d <= 15000 ? 0.002 : 0.003;
      if (m <= 2000) return 0.019 + add;
      if (m <= 4000) return 0.022 + add;
      if (m <= 6000) return 0.026 + add;
      return 0.030 + add;
    }
    if (m <= 2000) return d <= 5000 ? 0.025 : d <= 10000 ? 0.026 : 0.027;
    if (m <= 4000) return d <= 5000 ? 0.027 : d <= 10000 ? 0.028 : 0.029;
    if (m <= 6000) return d <= 5000 ? 0.030 : d <= 10000 ? 0.031 : 0.032;
    return d <= 5000 ? 0.033 : d <= 10000 ? 0.034 : 0.035;
  }

  function jlPolicy(o) {
    var kids2 = o.kids >= 2;
    var p = { reasons: [] };
    if (o.type === 'youth') {
      p.label = '청년전용 버팀목';
      p.incomeCap = kids2 ? 60000000 : 50000000;
      p.depositCap = 300000000;
      p.limitCap = 150000000;
      p.ratio = 0.8;
    } else if (o.type === 'newlywed') {
      p.label = '신혼부부전용 버팀목';
      p.incomeCap = 75000000;
      p.depositCap = o.region === 'cap' ? 400000000 : 300000000;
      p.limitCap = o.region === 'cap' ? 250000000 : 160000000;
      p.ratio = 0.8;
    } else {
      p.label = '일반 버팀목';
      p.incomeCap = kids2 ? 60000000 : 50000000;
      p.depositCap = kids2
        ? o.region === 'cap'
          ? 400000000
          : 300000000
        : o.region === 'cap'
        ? 300000000
        : 200000000;
      p.limitCap = kids2
        ? o.region === 'cap'
          ? 250000000
          : 160000000
        : o.region === 'cap'
        ? 120000000
        : 80000000;
      p.ratio = kids2 ? 0.8 : 0.7;
    }
    if (!o.deposit) p.reasons.push('임차보증금을 넣어야 한도를 계산할 수 있습니다');
    if (o.income > p.incomeCap) {
      // 신혼부부전용은 2026년 10월부터 합산 7,500만원을 넘어도 신청인 1인 소득이 5,000만원 이하면 신청할 수 있다(가산 0.3%p).
      if (o.type === 'newlywed' && o.ownIncome > 0 && o.ownIncome <= 50000000) {
        p.incomeRelief = true;
      } else {
        p.reasons.push('부부합산 연소득 ' + won(o.income) + ' — 기준 ' + won(p.incomeCap) + ' 초과');
      }
    }
    if (o.asset > JL_ASSET_CAP)
      p.reasons.push('합산 순자산 ' + wonBig(o.asset) + ' — 기준 3억 4,500만원 초과');
    if (o.deposit > p.depositCap)
      p.reasons.push(
        '임차보증금 ' + wonBig(o.deposit) + ' — ' + (o.region === 'cap' ? '수도권' : '수도권 외') + ' 기준 ' + wonBig(p.depositCap) + ' 초과'
      );
    p.ok = p.reasons.length === 0;

    p.baseRate = jlBaseRate(o.type, o.income, o.deposit);
    // 자녀 우대 0.3·0.5·0.7%p(우대 상한 0.5%p, 다자녀 0.7%p), 지방 주택 0.2%p 인하.
    p.kidsCut = o.kids >= 3 ? 0.007 : o.kids === 2 ? 0.005 : o.kids === 1 ? 0.003 : 0;
    p.regionCut = o.region === 'local' ? 0.002 : 0;
    // 신혼 소득 완화를 받으면 0.3%p를 더한다.
    p.reliefAdd = p.incomeRelief ? 0.003 : 0;
    var rate = p.baseRate - p.kidsCut - p.regionCut + p.reliefAdd;
    p.rate = Math.max(JL_MIN_RATE, Math.round(rate * 10000) / 10000);

    p.limitByRatio = Math.floor((o.deposit * p.ratio) / 10000) * 10000;
    p.limit = Math.min(p.limitByRatio, p.limitCap);
    p.limitHit = p.limitByRatio > p.limitCap;
    p.amount = p.limit;

    p.months = o.term * 12;
    p.interest = p.amount * p.rate * o.term;
    p.month = (p.amount * p.rate) / 12;
    p.bankRate = o.bankRate;
    p.bInterest = p.amount * o.bankRate * o.term;
    p.bMonth = (p.amount * o.bankRate) / 12;
    p.save = p.bInterest - p.interest;
    p.saveMonth = p.bMonth - p.month;
    p.diffRate = o.bankRate - p.rate;
    return p;
  }

  function jlBar(p) {
    var max = Math.max(p.interest, p.bInterest, 1);
    var w = 250;
    var pw = Math.max(4, Math.round((w * p.interest) / max));
    var bw = Math.max(4, Math.round((w * p.bInterest) / max));
    var man = function (n) {
      return comma(Math.round(n / 10000)) + '만원';
    };
    return (
      '<figure class="calc-chart">' +
      '<figcaption>' +
      p.months / 12 +
      '년 이자 합계 — 같은 금액을 빌렸을 때</figcaption>' +
      '<svg viewBox="0 0 420 132" role="img" aria-label="버팀목 이자 ' +
      esc(man(p.interest)) +
      ', 시중은행 이자 ' +
      esc(man(p.bInterest)) +
      '">' +
      '<text class="cc-label" x="0" y="30">버팀목</text>' +
      '<rect class="cc-track" x="52" y="12" width="' +
      w +
      '" height="28" rx="6"/>' +
      '<rect class="cc-bar is-hi" x="52" y="12" width="' +
      pw +
      '" height="28" rx="6"/>' +
      '<text class="cc-value" x="' +
      Math.min(52 + pw + 10, 352) +
      '" y="31">' +
      esc(man(p.interest)) +
      '</text>' +
      '<text class="cc-label" x="0" y="88">시중은행</text>' +
      '<rect class="cc-track" x="52" y="70" width="' +
      w +
      '" height="28" rx="6"/>' +
      '<rect class="cc-bar" x="52" y="70" width="' +
      bw +
      '" height="28" rx="6"/>' +
      '<text class="cc-value" x="' +
      Math.min(52 + bw + 10, 352) +
      '" y="89">' +
      esc(man(p.bInterest)) +
      '</text>' +
      '<text class="cc-axis" x="52" y="124">연 ' +
      pct(p.rate, 2) +
      ' vs 연 ' +
      pct(p.bankRate, 2) +
      ' · 월 ' +
      esc(man(p.month)) +
      ' vs ' +
      esc(man(p.bMonth)) +
      '</text>' +
      '</svg></figure>'
    );
  }

  // 월별 누적 이자 절감액 — 대출 기간 동안 차이가 얼마나 쌓이는지 보여 준다.
  function jlLine(p) {
    var months = p.months;
    var max = Math.max(Math.abs(p.save), 1);
    var x0 = 40;
    var x1 = 400;
    var y0 = 150;
    var y1 = 22;
    var X = function (m) {
      return x0 + ((x1 - x0) * m) / months;
    };
    var Y = function (v) {
      return y0 - ((y0 - y1) * v) / max;
    };
    var pts = [];
    for (var m = 0; m <= months; m++) pts.push(X(m).toFixed(1) + ',' + Y((p.save * m) / months).toFixed(1));
    var marks = [0, Math.round(months / 2), months];
    var labels = marks
      .map(function (m) {
        return (
          '<text class="cc-axis" x="' +
          X(m).toFixed(1) +
          '" y="168" text-anchor="middle">' +
          (m === 0 ? '계약' : m + '개월') +
          '</text>'
        );
      })
      .join('');
    return (
      '<figure class="calc-chart">' +
      '<figcaption>월별 누적 이자 차이 — ' +
      months +
      '개월에 ' +
      esc(won(p.save)) +
      '</figcaption>' +
      '<svg viewBox="0 0 420 180" role="img" aria-label="월별 누적 이자 절감액 선 그래프">' +
      '<text class="cc-axis" x="0" y="' +
      (y1 + 4) +
      '">' +
      esc(comma(Math.round(max / 10000))) +
      '만</text>' +
      '<text class="cc-axis" x="0" y="' +
      (y0 + 4) +
      '">0</text>' +
      '<line class="cc-grid" x1="' +
      x0 +
      '" y1="' +
      y1 +
      '" x2="' +
      x1 +
      '" y2="' +
      y1 +
      '"/>' +
      '<line class="cc-grid" x1="' +
      x0 +
      '" y1="' +
      y0 +
      '" x2="' +
      x1 +
      '" y2="' +
      y0 +
      '"/>' +
      '<polyline class="cc-line is-jeonse" points="' +
      pts.join(' ') +
      '"/>' +
      '<circle class="cc-dot" cx="' +
      X(months).toFixed(1) +
      '" cy="' +
      Y(p.save).toFixed(1) +
      '" r="4.5"/>' +
      labels +
      '</svg></figure>'
    );
  }

  function calcJeonseLoan(form) {
    var o = {
      type: pick(form, 'type', 'normal'),
      region: pick(form, 'region', 'cap') === 'local' ? 'local' : 'cap',
      deposit: man(form, 'deposit'),
      income: man(form, 'income'),
      ownIncome: man(form, 'own_income'),
      asset: Math.round(num(form, 'asset') * 100000000),
      kids: parseInt(pick(form, 'kids', '0'), 10) || 0,
      bankRate: num(form, 'bank_rate') / 100,
      term: pick(form, 'term', '2') === '4' ? 4 : 2
    };
    if (o.type !== 'youth' && o.type !== 'newlywed') o.type = 'normal';

    if (!o.deposit) {
      return '<p class="calc-placeholder">대상 유형과 임차보증금·소득·순자산을 넣으면 버팀목 자격과 한도, 시중은행과의 이자 차이를 계산합니다.</p>';
    }

    var p = jlPolicy(o);
    var html = '';
    if (p.ok) {
      html +=
        '<p class="calc-big"><span>' +
        p.label +
        ' 자격 판정</span><strong>신청 가능 — 연 ' +
        pct(p.rate, 2) +
        ', 최대 ' +
        wonBig(p.limit) +
        '</strong></p>' +
        '<p class="calc-sub">부부합산 소득 ' +
        won(o.income) +
        ' · 순자산 ' +
        wonBig(o.asset) +
        ' · 임차보증금 ' +
        wonBig(o.deposit) +
        ' 기준입니다. 실제 승인액은 소득·신용도·보증기관 심사에 따라 한도보다 줄어들 수 있습니다.</p>';
    } else {
      html +=
        '<p class="calc-big"><span>' +
        p.label +
        ' 자격 판정</span><strong>대출 불가 — 사유 확인</strong></p>' +
        '<ul class="calc-reasons">' +
        p.reasons
          .map(function (r) {
            return '<li>' + esc(r) + '</li>';
          })
          .join('') +
        '</ul>' +
        '<p class="calc-sub">조건을 채웠다면 대출 가능액은 ' +
        wonBig(p.limit) +
        '(연 ' +
        pct(p.rate, 2) +
        ')이었습니다. 아래 비교는 그 금액을 빌렸다고 가정한 값이니, 자격을 갖춘 뒤 다시 확인하세요.</p>';
    }

    html +=
      '<p class="calc-big"><span>' +
      o.term +
      '년 이자 차이</span><strong>' +
      (p.save > 0 ? '버팀목이 ' + won(p.save) + ' 적음' : '차이가 없습니다') +
      '</strong></p>' +
      '<p class="calc-sub">월 이자 버팀목 ' +
      won(p.month) +
      ' · 시중은행 ' +
      won(p.bMonth) +
      ' (월 ' +
      won(p.saveMonth) +
      ' 차) · 금리차 연 ' +
      (Math.round(p.diffRate * 10000) / 100).toFixed(2) +
      '%p</p>';

    var row = function (label, a, b, cls) {
      return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + label + '</td><td>' + a + '</td><td>' + b + '</td></tr>';
    };
    // 보증기관별 연 보증료율 범위 — HF 0.12%(1억 이하)·0.15~0.22%(1억 초과~4억), HUG 0.05%+0.128%(아파트)·0.154%(그 외)
    var feeLow = p.amount <= 100000000 ? 0.0012 : 0.0015;
    var feeHigh = p.amount <= 100000000 ? 0.00204 : 0.0022;
    var feeText =
      won(p.amount * feeLow) + '~' + won(p.amount * feeHigh) + ' (연 ' + (feeLow * 100).toFixed(3).replace(/0+$/, '') + '~' + (feeHigh * 100).toFixed(3).replace(/0+$/, '') + '%)';
    html +=
      '<table class="calc-table"><caption>버팀목 vs 시중은행 — 대출 ' +
      wonBig(p.amount) +
      ', ' +
      o.term +
      '년 만기일시상환 기준</caption>' +
      '<thead><tr><th scope="col">항목</th><th scope="col">' +
      p.label +
      '</th><th scope="col">시중은행 전세대출</th></tr></thead><tbody>' +
      row('적용 금리(연)', '<strong>' + pct(p.rate, 2) + '</strong>', pct(p.bankRate, 2)) +
      (p.kidsCut || p.regionCut || p.reliefAdd
        ? row(
            '금리 조정',
            (p.kidsCut ? '자녀 우대 −' + (p.kidsCut * 100).toFixed(1) + '%p' : '') +
              (p.kidsCut && (p.regionCut || p.reliefAdd) ? ' · ' : '') +
              (p.regionCut ? '지방 −0.2%p' : '') +
              (p.regionCut && p.reliefAdd ? ' · ' : '') +
              (p.reliefAdd ? '신혼 소득 완화 +0.3%p' : ''),
            '—'
          )
        : '') +
      row('대출금액', wonBig(p.amount), wonBig(p.amount)) +
      row('월 이자', won(p.month), won(p.bMonth)) +
      row('연 이자', won(p.month * 12), won(p.bMonth * 12)) +
      row(o.term + '년 총이자', '<strong>' + won(p.interest) + '</strong>', '<strong>' + won(p.bInterest) + '</strong>', 'is-now') +
      row('보증료(연, 참고)', feeText, '같은 구조 — 보증기관별 차이') +
      row(o.term + '년 절감액', '<strong>' + won(p.save) + '</strong>', '—') +
      '</tbody></table>' +
      jlBar(p) +
      jlLine(p);

    html +=
      '<p class="calc-note-inline">버팀목 기본금리는 국토교통부 고시 변동금리(2026년 10월 19일 기준)로, 부부합산 소득과 임차보증금 구간에 따라 정해집니다. 여기서 자녀 우대(1자녀 0.3%p·2자녀 0.5%p·3자녀 0.7%p)와 지방 주택 인하(0.2%p)를 반영했고, 우대 적용 후 금리가 연 1.0%보다 낮아지면 1.0%로 맞췄습니다. 시중은행 금리는 2026년 10월 신규 취급 평균 4.63%를 기본값으로 넣었습니다(5대 은행 12월 4일 창구 금리 3.85~6.55%).</p>' +
      (p.incomeRelief
        ? '<p class="calc-warn">신혼 소득 완화를 적용했습니다. 부부합산 소득이 7,500만원을 넘지만 신청인 본인 소득이 5,000만원 이하(입력값 ' + won(o.ownIncome) + ')라 2026년 10월 19일부터 신청할 수 있고, 대신 금리에 0.3%p가 붙습니다. 이때는 신청인이 매매·임대차계약서상 계약자여야 하고, DTI는 신청인 한 사람의 소득·부채로만 심사합니다.</p>'
        : '') +
      '<p class="calc-note-inline"><strong>보증료는 이자와 별도</strong>로 냅니다. HF 주택금융신용보증서는 0.12%(보증금 1억원 이하)·0.15~0.22%(1억원 초과~4억원), HUG 전세금안심대출보증은 대출금의 0.05%에 전세금반환보증금액의 0.128%(아파트)·0.154%(그 외)를 더합니다. 위 표는 보증금액과 대출금액이 같다고 보고 계산한 연 보증료의 대략 범위입니다. 실제 보증료는 보증기관 심사·보증금·주택 유형에 따라 달라 별도로 확인해야 합니다.</p>' +
      '<p class="calc-src">근거: <a href="/jeonse-loan-bultimmok-vs-bank-2026/">버팀목·청년·신혼 전세대출 자격·금리·한도와 시중은행 비교</a> · <a href="/jeonse-loan-vs-rent-credit-2026/">전세대출 이자 vs 월세 세액공제</a> · 주택도시기금 버팀목전세자금대출 상품안내(2026.10.19 고시), 국민건강보험공단·한국은행 ECOS·금융감독원 금융상품통합비교공시</p>';
    return html;
  }

  /* ---------- ⑬ 스트레스 DSR 3단계 · 연봉별 주담대 최대 한도 ---------- */

  // 2027년 상반기(2027.1.1~6.30) 은행연합회 스트레스금리 공시(2026.12.31, 1.50% → 하한 적용) 기준.
  // 2026년 하반기(2026.7.1~12.31, 2026.6.30 공시)와 같은 값이다.
  // 수도권·규제지역 주담대는 하한 3.0%, 그 밖(지방 비규제)은 1.5%에 기본 적용비율 50%(2단계, 2027.6.30까지).
  var DSR_STRESS = { cap: 0.03, local: 0.015 };
  var DSR_BASE_RATIO = { cap: 1, local: 0.5 };

  // 고정금리 기간(또는 금리변동주기) 5년이 만기에서 차지하는 비중으로 구간을 고른다.
  function dsrBand(term, ratios) {
    var share = 5 / term;
    if (share < 0.3) return ratios[0];
    if (share < 0.5) return ratios[1];
    if (share < 0.7) return ratios[2];
    return 0; // 만기의 70% 이상이면 스트레스 금리 미적용(순수 고정)
  }

  // 실제로 한도 계산에 더하는 스트레스 가산(%p).
  function dsrAddon(region, kind, term) {
    if (kind === 'fixed') return 0;
    var ratio =
      kind === 'mixed'
        ? dsrBand(term, region === 'cap' ? [0.8, 0.6, 0.4] : [0.6, 0.4, 0.2])
        : kind === 'cycle'
        ? dsrBand(term, region === 'cap' ? [0.4, 0.3, 0.2] : [0.3, 0.2, 0.1])
        : 1;
    // 0.01%p 단위로 맞춰 표시값과 계산값이 어긋나지 않게 한다(지방 주기형 0.225% → 0.23%).
    return Math.round(DSR_STRESS[region] * DSR_BASE_RATIO[region] * ratio * 10000) / 10000;
  }

  // 월 상환 여력으로 빌릴 수 있는 원금(역산). 원금균등은 1년차 원리금을 기준으로 한다.
  function dsrLimit(annual, rate, months, method) {
    if (!(annual > 0) || !(months > 0)) return 0;
    var rm = rate / 12;
    if (method === 'principal') {
      var denom = 12 / months + rm * (12 - 66 / months);
      return denom > 0 ? annual / denom : 0;
    }
    if (!rm) return (annual * months) / 12;
    return ((annual / 12) * (1 - Math.pow(1 + rm, -months))) / rm;
  }

  // 한도를 꽉 채웠을 때 실제 기본금리로 내는 월 상환액.
  function dsrMonthly(principal, rate, months, method) {
    if (!(principal > 0)) return 0;
    var rm = rate / 12;
    if (method === 'principal') return principal / months + principal * rm;
    if (!rm) return principal / months;
    return (principal * rm) / (1 - Math.pow(1 + rm, -months));
  }

  function dsrBar(rows) {
    var max = 1;
    rows.forEach(function (r) {
      if (r.limit > max) max = r.limit;
    });
    var w = 250;
    var out = '';
    rows.forEach(function (r, i) {
      var y = 12 + i * 52;
      var bw = Math.max(4, Math.round((w * r.limit) / max));
      out +=
        '<text class="cc-label" x="0" y="' +
        (y + 19) +
        '">' +
        esc(r.label) +
        '</text>' +
        '<rect class="cc-track" x="78" y="' +
        y +
        '" width="' +
        w +
        '" height="26" rx="6"/>' +
        '<rect class="cc-bar' +
        (r.hi ? ' is-hi' : '') +
        '" x="78" y="' +
        y +
        '" width="' +
        bw +
        '" height="26" rx="6"/>' +
        '<text class="cc-value" x="' +
        Math.min(78 + bw + 10, 330) +
        '" y="' +
        (y + 18) +
        '">' +
        esc(wonBig(r.limit)) +
        '</text>';
    });
    var h = 12 + rows.length * 52 + 14;
    return (
      '<figure class="calc-chart">' +
      '<figcaption>금리 유형별 최대 한도 — DSR 40%·' +
      rows[0].term +
      '년 기준</figcaption>' +
      '<svg viewBox="0 0 420 ' +
      h +
      '" role="img" aria-label="금리 유형별 주담대 최대 한도 막대 그래프">' +
      out +
      '</svg></figure>'
    );
  }

  function calcDsrLimit(form) {
    var income = man(form, 'income');
    var existing = man(form, 'existing');
    var rate = num(form, 'rate') / 100;
    var term = pick(form, 'term', '30') === '40' ? 40 : 30;
    var kind = pick(form, 'kind', 'variable');
    var region = pick(form, 'region', 'cap') === 'local' ? 'local' : 'cap';
    var method = pick(form, 'method', 'equal') === 'principal' ? 'principal' : 'equal';
    if (['variable', 'mixed', 'cycle', 'fixed'].indexOf(kind) < 0) kind = 'variable';

    if (!income) {
      return '<p class="calc-placeholder">세전 연소득과 신규 주담대 금리를 넣으면 스트레스 가산금리와 DSR 40%·50% 최대 한도를 계산합니다.</p>';
    }

    var months = term * 12;
    var addon = dsrAddon(region, kind, term);
    var review = rate + addon;
    var kindLabel = { variable: '변동형', mixed: '5년 혼합형', cycle: '5년 주기형', fixed: '순수 고정형' }[kind];
    var regionLabel = region === 'cap' ? '수도권·규제지역' : '지방(비규제)';
    var methodLabel = method === 'principal' ? '원금균등' : '원리금균등';

    var out = {};
    [0.4, 0.5].forEach(function (d) {
      var annualCap = income * d - existing;
      if (annualCap < 0) annualCap = 0;
      var limit = dsrLimit(annualCap, review, months, method);
      var rm = rate / 12;
      var interest =
        method === 'principal'
          ? (limit * rm * (months + 1)) / 2
          : dsrMonthly(limit, rate, months, method) * months - limit;
      out[d] = {
        annualCap: annualCap,
        limit: limit,
        month: dsrMonthly(limit, rate, months, method),
        interest: interest
      };
    });

    var noExisting = dsrLimit(income * 0.4, review, months, method);
    var cut = Math.max(0, noExisting - out[0.4].limit);
    var html = '';

    html +=
      '<p class="calc-big"><span>1금융권(DSR 40%) 최대 한도</span><strong>' +
      wonBig(out[0.4].limit) +
      '</strong></p>' +
      '<p class="calc-sub">심사에 쓰는 금리 연 ' +
      pct(review, 2) +
      '(기본 ' +
      pct(rate, 2) +
      ' + 스트레스 ' +
      (addon * 100).toFixed(2) +
      '%p) · ' +
      regionLabel +
      ' · ' +
      kindLabel +
      ' · ' +
      methodLabel +
      ' ' +
      term +
      '년 · 월 상환 여력 ' +
      won(out[0.4].annualCap / 12) +
      '</p>';

    if (out[0.4].annualCap <= 0) {
      html +=
        '<p class="calc-warn">기존 대출의 연 원리금 상환액이 연소득의 40%를 넘어 신규 주담대 여력이 없습니다. 기존 대출을 먼저 줄여야 합니다.</p>';
    }

    html +=
      '<p class="calc-big"><span>기존 대출 없을 때보다</span><strong>' +
      (existing > 0 ? won(cut) + ' 적음' : '한도 감소 없음') +
      '</strong></p>' +
      '<p class="calc-sub">' +
      (existing > 0
        ? '기존 대출 연 원리금 ' + won(existing) + '을 빼지 않았다면 한도는 ' + wonBig(noExisting) + '까지 나옵니다.'
        : '기존 대출을 0원으로 두었습니다. 다른 대출이 있으면 그 연 원리금을 넣어 다시 계산하세요.') +
      '</p>';

    var row = function (label, a, b, cls) {
      return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + label + '</td><td>' + a + '</td><td>' + b + '</td></tr>';
    };

    html +=
      '<table class="calc-table"><caption>DSR 40%(1금융권) vs 50%(2금융권) — ' +
      regionLabel +
      ' ' +
      kindLabel +
      ', ' +
      term +
      '년 ' +
      methodLabel +
      '</caption><thead><tr><th scope="col">항목</th><th scope="col">1금융권 40%</th><th scope="col">2금융권 50%</th></tr></thead><tbody>' +
      row('연소득', won(income), won(income)) +
      row('연간 원리금 상환 한도', won(income * 0.4), won(income * 0.5)) +
      row('기존 대출 차감', existing ? '−' + won(existing) : '0원', existing ? '−' + won(existing) : '0원') +
      row('신규 주담대 연 상환 여력', won(out[0.4].annualCap), won(out[0.5].annualCap)) +
      row('심사 적용 금리(연)', pct(review, 2), pct(review, 2)) +
      row('최대 한도', '<strong>' + wonBig(out[0.4].limit) + '</strong>', '<strong>' + wonBig(out[0.5].limit) + '</strong>', 'is-now') +
      row('한도만큼 빌렸을 때 월 상환액(기본금리)', won(out[0.4].month), won(out[0.5].month)) +
      row(term + '년 총 이자(참고)', won(out[0.4].interest), won(out[0.5].interest)) +
      '</tbody></table>';

    // 금리 유형별 비교 — 같은 소득·금리·기간에서 가산만 바꾼다.
    var kinds = [
      ['variable', '변동형'],
      ['mixed', '5년 혼합형'],
      ['cycle', '5년 주기형'],
      ['fixed', '순수 고정형']
    ];
    var rows = kinds.map(function (k) {
      var add = dsrAddon(region, k[0], term);
      var rv = rate + add;
      var l40 = dsrLimit(out[0.4].annualCap, rv, months, method);
      var l50 = dsrLimit(out[0.5].annualCap, rv, months, method);
      return { key: k[0], label: k[1], add: add, review: rv, limit: l40, limit50: l50, hi: k[0] === kind };
    });

    html +=
      '<table class="calc-table"><caption>금리 유형별 한도 비교 — ' +
      regionLabel +
      ' · ' +
      term +
      '년 · 기본금리 ' +
      pct(rate, 2) +
      '</caption><thead><tr><th scope="col">금리 유형</th><th scope="col">스트레스 가산</th><th scope="col">심사금리</th><th scope="col">DSR 40% 한도</th><th scope="col">DSR 50% 한도</th></tr></thead><tbody>' +
      rows
        .map(function (r) {
          return (
            '<tr' +
            (r.hi ? ' class="is-now"' : '') +
            '><td>' +
            r.label +
            '</td><td>' +
            (r.add ? '+' + (r.add * 100).toFixed(2) + '%p' : '미적용') +
            '</td><td>' +
            pct(r.review, 2) +
            '</td><td>' +
            (r.hi ? '<strong>' + wonBig(r.limit) + '</strong>' : wonBig(r.limit)) +
            '</td><td>' +
            wonBig(r.limit50) +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table>';

    html += dsrBar(
      rows
        .filter(function (r) {
          return r.key !== 'fixed';
        })
        .map(function (r) {
          return { label: r.label, limit: r.limit, hi: r.hi, term: term };
        })
        .concat([{ label: '스트레스 미적용', limit: dsrLimit(out[0.4].annualCap, rate, months, method), hi: false, term: term }])
    );

    html +=
      '<p class="calc-note-inline">스트레스 금리는 2026년 하반기 은행연합회 공시(2026.6.30, 적용 2026.7.1~12.31) 기준입니다. 수도권·규제지역 주담대는 하한 3.0%를 그대로, 지방 비규제 주담대는 1.5%에 기본 적용비율 50%를 곱한 0.75%를 씁니다. 여기에 금리 유형별 적용비율(변동 100%, 5년 혼합 30년 만기 80%, 5년 주기 40% · 지방은 2단계 비율인 60%·30%)을 곱한 값이 위 가산입니다. 스트레스 금리는 한도 계산에만 쓰고 실제로 내는 이자는 기본금리 그대로입니다.</p>' +
      '<p class="calc-src">근거: <a href="/credit-score-dsr-loan-rate-2026/">신용점수·스트레스 DSR과 대출 금리</a> · <a href="/didimdol-vs-newborn-special-loan-2026/">디딤돌 vs 신생아 특례대출</a> · 금융위원회 「3단계 스트레스 DSR」 행정지도(2026.6.30 공고), 가계부채 점검회의(2026.12.10), 은행연합회 스트레스금리 공시</p>';

    return html;
  }

  /* ---------- ⑭ 퇴직금 · 퇴직소득세 실수령액 & IRP 연금 수령 절세 ---------- */

  // 근속연수공제 — 2023년 1월 1일 이후 퇴직분(소득세법 제48조, 시행령 제148조)
  function sevServiceDeduction(years) {
    if (years <= 5) return 1000000 * years;
    if (years <= 10) return 5000000 + (years - 5) * 2000000;
    if (years <= 20) return 15000000 + (years - 10) * 2500000;
    return 40000000 + (years - 20) * 3000000;
  }

  function sevConvertedDeduction(converted) {
    if (converted <= 8000000) return converted;
    if (converted <= 70000000) return 8000000 + (converted - 8000000) * 0.6;
    if (converted <= 100000000) return 45200000 + (converted - 70000000) * 0.55;
    if (converted <= 300000000) return 61700000 + (converted - 100000000) * 0.45;
    return 151700000 + (converted - 300000000) * 0.35;
  }

  // 연분연승 방식 다섯 단계. 국세는 원 단위, 지방소득세는 10원 미만 버림.
  function sevTax(pay, years) {
    var service = Math.min(pay, sevServiceDeduction(years));
    var afterService = Math.max(0, pay - service);
    var converted = years > 0 ? (afterService * 12) / years : 0;
    var convDed = Math.min(converted, sevConvertedDeduction(converted));
    var base = Math.max(0, converted - convDed);
    var convertedTax = baseTax(base);
    var tax = (convertedTax / 12) * years;
    var national = Math.round(tax);
    var local = Math.floor((national * 0.1) / 10) * 10;
    return {
      service: service,
      afterService: afterService,
      converted: converted,
      convDed: convDed,
      base: base,
      convertedTax: convertedTax,
      national: national,
      local: local,
      total: national + local
    };
  }

  // 연금 실제 수령연차별 감면율 — 1~10년차 30%, 11~20년차 40%, 21년차~ 50%
  function sevCut(year) {
    if (year <= 10) return 0.3;
    if (year <= 20) return 0.4;
    return 0.5;
  }

  // 매년 같은 금액을 받아 잔액이 0이 되는 연금(연말 인출), 잔액은 연 rate로 운용.
  // 연금수령한도(평가액÷(11−연차)×120%)를 넘긴 금액은 감면 없이 퇴직소득세 100%가 붙는다.
  function sevPension(pay, taxTotal, period, rate) {
    var n = period;
    var annual = rate > 0 ? (pay * rate) / (1 - Math.pow(1 + rate, -n)) : pay / n;
    var tax = 0;
    var saved = 0;
    var extraTax = 0;
    var cum = [];
    var over = [];
    var running = 0;
    var balance = pay;
    for (var y = 1; y <= n; y++) {
      var limit = y <= 10 ? (balance / (11 - y)) * 1.2 : Infinity;
      var withdraw = Math.min(annual, balance * (1 + rate));
      var excess = Math.max(0, withdraw - limit);
      var baseTotal = pay > 0 ? (withdraw / pay) * taxTotal : 0;
      var baseExcess = pay > 0 ? (excess / pay) * taxTotal : 0;
      var cut = sevCut(y);
      tax += baseTotal - (baseTotal - baseExcess) * cut;
      saved += (baseTotal - baseExcess) * cut;
      extraTax += baseExcess * cut;
      running += (baseTotal - baseExcess) * cut;
      cum.push(running);
      if (excess > 0.5) over.push({ year: y, limit: limit, withdraw: withdraw, excess: excess });
      balance = balance * (1 + rate) - withdraw;
    }
    var total = annual * n;
    return {
      annual: annual,
      total: total,
      tax: tax,
      saved: saved,
      extraTax: extraTax,
      netSaved: saved,
      firstLimit: (pay / 10) * 1.2,
      afterTax: total - tax,
      cutRate: tax + saved > 0 ? saved / (tax + saved) : 0,
      cum: cum,
      over: over
    };
  }

  function shortWon(n) {
    n = Math.round(n);
    if (n >= 100000000) {
      var eok = Math.round(n / 1000000) / 100;
      return (eok % 1 === 0 ? comma(eok) : comma(Math.floor(eok)) + '.' + Math.round((eok - Math.floor(eok)) * 100)) + '억';
    }
    if (n >= 10000) {
      var man = Math.round(n / 1000) / 10;
      return (man % 1 === 0 ? comma(man) : comma(Math.floor(man)) + '.' + Math.round((man - Math.floor(man)) * 10)) + '만';
    }
    return comma(n) + '원';
  }

  function sevBar(rows) {
    var max = 1;
    rows.forEach(function (r) {
      if (r.value > max) max = r.value;
    });
    var w = 236;
    var out = '';
    rows.forEach(function (r, i) {
      var y = 14 + i * 44;
      var bw = Math.max(4, Math.round((w * r.value) / max));
      out +=
        '<text class="cc-label" x="0" y="' +
        (y + 17) +
        '">' +
        esc(r.label) +
        '</text>' +
        '<rect class="cc-track" x="92" y="' +
        y +
        '" width="' +
        w +
        '" height="24" rx="6"/>' +
        '<rect class="cc-bar' +
        (r.hi ? ' is-hi' : '') +
        '" x="92" y="' +
        y +
        '" width="' +
        bw +
        '" height="24" rx="6"/>' +
        '<text class="cc-value" x="' +
        Math.min(92 + bw + 8, 340) +
        '" y="' +
        (y + 17) +
        '">' +
        esc(shortWon(r.value)) +
        '</text>';
    });
    var h = 14 + rows.length * 44 + 10;
    return (
      '<figure class="calc-chart"><figcaption>받는 방식별 퇴직소득세 — 지방소득세 포함</figcaption>' +
      '<svg viewBox="0 0 420 ' +
      h +
      '" role="img" aria-label="일시금과 연금 수령 기간별 퇴직소득세 막대 그래프">' +
      out +
      '</svg></figure>'
    );
  }

  function sevLine(series, period) {
    var max = 1;
    series.forEach(function (v) {
      if (v > max) max = v;
    });
    var x0 = 58;
    var x1 = 396;
    var y0 = 22;
    var y1 = 128;
    var pts = series.map(function (v, i) {
      var x = x0 + ((x1 - x0) * i) / Math.max(1, series.length - 1);
      var y = y1 - ((y1 - y0) * v) / max;
      return Math.round(x * 10) / 10 + ',' + Math.round(y * 10) / 10;
    });
    var out = '';
    out +=
      '<line class="cc-axis" x1="' +
      x0 +
      '" y1="' +
      y1 +
      '" x2="' +
      x1 +
      '" y2="' +
      y1 +
      '"/>';
    out += '<text class="cc-axis" x="0" y="' + (y0 + 4) + '">' + shortWon(max) + '</text>';
    out += '<text class="cc-axis" x="0" y="' + (y1 + 4) + '">0원</text>';
    // 감면율이 바뀌는 11년차·21년차 경계
    [10, 20].forEach(function (y) {
      if (y < period) {
        var x = x0 + ((x1 - x0) * y) / Math.max(1, series.length - 1);
        out +=
          '<line class="cc-axis" x1="' +
          Math.round(x * 10) / 10 +
          '" y1="' +
          y0 +
          '" x2="' +
          Math.round(x * 10) / 10 +
          '" y2="' +
          y1 +
          '" stroke-dasharray="3 4"/>';
      }
    });
    out +=
      '<polyline class="cc-line" fill="none" points="' +
      [x0 + ',' + y1]
        .concat(pts)
        .join(' ') +
      '"/>';
    out += '<text class="cc-axis" x="' + x0 + '" y="' + (y1 + 20) + '">1년차</text>';
    out += '<text class="cc-axis" x="' + (x1 - 26) + '" y="' + (y1 + 20) + '">' + period + '년차</text>';
    out += '<text class="cc-value" x="' + (x1 - 2) + '" y="' + (y0 + 4) + '" text-anchor="end">누적 ' + shortWon(series[series.length - 1]) + '</text>';
    return (
      '<figure class="calc-chart"><figcaption>연차별 누적 절세액 — 감면 30%→40%→50% 구간</figcaption>' +
      '<svg viewBox="0 0 420 158" role="img" aria-label="연금 수령 연차별 누적 절세액 선 그래프">' +
      out +
      '</svg></figure>'
    );
  }

  function calcSeveranceTax(form) {
    var pay = man(form, 'pay');
    var years = Math.min(40, Math.max(1, Math.round(num(form, 'years'))));
    var period = parseInt(pick(form, 'period', '10'), 10);
    if ([5, 10, 15, 21].indexOf(period) < 0) period = 10;
    var rate = num(form, 'rate') / 100; // 0이면 세금만 비교
    if (!isFinite(rate) || rate < 0) rate = 0;

    if (!pay) {
      return '<p class="calc-placeholder">세전 퇴직금과 근속연수를 넣으면 일시금 퇴직소득세와 연금 수령 시 절세액을 계산합니다.</p>';
    }

    var lum = sevTax(pay, years);
    var plans = [5, 10, 15, 21].map(function (n) {
      return { period: n, p: sevPension(pay, lum.total, n, rate) };
    });
    var chosen = plans.filter(function (x) {
      return x.period === period;
    })[0];

    var html = '';
    html +=
      '<p class="calc-big"><span>IRP 연금 ' +
      period +
      '년 수령 시 실제 절세액</span><strong>' +
      wonBig(chosen.p.netSaved) +
      '</strong></p>' +
      '<p class="calc-sub">일시금이면 ' +
      wonBig(lum.total) +
      '을 내고 ' +
      wonBig(pay - lum.total) +
      '을 받습니다. 연금으로 ' +
      period +
      '년에 나눠 받으면 세금이 ' +
      wonBig(chosen.p.tax) +
      '으로 줄어 ' +
      wonBig(chosen.p.netSaved) +
      '이 남고, 세후 ' +
      wonBig(chosen.p.afterTax) +
      '을 받습니다(평균 감면 ' +
      pct(chosen.p.cutRate, 1) +
      ').' +
      (chosen.p.extraTax > 0.5
        ? ' 연금수령한도를 넘긴 몫에는 감면이 적용되지 않아, 한도 안에서만 받았다면 돌려받을 ' + wonBig(chosen.p.extraTax) + '은 받지 못합니다.'
        : '') +
      '</p>';

    if (chosen.p.over.length) {
      html +=
        '<p class="calc-warn">연금수령한도 초과 — ' +
        chosen.p.over.length +
        '개 연도에서 한도를 넘깁니다. 1년차 한도 ' +
        wonBig(chosen.p.over[0].limit) +
        '보다 ' +
        wonBig(chosen.p.over[0].excess) +
        '을 더 꺼내는 식입니다. 초과분에는 30·40·50% 감면이 적용되지 않고 퇴직소득세 100%가 원천징수되어, 한도 안에서만 받았다면 돌려받을 감면 ' +
        wonBig(chosen.p.extraTax) +
        '을 받지 못합니다. 한도를 지키려면 1년차에는 ' +
        wonBig(chosen.p.over[0].limit) +
        ' 이하로 받아야 합니다.</p>';
    } else {
      html +=
        '<p class="calc-note-inline">연금수령한도 점검 — 1년차 한도는 ' +
        wonBig(chosen.p.firstLimit) +
        '(평가액의 12%)이고, 이 계획의 1년차 인출액 ' +
        wonBig(chosen.p.annual) +
        '은 한도 안입니다. 연차가 쌓이면 한도가 커져 11년차부터는 계산식 자체를 적용하지 않습니다.</p>';
    }

    if (rate > 0) {
      html +=
        '<p class="calc-note-inline">연 ' +
        pct(rate, 1) +
        ' 운용수익을 가정하면 매년 ' +
        won(chosen.p.annual) +
        '씩 받아 ' +
        period +
        '년 동안 세전 ' +
        wonBig(chosen.p.total) +
        '을 받습니다. 늘어난 운용수익도 연금으로 받을 때 같은 비율로 퇴직소득세가 붙어, 세금 총액은 일시금보다 커질 수 있습니다.</p>';
    } else {
      html +=
        '<p class="calc-note-inline">운용수익률을 0%로 두면 세금만 비교합니다. 매년 세전 ' +
        won(chosen.p.annual) +
        '씩 ' +
        period +
        '년에 나눠 받는 셈입니다. IRP 안에서 운용수익이 나면 그만큼 과세이연되어 세후 금액이 더 커집니다.</p>';
    }

    var row = function (label, a, b, cls) {
      return (
        '<tr' +
        (cls ? ' class="' + cls + '"' : '') +
        '><td>' +
        label +
        '</td><td>' +
        a +
        '</td><td>' +
        b +
        '</td></tr>'
      );
    };

    html +=
      '<table class="calc-table"><caption>일시금 퇴직소득세 5단계 — 퇴직금 ' +
      wonBig(pay) +
      ' · 근속 ' +
      years +
      '년</caption><thead><tr><th scope="col">단계</th><th scope="col">계산</th><th scope="col">금액</th></tr></thead><tbody>' +
      row('① 퇴직소득금액', '비과세 소득 없음', wonBig(pay)) +
      row('② 근속연수공제', years + '년 구간', '−' + won(lum.service)) +
      row('③ 환산급여', '(' + shortWon(pay) + '−' + shortWon(lum.service) + ')×12÷' + years, wonBig(lum.converted)) +
      row('④ 환산급여공제', '구간별 공제율', '−' + won(lum.convDed)) +
      row('⑤ 과세표준', '③−④', wonBig(lum.base)) +
      row('⑥ 환산산출세액', '과세표준×기본세율', won(lum.convertedTax)) +
      row('⑦ 퇴직소득세', '⑥÷12×' + years + '년', won(lum.national)) +
      row('⑧ 지방소득세', '⑦×10%(10원 미만 버림)', won(lum.local)) +
      row('합계', '⑦+⑧', '<strong>' + wonBig(lum.total) + '</strong>', 'is-now') +
      row('세후 실수령액', '퇴직금−합계', '<strong>' + wonBig(pay - lum.total) + '</strong>') +
      '</tbody></table>';

    html +=
      '<table class="calc-table"><caption>일시금 vs IRP 연금 수령 — 퇴직금 ' +
      wonBig(pay) +
      ' · 운용수익률 연 ' +
      pct(rate, 1) +
      '</caption><thead><tr><th scope="col">받는 방식</th><th scope="col">세전 총 수령</th><th scope="col">퇴직소득세</th><th scope="col">세후 총 수령</th><th scope="col">절세액</th></tr></thead><tbody>' +
      '<tr><td>일시금</td><td>' +
      wonBig(pay) +
      '</td><td>' +
      wonBig(lum.total) +
      '</td><td>' +
      wonBig(pay - lum.total) +
      '</td><td>—</td></tr>' +
      plans
        .map(function (x) {
          return (
            '<tr' +
            (x.period === period ? ' class="is-now"' : '') +
            '><td>연금 ' +
            x.period +
            '년(연 ' +
            shortWon(x.p.annual) +
            ')</td><td>' +
            wonBig(x.p.total) +
            '</td><td>' +
            wonBig(x.p.tax) +
            '</td><td>' +
            (x.period === period ? '<strong>' : '') +
            wonBig(x.p.afterTax) +
            (x.period === period ? '</strong>' : '') +
            '</td><td>' +
            wonBig(x.p.netSaved) +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table>';

    html += sevBar(
      [{ label: '일시금', value: lum.total, hi: false }]
        .concat(
          plans.map(function (x) {
            return { label: '연금 ' + x.period + '년', value: x.p.tax, hi: x.period === period };
          })
        )
    );

    html += sevLine(chosen.p.cum, period);

    html +=
      '<p class="calc-note-inline">감면은 그해 연금으로 실제 받은 금액 비율만큼만 적용됩니다. 연금수령한도(평가액÷(11−연금수령연차)×120%)를 넘겨 꺼낸 금액은 감면 없이 퇴직소득세 100%가 붙고, 55세 이전 해지나 개시 신청 없는 인출도 연금외수령입니다. 근속연수공제는 2023년 1월 1일 이후 퇴직분 기준입니다.</p>' +
      '<p class="calc-src">근거: <a href="/severance-vs-retirement-pension-irp-2026/">퇴직금 vs 퇴직연금(IRP) — 일시금·연금 실수령 비교</a> · <a href="/retirement-pension-withdrawal-tax-2027/">퇴직연금 수령 — 30·40·50% 감면과 연금수령한도</a> · 소득세법 제48조·제55조·제129조, 시행령 제148조·제40조의2</p>';

    return html;
  }

  /* ---------- ⑮ 육아직 급여·6+6 부모육아휴직제 ---------- */

  var PL_FLOOR = 700000;
  var PL_SIX = [2500000, 2500000, 3000000, 3500000, 4000000, 4500000];

  // 구간별 월 상한 — 일반 250·200·160만원, 한부모 300·200·160만원, 6+6 250~450만원.
  function plCap(type, month, common) {
    if (type === 'single') {
      if (month <= 3) return 3000000;
      if (month <= 6) return 2000000;
      return 1600000;
    }
    if (type === 'six' && month <= 6) {
      if (month <= common) return PL_SIX[month - 1];
      return month <= 3 ? 2500000 : 2000000;
    }
    if (month <= 3) return 2500000;
    if (month <= 6) return 2000000;
    return 1600000;
  }

  // 휴직 개월 수만큼 월별 지급액을 만든다. 7개월째부터 통상임금의 80%, 하한 70만원.
  function plPay(type, wage, months, common) {
    var rows = [];
    var total = 0;
    for (var m = 1; m <= months; m++) {
      var rate = m <= 6 ? 1 : 0.8;
      var cap = plCap(type, m, common);
      var pay = 0;
      if (wage > 0) {
        pay = Math.min(wage * rate, cap);
        if (pay < PL_FLOOR) pay = PL_FLOOR;
        pay = Math.round(pay);
      }
      rows.push({ month: m, cap: cap, pay: pay, rate: rate });
      total += pay;
    }
    return { rows: rows, total: total, avg: months ? total / months : 0 };
  }

  // 월별 막대 — 본인(진한 초록)과 배우자(주황)를 나란히 그린다.
  function plBar(mine, spouse, n) {
    var max = 1;
    mine.forEach(function (r) {
      if (r.pay > max) max = r.pay;
    });
    (spouse || []).forEach(function (r) {
      if (r.pay > max) max = r.pay;
    });
    var x0 = 40;
    var x1 = 406;
    var y0 = 26;
    var y1 = 142;
    var slot = (x1 - x0) / n;
    var bw = Math.max(4, Math.min(9, Math.round(slot * 0.3)));
    var out = '';
    out += '<line class="cc-axis" x1="' + x0 + '" y1="' + y1 + '" x2="' + x1 + '" y2="' + y1 + '"/>';
    out += '<text class="cc-axis" x="0" y="' + (y0 + 4) + '">' + shortWon(max) + '</text>';
    out += '<text class="cc-axis" x="0" y="' + (y1 + 4) + '">0원</text>';
    for (var i = 1; i <= n; i++) {
      var cx = x0 + slot * (i - 0.5);
      var a = mine[i - 1];
      var b = spouse ? spouse[i - 1] : null;
      if (a) {
        var ha = Math.max(2, Math.round(((y1 - y0) * a.pay) / max));
        out += '<rect class="cc-bar is-mine" x="' + Math.round(cx - bw - 1) + '" y="' + (y1 - ha) + '" width="' + bw + '" height="' + ha + '" rx="2"><title>' + i + '개월차 본인 ' + won(a.pay) + '</title></rect>';
      }
      if (b) {
        var hb = Math.max(2, Math.round(((y1 - y0) * b.pay) / max));
        out += '<rect class="cc-bar is-spouse" x="' + Math.round(cx + 1) + '" y="' + (y1 - hb) + '" width="' + bw + '" height="' + hb + '" rx="2"><title>' + i + '개월차 배우자 ' + won(b.pay) + '</title></rect>';
      }
      if (n <= 12 || i % 2 === 1 || i === n) {
        out += '<text class="cc-axis" x="' + Math.round(cx) + '" y="' + (y1 + 16) + '" text-anchor="middle">' + i + '</text>';
      }
    }
    out += '<text class="cc-legend is-jeonse" x="' + x0 + '" y="14">■ 본인</text>';
    if (spouse) out += '<text class="cc-legend is-rent" x="' + (x0 + 58) + '" y="14">■ 배우자</text>';
    return (
      '<figure class="calc-chart"><figcaption>월별 육아휴직 급여 — 세전, 하한 70만원 반영</figcaption>' +
      '<svg viewBox="0 0 420 178" role="img" aria-label="월별 육아휴직 급여 막대 그래프">' +
      out +
      '</svg></figure>'
    );
  }

  function calcParentalLeave(form) {
    var wage = man(form, 'wage');
    var spouseWage = man(form, 'spouse_wage');
    var months = Math.min(18, Math.max(1, Math.round(num(form, 'months'))));
    var spouseMonths = Math.min(18, Math.max(0, Math.round(num(form, 'spouse_months'))));
    var type = pick(form, 'type', 'general');
    if (['general', 'six', 'single'].indexOf(type) < 0) type = 'general';
    var note = '';

    if (type === 'single') {
      spouseMonths = 0;
      spouseWage = 0;
    }
    if (type === 'six' && (spouseMonths < 1 || !spouseWage)) {
      type = 'general';
      note = '배우자 휴직 개월이 0이라 6+6 부모육아휴직제 대상이 아닙니다. 일반 기준으로 계산했습니다.';
    }
    if (!wage) {
      return '<p class="calc-placeholder">본인 월 통상임금을 넣으면 구간별 상한과 부부 합산 수령액을 계산합니다.</p>';
    }

    var common = type === 'six' ? Math.min(months, spouseMonths, 6) : 0;
    var mine = plPay(type, wage, months, common);
    var spouse = spouseMonths > 0 ? plPay(type === 'six' ? 'six' : 'general', spouseWage, spouseMonths, common) : null;
    var total = mine.total + (spouse ? spouse.total : 0);

    var html = '';
    html +=
      '<p class="calc-big"><span>부부 합산 육아휴직 급여</span><strong>' +
      wonBig(total) +
      '</strong></p>' +
      '<p class="calc-sub">본인 ' +
      months +
      '개월 ' +
      wonBig(mine.total) +
      '(월평균 ' +
      won(mine.avg) +
      ')' +
      (spouse
        ? ', 배우자 ' + spouseMonths + '개월 ' + wonBig(spouse.total) + '(월평균 ' + won(spouse.avg) + ')'
        : ', 배우자 휴직 없음') +
      '. 세금이 붙지 않는 비과세 급여입니다.</p>';

    if (note) html += '<p class="calc-warn">' + note + '</p>';

    if (type === 'six') {
      html +=
        '<p class="calc-note-inline">6+6 부모육아휴직제 — 두 사람이 공통으로 쓴 ' +
        common +
        '개월에 상한 250만~' +
        wonBig(PL_SIX[common - 1]) +
        '이 적용됩니다. 공통 기간을 넘긴 7개월째부터는 일반과 같이 통상임금의 80%, 상한 160만원입니다.</p>';
    }
    if (months > 12 && spouseMonths < 3) {
      html +=
        '<p class="calc-warn">1년 6개월 육아휴직은 같은 자녀에 대해 부모가 모두 3개월 이상 써야 합니다. 배우자 휴직이 3개월 미만이면 실제 휴직은 1년까지만 인정될 수 있습니다.</p>';
    }

    var rows = function (label, a, b) {
      return '<tr><td>' + label + '</td><td>' + a + '</td><td>' + b + '</td></tr>';
    };
    html +=
      '<table class="calc-table"><caption>본인·배우자 요약 — 휴직 시작일의 월 통상임금 기준</caption><thead><tr><th scope="col">구분</th><th scope="col">본인</th><th scope="col">배우자</th></tr></thead><tbody>' +
      rows('휴직 개월', months + '개월', spouse ? spouseMonths + '개월' : '—') +
      rows('총 수령액', '<strong>' + wonBig(mine.total) + '</strong>', spouse ? '<strong>' + wonBig(spouse.total) + '</strong>' : '—') +
      rows('월평균', won(mine.avg), spouse ? won(spouse.avg) : '—') +
      rows('적용 상한', type === 'single' ? '한부모 300·200·160만원' : type === 'six' ? '6+6 250~450만원' : '일반 250·200·160만원', spouse ? (type === 'six' ? '6+6 250~450만원' : '일반 250·200·160만원') : '—') +
      '</tbody></table>';

    var n = Math.max(months, spouse ? spouseMonths : 0);
    var monthRows = '';
    for (var m = 1; m <= n; m++) {
      var a = mine.rows[m - 1];
      var b = spouse ? spouse.rows[m - 1] : null;
      monthRows +=
        '<tr><td>' +
        m +
        '개월차</td><td>' +
        (a ? won(a.pay) : '—') +
        '</td><td>' +
        (b ? won(b.pay) : '—') +
        '</td><td>' +
        won((a ? a.pay : 0) + (b ? b.pay : 0)) +
        '</td></tr>';
    }
    html +=
      '<table class="calc-table"><caption>월별 수령액 — 1~6개월 통상임금 100%, 7개월부터 80%</caption><thead><tr><th scope="col">개월차</th><th scope="col">본인</th><th scope="col">배우자</th><th scope="col">합계</th></tr></thead><tbody>' +
      monthRows +
      '</tbody></table>';

    html += plBar(mine.rows, spouse ? spouse.rows : null, n);

    html +=
      '<p class="calc-note-inline">육아휴직 급여는 소득세법 제12조 제3호 마목의 비과세 소득이라 원천징수와 연말정산 총급여 합산이 없습니다. 다만 국민연금 납부예외, 건강보험 육아휴직자 경감·고지 유예, 고용·산재보험의 ‘근로자 휴직 등 신고’(사유 발생일부터 14일 이내)는 회사와 따로 챙겨야 합니다. 2025년 1월 1일 이후 육아휴직분부터 사후지급금(급여의 25%를 복직 후 지급)은 폐지되어 매달 전액이 나옵니다.</p>' +
      '<p class="calc-src">근거: <a href="/parental-leave-benefit-2026-2027/">2026~2027 육아휴직 급여 — 250만원·사후지급금 폐지·6+6</a> · <a href="/childbirth-parental-allowance-2026-2027/">부모급여·아동수당·첫만남이용권 총정리</a> · 고용보험법 시행령 제95조·제95조의3(2026.9.18 시행), 소득세법 제12조 제3호 마목</p>';

    return html;
  }

  /* ---------- ⑯ 증여세 vs 가족 간 차용증(적정이자 4.6%) ---------- */

  // 상속세 및 증여세법 제53조 — 수증자(받는 사람) 기준 10년 누적 증여재산공제.
  var GIFT_DEDUCTION = {
    spouse: 600000000,
    adult_child: 50000000,
    minor_child: 20000000,
    parent: 50000000,
    other: 10000000
  };
  var GIFT_REL_LABEL = {
    spouse: '배우자',
    adult_child: '성년 자녀',
    minor_child: '미성년 자녀',
    parent: '부모·조부모',
    other: '기타친족'
  };
  var GIFT_BRACKETS = [
    [100000000, 0.1, 0],
    [500000000, 0.2, 10000000],
    [1000000000, 0.3, 60000000],
    [3000000000, 0.4, 160000000],
    [Infinity, 0.5, 460000000]
  ];
  var GIFT_FAIR_RATE = 0.046; // 상증세법 시행규칙 제10조의5 — 연 1,000분의 46
  var GIFT_THRESHOLD = 10000000; // 같은 법 시행령 제31조의4 — 기준금액 1,000만원

  // 증여세 산출세액 — 과세표준 × 세율 − 누진공제(10~50%).
  function giftTaxOn(basis) {
    if (!isFinite(basis) || basis <= 0) return 0;
    for (var i = 0; i < GIFT_BRACKETS.length; i++) {
      if (basis <= GIFT_BRACKETS[i][0]) {
        return Math.max(0, basis * GIFT_BRACKETS[i][1] - GIFT_BRACKETS[i][2]);
      }
    }
    return 0;
  }

  // 두 막대(바로 증여 / 차용증)를 세로로 그린다.
  function giftBar(items) {
    var max = 1;
    items.forEach(function (it) {
      if (it.value > max) max = it.value;
    });
    var x0 = 46;
    var x1 = 400;
    var y0 = 26;
    var y1 = 142;
    var slot = (x1 - x0) / items.length;
    var bw = Math.min(64, Math.round(slot * 0.46));
    var out = '';
    out += '<line class="cc-axis" x1="' + x0 + '" y1="' + y1 + '" x2="' + x1 + '" y2="' + y1 + '"/>';
    out += '<text class="cc-axis" x="0" y="' + (y0 + 4) + '">' + shortWon(max) + '</text>';
    out += '<text class="cc-axis" x="0" y="' + (y1 + 4) + '">0원</text>';
    items.forEach(function (it, i) {
      var cx = x0 + slot * (i + 0.5);
      var h = it.value > 0 ? Math.max(3, Math.round(((y1 - y0) * it.value) / max)) : 0;
      if (h > 0) {
        out +=
          '<rect class="cc-bar' +
          (it.hi ? ' is-spouse' : ' is-mine') +
          '" x="' +
          Math.round(cx - bw / 2) +
          '" y="' +
          (y1 - h) +
          '" width="' +
          bw +
          '" height="' +
          h +
          '" rx="3"><title>' +
          esc(it.label) +
          ' ' +
          won(it.value) +
          '</title></rect>';
        out +=
          '<text class="cc-axis" x="' +
          Math.round(cx) +
          '" y="' +
          (y1 - h - 6) +
          '" text-anchor="middle">' +
          shortWon(it.value) +
          '</text>';
      } else {
        out +=
          '<text class="cc-axis" x="' + Math.round(cx) + '" y="' + (y1 - 8) + '" text-anchor="middle">0원</text>';
      }
      out += '<text class="cc-axis" x="' + Math.round(cx) + '" y="' + (y1 + 16) + '" text-anchor="middle">' + esc(it.label) + '</text>';
    });
    return (
      '<figure class="calc-chart"><figcaption>바로 증여 vs 차용증 — 한 해 세금 부담(증여세+원천징수)</figcaption>' +
      '<svg viewBox="0 0 420 178" role="img" aria-label="바로 증여와 차용증 대여의 세금 부담 막대 그래프">' +
      out +
      '</svg></figure>'
    );
  }

  function calcGiftTax(form) {
    var amount = man(form, 'amount');
    var relation = pick(form, 'relation', 'adult_child');
    if (!GIFT_DEDUCTION.hasOwnProperty(relation)) relation = 'adult_child';
    var prior = man(form, 'prior');
    var marriageWanted = pick(form, 'marriage', 'no') === 'yes';
    var ratePct = num(form, 'rate') / 100;
    if (!amount) {
      return '<p class="calc-placeholder">이체할 금액을 넣으면 바로 증여할 때의 증여세와 차용증으로 빌릴 때의 이자·원천징수를 나란히 계산합니다.</p>';
    }

    var limit = GIFT_DEDUCTION[relation];
    // 혼인·출산 공제는 직계존속(부모·조부모)에게 받을 때만 — 받는 사람이 자녀인 경우.
    var marriageOk = relation === 'adult_child' || relation === 'minor_child';
    var marriageDed = marriageWanted && marriageOk ? 100000000 : 0;
    var dedTotal = limit + marriageDed;
    var remaining = Math.max(0, dedTotal - prior);

    /* ① 바로 증여 */
    var aggregate = prior + amount;
    var basisAgg = Math.max(0, aggregate - dedTotal);
    var basisPrior = Math.max(0, prior - dedTotal);
    var giftTaxRaw = Math.max(0, giftTaxOn(basisAgg) - giftTaxOn(basisPrior));
    var giftCredit = giftTaxRaw * 0.03;
    var giftTax = Math.max(0, giftTaxRaw - giftCredit);
    var giftBasis = Math.max(0, basisAgg - basisPrior);

    /* ② 차용증 대여 */
    var fair = amount * GIFT_FAIR_RATE;
    var actual = amount * ratePct;
    var diff = Math.max(0, fair - actual);
    var over = diff >= GIFT_THRESHOLD;
    var loanValue = over ? diff : 0;
    var loanTaxRaw = 0;
    var loanGiftTax = 0;
    if (loanValue > 0) {
      loanTaxRaw = Math.max(0, giftTaxOn(prior + loanValue - dedTotal) - giftTaxOn(basisPrior));
      loanGiftTax = Math.max(0, loanTaxRaw * 0.97);
    }
    var wh = Math.round(actual * 0.275);
    var loanTotal = loanGiftTax + wh;
    var saving = giftTax - loanTotal;
    var freeLimit = GIFT_THRESHOLD / GIFT_FAIR_RATE;

    var html = '';
    html +=
      '<p class="calc-big"><span>바로 증여하면 증여세</span><strong>' +
      wonBig(giftTax) +
      '</strong></p>' +
      '<p class="calc-sub">차용증으로 빌리면 증여세 ' +
      wonBig(loanGiftTax) +
      ' + 이자소득 원천징수 ' +
      won(wh) +
      ' = <strong>' +
      wonBig(loanTotal) +
      '</strong>' +
      (saving > 0 ? ' — 차이가 ' + wonBig(saving) + '입니다.' : saving < 0 ? ' — 차용증 쪽 부담이 ' + wonBig(-saving) + ' 더 큽니다.' : '') +
      '</p>';

    if (marriageWanted && !marriageOk) {
      html +=
        '<p class="calc-warn">혼인·출산 증여재산공제 1억원은 직계존속(부모·조부모)에게 받을 때만 적용됩니다. 이 관계에서는 기본 공제 ' +
        wonBig(limit) +
        '만 반영했습니다.</p>';
    }

    if (over) {
      html +=
        '<p class="calc-warn">이자 차액 ' +
        won(diff) +
        '이 기준금액 1,000만원을 넘어 <strong>전액</strong>이 증여재산가액입니다. 초과분만 과세하는 것이 아닙니다. 무이자로 빌려도 과세되지 않는 금액은 ' +
        wonBig(freeLimit) +
        '까지입니다.</p>';
    } else if (diff > 0) {
      html +=
        '<p class="calc-tip">이자 차액 ' +
        won(diff) +
        '이 기준금액 1,000만원 미만이라 증여세 과세 대상이 아닙니다. 다만 문턱을 넘으면 초과분이 아니라 차액 전체가 증여재산가액이 되니, 무이자 한도(' +
        wonBig(freeLimit) +
        ')를 넘지 않게 맞추는 편이 안전합니다.</p>';
    }
    if (ratePct > GIFT_FAIR_RATE) {
      html +=
        '<p class="calc-tip">약정이자율이 적정이자율 4.6%보다 높아 이자 상당액의 증여 문제는 없습니다. 대신 받는 이자 전액이 이자소득이라 27.5%가 원천징수됩니다.</p>';
    }

    var row = function (label, a, b, strong) {
      return (
        '<tr><td>' +
        label +
        '</td><td>' +
        (strong ? '<strong>' + a + '</strong>' : a) +
        '</td><td>' +
        (strong ? '<strong>' + b + '</strong>' : b) +
        '</td></tr>'
      );
    };
    html +=
      '<table class="calc-table"><caption>바로 증여 vs 차용증 대여 — 한 해 기준, 신고세액공제 3% 반영</caption>' +
      '<thead><tr><th scope="col">항목</th><th scope="col">바로 증여</th><th scope="col">차용증 대여</th></tr></thead><tbody>' +
      row('오간 금액', wonBig(amount) + ' 증여', wonBig(amount) + ' 대여') +
      row('증여재산가액', wonBig(amount), over ? wonBig(loanValue) + ' (이자 차액)' : '과세 제외(1,000만원 미만)') +
      row('공제 반영 후 과세표준', wonBig(giftBasis), over ? wonBig(Math.max(0, loanValue - remaining)) : '0원') +
      row('산출세액', wonBig(giftTaxRaw), over ? wonBig(loanTaxRaw) : '0원') +
      row('신고세액공제 3%', giftCredit > 0 ? '−' + won(giftCredit) : '0원', loanTaxRaw > 0 ? '−' + won(loanTaxRaw * 0.03) : '0원') +
      row('증여세', wonBig(giftTax), wonBig(loanGiftTax), true) +
      row('적정이자(연 4.6%) / 약정이자', '—', won(fair) + ' / ' + won(actual)) +
      row('이자소득 원천징수 27.5%', '0원', won(wh)) +
      row('합계 부담', wonBig(giftTax), wonBig(loanTotal), true) +
      '</tbody></table>';

    // 표는 3열이라 모바일에서도 그대로 읽힌다. 막대는 두 값의 크기를 눈으로 비교한다.
    html += giftBar([
      { label: '바로 증여', value: giftTax, hi: false },
      { label: '차용증 대여', value: loanTotal, hi: true }
    ]);

    html +=
      '<p class="calc-note-inline">무이자로 빌려도 증여세가 붙지 않는 한도는 1,000만원 ÷ 4.6% = <strong>' +
      wonBig(freeLimit) +
      '</strong>입니다. 차용증은 원금·이자율·이자 지급일·상환 기일·상환 계좌·작성일·서명을 갖추고, 돈이 오가기 전후에 작성해 공증이나 확정일자로 시점을 남겨야 실제 차입으로 인정됩니다. 이자를 받으면 27.5%를 떼어 다음 달 10일까지 신고·납부해야 하고, 그 기록 자체가 차입의 증빙이 됩니다.</p>' +
      '<p class="calc-src">근거: <a href="/gift-tax-family-loan-2026-2027/">가족 간 계좌이체·차용증 — 적정이자율 4.6%와 증여재산공제</a> · <a href="/temporary-two-home-capital-gains-2026/">일시적 1세대 2주택 비과세·취득세·양도세</a> · 상속세 및 증여세법 제26조·제53조·제53조의2·제69조, 시행령 제31조의4, 시행규칙 제10조의5, 소득세법 제16조·제127조·제129조</p>';

    return html;
  }

  /* ---------- 17) 1세대 1주택 양도소득세 · 장기보유특별공제 ---------- */

  var HIGH_PRICE = 1200000000; // 1세대 1주택 비과세 기준 12억원(소득세법 제89조 제1항 제3호)
  var GAINS_BASE_DEDUCTION = 2500000; // 양도소득 기본공제 연 250만원(같은 법 제103조)

  // 보유기간 공제율 — 표1(그 외 주택)은 3년 6%부터 연 2%p, 15년 이상 30%.
  function holdRate1(years) {
    if (years < 3) return 0;
    return Math.min(30, 6 + (Math.floor(years) - 3) * 2) / 100;
  }

  // 1세대 1주택 표2 보유분 — 3년 12%부터 연 4%p, 10년 이상 40%.
  function holdRate2(years) {
    if (years < 3) return 0;
    return Math.min(40, 12 + (Math.floor(years) - 3) * 4) / 100;
  }

  // 1세대 1주택 표2 거주분 — 2년 8%부터 연 4%p, 10년 이상 40%(2027년 양도분까지).
  function resideRate2(years) {
    if (years < 2) return 0;
    return Math.min(40, 8 + (Math.floor(years) - 2) * 4) / 100;
  }

  // 2028년 양도분 — 보유 연 2%(최대 20%), 거주 연 6%(최대 60%).
  function holdRate2_2028(years) {
    if (years < 3) return 0;
    return Math.min(20, 6 + (Math.floor(years) - 3) * 2) / 100;
  }

  function resideRate2_2028(years) {
    if (years < 2) return 0;
    return Math.min(60, 12 + (Math.floor(years) - 2) * 6) / 100;
  }

  // 2029년 이후 — 거주 연 8%만(최대 80%).
  function resideRate2_2029(years) {
    if (years < 2) return 0;
    return Math.min(80, 16 + (Math.floor(years) - 2) * 8) / 100;
  }

  // 2028년 그 외 주택 — 보유 연 1%(최대 15%), 거주 연 2%(최대 30%).
  function holdRate1_2028(years) {
    if (years < 3) return 0;
    return Math.min(15, 3 + (Math.floor(years) - 3) * 1) / 100;
  }

  function resideRate1(years) {
    if (years < 2) return 0;
    return Math.min(30, 4 + (Math.floor(years) - 2) * 2) / 100;
  }

  // 양도 시점(2027·2028·2029)별 장기보유특별공제율과 공제 한도.
  function ltcgRate(o, year) {
    var single = o.mode === 'single';
    // 표2는 1세대 1주택이면서 보유 3년 이상·거주 2년 이상일 때만 적용된다(소득세법 시행령 제159조의4).
    var table2 = single && o.hold >= 3 && o.reside >= 2;
    var hold = 0;
    var reside = 0;
    var cap = Infinity;
    if (year === 2027) {
      if (table2) {
        hold = holdRate2(o.hold);
        reside = resideRate2(o.reside);
      } else {
        hold = holdRate1(o.hold);
      }
      cap = Infinity;
    } else if (year === 2028) {
      cap = 2000000000;
      if (table2) {
        hold = holdRate2_2028(o.hold);
        reside = resideRate2_2028(o.reside);
      } else {
        hold = holdRate1_2028(o.hold);
        reside = o.reside >= 2 ? resideRate1(o.reside) : 0;
        // 그 외 주택은 보유·거주 공제율 중 높은 것만 적용한다.
        if (reside > hold) hold = 0;
        else reside = 0;
      }
    } else {
      cap = 1000000000;
      if (table2) {
        reside = resideRate2_2029(o.reside);
      } else {
        reside = o.reside >= 2 ? resideRate1(o.reside) : 0;
      }
    }
    return { rate: hold + reside, hold: hold, reside: reside, table2: table2, cap: cap };
  }

  // 한 시점(2027·2028·2029년 양도) 기준 양도소득세 계산.
  function gainsTax(o, year) {
    var gain = o.amount - o.cost - o.expense;
    if (gain <= 0) {
      return { gain: gain, ratio: 0, taxable: 0, rate: 0, deduction: 0, income: 0, base: 0, tax: 0, local: 0, total: 0 };
    }
    // 1세대 1주택은 양도가액 12억원 초과분 비율만 과세한다(소득세법 제95조 제3항).
    var ratio = 1;
    if (o.mode === 'single' && o.hold >= 2) {
      ratio = o.amount > HIGH_PRICE ? (o.amount - HIGH_PRICE) / o.amount : 0;
    }
    var taxable = gain * ratio;
    var r = ltcgRate(o, year);
    var deduction = Math.min(gain * r.rate * ratio, r.cap);
    var income = taxable - deduction;
    var base = Math.max(0, income - GAINS_BASE_DEDUCTION);
    var tax = baseTax(base);
    var local = Math.round(tax * 0.1);
    return {
      gain: gain,
      ratio: ratio,
      taxable: taxable,
      rate: r.rate,
      holdRate: r.hold,
      resideRate: r.reside,
      table2: r.table2,
      cap: r.cap,
      capped: gain * r.rate * ratio > r.cap,
      deduction: deduction,
      income: income,
      base: base,
      tax: tax,
      local: local,
      total: tax + local
    };
  }

  // 세 시점의 총 납부액을 세로 막대로 그린다.
  function gainsBar(items) {
    var max = 1;
    items.forEach(function (it) {
      if (it.value > max) max = it.value;
    });
    var x0 = 46;
    var x1 = 400;
    var y0 = 26;
    var y1 = 142;
    var slot = (x1 - x0) / items.length;
    var bw = Math.min(64, Math.round(slot * 0.46));
    var out = '';
    out += '<line class="cc-axis" x1="' + x0 + '" y1="' + y1 + '" x2="' + x1 + '" y2="' + y1 + '"/>';
    out += '<text class="cc-axis" x="0" y="' + (y0 + 4) + '">' + shortWon(max) + '</text>';
    out += '<text class="cc-axis" x="0" y="' + (y1 + 4) + '">0원</text>';
    items.forEach(function (it, i) {
      var cx = x0 + slot * (i + 0.5);
      var h = it.value > 0 ? Math.max(3, Math.round(((y1 - y0) * it.value) / max)) : 0;
      if (h > 0) {
        out +=
          '<rect class="cc-bar' +
          (it.hi ? ' is-spouse' : ' is-mine') +
          '" x="' +
          Math.round(cx - bw / 2) +
          '" y="' +
          (y1 - h) +
          '" width="' +
          bw +
          '" height="' +
          h +
          '" rx="3"><title>' +
          esc(it.label) +
          ' ' +
          won(it.value) +
          '</title></rect>';
        out +=
          '<text class="cc-axis" x="' +
          Math.round(cx) +
          '" y="' +
          (y1 - h - 6) +
          '" text-anchor="middle">' +
          shortWon(it.value) +
          '</text>';
      } else {
        out +=
          '<text class="cc-axis" x="' + Math.round(cx) + '" y="' + (y1 - 8) + '" text-anchor="middle">0원</text>';
      }
      out += '<text class="cc-axis" x="' + Math.round(cx) + '" y="' + (y1 + 16) + '" text-anchor="middle">' + esc(it.label) + '</text>';
    });
    return (
      '<figure class="calc-chart"><figcaption>양도 시점별 총 납부세액(양도소득세+지방소득세)</figcaption>' +
      '<svg viewBox="0 0 420 178" role="img" aria-label="2027년·2028년·2029년 양도 시 총 납부세액 막대 그래프">' +
      out +
      '</svg></figure>'
    );
  }

  function calcCapitalGains(form) {
    var o = {
      cost: man(form, 'cost'),
      amount: man(form, 'amount'),
      expense: man(form, 'expense'),
      hold: num(form, 'hold'),
      reside: num(form, 'reside'),
      mode: pick(form, 'mode', 'single')
    };
    if (o.mode !== 'single' && o.mode !== 'multi') o.mode = 'single';
    if (!o.amount || !o.cost) {
      return '<p class="calc-placeholder">취득가액과 양도가액을 넣으면 양도소득세와 장기보유특별공제를 한 단계씩 계산합니다.</p>';
    }

    var t2027 = gainsTax(o, 2027);
    var t2028 = gainsTax(o, 2028);
    var t2029 = gainsTax(o, 2029);
    var single = o.mode === 'single';
    var rate27 = ltcgRate(o, 2027);
    var highPrice = o.amount > HIGH_PRICE;
    var big = t2027.total;

    var html = '';
    if (t2027.gain <= 0) {
      html +=
        '<p class="calc-big"><span>양도차익이 없어 양도소득세</span><strong>0원</strong></p>' +
        '<p class="calc-sub">취득가액(' +
        wonBig(o.cost) +
        ')과 필요경비(' +
        wonBig(o.expense) +
        ')를 더한 금액이 양도가액(' +
        wonBig(o.amount) +
        ')보다 큽니다. 이 경우 양도차익이 없어 세금이 붙지 않습니다.</p>';
      return html;
    }

    html +=
      '<p class="calc-big"><span>2027년까지 양도하면 총 납부세액</span><strong>' +
      wonBig(big) +
      '</strong></p>' +
      '<p class="calc-sub">' +
      (single && t2027.ratio === 0
        ? '양도가액이 12억원 이하라 1세대 1주택 비과세가 적용됩니다.'
        : '과세표준 ' +
          wonBig(t2027.base) +
          ' · 장기보유특별공제 ' +
          wonBig(t2027.deduction) +
          ' · 전체 양도차익 ' +
          wonBig(t2027.gain) +
          ' 대비 총 부담 ' +
          pct(t2027.gain > 0 ? t2027.total / t2027.gain : 0, 1)) +
      '</p>';

    if (single && t2027.ratio === 0) {
      html +=
        '<p class="calc-tip">1세대 1주택 비과세는 보유 2년 이상(취득 당시 조정대상지역이면 거주 2년 이상)이 요건입니다. 12억원을 넘겨 팔면 넘는 비율만큼만 과세되고, 그 부분에도 아래 장기보유특별공제가 붙습니다.</p>';
    }
    if (single && o.hold < 2) {
      html +=
        '<p class="calc-warn">보유기간이 2년 미만이라 1세대 1주택 비과세를 받을 수 없습니다. 12억원 이하 부분까지 전부 과세하고, 장기보유특별공제도 받지 못합니다(3년 이상 보유부터 적용).</p>';
    } else if (single && highPrice && o.reside < 2) {
      html +=
        '<p class="calc-warn">거주기간이 2년 미만이라 1세대 1주택 장기보유특별공제(표2)를 쓰지 못하고, 일반 공제율(연 2%·최대 30%)만 적용됩니다. 같은 집을 거주 2년 이상 채워 팔면 세금이 크게 줄어듭니다.</p>';
    }
    if (!single) {
      html +=
        '<p class="calc-warn">다주택으로 계산했습니다. 조정대상지역 2주택 이상은 2026년 5월 9일부터 양도세 중과가 다시 적용되어 기본세율에 20%포인트(3주택 이상 30%포인트)가 붙고 장기보유특별공제가 전부 배제됩니다. 그 경우 실제 세금은 이 결과보다 훨씬 많습니다.</p>';
    }

    var row = function (label, value, strong) {
      return '<tr><td>' + label + '</td><td>' + (strong ? '<strong>' + value + '</strong>' : value) + '</td></tr>';
    };
    html +=
      '<table class="calc-table"><caption>2027년까지 양도 기준 — 단계별 계산</caption>' +
      '<thead><tr><th scope="col">단계</th><th scope="col">금액</th></tr></thead><tbody>' +
      row('양도가액', wonBig(o.amount)) +
      row('취득가액 + 필요경비', wonBig(o.cost) + ' + ' + wonBig(o.expense)) +
      row('양도차익', wonBig(t2027.gain), true) +
      (single && t2027.ratio > 0 && t2027.ratio < 1
        ? row('12억원 초과 과세비율', pct(t2027.ratio, 2) + ' (과세 양도차익 ' + wonBig(t2027.taxable) + ')') +
          ''
        : '') +
      row(
        '장기보유특별공제율 (보유 ' + Math.floor(o.hold) + '년·거주 ' + Math.floor(o.reside) + '년)',
        pct(rate27.rate, 0) + ' — 보유 ' + pct(rate27.hold, 0) + ' + 거주 ' + pct(rate27.reside, 0)
      ) +
      row('장기보유특별공제액', (t2027.deduction > 0 ? '−' : '') + wonBig(t2027.deduction)) +
      row('양도소득금액', wonBig(t2027.income)) +
      row('기본공제', (Math.min(GAINS_BASE_DEDUCTION, Math.max(0, t2027.income)) > 0 ? '−' : '') + wonBig(Math.min(GAINS_BASE_DEDUCTION, Math.max(0, t2027.income))), false) +
      row('과세표준', wonBig(t2027.base), true) +
      row('산출세액(기본세율 6~45%)', wonBig(t2027.tax)) +
      row('지방소득세(10%)', wonBig(t2027.local)) +
      row('합계', wonBig(t2027.total), true) +
      '</tbody></table>';

    var row3 = function (label, a, b, c, strong) {
      var f = function (v) {
        return strong ? '<strong>' + v + '</strong>' : v;
      };
      return '<tr><td>' + label + '</td><td>' + f(a) + '</td><td>' + f(b) + '</td><td>' + f(c) + '</td></tr>';
    };
    html +=
      '<table class="calc-table"><caption>양도 시점별 비교 — 같은 집을 2027년·2028년·2029년에 팔면</caption>' +
      '<thead><tr><th scope="col">항목</th><th scope="col">2027년까지</th><th scope="col">2028년</th><th scope="col">2029년 이후</th></tr></thead><tbody>' +
      row3('장기보유 공제율', pct(ltcgRate(o, 2027).rate, 0), pct(ltcgRate(o, 2028).rate, 0), pct(ltcgRate(o, 2029).rate, 0)) +
      row3('공제액', wonBig(t2027.deduction), wonBig(t2028.deduction), wonBig(t2029.deduction)) +
      row3('과세표준', wonBig(t2027.base), wonBig(t2028.base), wonBig(t2029.base)) +
      row3('양도소득세', wonBig(t2027.tax), wonBig(t2028.tax), wonBig(t2029.tax)) +
      row3('지방소득세 포함', wonBig(t2027.total), wonBig(t2028.total), wonBig(t2029.total), true) +
      '</tbody></table>';

    html += gainsBar([
      { label: '2027년', value: t2027.total, hi: false },
      { label: '2028년', value: t2028.total, hi: false },
      { label: '2029년 이후', value: t2029.total, hi: true }
    ]);

    if (t2028.capped || t2029.capped) {
      html +=
        '<p class="calc-warn">공제액이 한도를 넘었습니다. 2028년 양도분은 납세자별·주택별 각 20억원, 2029년 이후는 각 10억원까지만 공제합니다. 이 계산에서는 ' +
        (t2028.capped ? '2028년 ' + wonBig(t2028.cap) + ' · ' : '') +
        (t2029.capped ? '2029년 ' + wonBig(t2029.cap) + ' ' : '') +
        '으로 잘렸습니다.</p>';
    }

    html +=
      '<p class="calc-note-inline">' +
      (single
        ? '1세대 1주택 장기보유특별공제는 <strong>보유 연 4% + 거주 연 4%</strong>(각 최대 40%, 합계 80%)입니다. 10년 보유만 하고 살지 않았다면 40%에서 멈추고, 10년을 실제로 살아야 80%가 됩니다. 2028년 1월 1일 이후 양도분부터는 <strong>보유 연 2% + 거주 연 6%</strong>, 2029년부터는 <strong>거주 연 8%만</strong> 인정합니다(2026년 12월 22일 공포, 소득세법 제22151호).'
        : '다주택·비과세 요건 미충족 주택은 보유기간 공제만 받습니다(3년 6%부터 연 2%, 15년 이상 30%). 2028년에는 보유 공제가 절반(연 1%·최대 15%)으로 줄고 거주 공제(연 2%·최대 30%)와 비교해 높은 쪽만, 2029년부터는 거주 공제만 적용합니다.') +
      '</p>' +
      '<p class="calc-src">근거: <a href="/capital-gains-deduction-2028/">장기보유특별공제 80%와 2028년 개편 — 거주 중심으로</a> · <a href="/one-house-capital-gains-first-home-2026/">1세대 1주택 양도세 비과세 12억·2년</a> · <a href="/temporary-two-home-capital-gains-2026/">일시적 1세대 2주택 처분기한</a> · 소득세법 제55조·제89조·제95조·제103조, 시행령 제159조의4·제160조, 소득세법 일부개정법률안(대안, 의안 2223414)</p>';

    return html;
  }

  /* ---------- 연결 ---------- */

  var CALCS = {
    card: calcCard,
    pension: calcPension,
    hometown: calcHometown,
    cartax: calcCartax,
    irp: calcIrp,
    unemployment: calcUnemployment,
    jeonse_vs_rent: calcJeonse,
    refinance: calcRefinance,
    take_home: calcTakeHome,
    buy_vs_rent: calcBuyVsRent,
    health_insurance: calcHealthInsurance,
    jeonse_loan: calcJeonseLoan,
    dsr_limit: calcDsrLimit,
    severance_tax: calcSeveranceTax,
    parental_leave: calcParentalLeave,
    gift_tax: calcGiftTax,
    capital_gains: calcCapitalGains
  };

  // 계산기 결과의 표가 모바일에서 눌려 읽기 어렵지 않게, 5열 이상은 가로 스크롤 상자에 담는다.
  function wrapCalcTables(root) {
    Array.prototype.forEach.call(root.querySelectorAll('table.calc-table'), function (table) {
      if (table.parentNode && table.parentNode.classList.contains('calc-table-scroll')) return;
      var head = table.querySelector('thead tr');
      var cols = head ? head.children.length : table.rows[0] ? table.rows[0].children.length : 0;
      table.setAttribute('data-cols', cols);
      var box = document.createElement('div');
      box.className = 'calc-table-scroll';
      box.setAttribute('data-cols', cols);
      if (cols >= 5) {
        box.setAttribute('tabindex', '0');
        box.setAttribute('role', 'region');
        box.setAttribute('aria-label', '계산 결과 표 — 좌우로 넘겨 보세요');
      }
      table.parentNode.insertBefore(box, table);
      box.appendChild(table);
    });
  }

  function update(form) {
    var key = form.getAttribute('data-calc');
    var fn = CALCS[key];
    var out = document.querySelector('[data-result="' + key + '"]');
    if (!fn || !out) return;
    var html;
    try {
      html = fn(form);
    } catch (e) {
      html = '<p class="calc-placeholder">값을 확인해 주세요.</p>';
    }
    out.innerHTML = html;
    wrapCalcTables(out);
    // 화면을 읽어 주는 프로그램에는 결과의 큰 숫자만 알린다(표 전체를 읽지 않게).
    var live = document.querySelector('[data-live="' + key + '"]');
    if (live) {
      var big = html.match(/<strong>([^<]*)<\/strong>/);
      live.textContent = big ? '계산 결과 ' + big[1] : '';
    }
  }

  var forms = document.querySelectorAll('form[data-calc]');
  Array.prototype.forEach.call(forms, function (form) {
    form.addEventListener('input', function () {
      update(form);
    });
    form.addEventListener('change', function () {
      update(form);
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      update(form);
    });
    update(form);
  });

  /* ---------- 슬라이더와 숫자 칸 연결 ---------- */

  // 슬라이더를 움직이면 숫자 칸이 바뀌고, 숫자를 고치면 슬라이더가 따라온다.
  function syncRanges(form) {
    Array.prototype.forEach.call(form.querySelectorAll('input[data-sync]'), function (range) {
      var target = form.elements[range.getAttribute('data-sync')];
      if (target) range.value = target.value;
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll('input[data-sync]'), function (range) {
    var form = range.form;
    if (!form) return;
    var target = form.elements[range.getAttribute('data-sync')];
    if (!target) return;
    range.addEventListener('input', function () {
      target.value = range.value;
    });
    target.addEventListener('input', function () {
      range.value = target.value;
    });
    target.addEventListener('change', function () {
      range.value = target.value;
    });
    range.value = target.value;
  });

  /* ---------- 은행 수수료율 프리셋 버튼 ---------- */

  Array.prototype.forEach.call(document.querySelectorAll('[data-fee]'), function (btn) {
    btn.addEventListener('click', function () {
      var form = btn.form || document.querySelector('form[data-calc]');
      if (!form || !form.elements.fee_rate) return;
      form.elements.fee_rate.value = btn.getAttribute('data-fee');
      var range = form.querySelector('input[data-sync="fee_rate"]');
      if (range) range.value = form.elements.fee_rate.value;
      var group = btn.parentNode;
      Array.prototype.forEach.call(group.querySelectorAll('[data-fee]'), function (b) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      update(form);
      var note = form.querySelector('.calc-preset-note');
      if (note) {
        note.textContent =
          btn.getAttribute('data-bank') +
          ' ' +
          btn.getAttribute('data-kind') +
          ' ' +
          btn.getAttribute('data-fee') +
          '%를 수수료율 칸에 넣었습니다.';
      }
    });
  });

  /* ---------- 계산 결과 공유 링크 (?calc=키&입력값) ---------- */

  function calcParams(form, key) {
    // 프리셋 버튼은 입력 칸이 아니라 주소에 담지 않는다.
    var params = new URLSearchParams();
    params.set('calc', key);
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name) return;
      if (el.type === 'button' || el.type === 'submit' || el.type === 'reset') return;
      params.set(el.name, el.value);
    });
    return params.toString();
  }

  function copyText(text, done, fallback) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
      return;
    }
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {}
    document.body.removeChild(ta);
    if (ok) done();
    else fallback();
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-calc-share]'), function (btn) {
    var label = btn.textContent;
    btn.addEventListener('click', function () {
      var key = btn.getAttribute('data-calc-share');
      var form = document.querySelector('form[data-calc="' + key + '"]');
      if (!form) return;
      var url = location.origin + location.pathname + '?' + calcParams(form, key);
      try {
        history.replaceState(null, '', url);
      } catch (e) {}
      copyText(
        url,
        function () {
          btn.textContent = '복사했습니다 — 붙여 넣어 확인하세요';
          window.setTimeout(function () {
            btn.textContent = label;
          }, 2800);
        },
        function () {
          btn.textContent = '주소창의 링크를 복사해 주세요';
        }
      );
    });
  });

  /* ---------- 계산 결과 요약 복사 (카톡·메모에 붙여넣기) ---------- */

  function textOfNode(el) {
    return (el && el.textContent ? el.textContent : '').replace(/\s+/g, ' ').trim();
  }

  // 결과 영역에서 큰 숫자·요약 문장·표를 뽑아 줄바꿈 글자로 만든다.
  function summaryText(key) {
    var out = document.querySelector('[data-result="' + key + '"]');
    var section = document.getElementById('calc-' + key);
    if (!out || !section) return '';
    var title = section.querySelector('h1') || section.querySelector('h2');
    var parts = ['[실속노트 계산기] ' + textOfNode(title)];
    Array.prototype.forEach.call(out.querySelectorAll('.calc-big'), function (big) {
      var label = big.querySelector('span');
      var value = big.querySelector('strong');
      parts.push((label ? textOfNode(label) + ': ' : '') + (value ? textOfNode(value) : ''));
    });
    Array.prototype.forEach.call(out.querySelectorAll('.calc-sub'), function (sub) {
      parts.push(textOfNode(sub));
    });
    Array.prototype.forEach.call(out.querySelectorAll('table'), function (table) {
      var cap = table.querySelector('caption');
      if (cap) parts.push('· ' + textOfNode(cap));
      Array.prototype.forEach.call(table.querySelectorAll('tr'), function (tr) {
        var cells = Array.prototype.map.call(tr.children, textOfNode).filter(Boolean);
        if (cells.length) parts.push(cells.join(' | '));
      });
    });
    parts.push('확인일 2026-12-14 · silsok-note.com/tools/' + key.replace(/^calc-/, '') + '/');
    return parts.join('\n');
  }

  /* ---------- 핵심만 짧게 복사 (카톡 3줄) ---------- */

  function clipText(text, max) {
    var s = String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (s.length <= max) return s;
    var cut = s.slice(0, max);
    var sp = cut.lastIndexOf(' ');
    if (sp > max * 0.6) cut = cut.slice(0, sp);
    return cut.replace(/[.,·\s]+$/, '') + '…';
  }

  // 제목·핵심 숫자·주소 세 줄만 남긴다. 입력한 값은 담지 않는다(공유 부담을 줄인다).
  function shortSummaryText(key) {
    var out = document.querySelector('[data-result="' + key + '"]');
    var section = document.getElementById('calc-' + key);
    if (!out || !section) return '';
    var title = section.querySelector('h1') || section.querySelector('h2');
    var name = clipText(textOfNode(title).replace(/\s*(계산기|시뮬레이터)$/, ''), 22);
    var bigs = [];
    Array.prototype.forEach.call(out.querySelectorAll('.calc-big'), function (big) {
      var label = big.querySelector('span');
      var value = big.querySelector('strong');
      var v = textOfNode(value);
      if (!v) return;
      bigs.push((label ? textOfNode(label) : '') + (label ? ' ' : '') + v);
    });
    if (!bigs.length) return '';
    var second = '';
    if (bigs.length > 1) {
      second = bigs.slice(1, 3).join(' · ');
    } else {
      var sub = out.querySelector('.calc-sub');
      var pair = out.querySelector('.calc-rows > div');
      if (sub) {
        second = textOfNode(sub);
      } else if (pair) {
        // '항목 값' 형태로 붙여 쓴다(라벨과 값이 붙어 보이지 않게).
        var dt = pair.querySelector('dt');
        var dd = pair.querySelector('dd');
        second = dt && dd ? textOfNode(dt) + ': ' + textOfNode(dd) : textOfNode(pair);
      }
    }
    var lines = ['[실속노트] ' + clipText(bigs[0], 46)];
    if (second) lines.push(clipText(second, 56));
    lines.push(name + ' · silsok-note.com/tools/' + key.replace(/^calc-/, '') + '/');
    return lines.join('\n');
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-calc-copy-short]'), function (btn) {
    var label = btn.textContent;
    btn.addEventListener('click', function () {
      var text = shortSummaryText(btn.getAttribute('data-calc-copy-short'));
      if (!text) {
        btn.textContent = '결과가 없습니다';
        window.setTimeout(function () {
          btn.textContent = label;
        }, 2000);
        return;
      }
      copyText(
        text,
        function () {
          btn.textContent = '3줄로 복사했습니다';
          window.setTimeout(function () {
            btn.textContent = label;
          }, 2800);
        },
        function () {
          btn.textContent = '복사할 수 없습니다 — 결과를 직접 선택해 주세요';
          window.setTimeout(function () {
            btn.textContent = label;
          }, 2800);
        }
      );
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-calc-copy]'), function (btn) {
    var label = btn.textContent;
    btn.addEventListener('click', function () {
      var key = btn.getAttribute('data-calc-copy');
      var text = summaryText(key);
      if (!text) {
        btn.textContent = '결과가 없습니다';
        window.setTimeout(function () {
          btn.textContent = label;
        }, 2000);
        return;
      }
      copyText(
        text,
        function () {
          btn.textContent = '결과 요약을 복사했습니다';
          window.setTimeout(function () {
            btn.textContent = label;
          }, 2800);
        },
        function () {
          btn.textContent = '복사할 수 없습니다 — 결과를 직접 선택해 주세요';
          window.setTimeout(function () {
            btn.textContent = label;
          }, 2800);
        }
      );
    });
  });

  // 공유 링크로 들어오면 그 값을 입력 칸에 되살리고 바로 계산한다.
  (function restoreFromUrl() {
    var params = new URLSearchParams(location.search);
    var key = params.get('calc');
    if (!key) return;
    var form = document.querySelector('form[data-calc="' + key + '"]');
    if (!form) return;
    var changed = false;
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || !params.has(el.name)) return;
      var value = params.get(el.name);
      if (el.tagName === 'SELECT') {
        var ok = Array.prototype.some.call(el.options, function (o) {
          return o.value === value;
        });
        if (ok) {
          el.value = value;
          changed = true;
        }
      } else if (/^-?\d+(?:\.\d+)?$/.test(value)) {
        el.value = value;
        changed = true;
      }
    });
    if (!changed) return;
    syncRanges(form);
    update(form);
    var section = document.getElementById('calc-' + key);
    if (!section) return;
    var note = section.querySelector('.calc-share-note');
    if (note) note.textContent = '주소에 담긴 입력값으로 계산했습니다. 값을 바꾸면 바로 다시 계산됩니다.';
    window.setTimeout(function () {
      section.scrollIntoView({ block: 'start' });
    }, 80);
  })();

  // 빌드 점검용(브라우저에서는 module이 없어 실행되지 않는다).
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      calcCard: calcCard,
      calcPension: calcPension,
      calcHometown: calcHometown,
      calcCartax: calcCartax,
      calcIrp: calcIrp,
      calcUnemployment: calcUnemployment,
      calcJeonse: calcJeonse,
      calcRefinance: calcRefinance,
      calcTakeHome: calcTakeHome,
      calcBuyVsRent: calcBuyVsRent,
      calcHealthInsurance: calcHealthInsurance,
      calcJeonseLoan: calcJeonseLoan,
      calcDsrLimit: calcDsrLimit,
      calcSeveranceTax: calcSeveranceTax,
      calcParentalLeave: calcParentalLeave,
      calcGiftTax: calcGiftTax,
      calcCapitalGains: calcCapitalGains,
      gainsTax: gainsTax,
      ltcgRate: ltcgRate,
      giftTaxOn: giftTaxOn,
      plCap: plCap,
      plPay: plPay,
      sevTax: sevTax,
      sevPension: sevPension,
      dsrAddon: dsrAddon,
      dsrLimit: dsrLimit,
      acquisitionTax: acquisitionTax,
      propertyTax: propertyTax,
      salaryScenario: salaryScenario,
      won: won
    };
  }
})();

/* ---------- 계산기 허브 인덱스: 묶음 탭으로 17종을 걸러 본다 ---------- */
/* 자바스크립트가 꺼져 있으면 세 묶음이 모두 보인다(점진적 향상). */
(function () {
  var tabs = document.querySelectorAll('[data-calc-filter]');
  var groups = document.querySelectorAll('.calc-hub-group');
  if (!tabs.length || !groups.length) return;
  function apply(key) {
    Array.prototype.forEach.call(groups, function (group) {
      group.hidden = key !== 'all' && group.getAttribute('data-group') !== key;
    });
    Array.prototype.forEach.call(tabs, function (tab) {
      tab.setAttribute('aria-pressed', tab.getAttribute('data-calc-filter') === key ? 'true' : 'false');
    });
  }
  Array.prototype.forEach.call(tabs, function (tab) {
    tab.addEventListener('click', function () {
      apply(tab.getAttribute('data-calc-filter'));
    });
  });
})();
