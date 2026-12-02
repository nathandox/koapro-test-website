// Site header: mega-menu open/close, preview swapping, and mobile sub-menus.
(function () {
  var nav = document.getElementById('main-nav');
  if (!nav) return;
  var items = nav.querySelectorAll('.koa-item[data-menu]');
  var closeTimer;

  function closeAll(except) {
    items.forEach(function (it) {
      if (it === except) return;
      it.classList.remove('open');
      var b = it.querySelector('.koa-top');
      if (b) b.setAttribute('aria-expanded', 'false');
    });
  }
  function open(it) {
    clearTimeout(closeTimer);
    closeAll(it);
    it.classList.add('open');
    it.querySelector('.koa-top').setAttribute('aria-expanded', 'true');
    it.querySelectorAll('img[data-src]').forEach(function (img) { img.src = img.getAttribute('data-src'); img.removeAttribute('data-src'); });
  }

  items.forEach(function (it) {
    var btn = it.querySelector('.koa-top');
    it.addEventListener('mouseenter', function () { open(it); });
    it.addEventListener('mouseleave', function () { closeTimer = setTimeout(function () { it.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }, 160); });
    btn.addEventListener('click', function (e) { e.preventDefault(); it.classList.contains('open') ? closeAll() : open(it); });

    var preview = it.querySelector('.koa-preview');
    if (!preview) return;
    var img = preview.querySelector('img'), title = preview.querySelector('strong'), cta = preview.querySelector('em');
    it.querySelectorAll('.koa-link').forEach(function (link) {
      function show() {
        it.querySelectorAll('.koa-link').forEach(function (l) { l.classList.toggle('active', l === link); });
        var src = link.getAttribute('data-img');
        if (src && img.getAttribute('src') !== src) img.setAttribute('src', src);
        title.textContent = link.querySelector('b').textContent;
        cta.textContent = 'Explore ' + link.querySelector('b').textContent.toLowerCase() + ' →';
        preview.setAttribute('href', link.getAttribute('href'));
      }
      link.addEventListener('mouseenter', show);
      link.addEventListener('focus', show);
    });
  });

  document.addEventListener('click', function (e) { if (!nav.contains(e.target)) closeAll(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeAll(); });

  // mobile sub-menus
  nav.querySelectorAll('[data-koa-sub]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var d = btn.nextElementSibling, s = btn.querySelector('svg'), isOpen = d.style.display === 'flex';
      d.style.display = isOpen ? 'none' : 'flex';
      if (s) s.style.transform = isOpen ? '' : 'rotate(180deg)';
    });
  });
})();

// Seasonal promo banner (holiday gift cards) — shows on every page until it expires.
(function () {
  var ENDS = Date.parse('2027-01-01T05:00:00Z'); // midnight ET after Dec 31
  var KEY = 'koaPromoGift2026Closed';
  var LINK = 'https://app.urable.com/virtual-shop/w4wNh0LRbxnCwDWP9tbr/L0YJUXLb5Fa27YJLLodj';
  if (Date.now() >= ENDS) return;
  try { if (sessionStorage.getItem(KEY)) return; } catch (e) {}

  var gift = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>';
  var arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  var x = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>';

  var bar = document.createElement('div');
  bar.id = 'koa-promo';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Holiday gift cards');
  bar.innerHTML =
    '<div class="kp-snow" aria-hidden="true"></div>' +
    '<div class="kp-inner">' +
      '<span class="kp-dates">' + gift + 'Holiday Gift Cards</span>' +
      '<span class="kp-rule"></span>' +
      '<span class="kp-offer">Give the gift of a <b>showroom-fresh car</b></span>' +
      '<a class="kp-book" href="' + LINK + '" target="_blank" rel="noopener"><span>Shop gift cards</span>' + arrow + '</a>' +
    '</div>' +
    '<button type="button" class="kp-close" aria-label="Close">' + x + '</button>';
  document.body.insertBefore(bar, document.body.firstChild);

  var snow = bar.querySelector('.kp-snow');
  for (var i = 0; i < 34; i++) {
    var f = document.createElement('span');
    var size = 1.5 + Math.random() * 2.5;
    f.className = 'kp-flake' + (Math.random() < 0.35 ? ' soft' : '');
    f.style.left = (Math.random() * 100) + '%';
    f.style.width = f.style.height = size + 'px';
    f.style.animationDuration = (5 + Math.random() * 5) + 's';
    f.style.animationDelay = (-Math.random() * 10) + 's';
    f.style.setProperty('--dx', (Math.random() * 30 - 15) + 'px');
    f.style.setProperty('--o', (0.3 + Math.random() * 0.45).toFixed(2));
    snow.appendChild(f);
  }

  // Push the fixed top bar, header, and page content down by the banner's height.
  var nav = document.getElementById('main-nav');
  var topbar = [].slice.call(document.body.children).filter(function (el) {
    return el !== bar && el !== nav && getComputedStyle(el).position === 'fixed' && parseFloat(getComputedStyle(el).top) === 0 && el.offsetHeight < 80;
  })[0];
  var baseNavTop = nav ? parseFloat(getComputedStyle(nav).top) || 0 : 0;
  var basePad = parseFloat(getComputedStyle(document.body).paddingTop) || 0;
  function layout() {
    var h = bar.offsetHeight;
    bar.querySelectorAll('.kp-flake').forEach(function (fl) { fl.style.setProperty('--fall', (h + 8) + 'px'); });
    if (topbar) topbar.style.top = h + 'px';
    if (nav) nav.style.top = (baseNavTop + h) + 'px';
    document.body.style.paddingTop = (basePad + h) + 'px';
  }
  layout();
  window.addEventListener('resize', layout);

  bar.querySelector('.kp-close').addEventListener('click', function () {
    try { sessionStorage.setItem(KEY, '1'); } catch (e) {}
    bar.remove();
    if (topbar) topbar.style.top = '';
    if (nav) nav.style.top = '';
    document.body.style.paddingTop = '';
    window.removeEventListener('resize', layout);
  });
})();
