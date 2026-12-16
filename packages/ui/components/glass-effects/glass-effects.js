// Glass pointer response (companion to glass-effects.css). A mouse over a [data-glass-fx] surface sets --px/--py on that surface only.
// One passive listener, no globals, no side effects beyond those two custom properties, at most one write per animation frame.
// Does nothing for touch or pen, on devices without a fine hovering pointer, or under reduced motion or reduced transparency.
(function () {
  if (typeof document === 'undefined' || typeof matchMedia !== 'function') return;
  var fine = matchMedia('(hover:hover) and (pointer:fine)');
  var calm = matchMedia('(prefers-reduced-motion:reduce)');
  var opaque = matchMedia('(prefers-reduced-transparency:reduce)');
  var host = null, x = 0, y = 0, queued = false;
  function paint() {
    queued = false;
    if (!host || !host.isConnected) return;
    var box = host.getBoundingClientRect();
    host.style.setProperty('--px', (x - box.left) + 'px');
    host.style.setProperty('--py', (y - box.top) + 'px');
  }
  document.addEventListener('pointermove', function (event) {
    if (event.pointerType !== 'mouse' || !fine.matches || calm.matches || opaque.matches) return;
    var el = event.target;
    host = el && el.closest ? el.closest('[data-glass-fx]') : null;
    if (!host) return;
    x = event.clientX; y = event.clientY;
    if (!queued) { queued = true; requestAnimationFrame(paint); }
  }, { passive: true });
})();
