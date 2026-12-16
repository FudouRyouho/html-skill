// @ts-check
/* Wireframe Liquid Glass: the ONE dialog script. Dependency-free; markup works without it (the trigger is hidden by CSS until it runs).
 *
 * Shared by the boards (build.mjs inlines it through the ui-js build marker) and by the document generator (explicit allowlist entry in
 * packages/generator/design-assets.mjs). Nothing else may re-implement opening, closing, focus return, the scroll lock or the guard.
 *
 * CONTRACT
 *   Trigger   <button data-wlg-modal-open="DIALOG-ID" aria-haspopup="dialog">. Several triggers may open one dialog. Hidden by CSS until this
 *             script has marked <html class="wlg-js">; hidden by the script when the dialog or showModal() does not exist.
 *   Open      showModal() only, never the open attribute. One dialog open at a time: a second open request (a click on another trigger, or
 *             WLGDialog.open) is ignored, whoever opened the first. returnValue is reset to "" on every open.
 *   Close     A <button> inside the dialog closes it with its value when it is a submit button of a <form method="dialog"> (the close icon,
 *             the actions), as the native submit would; done here because a sandboxed frame without allow-forms (the Gentle Design canvas)
 *             never submits. A button with [data-wlg-modal-cancel] closes it with "cancel" wherever it sits. Escape closes natively.
 *             The scrim never closes it. Nothing else closes a dialog.
 *   Focus     Native: the first [autofocus] element, else the first focusable one. On close, focus returns to the trigger that opened it
 *             (without scrolling).
 *   Scroll    While ANY dialog is open the page does not scroll: <html> gets inline overflow:hidden (and scrollbar-gutter:stable when a
 *             scrollbar is showing, so the page does not shift). Both inline values are restored to what they were when the last dialog closes.
 *             Measured (Edge 159, classic 15px scrollbar): the layout does not move, because the stable gutter keeps the scrollbar's space even though the root
 *             is overflow:hidden. Without the gutter the content moves 15px. innerWidth - documentElement.clientWidth goes from 15 to 0 on open (measured:
 *             once the root is overflow:hidden, clientWidth counts the reserved gutter), so it is not a layout measure: use the bounding rect of the content, which does not move.
 *   Dismissal Every close that is NOT Confirm (returnValue "confirm") is a dismissal: Escape, the close icon, Cancel, a scripted close()
 *             with another value. Escape, close icon and Cancel behave the same. The script announces it ONCE per open on the dialog as
 *             the event "wlg-dialog-dismiss" (detail: { returnValue }), BEFORE the dialog closes for those three, so a dialog can define what
 *             a dismissal means (the Theme Picker: roll the preview back) without a frame showing the discarded state. Confirm: a button
 *             with value="confirm" or WLGDialog.close(dialog, "confirm").
 *   Events    On the dialog, not cancelable, no bubbling: "wlg-dialog-open" right after showModal() (detail: { opener });
 *             "wlg-dialog-dismiss" as above; "wlg-dialog-confirm" (detail: { returnValue: "confirm" }) just before a Confirm button or
 *             WLGDialog.close(dialog, "confirm") closes it. (A bare dialog.close("confirm") from other code fires no confirm event: the native
 *             "close" event is queued by the browser and can arrive after a quick reopen, so nothing here relies on it.)
 *   API       WLGDialog.init(scope?) wires every [data-wlg-modal-open] in scope (idempotent); WLGDialog.open(dialog, opener?) -> boolean;
 *             WLGDialog.close(dialog, value) closes with a value and announces it as above.
 *   Not here  Form validation, result text and the meaning of a dismissal: that belongs to the dialog's own code (the Modal form script
 *             packages/ui/components/modal/modal.js, design/theme-picker.js).
 */
/**
 * @param {typeof globalThis} root
 * @param {(root: typeof globalThis) => WLGDialogAPI} factory
 */
(function (root, factory) {
  var api = factory(root);
  root.WLGDialog = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(/** @type {typeof globalThis} */ (typeof globalThis !== 'undefined' ? globalThis : this), function (/** @type {typeof globalThis} */ root) {
  'use strict';

  /** @type {WeakMap<Element, Record<string, boolean | undefined>> | null} */
  var claimed = typeof WeakMap === 'function' ? new WeakMap() : null;
  /**
   * True the first time `node` is claimed for `kind`, false afterwards (idempotent wiring).
   * @param {Element} node
   * @param {string} kind
   */
  function claim(node, kind) {
    // @ts-expect-error Wiring already requires WeakMap; preserve the existing fallback behavior.
    var kinds = claimed.get(node);
    // @ts-expect-error Wiring already requires WeakMap; preserve the existing fallback behavior.
    if (!kinds) claimed.set(node, kinds = {});
    if (kinds[kind]) return false;
    kinds[kind] = true;
    return true;
  }

  /** @type {WeakMap<HTMLDialogElement, HTMLElement> | null} */
  var openers = typeof WeakMap === 'function' ? new WeakMap() : null;   // dialog -> the trigger that opened it
  /** @type {WeakMap<HTMLDialogElement, boolean> | null} */
  var dismissed = typeof WeakMap === 'function' ? new WeakMap() : null; // dialog -> true once its dismissal was announced this session
  /** @type { { overflow: string, gutter: string } | null } */
  var locked = null;                                                    // the inline <html> values to restore, while the page is locked

  /**
   * @template {keyof WLGDialogEventMap} Name
   * @param {HTMLDialogElement} dialog
   * @param {Name} name
   * @param {WLGDialogEventMap[Name]['detail']} detail
   */
  function emit(dialog, name, detail) {
    if (typeof dialog.dispatchEvent !== 'function' || typeof root.CustomEvent !== 'function') return;
    dialog.dispatchEvent(new root.CustomEvent(name, { detail: detail }));
  }

  function anyOpen() { return document.querySelector('dialog[open]'); }

  function lock() {
    var html = document.documentElement;
    if (locked || !html || !html.style) return;
    locked = { overflow: html.style.overflow, gutter: html.style.scrollbarGutter };
    if ((root.innerWidth || 0) > (html.clientWidth || 0)) html.style.scrollbarGutter = 'stable';   // a scrollbar is showing: keep its space
    html.style.overflow = 'hidden';
  }
  function unlock() {
    var html = document.documentElement;
    if (!locked || anyOpen()) return;
    html.style.overflow = locked.overflow;
    html.style.scrollbarGutter = locked.gutter;
    locked = null;
  }

  /** Announce the dismissal once per open session. @param {HTMLDialogElement} dialog */
  function dismiss(dialog) {
    // @ts-expect-error Dismissal already requires WeakMap; preserve the existing fallback behavior.
    if (dismissed.get(dialog)) return;
    // @ts-expect-error Dismissal already requires WeakMap; preserve the existing fallback behavior.
    dismissed.set(dialog, true);
    emit(dialog, 'wlg-dialog-dismiss', { returnValue: dialog.returnValue });
  }
  /**
   * Close with a value, announced before the dialog closes: "confirm" is a confirmation, anything else a dismissal.
   * @param {HTMLDialogElement} dialog
   * @param {string} value
   */
  function closeWith(dialog, value) {
    if (value === 'confirm') emit(dialog, 'wlg-dialog-confirm', { returnValue: 'confirm' });
    else dismiss(dialog);
    dialog.close(value);
  }

  /**
   * Open `dialog` modally unless any dialog is already open. Returns whether it was opened.
   * @param {HTMLDialogElement | null} dialog
   * @param {HTMLElement | null} [opener]
   */
  function open(dialog, opener) {
    if (!dialog || typeof dialog.showModal !== 'function') return false;
    if (dialog.open || anyOpen()) return false;
    // @ts-expect-error Recording the opener already requires WeakMap; preserve the existing fallback behavior.
    if (opener) openers.set(dialog, opener);
    dialog.returnValue = '';
    // @ts-expect-error Resetting dismissal already requires WeakMap; preserve the existing fallback behavior.
    dismissed.delete(dialog);
    dialog.showModal();
    lock();
    emit(dialog, 'wlg-dialog-open', { opener: opener || null });
    return true;
  }

  /** @param {HTMLDialogElement} dialog */
  function wire(dialog) {
    if (claim(dialog, 'dialog-click')) dialog.addEventListener('click', function (event) {
      var button = event.target && /** @type {Element} */ (event.target).closest ? /** @type {Element} */ (event.target).closest('button') : null;
      if (!button || !dialog.contains(button) || button.disabled) return;
      if (button.hasAttribute('data-wlg-modal-cancel')) { event.preventDefault(); closeWith(dialog, 'cancel'); return; }
      var type = (button.getAttribute('type') || 'submit').toLowerCase();
      var form = button.form || button.closest('form');
      if (type !== 'submit' || !form || (form.getAttribute('method') || '').toLowerCase() !== 'dialog') return;
      event.preventDefault();   // the native submit would close it with this value; never twice
      closeWith(dialog, button.value);
    });
    // Escape: announced while the dialog is still open. The scrim has no handler at all.
    if (claim(dialog, 'dialog-cancel')) dialog.addEventListener('cancel', function () { dismiss(dialog); });
    // One close handler per dialog, however many triggers open it.
    if (claim(dialog, 'dialog-close')) dialog.addEventListener('close', function () {
      if (dialog.open) return;   // the native close event is queued: a late one after a quick reopen belongs to the previous session
      if (dialog.returnValue !== 'confirm') dismiss(dialog);   // any other way of closing (a scripted close()) is announced here
      // @ts-expect-error Resetting dismissal already requires WeakMap; preserve the existing fallback behavior.
      dismissed.delete(dialog);
      unlock();
      // @ts-expect-error Retrieving the opener already requires WeakMap; preserve the existing fallback behavior.
      var opener = openers.get(dialog);
      if (opener && opener.isConnected !== false) opener.focus({ preventScroll: true });
    });
  }

  /** @param {ParentNode | null} [scope] */
  function init(scope) {
    scope = scope || document;
    document.documentElement.classList.add('wlg-js');
    /** @type {NodeListOf<HTMLElement>} */ (scope.querySelectorAll('[data-wlg-modal-open]')).forEach(function (trigger) {
      // @ts-expect-error The selector requires the attribute; getAttribute's return type does not reflect that.
      var dialog = /** @type {HTMLDialogElement | null} */ (document.getElementById(trigger.getAttribute('data-wlg-modal-open')));
      if (!dialog || typeof dialog.showModal !== 'function') { trigger.hidden = true; return; }
      if (!claim(trigger, 'modal')) return;
      wire(dialog);
      trigger.addEventListener('click', function () { open(dialog, trigger); });
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(); });
    else init();
  }
  return { init: init, open: open, close: closeWith };
});
