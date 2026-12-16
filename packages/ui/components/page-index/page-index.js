// @ts-check
/* In-context page navigation behaviour. Dependency-free. The markup works without it: the index is an open native details, every link is a plain fragment anchor.
   With it, each [data-wlg-pagenav] instance (isolated: own links, own listeners, own state) marks the current heading with aria-current="location",
   marks the parent branch of a current h3, collapses on a narrow container and reopens on a wide one. Escape closes a narrow index and returns focus to its summary. */
/** @param {typeof globalThis} root */
(function (root) {
  'use strict';
  var doc = root.document;
  if (!doc) return;
  var claimed = new WeakSet();

  /**
   * The heading a fragment link targets: what the browser itself scrolls to (the FIRST element with that id), and only if it is an h2 or h3.
   * @param {Element} a
   */
  function targetOf(a) {
    var href = a.getAttribute('href');
    if (!href || href.charAt(0) !== '#' || href.length < 2) return null;
    var id = href.slice(1);
    try { id = decodeURIComponent(id); } catch (err) { /* keep the raw id */ }
    var el = doc.getElementById(id);
    return el && /^H[23]$/.test(el.tagName) ? el : null;
  }

  /** @param {Element | null} [nav] */
  function init(nav) {
    if (!nav || claimed.has(nav)) return null;
    var index = nav.querySelector('details'), summary = index && index.querySelector('summary');
    if (!index || !summary) return null;
    claimed.add(nav);
    /** @type {Element[]} */
    var links = Array.prototype.slice.call(nav.querySelectorAll('.wlg-pn__list a'));
    var items = /** @type { { a: Element, h: Element }[] } */ (links.map(function (a) { return { a: a, h: targetOf(a) }; }).filter(function (x) { return x.h; }));
    var /** @type {Element | null} */ current = null, frame = 0, /** @type {boolean | null} */ narrowBefore = null, alive = true;
    var area = nav.closest('.wlg-pn-root') || nav.parentElement || nav;

    function narrow() { return root.getComputedStyle(/** @type {HTMLElement} */ (summary)).display !== 'none'; }
    /** @param {Element | null} a */
    function mark(a) {
      if (a === current) return;
      current = a;
      links.forEach(function (l) { l.removeAttribute('aria-current'); var li = l.closest('li'); if (li) li.removeAttribute('data-branch'); });
      if (!a) return;
      a.setAttribute('aria-current', 'location');
      var sub = a.closest('.wlg-pn__sub'), parent = sub && sub.closest('li');
      if (parent) parent.setAttribute('data-branch', '');
    }
    function update() {
      frame = 0;
      if (!alive || !items.length) return;
      var edge = root.innerHeight * 0.3, /** @type {(typeof items)[number] | null} */ hit = null;
      items.forEach(function (x) { if (x.h.getBoundingClientRect().top <= edge) hit = x; });
      var d = doc.scrollingElement || doc.documentElement;
      if (d.scrollTop + d.clientHeight >= d.scrollHeight - 2) hit = items[items.length - 1];
      mark(hit && /** @type {(typeof items)[number]} */ (hit).a);
    }
    function queue() { if (alive && !frame) frame = root.requestAnimationFrame(update); }
    function layout() {
      var n = narrow();
      if (n !== narrowBefore) { /** @type {HTMLDetailsElement} */ (index).open = !n; narrowBefore = n; }
      queue();
    }
    /** @param {Event} ev */
    function onClick(ev) {
      // @ts-expect-error Keep the existing target.closest check without adding a null or element guard.
      var a = ev.target.closest && ev.target.closest('a');
      if (a && /** @type {Element} */ (nav).contains(a) && narrow()) /** @type {HTMLDetailsElement} */ (index).open = false;
    }
    /** @param {Event} ev */
    function onKey(ev) {
      if (/** @type {KeyboardEvent} */ (ev)['key'] === 'Escape' && narrow() && /** @type {HTMLDetailsElement} */ (index).open) { /** @type {HTMLDetailsElement} */ (index).open = false; /** @type {HTMLElement} */ (summary).focus(); }
    }
    /** @type {ResizeObserver | null} */
    var observer = null;
    root.addEventListener('scroll', queue, { passive: true });
    root.addEventListener('hashchange', queue);
    nav.addEventListener('click', onClick);
    nav.addEventListener('keydown', onKey);
    if (typeof root.ResizeObserver === 'function') { observer = new root.ResizeObserver(layout); observer.observe(area); }
    else root.addEventListener('resize', layout);
    layout();

    return { destroy: function () {
      alive = false;
      if (frame) root.cancelAnimationFrame(frame);
      root.removeEventListener('scroll', queue); root.removeEventListener('hashchange', queue); root.removeEventListener('resize', layout);
      nav.removeEventListener('click', onClick); nav.removeEventListener('keydown', onKey);
      if (observer) observer.disconnect();
      mark(null);
      claimed.delete(nav);
    } };
  }

  /** @param {ParentNode | null} [scope] */
  function initAll(scope) {
    return /** @type {WLGPageNavInstance[]} */ (Array.prototype.slice.call((scope || doc).querySelectorAll('[data-wlg-pagenav]')).map(init).filter(Boolean));
  }

  root.WLGPageNav = { init: init, initAll: initAll };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { initAll(doc); });
  else initAll(doc);
})(/** @type {typeof globalThis} */ (typeof globalThis !== 'undefined' ? globalThis : this));
