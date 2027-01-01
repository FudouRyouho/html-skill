// @ts-check
/* Wireframe Liquid Glass: the ONE copy script. Dependency-free; markup works without it (the copy button is hidden by CSS until it runs).
 *
 * Shared by the boards (build.mjs inlines it through the ui-js build marker) and by the document generator (explicit allowlist entry
 * OPTIONAL_COPY_ASSETS in packages/generator/design-assets.mjs, embedded only on a page that has a code block). Nothing else may re-implement copying.
 *
 * CONTRACT
 *   Input     <button data-wlg-copy="#id"> inside the block's bar; "#id" is the code element to copy. Hidden by CSS (html:not(.wlg-js)) until this
 *             script has marked <html class="wlg-js">; hidden by the script when its target does not exist.
 *   Status    <span role="status" data-wlg-copy-status> next to the button (searched in the block `.wlg-code` that holds the button, else in the
 *             button's parent). role="status" is a polite live region, so nothing else is added to announce it.
 *   Payload   When the block holds a script element (type application/json, class code-source) its parsed JSON string is copied VERBATIM (the generator uses it so
 *             CR LF survives: HTML parsing turns CR LF in the visible text into LF). Otherwise the target's textContent (what the reader sees).
 *   Feedback  Success: the button text AND the status become "Copied" and revert after 1800 ms (button text back to what it was, status emptied).
 *             Failure (no clipboard API, insecure context, rejected write): the target's text is selected so Ctrl+C works, and the status says
 *             "Clipboard blocked: code selected, press Ctrl+C"; the button text does not change; the status is emptied after 1800 ms too.
 *             One timer per button: a second click restarts the countdown.
 *   Language  The texts above are English. data-wlg-copied and data-wlg-copy-failed on the button replace them (the renderer sets them from the page language).
 *   Events    None. Nothing is sent, stored or fetched.
 *   API       WLGCopy.init(scope?) wires every [data-wlg-copy] in scope (idempotent). The script also runs init() on its own when loaded.
 */
/**
 * @param {typeof globalThis} root
 * @param {(root: typeof globalThis) => WLGInitAPI} factory
 */
(function (root, factory) {
  var api = factory(root);
  root.WLGCopy = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(/** @type {typeof globalThis} */ (typeof globalThis !== 'undefined' ? globalThis : this), /** @param {typeof globalThis} root */ function (root) {
  'use strict';

  var RESET_MS = 1800;
  var FAILED = 'Clipboard blocked: code selected, press Ctrl+C';

  /** @type {WeakMap<Element, boolean> | null} */
  var claimed = typeof WeakMap === 'function' ? new WeakMap() : null;
  /**
   * True the first time `node` is claimed, false afterwards (idempotent wiring).
   * @param {Element} node
   * @returns {boolean}
   */
  function claim(node) {
    // @ts-expect-error Wiring requires WeakMap; preserve the existing failure without it.
    if (claimed.get(node)) return false;
    // @ts-expect-error Wiring requires WeakMap; preserve the existing failure without it.
    claimed.set(node, true);
    return true;
  }

  /** @param {Node} node */
  function selectText(node) {
    var range = document.createRange();
    range.selectNodeContents(node);
    var sel = root.getSelection();
    // @ts-expect-error Selection requires an active document; preserve the existing failure without it.
    sel.removeAllRanges();
    // @ts-expect-error Selection requires an active document; preserve the existing failure without it.
    sel.addRange(range);
  }

  /**
   * The text to copy: the block's exact JSON payload when it has one, else what the target shows.
   * @param {Element | null} block
   * @param {Element} target
   * @returns {string}
   */
  function payload(block, target) {
    var data = block && block.querySelector('script.code-source[type="application/json"]');
    if (data) {
      try {
        /** @type {unknown} */
        var value = JSON.parse(/** @type {string} */ (data.textContent));
        if (typeof value === 'string') return value;
      } catch (e) { /* malformed payload: fall back to the visible text */ }
    }
    return /** @type {string} */ (target.textContent);
  }

  /**
   * @param {string} text
   * @returns {Promise<void>}
   */
  function write(text) {
    try {
      if (root.navigator && root.navigator.clipboard && root.isSecureContext !== false) return Promise.resolve(root.navigator.clipboard.writeText(text));
    } catch (e) { return Promise.reject(e); }
    return Promise.reject(new Error('clipboard unavailable'));
  }

  /** @param {ParentNode | null} [scope] */
  function init(scope) {
    scope = scope || document;
    document.documentElement.classList.add('wlg-js');
    /** @type {NodeListOf<HTMLElement>} */ (scope.querySelectorAll('[data-wlg-copy]')).forEach(function (button) {
      /** @type {Element | null} */
      var target;
      try { target = document.querySelector(/** @type {string} */ (button.getAttribute('data-wlg-copy'))); } catch (e) { target = null; }
      if (!target) { button.hidden = true; return; }
      if (!claim(button)) return;
      var block = button.closest('.wlg-code');
      // @ts-expect-error The button is expected to have a parent when outside .wlg-code.
      var status = (block || button.parentNode).querySelector('[data-wlg-copy-status]');
      var label = button.textContent;
      var copied = button.getAttribute('data-wlg-copied') || 'Copied';
      /** @type {ReturnType<typeof setTimeout> | null} */
      var timer = null;
      /**
       * @param {string | null} buttonText
       * @param {string} statusText
       */
      function say(buttonText, statusText) {
        if (buttonText !== null) button.textContent = buttonText;
        if (status) status.textContent = statusText;
        // @ts-expect-error The initial null timer is a no-op for clearTimeout at runtime.
        clearTimeout(timer);
        timer = setTimeout(function () { button.textContent = label; if (status) status.textContent = ''; }, RESET_MS);
      }
      button.addEventListener('click', function () {
        write(payload(block, /** @type {Element} */ (target))).then(
          function () { say(copied, copied); },
          function () { selectText(/** @type {Element} */ (target)); say(null, button.getAttribute('data-wlg-copy-failed') || FAILED); }
        );
      });
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(); });
    else init();
  }
  return { init: init };
});
