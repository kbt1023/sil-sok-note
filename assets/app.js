(function () {
  var root = document.documentElement;
  root.classList.add('js');
  var btn = document.querySelector('.theme-btn');
  var icon = document.getElementById('theme-icon');

  function current() {
    var attr = root.getAttribute('data-theme');
    if (attr) return attr;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function paint() {
    var dark = current() === 'dark';
    if (btn) {
      btn.setAttribute('aria-label', dark ? '라이트 모드로 보기' : '다크 모드로 보기');
      btn.setAttribute('title', dark ? '라이트 모드로 보기' : '다크 모드로 보기');
    }
    if (icon) {
      icon.setAttribute('d', dark ? 'M12 4v1M12 19v1M4 12h1M19 12h1M6.3 6.3l.7.7M17 17l.7.7M17.7 6.3l-.7.7M7 17l-.7.7M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z' : 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z');
    }
  }

  if (btn) {
    btn.addEventListener('click', function () {
      var next = current() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try {
        localStorage.setItem('sn-theme', next);
      } catch (e) {}
      paint();
    });
  }

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
    if (!root.getAttribute('data-theme')) paint();
  });

  paint();

  /* 읽기 진행 바 */
  var bar = document.querySelector('.read-progress span');
  var toTop = document.querySelector('.to-top');
  var ticking = false;

  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      var y = window.pageYOffset || doc.scrollTop || 0;
      if (bar) bar.style.width = max > 200 ? Math.min(100, (y / max) * 100) + '%' : '0';
      if (toTop) toTop.hidden = y < 700;
      ticking = false;
    });
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  /* 넘쳐나 흐르는 표·차트에만 안내 문구 표시 */
  function watchOverflow(el) {
    var box = el.parentElement;
    if (!box) return;
    var check = function () {
      box.classList.toggle('is-scrollable', el.scrollWidth > el.clientWidth + 4);
    };
    check();
    window.addEventListener('resize', check);
  }

  Array.prototype.forEach.call(document.querySelectorAll('.table-wrap, .chart-scroll'), watchOverflow);

  /* 글 목록 검색·주제 필터 (자바스크립트가 없으면 목록 전체가 그대로 보임)
     검색어와 선택한 주제·태그를 URL 쿼리에 남겨 새로고침·공유·뒤로가기에도 유지한다. */
  var form = document.querySelector('.post-filter');
  if (form) {
    var input = form.querySelector('input[type="search"]');
    var clearBtn = form.querySelector('.filter-clear');
    var status = form.querySelector('.filter-status');
    var empty = form.querySelector('.filter-empty');
    var chips = Array.prototype.slice.call(form.querySelectorAll('.fchip'));
    var sortSel = form.querySelector('.filter-sort select');
    var items = Array.prototype.slice.call(document.querySelectorAll('[data-filter-item]'));
    var wrap = items.length ? items[0].parentElement : null;
    var total = items.length;
    var tagMode = chips.some(function (c) {
      return c.hasAttribute('data-tag');
    });
    var activeCat = 'all';
    var activeTag = 'all';
    var activeSort = 'new';

    var normalize = function (s) {
      return (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    };

    var hasChip = function (attr, value) {
      return chips.some(function (c) {
        return c.getAttribute(attr) === value;
      });
    };

    var paintChips = function () {
      chips.forEach(function (c) {
        var on = tagMode
          ? c.getAttribute('data-tag') === activeTag
          : c.getAttribute('data-cat') === activeCat;
        c.classList.toggle('is-on', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    };

    /* 정렬: 최신순은 날짜 내림차순, 마감 임박순은 다가오는 마감이 먼저(날짜 오름차순).
       마감이 지났거나 없는 글은 뒤로 보내고 그 안에서는 최신순을 유지한다. */
    var compare = function (a, b) {
      if (activeSort === 'deadline') {
        var da = a.getAttribute('data-deadline') || '';
        var db = b.getAttribute('data-deadline') || '';
        if (da && !db) return -1;
        if (!da && db) return 1;
        if (da && db && da !== db) return da < db ? -1 : 1;
      }
      var ta = a.getAttribute('data-date') || '';
      var tb = b.getAttribute('data-date') || '';
      return ta < tb ? 1 : ta > tb ? -1 : 0;
    };

    var sortItems = function () {
      if (!wrap) return;
      items
        .slice()
        .sort(compare)
        .forEach(function (el) {
          wrap.appendChild(el);
        });
    };

    var apply = function () {
      var terms = normalize(input ? input.value : '').split(' ').filter(Boolean);
      var shown = 0;
      items.forEach(function (li) {
        var hay = li.getAttribute('data-q') || '';
        var catOk = activeCat === 'all' || li.getAttribute('data-cat') === activeCat;
        var tags = (li.getAttribute('data-tags') || '').split('|');
        var tagOk = activeTag === 'all' || tags.indexOf(activeTag) > -1;
        var termOk = terms.every(function (t) {
          return hay.indexOf(t) > -1;
        });
        var match = catOk && tagOk && termOk;
        li.hidden = !match;
        if (match) shown++;
      });
      if (clearBtn) clearBtn.hidden = terms.length === 0;
      if (empty) empty.hidden = shown !== 0;
      if (status) {
        status.textContent =
          shown === total
            ? total + '편 모두 보는 중'
            : total + '편 중 ' + shown + '편 표시';
      }
      paintChips();
      sortItems();
    };

    var writeUrl = function (mode) {
      var params = new URLSearchParams();
      var q = normalize(input ? input.value : '');
      if (q) params.set('q', q);
      if (activeCat !== 'all') params.set('cat', activeCat);
      if (activeTag !== 'all') params.set('tag', activeTag);
      if (activeSort !== 'new') params.set('sort', activeSort);
      var qs = params.toString();
      var url = location.pathname + (qs ? '?' + qs : '') + location.hash;
      try {
        if (mode === 'push') history.pushState({ filter: qs }, '', url);
        else history.replaceState({ filter: qs }, '', url);
      } catch (e) {}
    };

    var readUrl = function () {
      var params = new URLSearchParams(location.search);
      var q = params.get('q') || '';
      if (input && input.value !== q) input.value = q;
      activeSort = params.get('sort') === 'deadline' ? 'deadline' : 'new';
      if (sortSel) sortSel.value = activeSort;
      if (tagMode) {
        var tag = params.get('tag') || 'all';
        activeTag = hasChip('data-tag', tag) ? tag : 'all';
        activeCat = 'all';
      } else {
        var cat = params.get('cat') || 'all';
        activeCat = hasChip('data-cat', cat) ? cat : 'all';
        activeTag = 'all';
      }
    };

    var timer = null;
    var onChange = function (mode) {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        apply();
        writeUrl(mode);
      }, mode === 'replace' ? 120 : 0);
    };

    if (input) {
      input.addEventListener('input', function () {
        onChange('replace');
      });
      input.addEventListener('search', function () {
        onChange('replace');
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          input.value = '';
          onChange('replace');
        }
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (input) {
          input.value = '';
          input.focus();
        }
        onChange('replace');
      });
    }

    if (sortSel) {
      sortSel.addEventListener('change', function () {
        activeSort = sortSel.value === 'deadline' ? 'deadline' : 'new';
        if (timer) window.clearTimeout(timer);
        apply();
        writeUrl('push');
      });
    }

    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        var cat = chip.getAttribute('data-cat');
        var tag = chip.getAttribute('data-tag');
        if (cat !== null) activeCat = cat;
        if (tag !== null) activeTag = tag;
        if (timer) window.clearTimeout(timer);
        apply();
        writeUrl('push');
      });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      apply();
      writeUrl('replace');
    });

    window.addEventListener('popstate', function () {
      readUrl();
      apply();
    });

    readUrl();
    apply();
  }
})();
