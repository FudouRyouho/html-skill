// @ts-check
/* Wireframe Liquid Glass: start-up. Dependency-free. Runs last, after dialog.js, the copy script and dock.js.
 *
 * Every client script wires itself when it loads (WLGDialog, WLGCopy, WLGDock), so on load this script only marks <html class="wlg-js">
 * (what unhides the controls that need script). It also exposes WLG.init(scope?), the one entry that hands a scope to every client script that is
 * present, for markup added after load (each init is idempotent). It holds no component behaviour and does not repeat the load-time wiring.
 */
/**
 * @param {typeof globalThis} root
 * @param {(root: typeof globalThis) => WLGInitAPI} factory
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WLG = api;
})(/** @type {typeof globalThis} */ (typeof globalThis !== 'undefined' ? globalThis : this), /** @param {typeof globalThis} root */ function (root) {
  'use strict';

  function mark() { document.documentElement.classList.add('wlg-js'); }

  /** @param {ParentNode | null} [scope] */
  function init(scope) {
    scope = scope || document;
    mark();
    if (root.WLGDock) root.WLGDock.init(scope); if (root.WLGDialog) root.WLGDialog.init(scope); if (root.WLGCopy) root.WLGCopy.init(scope);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mark(); });
    else mark();
  }
  return { init: init };
});
