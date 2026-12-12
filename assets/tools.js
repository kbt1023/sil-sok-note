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

  /* ---------- ① 신용·체크카드 소득공제 ---------- */

  var CARD_RATES = { credit: 0.15, check: 0.3, market: 0.4, transit: 0.4 };
  var CARD_ORDER = ['credit', 'check', 'market', 'transit'];

  function calcCard(form) {
    var salary = man(form, 'salary');
    var use = {
      credit: man(form, 'credit'),
      check: man(form, 'check'),
      market: man(form, 'market'),
      transit: man(form, 'transit')
    };
    var total = use.credit + use.check + use.market + use.transit;
    if (!salary || !total) {
      return '<p class="calc-placeholder">총급여와 카드 사용액을 넣으면 소득공제액과 세율 구간별 절세액을 계산합니다.</p>';
    }

    var threshold = salary * 0.25;
    var rawDeduction = 0;
    CARD_ORDER.forEach(function (k) {
      rawDeduction += use[k] * CARD_RATES[k];
    });

    // 문턱(최저사용금액)은 공제율이 낮은 결제 수단부터 채운다.
    var need = threshold;
    var subtracted = 0;
    var consumed = {};
    CARD_ORDER.forEach(function (k) {
      var take = Math.min(use[k], need);
      consumed[k] = take;
      subtracted += take * CARD_RATES[k];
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

    // 문턱을 채우고 남은 전통시장·대중교통 사용분은 추가한도로 따로 계산한다.
    var mtNet = 0;
    ['market', 'transit'].forEach(function (k) {
      mtNet += Math.max(0, use[k] - consumed[k]) * CARD_RATES[k];
    });
    var generalNet = Math.max(0, rawDeduction - subtracted - mtNet);

    var baseLimit = salary <= 70000000 ? 3000000 : 2500000;
    var extraLimit = 2000000; // 전통시장·대중교통 공제액 합계 한도
    var generalApplied = Math.min(generalNet, baseLimit);
    var mtApplied = Math.min(mtNet, extraLimit);
    var deduction = generalApplied + mtApplied;

    var rows = [
      ['최저사용금액(총급여 25%)', won(threshold)],
      ['공제율 적용 전 계산', won(rawDeduction)],
      ['문턱 차감액', '−' + won(subtracted)],
      ['기본한도 적용(' + won(baseLimit) + ' 이내)', won(generalApplied)],
      ['전통시장·대중교통 추가한도(' + won(extraLimit) + ' 이내)', won(mtApplied)]
    ];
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

    if (generalNet >= baseLimit) {
      html +=
        '<p class="calc-tip">기본한도(' +
        won(baseLimit) +
        ')를 이미 채웠습니다. 총급여 7,000만원 이하라면 문화체육 사용분까지 더해 추가한도가 300만원으로 늘어납니다.</p>';
    }

    // 소득공제는 과세표준을 줄이는 제도라, 실제 절세액은 적용 세율만큼만 줄어든다.
    var rates = [0.06, 0.15, 0.24, 0.35, 0.38, 0.4, 0.42, 0.45];
    html +=
      '<table class="calc-table"><caption>세율 구간별 예상 절세액</caption><thead><tr><th scope="col">과세표준 구간 세율</th><th scope="col">소득세 감소</th><th scope="col">지방소득세 포함</th></tr></thead><tbody>' +
      rates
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
    if (!salary) {
      return '<p class="calc-placeholder">총급여와 납입액을 넣으면 세액공제액을 계산합니다.</p>';
    }
    var rate = salary <= 55000000 ? 0.165 : 0.132;
    var savingOk = Math.min(saving, PENSION_SAVING_LIMIT);
    var irpOk = Math.min(irp, Math.max(0, PENSION_LIMIT - savingOk));
    var eligible = savingOk + irpOk;
    var paid = saving + irp;
    var unused = Math.max(0, PENSION_LIMIT - eligible);
    var refund = eligible * rate;

    var html =
      '<p class="calc-big"><span>예상 세액공제액</span><strong>' +
      won(refund) +
      '</strong></p>' +
      '<dl class="calc-rows">' +
      '<div><dt>적용 공제율(' +
      (salary <= 55000000 ? '총급여 5,500만원 이하' : '총급여 5,500만원 초과') +
      ')</dt><dd>' +
      pct(rate, 1) +
      ' (지방소득세 포함)</dd></div>' +
      '<div><dt>연금저축 인정액</dt><dd>' +
      won(savingOk) +
      (saving > PENSION_SAVING_LIMIT ? ' <span class="calc-mark">연금저축 단독 한도 600만원</span>' : '') +
      '</dd></div>' +
      '<div><dt>IRP 인정액</dt><dd>' +
      won(irpOk) +
      (irp > irpOk ? ' <span class="calc-mark">합산 900만원 한도 초과</span>' : '') +
      '</dd></div>' +
      '<div><dt>공제 대상 납입액</dt><dd>' +
      won(eligible) +
      ' / 낸 돈 ' +
      won(paid) +
      '</dd></div></dl>';

    if (saving > PENSION_SAVING_LIMIT && irp === 0) {
      html +=
        '<p class="calc-warn">연금저축에 ' +
        won(saving) +
        '을 넣어도 600만원까지만 인정됩니다. 초과분 ' +
        won(Math.min(saving - PENSION_SAVING_LIMIT, 3000000)) +
        '을 IRP로 옮기면 세액공제가 ' +
        won(Math.min(saving - PENSION_SAVING_LIMIT, 3000000) * rate) +
        ' 늘어납니다.</p>';
    }
    if (unused > 0) {
      html +=
        '<p class="calc-tip">900만원 한도까지 ' +
        won(unused) +
        '이 남아 있습니다. 더 넣으면 ' +
        won(unused * rate) +
        '을 더 돌려받습니다. 연금저축 600만원을 먼저 채우고 IRP에 넣는 순서가 중도 인출에 유리합니다.</p>';
    } else {
      html += '<p class="calc-tip">900만원 한도를 모두 채웠습니다. ISA 만기 후 60일 안에 연금계좌로 옮기면 전환액의 10%(최대 300만원)가 한 번 더 인정됩니다.</p>';
    }
    html +=
      '<p class="calc-note-inline">12월 31일까지 금융사 마감 전 입금분이 그해 귀속입니다. 납입 시점이 아니라 연간 합계로 계산합니다.</p>' +
      '<p class="calc-src">근거: <a href="/pension-savings-irp-tax-credit-2026/">연금저축·IRP 900만원 세액공제</a> · 소득세법 제59조의3</p>';
    return html;
  }

  /* ---------- ③ 고향사랑기부 세액공제·답례품 ---------- */

  function calcHometown(form) {
    var gift = man(form, 'gift');
    var disaster = pick(form, 'disaster', 'no') === 'yes';
    if (!gift) {
      return '<p class="calc-placeholder">기부액을 넣으면 세액공제액과 답례품을 함께 계산합니다.</p>';
    }
    if (gift > 20000000) {
      gift = 20000000;
    }
    var first = Math.min(gift, 100000);
    var second = Math.max(0, Math.min(gift, 200000) - 100000);
    var third = Math.max(0, gift - 200000);
    var credit = first + second * 0.44 + third * (disaster ? 0.33 : 0.165);
    var reward = gift * 0.3;
    var totalBack = credit + reward;
    var net = gift - totalBack;

    var html =
      '<p class="calc-big"><span>세액공제 + 답례품</span><strong>' +
      won(totalBack) +
      '</strong></p>' +
      '<dl class="calc-rows">' +
      '<div><dt>10만원까지(전액)</dt><dd>' +
      won(first) +
      '</dd></div>' +
      '<div><dt>10만원 초과 20만원까지(44%)</dt><dd>' +
      won(second * 0.44) +
      '</dd></div>' +
      '<div><dt>20만원 초과분(' +
      (disaster ? '특별재난지역 33%' : '16.5%') +
      ')</dt><dd>' +
      won(third * (disaster ? 0.33 : 0.165)) +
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
      (gift > 200000 ? '20만원을 넘는 금액은 16.5%만 공제되어 효율이 떨어집니다.' : '20만원까지가 가장 효율이 높은 구간입니다.') +
      '</p>' +
      '<p class="calc-note-inline">2026년 기부분 기준입니다. 2027년 1월 1일 이후 기부분은 기부 지역(지방우대지수 4권역 55%·27.5%)에 따라 10만원 초과분 공제율이 달라집니다.</p>' +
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

  /* ---------- 연결 ---------- */

  var CALCS = {
    card: calcCard,
    pension: calcPension,
    hometown: calcHometown,
    cartax: calcCartax
  };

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

  // 빌드 점검용(브라우저에서는 module이 없어 실행되지 않는다).
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      calcCard: calcCard,
      calcPension: calcPension,
      calcHometown: calcHometown,
      calcCartax: calcCartax,
      won: won
    };
  }
})();
