(function () {
  var hdr = document.querySelector('header.top'), tg = document.getElementById('menuToggle'), menu = document.getElementById('menu');
  if (!hdr || !tg || !menu) return;
  function set(open) {
    hdr.classList.toggle('open', open);
    tg.setAttribute('aria-expanded', String(open));
    tg.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }
  tg.addEventListener('click', function () { set(!hdr.classList.contains('open')); });
  menu.addEventListener('click', function (e) { if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') set(false); });
  document.addEventListener('click', function (e) { if (!hdr.contains(e.target)) set(false); });
  window.matchMedia('(min-width: 721px)').addEventListener('change', function () { set(false); });
})();
