(function () {
  var root = document.documentElement;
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
})();
