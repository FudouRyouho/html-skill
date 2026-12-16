// @ts-check
/* Wireframe Liquid Glass: Dock behaviour. Dependency-free; the dock is a list of plain fragment anchors and works without it.
 *
 * CONTRACT
 *   Input    Links `.wlg-index a[href^="#"]` whose target element exists.
 *   Mark     The link of the section that scrolls into view (IntersectionObserver, rootMargin 0px 0px -60% 0px) gets aria-current="location" (never "true");
 *            the others lose it. A section leaving the view changes nothing. Without IntersectionObserver nothing is marked.
 *   API      WLGDock.init(scope?) (idempotent per link). The script also runs init() on its own when loaded.
 */
/**
 * @param {typeof globalThis | undefined} root
 * @param {(root: typeof globalThis | undefined) => WLGInitAPI} factory
 */
(function (root, factory) {
  var api = factory(root);
  // @ts-expect-error The UMD fallback uses top-level `this`, which strict checking treats as possibly undefined.
  root.WLGDock = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, /** @param {typeof globalThis | undefined} root */ function (root) {
  'use strict';

  /**
   * Links already observed, so a second init() (WLG.init(scope)) does not observe them twice.
   * @type {WeakSet<HTMLAnchorElement>}
   */
  var seen = new WeakSet();

  /**
   * Mark the current page-index link (aria-current="location") as its target section scrolls into view.
   * @param {ParentNode | null} [scope]
   */
  function initIndex(scope) {
    scope = scope || document;
    var links = /** @type {HTMLAnchorElement[]} */ (Array.prototype.slice.call(scope.querySelectorAll('.wlg-index a[href^="#"]'))).filter(function (l) { return !seen.has(l) && !!seen.add(l); });
    // @ts-expect-error Keep the existing UMD root check without adding a runtime guard.
    if (!links.length || !('IntersectionObserver' in root)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        links.forEach(function (l) {
          if (l.getAttribute('href') === '#' + en.target.id) l.setAttribute('aria-current', 'location');
          else l.removeAttribute('aria-current');
        });
      });
    }, { rootMargin: '0px 0px -60% 0px' });
    links.forEach(function (l) {
      // @ts-expect-error The selector requires an href attribute; keep the existing lookup without a runtime guard.
      var t = document.getElementById(l.getAttribute('href').slice(1));
      if (t) io.observe(t);
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { initIndex(); });
    else initIndex();
  }
  return { init: initIndex };
});
