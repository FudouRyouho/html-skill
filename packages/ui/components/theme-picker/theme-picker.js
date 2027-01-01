// Theme picker behaviour (shared by every document board): the preview state and the compaction of the page header. Opening, closing, the close icon,
// the Cancel/Confirm buttons, focus return, the scroll lock and the one-dialog guard are the shared dialog script (packages/ui/dialog.js); this file adds a provisional
// preview on <html> (data-theme / data-glass). It defines what a DISMISSAL means for this dialog: every close that is not Confirm (close icon, Cancel,
// Escape; never the scrim, which does not close it) arrives as "wlg-dialog-dismiss" and rolls the preview back to what the document had (an attribute it
// started without is removed again). Confirm keeps it. Session only: nothing is stored, no network, no globals.
(function () {
  if (typeof document === 'undefined') return;
  compactHeader();
  var dlg = document.querySelector('dialog[data-theme-picker]');
  if (!dlg) return;
  var root = document.documentElement;
  var AXES = ['theme', 'glass'];
  var DEFAULTS = { theme: 'graphite-mono', glass: 'tinted-separation' };
  var applied = {};
  var attrs = {};   // what the document itself carries on <html> (null = attribute absent), restored by every rollback
  var input = function (axis, value) { return dlg.querySelector('input[name="' + axis + '"][value="' + value + '"]'); };
  AXES.forEach(function (axis) {
    var value = root.getAttribute('data-' + axis);
    var checked = dlg.querySelector('input[name="' + axis + '"]:checked');
    applied[axis] = value && input(axis, value) ? value : (checked ? checked.value : DEFAULTS[axis]);
    attrs[axis] = value;   // getAttribute: null when the document started without the attribute
  });
  var label = function (axis, value) { var i = input(axis, value); return i ? i.closest('label').querySelector('.tp-label').textContent : value; };
  var text = function (state) { return label('theme', state.theme) + ' · ' + label('glass', state.glass); };
  var appliedLine = document.querySelector('[data-tp-applied]');
  var note = dlg.querySelector('[data-tp-note]');
  function current() {
    var state = {};
    AXES.forEach(function (axis) { state[axis] = dlg.querySelector('input[name="' + axis + '"]:checked').value; });
    return state;
  }
  function paint(state) { AXES.forEach(function (axis) { root.setAttribute('data-' + axis, state[axis]); }); }
  function sync(state) { AXES.forEach(function (axis) { input(axis, state[axis]).checked = true; }); }
  function describe() {
    var now = current();
    if (note) note.textContent = now.theme === applied.theme && now.glass === applied.glass ? dlg.getAttribute('data-tp-same') || 'Matches the applied theme' : (dlg.getAttribute('data-tp-preview') || 'Preview, not applied yet:') + ' ' + text(now);
  }
  // Restore what the document had: an attribute it started without is removed again, not written with the default value.
  function restore() { AXES.forEach(function (axis) { if (attrs[axis] === null) root.removeAttribute('data-' + axis); else root.setAttribute('data-' + axis, attrs[axis]); }); }
  function rollback() { restore(); sync(applied); }   // restore first, so no frame shows the discarded preview
  sync(applied);
  if (appliedLine) appliedLine.textContent = text(applied);

  // Opened by the shared dialog script, which announces it right after the dialog opens: the state is reset to the applied choice and focus moves to it.
  dlg.addEventListener('wlg-dialog-open', function () {
    sync(applied); describe();
    input('theme', applied.theme).focus({ preventScroll: true });
  });
  dlg.addEventListener('change', function () { paint(current()); describe(); });   // provisional preview, applied at once
  // A dismissal (close icon, Cancel, Escape) is announced BEFORE the dialog closes, so no frame shows the discarded preview.
  dlg.addEventListener('wlg-dialog-dismiss', rollback);
  // Confirm is announced synchronously before the dialog closes (the native close event is queued and may arrive after a quick reopen).
  dlg.addEventListener('wlg-dialog-confirm', function () {
    applied = current();   // Confirm keeps the choice for this session
    AXES.forEach(function (axis) { attrs[axis] = applied[axis]; });   // a confirmed choice is explicit from now on
    if (appliedLine) appliedLine.textContent = text(applied);
  });

// Page header compaction. Scrolling sets [data-compact] on .tp-bar (hysteresis: on after 32px, off again under 8px). Measured here and applied through custom
// properties on <html>: --tp-left / --tp-w (left edge and width of .wlg-pn or the shell's reserved, empty slot, so the compact bar is exactly as wide as the index and sits above it; with no
// index, of main's content box, i.e. the content column; with neither, 15rem at the bar's own left edge) and
// --tp-full-h (the expanded height, so the flow does not change when the bar shrinks). No storage, no network.
function compactHeader() {
  var bar = document.querySelector('.tp-bar');
  if (!bar) return;
  var root = document.documentElement, frame = 0;
  function measure() {
    var was = bar.hasAttribute('data-compact');
    if (was) bar.removeAttribute('data-compact');
    var nav = document.querySelector('.wlg-pn, .wlg-shell__slot'), main = nav ? null : document.querySelector('main'), host = bar.parentElement.getBoundingClientRect();
    var from = (nav || main || bar).getBoundingClientRect(), left = from.left, width = nav || main ? from.width : 0;
    if (main) {   // no page index: align with the content column (main's content box), not with the bar's own box
      var cs = getComputedStyle(main), pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
      left += pl; width = Math.max(width - pl - pr, 0);
    }
    root.style.setProperty('--tp-full-h', bar.getBoundingClientRect().height + 'px');
    root.style.setProperty('--tp-left', Math.round((left - host.left) * 100) / 100 + 'px');
    root.style.setProperty('--tp-w', width ? Math.round(width * 100) / 100 + 'px' : 'min(15rem, 100%)');
    if (was) bar.setAttribute('data-compact', '');
  }
  function update() {
    frame = 0;
    var y = window.pageYOffset || root.scrollTop || 0, on = bar.hasAttribute('data-compact');
    if (!on && y > 32) { measure(); bar.setAttribute('data-compact', ''); }
    else if (on && y < 8) bar.removeAttribute('data-compact');
    else if (on) measure();
  }
  function queue() { if (!frame) frame = window.requestAnimationFrame(update); }
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  window.addEventListener('load', queue);
  queue();
}
})();
