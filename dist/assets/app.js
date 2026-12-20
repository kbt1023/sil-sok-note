(function () {
  var root = document.documentElement;
  root.classList.add('js');
  var btn = document.querySelector('.theme-btn');
  var icon = document.getElementById('theme-icon');

  /* 검색 동의어 사전: 목록·질문·통합 검색 페이지에 한 번만 실린 #sn-synonyms(JSON)를 읽는다.
     예전에는 글마다 data-q에 숨은 검색어(태그·동의어·소제목)를 반복해 실었는데,
     이제 검색 대상은 화면에 보이는 글자에서 읽고 동의어만 여기서 펼친다. */
  var SYN_GROUPS = (function () {
    var el = document.getElementById('sn-synonyms');
    if (!el) return [];
    try {
      var data = JSON.parse(el.textContent || '[]');
      if (!Array.isArray(data)) return [];
      return data.map(function (g) {
        return (Array.isArray(g) ? g : []).map(function (w) {
          return String(w).toLowerCase();
        });
      });
    } catch (e) {
      return [];
    }
  })();

  // 입력한 낱말 t가 검색 대상 글자(hay)에 있나. 없으면 같은 동의어 묶음의 다른 낱말로 한 번 더 찾는다.
  var hasTerm = function (hay, term) {
    if (hay.indexOf(term) > -1) return true;
    for (var i = 0; i < SYN_GROUPS.length; i++) {
      var g = SYN_GROUPS[i];
      var inGroup = false;
      for (var j = 0; j < g.length; j++) {
        if (g[j].indexOf(term) > -1) {
          inGroup = true;
          break;
        }
      }
      if (!inGroup) continue;
      for (var k = 0; k < g.length; k++) {
        if (hay.indexOf(g[k]) > -1) return true;
      }
    }
    return false;
  };

  // 화면에 보이는 글자를 검색 대상으로 쓴다. 금액의 NBSP(\u00a0)는 보통 공백으로 되돌린다.
  var hayText = function (el) {
    return String((el && el.textContent) || '')
      .replace(/\u00a0/g, ' ')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  };

  // 기본은 밝은 테마. 다크는 머리말 버튼으로 직접 고른 사람에게만 적용한다.
  function current() {
    return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function paint() {
    var dark = current() === 'dark';
    if (btn) {
      btn.setAttribute('aria-label', dark ? '라이트 모드로 보기' : '다크 모드로 보기');
      btn.setAttribute('title', dark ? '라이트 모드로 보기' : '다크 모드로 보기');
    }
    // 해는 선으로, 달은 면으로 그린다. 해 광선은 채우면 넓이가 없어 사라지고
    // 가운데 원만 점처럼 남으므로 stroke로 바꿔 준다.
    if (icon) {
      if (dark) {
        icon.setAttribute(
          'd',
          'M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9 6.3 6.3M17.7 17.7l1.4 1.4M19.1 4.9 17.7 6.3M6.3 17.7 4.9 19.1M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z'
        );
        icon.setAttribute('fill', 'none');
        icon.setAttribute('stroke', 'currentColor');
        icon.setAttribute('stroke-width', '1.8');
        icon.setAttribute('stroke-linecap', 'round');
      } else {
        icon.setAttribute('d', 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z');
        icon.setAttribute('fill', 'currentColor');
        icon.setAttribute('stroke', 'none');
        icon.removeAttribute('stroke-width');
        icon.removeAttribute('stroke-linecap');
      }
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

  paint();

  /* 읽기 진행 바 + 목차 현재 위치 */
  var bar = document.querySelector('.read-progress span');
  var toTop = document.querySelector('.to-top');
  var tocFab = document.querySelector('.toc-fab');
  var ticking = false;
  // 아래로 내려 읽는 동안에는 떠 있는 '목차'·'맨 위로' 버튼을 잠시 숨긴다.
  // 좁은 화면에서 이 버튼들이 본문(특히 금액이 든 표)을 가리는 문제를 줄인다.
  var lastY = null;
  var away = false;

  function setAway(next) {
    if (next === away) return;
    away = next;
    document.body.classList.toggle('is-scroll-away', away);
  }

  // 목차(본문 상단 목차 + 모바일 목차 서랍)의 링크를 소제목과 연결해 두고,
  // 화면 위쪽(180px)을 지난 마지막 소제목을 현재 위치로 표시한다.
  var tocAnchors = Array.prototype.slice.call(
    document.querySelectorAll('.toc a[href^="#"], #toc-drawer a[href^="#"]')
  );
  var tocHeads = [];
  var tocActiveId = null;
  tocAnchors.forEach(function (a) {
    var id = a.getAttribute('href').slice(1);
    var head = id ? document.getElementById(id) : null;
    if (!head) return;
    a.setAttribute('data-toc-target', id);
    if (tocHeads.indexOf(head) < 0) tocHeads.push(head);
  });

  function markToc() {
    if (!tocHeads.length) return;
    var activeId = null;
    for (var i = 0; i < tocHeads.length; i++) {
      if (tocHeads[i].getBoundingClientRect().top <= 180) activeId = tocHeads[i].id;
      else break;
    }
    if (activeId === tocActiveId) return;
    tocActiveId = activeId;
    tocAnchors.forEach(function (a) {
      var on = a.getAttribute('data-toc-target') === activeId;
      a.classList.toggle('is-current', on);
      if (on) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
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
      // 글 상단의 목차가 화면에서 벗어난 뒤에만 떠 있는 '목차' 버튼을 보여 준다.
      if (tocFab) tocFab.hidden = y < 620;
      // 스크롤 방향: 내려가는 중에는 숨기고, 올라가거나 바닥에 닿으면 다시 보인다.
      if (lastY === null) lastY = y;
      var delta = y - lastY;
      if (Math.abs(delta) > 8) {
        var atBottom = max - y < 160;
        setAway(delta > 0 && y > 700 && !atBottom);
        lastY = y;
      }
      markToc();
      ticking = false;
    });
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  /* 넘쳐나 흐르는 표·차트에만 안내 문구 표시. 좌우 끝까지 넘겼는지도 표시해
     가장자리 그라데이션 힌트를 거둔다. */
  function watchOverflow(el) {
    var box = el.parentElement;
    if (!box) return;
    var check = function () {
      var scrollable = el.scrollWidth > el.clientWidth + 4;
      box.classList.toggle('is-scrollable', scrollable);
      box.classList.toggle('is-at-start', el.scrollLeft <= 2);
      box.classList.toggle('is-at-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
    };
    check();
    el.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
  }

  Array.prototype.forEach.call(document.querySelectorAll('.table-wrap, .chart-scroll'), watchOverflow);

  /* 좁은 화면의 주제 메뉴: 넘치는지에 따라 가장자리 흐림을 켜고,
     지금 보고 있는 항목이 잘려 있지 않게 그쪽으로 맞춰 둔다. */
  (function () {
    var nav = document.querySelector('.nav');
    if (!nav) return;
    var currentLink = nav.querySelector('[aria-current="page"]');
    var paintNav = function () {
      var max = nav.scrollWidth - nav.clientWidth;
      nav.classList.toggle('is-scrollable', max > 4);
      nav.classList.toggle('is-at-start', nav.scrollLeft <= 2);
      nav.classList.toggle('is-at-end', nav.scrollLeft >= max - 2);
    };
    var alignCurrent = function () {
      if (!currentLink) return;
      var nr = nav.getBoundingClientRect();
      var cr = currentLink.getBoundingClientRect();
      if (cr.right > nr.right - 6) nav.scrollLeft += cr.right - nr.right + 14;
      else if (cr.left < nr.left + 6) nav.scrollLeft -= nr.left - cr.left + 14;
    };
    alignCurrent();
    paintNav();
    nav.addEventListener('scroll', paintNav, { passive: true });
    window.addEventListener('resize', function () {
      alignCurrent();
      paintNav();
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        alignCurrent();
        paintNav();
      });
    }
  })();

  /* 글 목록 검색·주제 필터 (자바스크립트가 없으면 목록 전체가 그대로 보임)
     검색어와 선택한 주제·태그를 URL 쿼리에 남겨 새로고침·공유·뒤로가기에도 유지한다. */
  var form = document.querySelector('.post-filter');
  if (form) {
    var input = form.querySelector('input[type="search"]');
    var clearBtn = form.querySelector('.filter-clear');
    var status = form.querySelector('.filter-status');
    var empty = form.querySelector('.filter-empty');
    var chips = Array.prototype.slice.call(form.querySelectorAll('.fchip'));
    var themeChips = Array.prototype.slice.call(form.querySelectorAll('[data-theme]'));
    var sortSel = form.querySelector('.filter-sort select');
    var items = Array.prototype.slice.call(document.querySelectorAll('[data-filter-item]'));
    var wrap = items.length ? items[0].parentElement : null;
    var total = items.length;
    // 검색 대상 글자: 카드에 보이는 글자 + 전체 태그(data-tags) + 본문에서 찾은 동의어(data-syn, 작음).
    items.forEach(function (li) {
      var tags = (li.getAttribute('data-tags') || '').replace(/\|/g, ' ');
      var syn = li.getAttribute('data-syn') || '';
      li._hay = (hayText(li) + ' ' + tags + ' ' + syn).toLowerCase().replace(/\s+/g, ' ').trim();
    });
    var suggestRow = form.querySelector('[data-suggest-row]');
    // 검색어를 카드 제목·설명에서 강조할 때, 원래 글자를 잃지 않도록 한 번만 저장해 둔다.
    var marks = [];
    items.forEach(function (li) {
      Array.prototype.forEach.call(li.querySelectorAll('strong, .post-list-desc, h3, p'), function (el) {
        marks.push({ el: el, text: el.textContent });
      });
    });
    var activeCat = 'all';
    var activeTag = 'all';
    var activeTheme = 'all';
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

    var knowsTheme = function (value) {
      return items.some(function (li) {
        return (li.getAttribute('data-themes') || '').split(' ').indexOf(value) > -1;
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
      themeChips.forEach(function (c) {
        var theme = c.getAttribute('data-theme');
        var on = theme === activeTheme;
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
        var hay = li._hay || '';
        var catOk = activeCat === 'all' || li.getAttribute('data-cat') === activeCat;
        var tags = (li.getAttribute('data-tags') || '').split('|');
        var wantTag = activeTag.toLowerCase();
        var tagOk = wantTag === 'all' || tags.indexOf(wantTag) > -1;
        var themeOk =
          activeTheme === 'all' || (li.getAttribute('data-themes') || '').split(' ').indexOf(activeTheme) > -1;
        var termOk = terms.every(function (t) {
          return hasTerm(hay, t);
        });
        var match = catOk && tagOk && themeOk && termOk;
        li.hidden = !match;
        if (match) shown++;
      });
      if (clearBtn) clearBtn.hidden = terms.length === 0;
      if (suggestRow) suggestRow.hidden = terms.length > 0;
      if (empty) empty.hidden = shown !== 0;
      paintMarks(terms);
      if (status) {
        var note = activeTag !== 'all' ? ' · 태그 "' + activeTag + '"' : '';
        if (activeTheme !== 'all') {
          var th = themeChips.filter(function (c) {
            return c.getAttribute('data-theme') === activeTheme;
          })[0];
          note = ' · ' + (th ? th.textContent.replace(/\s*\d+$/, '').trim() : activeTheme) + note;
        }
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
      if (activeTheme !== 'all') params.set('theme', activeTheme);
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
      var theme = params.get('theme') || 'all';
      activeTheme = theme !== 'all' && knowsTheme(theme) ? theme : 'all';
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

    themeChips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        var theme = chip.getAttribute('data-theme');
        activeTheme = theme === 'all' || activeTheme === theme ? 'all' : theme;
        if (timer) window.clearTimeout(timer);
        apply();
        writeUrl('push');
      });
    });

    // 인기 검색어·결과 없음 추천 낱말: 목록을 새로 고치지 않고 그 자리에서 거른다.
    Array.prototype.forEach.call(form.querySelectorAll('[data-suggest]'), function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        if (input) input.value = link.getAttribute('data-suggest') || '';
        if (timer) window.clearTimeout(timer);
        apply();
        writeUrl('push');
        if (input) input.focus();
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

  /* ------------------------------------------------ FAQ 허브 검색·주제 필터
     질문 100여 개를 한 화면에서 찾을 수 있게 낱말과 주제로 바로 거른다.
     검색 대상은 항목에 보이는 질문·답·글 제목과 주제 이름에서 읽는다(data-q 없음).
     고른 조건은 주소(?q=·?cat=)에 남긴다. */

  (function initFaqFilter() {
    var form = document.querySelector('.faq-filter');
    if (!form) return;
    var input = form.querySelector('input[type="search"]');
    var clearBtn = form.querySelector('.filter-clear');
    var status = form.querySelector('[data-faq-status]');
    var empty = document.querySelector('[data-faq-empty]');
    var chips = Array.prototype.slice.call(form.querySelectorAll('[data-faqcat]'));
    var items = Array.prototype.slice.call(document.querySelectorAll('[data-faq-item]'));
    var groups = Array.prototype.slice.call(document.querySelectorAll('.faq-group'));
    var total = items.length;
    var activeCat = 'all';
    var timer = null;

    items.forEach(function (el) {
      var sec = el.closest ? el.closest('.faq-group') : null;
      var head = sec ? sec.querySelector('h2') : null;
      el._hay = (hayText(el) + ' ' + (head ? hayText(head) : '')).replace(/\s+/g, ' ').trim();
    });

    var normalize = function (s) {
      return (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    };

    // 질문 글자는 한 번만 저장해 두고, 강조할 때마다 되돌린 뒤 다시 칠한다.
    var marks = items
      .map(function (el) {
        var q = el.querySelector('.faq-q');
        return q ? { el: q, text: q.textContent } : null;
      })
      .filter(Boolean);

    var paintMarks = function (terms) {
      marks.forEach(function (m) {
        m.el.textContent = m.text;
      });
      var list = terms.filter(function (t) {
        return t.length >= 2;
      });
      if (!list.length) return;
      marks.forEach(function (m) {
        var str = m.text;
        var low = str.toLowerCase();
        var ranges = [];
        list.forEach(function (t) {
          var from = 0;
          var at;
          while ((at = low.indexOf(t, from)) > -1) {
            ranges.push([at, at + t.length]);
            from = at + t.length;
          }
        });
        if (!ranges.length) return;
        ranges.sort(function (a, b) {
          return a[0] - b[0];
        });
        var merged = [];
        ranges.forEach(function (r) {
          var last = merged[merged.length - 1];
          if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
          else merged.push([r[0], r[1]]);
        });
        var out = '';
        var cursor = 0;
        merged.forEach(function (r) {
          out += str.slice(cursor, r[0]) + '<mark class="faq-mark">' + str.slice(r[0], r[1]) + '</mark>';
          cursor = r[1];
        });
        out += str.slice(cursor);
        m.el.innerHTML = out;
      });
    };

    var paintChips = function () {
      chips.forEach(function (c) {
        var on = (c.getAttribute('data-faqcat') || 'all') === activeCat;
        c.classList.toggle('is-on', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    };

    var apply = function () {
      var terms = normalize(input ? input.value : '').split(' ').filter(Boolean);
      var shown = 0;
      items.forEach(function (el) {
        var hay = el._hay || '';
        var catOk = activeCat === 'all' || el.getAttribute('data-faqcat') === activeCat;
        var termOk = terms.every(function (t) {
          return hay.indexOf(t) > -1;
        });
        var match = catOk && termOk;
        el.hidden = !match;
        if (match) shown++;
      });
      groups.forEach(function (g) {
        var n = g.querySelectorAll('[data-faq-item]:not([hidden])').length;
        g.hidden = n === 0;
        var count = g.querySelector('[data-faq-count]');
        if (count) count.textContent = n + '개';
      });
      if (status) {
        status.textContent =
          shown === total
            ? '질문 ' + total + '개 모두 보는 중'
            : '질문 ' + total + '개 중 ' + shown + '개 표시';
      }
      if (clearBtn) clearBtn.hidden = terms.length === 0;
      if (empty) empty.hidden = shown !== 0;
      paintMarks(terms);
      paintChips();
    };

    var writeUrl = function (mode) {
      var params = new URLSearchParams();
      var q = normalize(input ? input.value : '');
      if (q) params.set('q', q);
      if (activeCat !== 'all') params.set('cat', activeCat);
      var qs = params.toString();
      var url = location.pathname + (qs ? '?' + qs : '') + location.hash;
      try {
        if (mode === 'push') history.pushState({ faq: qs }, '', url);
        else history.replaceState({ faq: qs }, '', url);
      } catch (e) {}
    };

    var readUrl = function () {
      var params = new URLSearchParams(location.search);
      var q = params.get('q') || '';
      if (input && input.value !== q) input.value = q;
      var cat = params.get('cat') || 'all';
      var ok = chips.some(function (c) {
        return c.getAttribute('data-faqcat') === cat;
      });
      activeCat = ok ? cat : 'all';
    };

    var onChange = function (mode) {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        apply();
        writeUrl(mode);
      }, 120);
    };

    if (input) {
      input.addEventListener('input', function () {
        onChange('replace');
      });
      input.addEventListener('search', function () {
        apply();
        writeUrl('replace');
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          input.value = '';
          apply();
          writeUrl('replace');
        }
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (input) input.value = '';
        apply();
        writeUrl('replace');
        if (input) input.focus();
      });
    }

    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        activeCat = chip.getAttribute('data-faqcat') || 'all';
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
  })();

  /* ---------------------------------------------------------------- 공통 */

  var toastEl = document.getElementById('sn-toast');
  var toastTimer = null;
  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    toastEl.classList.add('is-on');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toastEl.classList.remove('is-on');
      window.setTimeout(function () {
        toastEl.hidden = true;
      }, 220);
    }, 2600);
  }

  /* ------------------------------------------------- 본문 표 열 정렬
     비교 행이 4개 이상인 표는 열 제목을 눌러 숫자·금액·비율·날짜 순으로 정렬한다.
     aria-sort로 지금 상태를 알리고, 같은 열을 세 번 누르면 원래 순서로 돌아온다. */

  (function initTableSort() {
    var tables = document.querySelectorAll('table[data-sortable]');
    if (!tables.length) return;

    function cellText(cell) {
      return (cell.textContent || '').replace(/\s+/g, ' ').trim();
    }

    // '1,200만원' → 12000000, '4.58%' → 4.58, '2027. 1. 11.'·'1월 11일' → 날짜를 비교할 수 있는 수
    function sortKey(text) {
      var t = text.replace(/,/g, '').replace(/\s+/g, ' ').trim();
      var full = t.match(/^(\d{4})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})/);
      if (full) return Number(full[1]) * 10000 + Number(full[2]) * 100 + Number(full[3]);
      var md = t.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
      if (md) return Number(md[1]) * 100 + Number(md[2]);
      var m = t.match(/([+\-−]?\d+(?:\.\d+)?)\s*(억|만|천)?/);
      if (!m) return null;
      var sign = m[1].charAt(0) === '−' || m[1].charAt(0) === '-' ? -1 : 1;
      var n = parseFloat(m[1].replace(/[−\-+]/, ''));
      if (!isFinite(n)) return null;
      if (m[2] === '억') n *= 100000000;
      else if (m[2] === '만') n *= 10000;
      else if (m[2] === '천') n *= 1000;
      return sign * n;
    }

    Array.prototype.forEach.call(tables, function (table) {
      var tbody = table.tBodies[0];
      var head = table.tHead && table.tHead.rows[0];
      if (!tbody || !head) return;
      var rows = Array.prototype.slice.call(tbody.rows);
      if (rows.length < 4) return;
      var ths = Array.prototype.slice.call(head.cells);
      if (!ths.length) return;

      var originals = rows.slice();
      var cols = ths.map(function (th, col) {
        var cells = rows
          .map(function (r) {
            return r.cells[col];
          })
          .filter(Boolean);
        if (!cells.length) return null;
        var texts = cells.map(cellText);
        var allNum = cells.every(function (c) {
          return c.classList.contains('num');
        });
        var keys = texts.map(sortKey);
        var numeric = allNum || keys.every(function (k) {
          return k !== null;
        });
        return { col: col, numeric: numeric, th: th, label: cellText(th) };
      });

      var outer = table.closest('.table-outer') || table.parentElement;
      var reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'table-reset';
      reset.textContent = '원래 순서로';
      reset.hidden = true;
      if (outer) {
        var hint = outer.querySelector('.scroll-hint');
        if (hint) outer.insertBefore(reset, hint);
        else outer.appendChild(reset);
        outer.classList.add('is-sortable');
      }

      // 빈 칸('—', '-', 공백)은 오름차순·내림차순 어느 쪽에서도 항상 맨 뒤로 보낸다.
      // 카드형(560px 이하)에서 빈 칸은 화면에서 감춰지므로, 앞에 남아 있으면 정렬이 안 된 것처럼 보인다.
      function isBlankCell(raw) {
        return /^[\s—–\-]*$/.test(raw);
      }

      var state = { col: -1, dir: 0 };

      function paintHeaders() {
        cols.forEach(function (info, col) {
          if (!info) return;
          var on = col === state.col && state.dir !== 0;
          info.th.setAttribute('aria-sort', on ? (state.dir === 1 ? 'ascending' : 'descending') : 'none');
          var icon = info.btn.querySelector('.th-icon');
          if (icon) icon.textContent = on ? (state.dir === 1 ? '↑' : '↓') : '↕';
          info.btn.setAttribute(
            'aria-label',
            info.label +
              (on
                ? state.dir === 1
                  ? ' 열 — 오름차순으로 정렬됨. 다시 누르면 내림차순'
                  : ' 열 — 내림차순으로 정렬됨. 다시 누르면 원래 순서'
                : ' 열 기준으로 정렬')
          );
        });
        reset.hidden = !(state.dir !== 0);
      }

      function applySort() {
        if (state.dir === 0) {
          originals.forEach(function (r) {
            tbody.appendChild(r);
          });
          return;
        }
        var info = cols[state.col];
        var dir = state.dir;
        var items = originals.map(function (r, i) {
          var cell = r.cells[state.col];
          var raw = cell ? cellText(cell) : '';
          var key = info && info.numeric ? sortKey(raw) : raw;
          return { r: r, i: i, key: key, blank: isBlankCell(raw) || (info && info.numeric && key === null) };
        });
        var rows_ = [];
        var blankRows = [];
        items.forEach(function (x) {
          (x.blank ? blankRows : rows_).push(x);
        });
        rows_
          .sort(function (a, b) {
            var cmp;
            if (info && info.numeric) {
              cmp = a.key - b.key;
            } else {
              cmp = String(a.key).localeCompare(String(b.key), 'ko');
            }
            if (cmp === 0) cmp = a.i - b.i;
            return dir === 1 ? cmp : -cmp;
          })
          .concat(blankRows)
          .forEach(function (x) {
            tbody.appendChild(x.r);
          });
      }

      function hasBlank(col) {
        var info = cols[col];
        return originals.some(function (r) {
          var cell = r.cells[col];
          var raw = cell ? cellText(cell) : '';
          return isBlankCell(raw) || (info && info.numeric && sortKey(raw) === null);
        });
      }

      function setSort(col, dir) {
        state.col = dir === 0 ? -1 : col;
        state.dir = dir;
        applySort();
        paintHeaders();
        if (dir === 0) {
          toast('표를 원래 순서로 되돌렸습니다.');
        } else {
          toast(
            cols[col].label +
              ' 기준 ' +
              (dir === 1 ? '오름차순' : '내림차순') +
              '으로 정렬했습니다.' +
              (hasBlank(col) ? ' 빈 칸은 맨 뒤로 보냈습니다.' : '')
          );
        }
      }

      cols.forEach(function (info, col) {
        if (!info) return;
        var labelHtml = info.th.innerHTML;
        info.th.innerHTML = '';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'th-sort';
        btn.innerHTML = '<span class="th-sort-label">' + labelHtml + '</span><span class="th-icon" aria-hidden="true">↕</span>';
        btn.addEventListener('click', function () {
          if (state.col !== col) setSort(col, 1);
          else setSort(col, state.dir === 1 ? -1 : state.dir === -1 ? 0 : 1);
        });
        info.btn = btn;
        info.th.setAttribute('aria-sort', 'none');
        info.th.appendChild(btn);
      });

      reset.addEventListener('click', function () {
        setSort(state.col === -1 ? 0 : state.col, 0);
      });
      paintHeaders();
    });
  })();

  /* ------------------------------------------------------- 전역 글 검색 */

  (function initSearch() {
    var modal = document.getElementById('site-search-modal');
    if (!modal) return;
    var panel = modal.querySelector('.search-panel');
    var form = modal.querySelector('[data-search-form]');
    var input = modal.querySelector('#site-search');
    var list = modal.querySelector('#site-search-results');
    var empty = modal.querySelector('.search-empty');
    var countEl = modal.querySelector('[data-search-count]');
    var allLink = modal.querySelector('[data-search-all]');
    var suggest = modal.querySelector('[data-search-suggest]');
    var lastFocus = null;
    var index = null;
    var loading = false;
    var fetching = false;
    var results = [];
    var active = -1;
    var loadFailed = false;

    function escapeHtml(s) {
      return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    // 검색어와 겹치는 부분을 <mark>로 감싼다(이스케이프 후 처리).
    function highlight(text, terms) {
      var safe = escapeHtml(text);
      var out = '';
      var lower = text.toLowerCase();
      var ranges = [];
      terms.forEach(function (t) {
        var from = 0;
        var at = lower.indexOf(t, from);
        while (at > -1) {
          ranges.push([at, at + t.length]);
          from = at + t.length;
          at = lower.indexOf(t, from);
        }
      });
      if (!ranges.length) return safe;
      ranges.sort(function (a, b) {
        return a[0] - b[0];
      });
      var merged = [];
      ranges.forEach(function (r) {
        var last = merged[merged.length - 1];
        if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
        else merged.push([r[0], r[1]]);
      });
      var pos = 0;
      merged.forEach(function (r) {
        out += escapeHtml(text.slice(pos, r[0])) + '<mark>' + escapeHtml(text.slice(r[0], r[1])) + '</mark>';
        pos = r[1];
      });
      return out + escapeHtml(text.slice(pos));
    }

    function load(done) {
      if (index) {
        done();
        return;
      }
      if (loadFailed) {
        done();
        return;
      }
      if (!loading) {
        loading = true;
        fetch('/search-index.json', { credentials: 'same-origin' })
          .then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
          })
          .then(function (data) {
            index = Array.isArray(data) ? data : [];
            loading = false;
            done();
          })
          .catch(function () {
            loading = false;
            loadFailed = true;
            done();
          });
        return;
      }
      window.setTimeout(function () {
        load(done);
      }, 120);
    }

    function scoreOf(item, terms, q) {
      var title = (item.t || '').toLowerCase();
      var desc = (item.d || '').toLowerCase();
      var tags = (item.g || []).join(' ').toLowerCase();
      var cat = (item.c || '').toLowerCase();
      var keywords = (item.k || '').toLowerCase();
      var heads = (item.h || []).map(function (h) {
        return String(h[1]).toLowerCase();
      });
      var all = [title, desc, tags, cat, keywords].concat(heads).join(' ');
      for (var i = 0; i < terms.length; i++) {
        if (all.indexOf(terms[i]) < 0) return -1;
      }
      var score = 0;
      if (title === q) score += 120;
      else if (title.indexOf(q) === 0) score += 60;
      else if (title.indexOf(q) > -1) score += 34;
      terms.forEach(function (t) {
        if (title.indexOf(t) > -1) score += 16;
        if (tags.indexOf(t) > -1) score += 10;
        if (heads.join(' ').indexOf(t) > -1) score += 7;
        if (desc.indexOf(t) > -1) score += 3;
        if (cat.indexOf(t) > -1) score += 2;
        // 동의어로만 걸린 결과는 본문 일치보다 뒤에 두되, 찾지 못하지는 않게 한다.
        if (keywords.indexOf(t) > -1) score += 1;
      });
      return score;
    }

    // 입력한 낱말이 제목·설명·태그·소제목이 아니라 동의어 사전으로만 걸렸는지.
    function isSynonymHit(item, terms) {
      var natural = [
        (item.t || '').toLowerCase(),
        (item.d || '').toLowerCase(),
        (item.g || []).join(' ').toLowerCase(),
        (item.c || '').toLowerCase()
      ]
        .concat(
          (item.h || []).map(function (h) {
            return String(h[1]).toLowerCase();
          })
        )
        .join(' ');
      return terms.some(function (t) {
        return natural.indexOf(t) < 0;
      });
    }

    function bestHeading(item, terms) {
      var best = null;
      (item.h || []).forEach(function (h) {
        var text = String(h[1]);
        var lower = text.toLowerCase();
        var hit = terms.every(function (t) {
          return lower.indexOf(t) > -1;
        });
        if (hit && best === null) best = h;
      });
      return best;
    }

    function snippet(text, limit) {
      var s = String(text || '');
      if (s.length <= limit) return s;
      return s.slice(0, limit).replace(/\s+\S*$/, '') + '…';
    }

    function render() {
      var raw = input.value || '';
      var q = raw.toLowerCase().replace(/\s+/g, ' ').trim();
      var terms = q ? q.split(' ') : [];
      if (allLink) allLink.href = q ? '/search/?q=' + encodeURIComponent(q) : '/search/';
      active = -1;
      list.innerHTML = '';
      results = [];
      if (!q) {
        empty.hidden = true;
        if (suggest) suggest.hidden = false;
        if (countEl) countEl.textContent = index ? index.length + '개에서 찾습니다' : '';
        return;
      }
      if (suggest) suggest.hidden = true;
      if (!index) {
        empty.hidden = true;
        if (countEl) countEl.textContent = loadFailed ? '검색 목록을 불러오지 못했습니다. 아래 링크에서 전체 글을 보세요.' : '찾는 중…';
        return;
      }
      var scored = [];
      index.forEach(function (item) {
        var s = scoreOf(item, terms, q);
        if (s >= 0) scored.push({ item: item, score: s });
      });
      scored.sort(function (a, b) {
        return b.score - a.score || (a.item.dt < b.item.dt ? 1 : a.item.dt > b.item.dt ? -1 : 0);
      });
      results = scored.slice(0, 8).map(function (x) {
        return x.item;
      });

      if (!results.length) {
        empty.hidden = false;
        if (countEl) countEl.textContent = '맞는 결과 0개';
        return;
      }
      empty.hidden = true;
      if (countEl) countEl.textContent = scored.length + '개에서 찾음';

      results.forEach(function (item, i) {
        var head = bestHeading(item, terms);
        var sub = head ? head[1] : snippet(item.d, 74);
        var syn = isSynonymHit(item, terms);
        var li = document.createElement('li');
        li.className = 'search-result';
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', 'false');
        li.id = 'search-opt-' + i;
        li.innerHTML =
          '<a href="/' +
          item.s +
          '/' +
          (head ? '#' + head[0] : '') +
          '">' +
          '<span class="search-result-top"><span class="search-result-cat">' +
          escapeHtml(item.c) +
          '</span>' +
          (syn ? '<span class="search-result-syn">동의어</span>' : '') +
          (head ? '<span class="search-result-jump">소제목으로 이동</span>' : '') +
          '</span>' +
          '<span class="search-result-title">' +
          highlight(item.t, terms) +
          '</span>' +
          '<span class="search-result-sub">' +
          (head ? '<span class="search-result-arrow" aria-hidden="true">↳ </span>' : '') +
          highlight(sub, terms) +
          '</span>' +
          '</a>';
        list.appendChild(li);
      });
      setActive(0, true);
    }

    function setActive(i, silent) {
      var items = Array.prototype.slice.call(list.querySelectorAll('[role="option"]'));
      if (!items.length) return;
      if (i < 0) i = items.length - 1;
      if (i >= items.length) i = 0;
      items.forEach(function (el, idx) {
        var on = idx === i;
        el.setAttribute('aria-selected', on ? 'true' : 'false');
        el.classList.toggle('is-active', on);
      });
      active = i;
      if (!silent) {
        var el = items[i];
        if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
      }
      input.setAttribute('aria-activedescendant', items[i].id);
    }

    function open() {
      if (!modal.hidden) return;
      lastFocus = document.activeElement;
      modal.hidden = false;
      document.body.classList.add('is-search-open');
      load(function () {
        render();
      });
      window.setTimeout(function () {
        input.focus();
        input.select();
      }, 10);
    }

    function close() {
      if (modal.hidden) return;
      modal.hidden = true;
      document.body.classList.remove('is-search-open');
      if (lastFocus && lastFocus.focus) lastFocus.focus();
      else if (input) input.blur();
    }

    Array.prototype.forEach.call(document.querySelectorAll('[data-search-open]'), function (btn) {
      btn.addEventListener('click', open);
    });
    // 인기 검색어·결과 없음 추천 낱말: 누르면 검색창에 넣고 바로 찾는다.
    Array.prototype.forEach.call(modal.querySelectorAll('[data-suggest]'), function (chip) {
      chip.addEventListener('click', function (e) {
        e.preventDefault();
        input.value = chip.getAttribute('data-suggest') || '';
        render();
        input.focus();
      });
    });
    Array.prototype.forEach.call(modal.querySelectorAll('[data-search-close]'), function (btn) {
      btn.addEventListener('click', close);
    });

    if (input) {
      input.addEventListener('input', render);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setActive(active + 1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setActive(active - 1);
        } else if (e.key === 'Enter') {
          var items = list.querySelectorAll('[role="option"] a');
          if (items.length) {
            e.preventDefault();
            items[active >= 0 ? active : 0].click();
          }
        } else if (e.key === 'Escape') {
          // 검색어가 있어도 Esc는 창을 닫는다(한 번 더 눌러야 닫히면 멈춘 것처럼 보인다).
          e.preventDefault();
          close();
        }
      });
    }

    if (form) {
      form.addEventListener('submit', function (e) {
        // JS가 있으면 Enter는 첫 결과로 바로 이동한다. 결과가 없으면 전체 글 검색으로 넘긴다.
        var first = list.querySelector('[role="option"] a');
        if (first) {
          e.preventDefault();
          first.click();
        }
      });
    }

    list.addEventListener('mousemove', function (e) {
      var li = e.target.closest ? e.target.closest('[role="option"]') : null;
      if (!li) return;
      var items = Array.prototype.slice.call(list.querySelectorAll('[role="option"]'));
      setActive(items.indexOf(li), true);
    });

    list.addEventListener('click', function () {
      close();
    });

    // 단축키: / 또는 Ctrl(⌘)+K로 열기, Esc로 닫기
    document.addEventListener('keydown', function (e) {
      if (e.defaultPrevented) return;
      var tag = (e.target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
      if ((e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        open();
        return;
      }
      if (e.key === 'Escape' && !modal.hidden) close();
      if (e.key === 'Tab' && !modal.hidden && panel) {
        // 검색 창 안에서만 포커스가 돌게 한다.
        var focusable = panel.querySelectorAll('input, button, a[href]');
        if (!focusable.length) return;
        var first = focusable[0];
        var last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });
  })();

  /* ------------------------------------------------------- 글 읽기 도구 */

  (function initReadTools() {
    var rootEl = document.documentElement;
    var fontBtn = document.querySelector('[data-font-size]');

    function paintFontBtn() {
      if (!fontBtn) return;
      var large = rootEl.getAttribute('data-read') === 'large';
      fontBtn.setAttribute('aria-pressed', large ? 'true' : 'false');
      var label = fontBtn.querySelector('span');
      if (label) label.textContent = large ? '글자 보통' : '글자 크게';
    }

    try {
      if (localStorage.getItem('sn-read') === 'large') rootEl.setAttribute('data-read', 'large');
    } catch (e) {}
    paintFontBtn();

    if (fontBtn) {
      fontBtn.addEventListener('click', function () {
        var large = rootEl.getAttribute('data-read') === 'large';
        if (large) rootEl.removeAttribute('data-read');
        else rootEl.setAttribute('data-read', 'large');
        try {
          localStorage.setItem('sn-read', large ? 'normal' : 'large');
        } catch (e) {}
        paintFontBtn();
        toast(large ? '본문 글자를 보통 크기로 봅니다.' : '본문 글자를 크게 봅니다. 다음 글에서도 유지됩니다.');
      });
    }

    var printBtn = document.querySelector('[data-print]');
    if (printBtn) {
      printBtn.addEventListener('click', function () {
        window.print();
      });
    }

    var copyBtn = document.querySelector('[data-copy-link]');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var url = window.location.href.split('#')[0];
        var done = function () {
          toast('이 글 주소를 복사했습니다.');
        };
        var fallback = function () {
          var ta = document.createElement('textarea');
          ta.value = url;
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
          else toast('주소창의 주소를 길게 눌러 복사해 주세요.');
        };
        if (navigator.clipboard && window.isSecureContext) {
          navigator.clipboard.writeText(url).then(done, fallback);
        } else {
          fallback();
        }
      });
    }
  })();

  /* ------------------------------------------------- 본문 체크리스트 */

  (function initChecklists() {
    var boxes = document.querySelectorAll('[data-checklist]');
    if (!boxes.length) return;

    Array.prototype.forEach.call(boxes, function (box) {
      var key = 'sn-check:' + box.getAttribute('data-checklist');
      var saved = [];
      try {
        var raw = localStorage.getItem(key);
        var parsed = raw ? JSON.parse(raw) : [];
        saved = Array.isArray(parsed) ? parsed : [];
      } catch (e) {
        saved = [];
      }
      var inputs = Array.prototype.slice.call(box.querySelectorAll('input[data-check]'));
      var countEl = box.querySelector('[data-checklist-count]');

      function save() {
        try {
          localStorage.setItem(key, JSON.stringify(saved));
        } catch (e) {}
      }

      function paint() {
        var done = 0;
        inputs.forEach(function (input, i) {
          var on = saved.indexOf(i) > -1;
          input.checked = on;
          var li = input.closest ? input.closest('li') : input.parentNode.parentNode;
          if (li) li.classList.toggle('is-done', on);
          if (on) done++;
        });
        if (countEl) countEl.textContent = done + ' / ' + inputs.length;
        box.classList.toggle('is-complete', done > 0 && done === inputs.length);
      }

      inputs.forEach(function (input, i) {
        input.addEventListener('change', function () {
          var at = saved.indexOf(i);
          if (input.checked && at < 0) saved.push(i);
          if (!input.checked && at > -1) saved.splice(at, 1);
          save();
          paint();
        });
      });

      var reset = box.querySelector('[data-checklist-reset]');
      if (reset) {
        reset.addEventListener('click', function () {
          saved = [];
          save();
          paint();
          toast('이 체크리스트의 체크를 모두 지웠습니다.');
        });
      }

      paint();
    });
  })();

  /* --------------------------------------------------- 모바일 목차 서랍 */

  (function initTocDrawer() {
    var fab = document.querySelector('[data-toc-open]');
    var drawer = document.getElementById('toc-drawer');
    if (!fab || !drawer) return;
    var panel = drawer.querySelector('.toc-drawer-panel');
    var closeBtn = drawer.querySelector('.toc-drawer-close');
    var lastFocus = null;

    function open() {
      lastFocus = document.activeElement;
      drawer.hidden = false;
      document.body.classList.add('is-drawer-open');
      fab.setAttribute('aria-expanded', 'true');
      if (closeBtn) closeBtn.focus();
    }

    function close() {
      drawer.hidden = true;
      document.body.classList.remove('is-drawer-open');
      fab.setAttribute('aria-expanded', 'false');
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    fab.addEventListener('click', function () {
      if (drawer.hidden) open();
      else close();
    });
    Array.prototype.forEach.call(drawer.querySelectorAll('[data-toc-close]'), function (el) {
      el.addEventListener('click', close);
    });
    drawer.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a[href^="#"]')) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !drawer.hidden) close();
      if (e.key === 'Tab' && !drawer.hidden && panel) {
        var focusable = panel.querySelectorAll('a[href], button');
        if (!focusable.length) return;
        var first = focusable[0];
        var last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });
  })();

  /* --------------------------------------- 글 50% 지점 — 관련 계산기 추천 바 */

  // 본문을 절반 넘게 읽으면 그 글의 계산기로 바로 가는 슬림 바를 띄운다.
  // 닫으면 그 세션에서는 다시 나타나지 않고, 모바일 목차 버튼과 겹치지 않게 body 클래스로 자리를 비켜 준다.
  (function initCalcBar() {
    var bar = document.querySelector('[data-calc-bar]');
    if (!bar) return;
    var slug = bar.getAttribute('data-slug') || '';
    var key = 'sn-calc-bar:' + slug;
    var dismissed = false;
    try {
      dismissed = sessionStorage.getItem(key) === '1';
    } catch (e) {}
    var article = document.querySelector('.article');
    var shown = false;
    var tick = false;

    function paint() {
      if (!article || dismissed) return;
      var rect = article.getBoundingClientRect();
      var span = rect.height - window.innerHeight;
      var p = span > 120 ? -rect.top / span : 0;
      var next = p >= 0.5;
      if (next === shown) return;
      shown = next;
      bar.hidden = !next;
      document.body.classList.toggle('has-calc-bar', next);
    }

    var close = bar.querySelector('[data-calc-bar-close]');
    if (close)
      close.addEventListener('click', function () {
        dismissed = true;
        shown = false;
        bar.hidden = true;
        document.body.classList.remove('has-calc-bar');
        try {
          sessionStorage.setItem(key, '1');
        } catch (e) {}
      });

    function onScrollBar() {
      if (tick) return;
      tick = true;
      window.requestAnimationFrame(function () {
        paint();
        tick = false;
      });
    }

    if (!dismissed) {
      window.addEventListener('scroll', onScrollBar, { passive: true });
      window.addEventListener('resize', onScrollBar);
      paint();
    }
  })();

  /* ------------------------------------------------- 통합 검색 페이지 (/search/) */

  // 글·계산기·질문을 한 화면에서 거른다. 모든 항목이 HTML에 들어 있어 JS가 없어도 읽힌다.
  (function initSearchPage() {
    var root = document.querySelector('[data-search-page]');
    if (!root) return;
    var form = root.querySelector('.search-page-form');
    var input = root.querySelector('#search-page-q');
    var clearBtn = root.querySelector('[data-search-page-clear]');
    var status = root.querySelector('#search-page-status');
    var empty = root.querySelector('[data-search-page-empty]');
    var groups = Array.prototype.slice.call(root.querySelectorAll('[data-search-group]'));
    var total = { calc: 0, post: 0, faq: 0 };
    groups.forEach(function (g) {
      total[g.getAttribute('data-search-group')] = g.querySelectorAll('[data-search-item]').length;
    });
    var timer = null;

    /* 검색 대상 글자: 계산기 항목은 숨은 키워드(data-q, 작음)를 그대로 쓰고,
       글·질문 항목은 화면 글자에서 만든다. 태그·동의어·소제목과 질문의 글 주제(c)는
       검색 입력이 시작될 때 /search-index.json(검색 모달이 쓰는 같은 색인)을 받아 덧붙인다.
       (74차: 질문 항목의 data-cat 속성은 HTML에서 걷어내고 색인의 c로 붙인다.) */
    Array.prototype.forEach.call(root.querySelectorAll('[data-search-item]'), function (li) {
      if (li.hasAttribute('data-q')) {
        li._hay = li.getAttribute('data-q') || '';
      } else {
        // 질문 항목의 '질문' 배지는 HTML에서 걷어냈으므로(CSS ::before) 검색 글자에는 여기서 붙인다.
        li._hay = hayText(li) + (li.getAttribute('data-kind') === 'faq' ? ' 질문' : '');
      }
    });

    var extraLoaded = false;
    var extraLoading = false;
    function loadExtras() {
      if (extraLoaded || extraLoading || !window.fetch) return;
      extraLoading = true;
      fetch('/search-index.json', { credentials: 'same-origin' })
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (data) {
          var bySlug = {};
          (Array.isArray(data) ? data : []).forEach(function (it) {
            if (it && it.s) bySlug[it.s] = it;
          });
          Array.prototype.forEach.call(root.querySelectorAll('[data-search-item][data-kind="post"]'), function (li) {
            var a = li.querySelector('a[href^="/"]');
            var slug = a ? a.getAttribute('href').replace(/^\/|\/$/g, '') : '';
            var it = bySlug[slug];
            if (!it) return;
            var heads = (it.h || [])
              .map(function (h) {
                return String(h[1] || '');
              })
              .join(' ');
            var extra = [(it.g || []).join(' '), it.k || '', heads]
              .join(' ')
              .replace(/\u00a0/g, ' ')
              .toLowerCase()
              .replace(/\s+/g, ' ')
              .trim();
            if (extra) li._hay = (li._hay || '') + ' ' + extra;
          });
          Array.prototype.forEach.call(root.querySelectorAll('[data-search-item][data-kind="faq"]'), function (li) {
            var a = li.querySelector('a[href^="/"]');
            var slug = a ? a.getAttribute('href').replace(/^\/|\/$/g, '') : '';
            var it = bySlug[slug];
            if (!it || !it.c) return;
            li._hay = (li._hay || '') + ' ' + String(it.c).toLowerCase();
          });
          extraLoaded = true;
          extraLoading = false;
          apply(normalize(input.value), 'none');
        })
        .catch(function () {
          extraLoading = false;
        });
    }

    /* 최근 검색어 — 이 브라우저에 최대 6개를 저장하고, 칩으로 보여 주며 개별·전체 삭제를 지원한다. */
    var recentBox = root.querySelector('[data-recent-search]');
    var recentChips = root.querySelector('[data-recent-chips]');
    var recentClear = root.querySelector('[data-recent-clear]');
    var RECENT_KEY = 'sn-search-recent';
    var RECENT_MAX = 6;

    function readRecent() {
      try {
        var raw = localStorage.getItem(RECENT_KEY);
        var list = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(list)) return [];
        return list
          .filter(function (t) {
            return typeof t === 'string' && t.trim();
          })
          .slice(0, RECENT_MAX);
      } catch (e) {
        return [];
      }
    }

    function paintRecent() {
      if (!recentBox || !recentChips) return;
      var list = readRecent();
      recentBox.hidden = !list.length;
      recentChips.textContent = '';
      list.forEach(function (t) {
        var wrap = document.createElement('span');
        wrap.className = 'recent-item';
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'suggest-chip';
        chip.setAttribute('data-recent-term', t);
        chip.textContent = t;
        chip.addEventListener('click', function () {
          input.value = t;
          apply(normalize(t), 'push');
          input.focus();
        });
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'recent-del';
        del.setAttribute('data-recent-del', t);
        del.setAttribute('aria-label', t + ' 삭제');
        del.textContent = '×';
        del.addEventListener('click', function () {
          writeRecent(
            readRecent().filter(function (v) {
              return v !== t;
            })
          );
        });
        wrap.appendChild(chip);
        wrap.appendChild(del);
        recentChips.appendChild(wrap);
      });
    }

    function writeRecent(list) {
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
      } catch (e) {}
      paintRecent();
    }

    function rememberRecent(q) {
      q = String(q || '').trim();
      if (q.length < 2) return;
      var list = readRecent().filter(function (t) {
        return t !== q;
      });
      list.unshift(q);
      writeRecent(list);
    }

    if (recentClear)
      recentClear.addEventListener('click', function () {
        writeRecent([]);
        input.focus();
      });
    paintRecent();

    function normalize(s) {
      return String(s || '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
    }

    function paintMarks(el, terms) {
      if (!el.hasAttribute('data-orig')) el.setAttribute('data-orig', el.textContent);
      var text = el.getAttribute('data-orig');
      var lower = text.toLowerCase();
      var ranges = [];
      terms.forEach(function (t) {
        var from = 0;
        var at = lower.indexOf(t, from);
        while (at > -1) {
          ranges.push([at, at + t.length]);
          from = at + t.length;
          at = lower.indexOf(t, from);
        }
      });
      if (!ranges.length) {
        if (el.textContent !== text) el.textContent = text;
        return;
      }
      ranges.sort(function (a, b) {
        return a[0] - b[0];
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
        if (r[0] > pos) frag.appendChild(document.createTextNode(text.slice(pos, r[0])));
        var mark = document.createElement('mark');
        mark.className = 'q-hit';
        mark.textContent = text.slice(r[0], r[1]);
        frag.appendChild(mark);
        pos = r[1];
      });
      if (pos < text.length) frag.appendChild(document.createTextNode(text.slice(pos)));
      el.textContent = '';
      el.appendChild(frag);
    }

    function apply(q, mode) {
      var terms = q ? q.split(' ') : [];
      var hit = { calc: 0, post: 0, faq: 0 };
      var matchedTotal = 0;
      groups.forEach(function (g) {
        var kind = g.getAttribute('data-search-group');
        var items = Array.prototype.slice.call(g.querySelectorAll('[data-search-item]'));
        items.forEach(function (li) {
          var hay = li._hay || '';
          var ok = terms.every(function (t) {
            return hasTerm(hay, t);
          });
          li.hidden = !ok;
          if (ok) {
            hit[kind]++;
            matchedTotal++;
            if (kind === 'faq' && terms.length && matchedTotal <= 3) {
              var open = li.querySelector('details');
              if (open) open.open = true;
            }
          }
          Array.prototype.forEach.call(li.querySelectorAll('[data-mark]'), function (el) {
            paintMarks(el, terms);
          });
        });
        g.hidden = q ? hit[kind] === 0 : false;
        var count = g.querySelector('[data-search-group-count]');
        if (count) count.textContent = (q ? hit[kind] : total[kind]).toLocaleString('ko-KR');
      });
      if (!q) {
        if (empty) empty.hidden = true;
        if (status)
          status.textContent =
            '글 ' + total.post + '편 · 계산기 ' + total.calc + '종 · 질문 ' + total.faq + '개';
        if (clearBtn) clearBtn.hidden = true;
      } else {
        if (empty) empty.hidden = matchedTotal > 0;
        if (status)
          status.textContent =
            matchedTotal > 0
              ? '검색 결과 ' + matchedTotal + '개 — 글 ' + hit.post + ' · 계산기 ' + hit.calc + ' · 질문 ' + hit.faq
              : '검색 결과 0개';
        if (clearBtn) clearBtn.hidden = false;
      }
      var url = q ? location.pathname + '?q=' + encodeURIComponent(q) : location.pathname;
      try {
        if (mode === 'push') history.pushState({ q: q }, '', url);
        else if (mode !== 'none') history.replaceState({ q: q }, '', url);
      } catch (e) {}
    }

    function read() {
      var params = new URLSearchParams(location.search);
      input.value = params.get('q') || '';
      apply(normalize(input.value), 'none');
      if (normalize(input.value)) loadExtras();
    }

    function onChange() {
      window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        apply(normalize(input.value), 'replace');
      }, 120);
      if (normalize(input.value)) loadExtras();
      // 입력이 멈춘 뒤에만 최근 검색어로 남긴다(타이핑 중간 글자가 쌓이지 않게).
      window.clearTimeout(recentTimer);
      recentTimer = window.setTimeout(function () {
        rememberRecent(normalize(input.value));
      }, 900);
    }

    var recentTimer = null;

    input.addEventListener('focus', loadExtras);
    input.addEventListener('input', onChange);
    input.addEventListener('search', onChange);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      apply(normalize(input.value), 'push');
      rememberRecent(normalize(input.value));
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        input.value = '';
        apply('', 'replace');
      }
    });
    if (clearBtn)
      clearBtn.addEventListener('click', function () {
        input.value = '';
        apply('', 'replace');
        input.focus();
      });
    Array.prototype.forEach.call(root.querySelectorAll('[data-search-page-suggest]'), function (btn) {
      btn.addEventListener('click', function () {
        input.value = btn.getAttribute('data-search-page-suggest');
        apply(normalize(input.value), 'push');
        rememberRecent(normalize(input.value));
        input.focus();
      });
    });
    window.addEventListener('popstate', read);
    read();
  })();

  /* D-day 새로 고침 (63차)
     D-day 배지("D-12")는 빌드 시점에 구워진다. 배포 없이 날짜가 지나면 틀린 숫자가 되므로
     data-deadline이 붙은 배지를 방문 시점의 한국 날짜로 다시 계산하고,
     지난 마감은 홈 '지금 챙길 마감'에서 숨기고 목록의 마감 정렬값도 비운다.
     마감 건수 텍스트("마감 26건"·"12월 31일 마감 12건부터"·"다가오는 마감 26건")도
     #sn-deadlines의 날짜별 건수로 방문 시점에 다시 센다(64차). */
  (function refreshDday() {
    var ddays = document.querySelectorAll('.dday[data-deadline]');
    var items = document.querySelectorAll('[data-deadline-item]');
    var totals = document.querySelectorAll('[data-deadline-total]');
    var firsts = document.querySelectorAll('[data-deadline-first]');
    if (!ddays.length && !items.length && !totals.length && !firsts.length) return;
    var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    var todayMs = Date.parse(today + 'T00:00:00+09:00');
    function daysLeft(iso) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return NaN;
      return Math.round((Date.parse(iso + 'T00:00:00+09:00') - todayMs) / 86400000);
    }
    function monthDay(iso) {
      return Number(iso.slice(5, 7)) + '월 ' + Number(iso.slice(8, 10)) + '일';
    }
    var groupsEl = document.getElementById('sn-deadlines');
    if (groupsEl) {
      var groups = [];
      try {
        groups = JSON.parse(groupsEl.textContent || '[]');
      } catch (e) {
        groups = [];
      }
      if (!Array.isArray(groups)) groups = [];
      groups = groups.filter(function (g) {
        return g && typeof g.date === 'string' && g.n > 0 && daysLeft(g.date) >= 0;
      });
      var total = groups.reduce(function (n, g) {
        return n + Number(g.n || 0);
      }, 0);
      var first = groups[0] || null;
      Array.prototype.forEach.call(totals, function (el) {
        var kind = el.getAttribute('data-deadline-total');
        if (kind === 'more') {
          if (total > 0) el.textContent = '다가오는 마감 ' + total + '건, 임박한 순서로 보기 →';
          else el.hidden = true;
        } else if (kind === 'button') {
          if (total > 0) {
            el.textContent = '마감 ' + total + '건 보기';
          } else {
            el.textContent = '글 ' + (el.getAttribute('data-post-count') || '') + '편 보기';
            el.setAttribute('href', '/posts/');
          }
        } else {
          el.textContent = '마감 ' + total + '건';
        }
      });
      Array.prototype.forEach.call(firsts, function (el) {
        if (!first) {
          el.textContent = '이번 달에 끝나는 마감이 없습니다';
          return;
        }
        var badge = el.querySelector('.dday');
        if (badge) {
          badge.setAttribute('data-deadline', first.date);
          if (el.firstChild && el.firstChild.nodeType === 3) {
            el.firstChild.nodeValue = monthDay(first.date) + ' 마감 ' + first.n + '건부터 · ';
          }
        }
      });
    }
    Array.prototype.forEach.call(ddays, function (el) {
      var n = daysLeft(el.getAttribute('data-deadline'));
      if (isNaN(n)) return;
      el.classList.toggle('is-soon', n >= 0 && n <= 7);
      el.classList.toggle('is-over', n < 0);
      el.textContent = n < 0 ? '마감됨' : n === 0 ? '오늘 마감' : 'D-' + n;
    });
    // 홈 '지금 챙길 마감' 판은 4건만 보이고 나머지는 hidden 예비 항목이다(65차).
    // 방문 시점에 지난 항목을 빼고, 뒤에 남은 항목으로 빈자리를 채운다.
    var board = document.querySelector('[data-deadline-board]');
    if (board) {
      var shown = 0;
      Array.prototype.forEach.call(items, function (li) {
        var n = daysLeft(li.getAttribute('data-deadline-item'));
        var future = isNaN(n) || n >= 0;
        if (future && shown < 4) {
          li.hidden = false;
          shown++;
        } else {
          li.hidden = true;
        }
      });
      Array.prototype.forEach.call(document.querySelectorAll('[data-deadline-section]'), function (sec) {
        sec.hidden = shown === 0;
      });
    } else {
      Array.prototype.forEach.call(items, function (li) {
        var n = daysLeft(li.getAttribute('data-deadline-item'));
        if (!isNaN(n) && n < 0) li.hidden = true;
      });
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-filter-item][data-deadline]'), function (el) {
      var iso = el.getAttribute('data-deadline');
      if (!iso) return;
      var n = daysLeft(iso);
      if (!isNaN(n) && n < 0) el.setAttribute('data-deadline', '');
    });
  })();
})();
