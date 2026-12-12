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

  /* 읽기 진행 바 + 목차 현재 위치 */
  var bar = document.querySelector('.read-progress span');
  var toTop = document.querySelector('.to-top');
  var ticking = false;

  // 목차 링크와 연결된 소제목을 찾아, 화면 위쪽(140px)을 지난 마지막 소제목을 현재 위치로 표시한다.
  var tocLinks = [];
  var tocHeads = [];
  var tocCurrent = null;
  var toc = document.querySelector('.toc');
  if (toc) {
    Array.prototype.forEach.call(toc.querySelectorAll('a[href^="#"]'), function (a) {
      var id = a.getAttribute('href').slice(1);
      var head = id ? document.getElementById(id) : null;
      if (head) {
        tocLinks.push(a);
        tocHeads.push(head);
      }
    });
  }

  function markToc() {
    if (!tocHeads.length) return;
    var active = 0;
    for (var i = 0; i < tocHeads.length; i++) {
      if (tocHeads[i].getBoundingClientRect().top <= 140) active = i;
      else break;
    }
    if (tocLinks[active] === tocCurrent) return;
    if (tocCurrent) {
      tocCurrent.classList.remove('is-current');
      tocCurrent.removeAttribute('aria-current');
    }
    tocCurrent = tocLinks[active];
    tocCurrent.classList.add('is-current');
    tocCurrent.setAttribute('aria-current', 'location');
  }

  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      var y = window.pageYOffset || doc.scrollTop || 0;
      if (bar) bar.style.width = max > 200 ? Math.min(100, (y / max) * 100) + '%' : '0';
      if (toTop) toTop.hidden = y < 700;
      markToc();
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
    // 검색어를 카드 제목·설명에서 강조할 때, 원래 글자를 잃지 않도록 한 번만 저장해 둔다.
    var marks = [];
    items.forEach(function (li) {
      Array.prototype.forEach.call(li.querySelectorAll('strong, .post-list-desc, h3, p'), function (el) {
        marks.push({ el: el, text: el.textContent });
      });
    });
    var activeCat = 'all';
    var activeTag = 'all';
    var activeSort = 'new';
    var normSort = function (value) {
      return value === 'deadline' || value === 'short' ? value : 'new';
    };

    var normalize = function (s) {
      return (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    };

    var hasChip = function (attr, value) {
      return chips.some(function (c) {
        return c.getAttribute(attr) === value;
      });
    };

    // 카드의 태그 칩으로 들어온 태그는 칩 목록에 없을 수도 있다. 그때도 data-tags에 있으면 걸러 준다.
    var knowsTag = function (value) {
      var want = String(value).toLowerCase();
      return items.some(function (li) {
        return (li.getAttribute('data-tags') || '').split('|').indexOf(want) > -1;
      });
    };

    var paintChips = function () {
      chips.forEach(function (c) {
        var cat = c.getAttribute('data-cat');
        var tag = c.getAttribute('data-tag');
        var on = cat !== null ? cat === activeCat : tag !== null && tag.toLowerCase() === activeTag.toLowerCase();
        c.classList.toggle('is-on', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    };

    /* 정렬: 최신순은 날짜 내림차순, 마감 임박순은 다가오는 마감이 먼저(날짜 오름차순),
       짧은 글 먼저는 글자수가 적은 순이다. 마감이 지났거나 없는 글은 뒤로 보내고
       그 안에서는 최신순을 유지한다. */
    var compare = function (a, b) {
      if (activeSort === 'deadline') {
        var da = a.getAttribute('data-deadline') || '';
        var db = b.getAttribute('data-deadline') || '';
        if (da && !db) return -1;
        if (!da && db) return 1;
        if (da && db && da !== db) return da < db ? -1 : 1;
      }
      if (activeSort === 'short') {
        var ca = Number(a.getAttribute('data-chars')) || 0;
        var cb = Number(b.getAttribute('data-chars')) || 0;
        if (ca !== cb) return ca - cb;
      }
      var ta = a.getAttribute('data-date') || '';
      var tb = b.getAttribute('data-date') || '';
      return ta < tb ? 1 : ta > tb ? -1 : 0;
    };

    /* 검색어 강조: 결과 카드의 제목·설명에서 입력한 낱말을 mark로 감싼다.
       원래 글자는 marks에 보관해 두고 결과를 다시 그릴 때마다 되돌린 뒤 다시 칠한다. */
    var paintMarks = function (terms) {
      marks.forEach(function (m) {
        m.el.textContent = m.text;
      });
      var list = terms.filter(function (t) {
        return t.length >= 2;
      });
      if (!list.length) return;
      marks.forEach(function (m) {
        var lower = m.text.toLowerCase();
        var ranges = [];
        list.forEach(function (t) {
          var from = 0;
          var idx = lower.indexOf(t, from);
          while (idx > -1) {
            ranges.push([idx, idx + t.length]);
            from = idx + t.length;
            idx = lower.indexOf(t, from);
          }
        });
        if (!ranges.length) return;
        ranges.sort(function (x, y) {
          return x[0] - y[0];
        });
        var merged = [];
        ranges.forEach(function (r) {
          var last = merged[merged.length - 1];
          if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
          else merged.push([r[0], r[1]]);
        });
        var frag = document.createDocumentFragment();
        var pos = 0;
        merged.forEach(function (r) {
          if (r[0] > pos) frag.appendChild(document.createTextNode(m.text.slice(pos, r[0])));
          var mark = document.createElement('mark');
          mark.className = 'q-hit';
          mark.textContent = m.text.slice(r[0], r[1]);
          frag.appendChild(mark);
          pos = r[1];
        });
        if (pos < m.text.length) frag.appendChild(document.createTextNode(m.text.slice(pos)));
        m.el.textContent = '';
        m.el.appendChild(frag);
      });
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
        var wantTag = activeTag.toLowerCase();
        var tagOk = wantTag === 'all' || tags.indexOf(wantTag) > -1;
        var termOk = terms.every(function (t) {
          return hay.indexOf(t) > -1;
        });
        var match = catOk && tagOk && termOk;
        li.hidden = !match;
        if (match) shown++;
      });
      if (clearBtn) clearBtn.hidden = terms.length === 0;
      if (empty) empty.hidden = shown !== 0;
      paintMarks(terms);
      if (status) {
        var note = activeTag !== 'all' ? ' · 태그 "' + activeTag + '"' : '';
        status.textContent =
          (shown === total
            ? total + '편 모두 보는 중'
            : total + '편 중 ' + shown + '편 표시') + note;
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
      activeSort = normSort(params.get('sort'));
      if (sortSel) sortSel.value = activeSort;
      var cat = params.get('cat') || 'all';
      activeCat = cat !== 'all' && hasChip('data-cat', cat) ? cat : 'all';
      var tag = params.get('tag') || 'all';
      activeTag = tag !== 'all' && knowsTag(tag) ? tag : 'all';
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
        activeSort = normSort(sortSel.value);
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
