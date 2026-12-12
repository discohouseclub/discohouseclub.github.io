/* Disco House Club — mobile nav + home hero carousel */
(function () {
  var burger = document.getElementById('burger');
  var nav = document.querySelector('header nav');
  if (burger && nav) {
    burger.addEventListener('click', function () { nav.classList.toggle('open'); });
  }

  var hero = document.getElementById('hero');
  if (!hero) return;

  var slides = hero.querySelectorAll('.slide');
  var dots = hero.querySelectorAll('.dot');
  if (slides.length < 2) return;

  var i = 0, timer = null;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isMobile = window.matchMedia('(max-width:640px)').matches;

  function show(n) {
    var prev = i;
    i = (n + slides.length) % slides.length;
    if (prev === i) return;
    for (var k = 0; k < slides.length; k++) {
      var s = slides[k];
      if (k === i) {
        // come in from the right: clear any leftover 'out' first, then slide in
        s.classList.remove('out');
        void s.offsetWidth;
        s.classList.add('on');
      } else if (k === prev) {
        // leave to the left
        s.classList.remove('on');
        s.classList.add('out');
      } else {
        s.classList.remove('on', 'out');
      }
      if (dots[k]) dots[k].classList.toggle('on', k === i);
    }
  }

  function start() {
    if (reduce || isMobile) return;
    stop();
    timer = setInterval(function () { show(i + 1); }, 7000);
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }

  for (var k = 0; k < dots.length; k++) {
    (function (n) {
      dots[n].addEventListener('click', function (e) {
        e.preventDefault();
        show(n);
        start();
      });
    })(k);
  }

  /* Left and right arrows move the hero, so you are not stuck waiting seven
     seconds for the next one. Only while the hero is actually on screen, so
     the keys behave normally once you have scrolled past it, and never while
     something is being typed into. */
  function typing(el) {
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ||
                    el.isContentEditable);
  }
  function onScreen() {
    var r = hero.getBoundingClientRect();
    var h = window.innerHeight || document.documentElement.clientHeight;
    // No measurable viewport: fail open rather than quietly killing the keys.
    if (!h) return true;
    return r.bottom > 80 && r.top < h - 80;
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (typing(document.activeElement) || !onScreen()) return;
    e.preventDefault();
    show(i + (e.key === 'ArrowRight' ? 1 : -1));
    start();          // pressing a key restarts the clock, same as a dot click
  });

  /* on touch devices the hero is a swipe carousel instead of a dot/auto one */
  var sx = 0, sy = 0, tracking = false, moved = false;
  hero.addEventListener('touchstart', function (e) {
    if (e.touches.length !== 1) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY;
    tracking = true; moved = false;
  }, { passive: true });
  hero.addEventListener('touchmove', function (e) {
    if (!tracking) return;
    if (Math.abs(e.touches[0].clientX - sx) > 8 ||
        Math.abs(e.touches[0].clientY - sy) > 8) moved = true;
  }, { passive: true });
  hero.addEventListener('touchend', function (e) {
    if (!tracking) return;
    tracking = false;
    var dx = e.changedTouches[0].clientX - sx;
    var dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      show(i + (dx < 0 ? 1 : -1));
      moved = true;
    }
  }, { passive: true });
  /* swallow the click that would otherwise fire after a swipe (each slide is a link) */
  hero.addEventListener('click', function (e) {
    if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; }
  }, true);

  hero.addEventListener('mouseenter', stop);
  hero.addEventListener('mouseleave', start);
  document.addEventListener('visibilitychange', function () {
    document.hidden ? stop() : start();
  });

  start();
})();

/* A pre-save button flips to "Listen now" on release day without a rebuild,
   so the page is right even if nobody redeploys that morning. */
(function () {
  var band = document.querySelector('.presaveband[data-release]');
  if (!band) return;
  var el = band.querySelector('.presave');
  var parts = band.getAttribute('data-release').split('-');
  if (parts.length !== 3) return;
  var release = new Date(+parts[0], +parts[1] - 1, +parts[2]);
  var now = new Date();
  now = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (now >= release) {
    el.querySelector('.pslabel').textContent = 'Listen now';
    band.querySelector('.pbhead').textContent = 'Out now';
    band.querySelector('.pbsub').textContent = 'Stream or buy it.';
    var soon = el.querySelector('.soon');
    if (soon) soon.remove();
  }
})();

/* Filter the artist / label roster as you type. Headings hide themselves when
   their whole group is filtered out. */
(function () {
  var q = document.getElementById('rosterq');
  if (!q) return;
  var count = document.getElementById('rcount');
  var cards = [].slice.call(document.querySelectorAll('.rost'));
  var groups = [].slice.call(document.querySelectorAll('main h2'));

  var index = cards.map(function (c) {
    var name = (c.querySelector('h3') || {}).textContent || '';
    var aka = (c.querySelector('.aka') || {}).textContent || '';
    return { el: c, text: (name + ' ' + aka).toLowerCase() };
  });

  function apply() {
    var term = q.value.trim().toLowerCase();
    var shown = 0;
    index.forEach(function (i) {
      var hit = !term || i.text.indexOf(term) !== -1;
      i.el.style.display = hit ? '' : 'none';
      if (hit) shown++;
    });
    groups.forEach(function (h) {
      var grid = h.nextElementSibling;
      if (!grid) return;
      var any = [].slice.call(grid.querySelectorAll('.rost'))
                  .some(function (c) { return c.style.display !== 'none'; });
      h.style.display = any ? '' : 'none';
      grid.style.display = any ? '' : 'none';
    });
    count.textContent = term ? (shown + (shown === 1 ? ' result' : ' results')) : '';
  }

  q.addEventListener('input', apply);
  q.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { q.value = ''; apply(); }
  });
})();
