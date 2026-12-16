// @ts-check
/* Tabs behaviour: the one browser implementation, used by the public package entry and embedded verbatim by hosts such as Generator.
 *
 * CONTRACT
 *   Import   Importing this module reads and changes nothing. Call initTabs(scope) after the markup is in the document.
 *   Input    A group is an element with [data-wlg-tabs] holding one [role="tablist"] of [role="tab"] buttons. Each tab's aria-controls names a
 *            [role="tabpanel"] of the same group whose aria-labelledby names that tab. Ids are unique within the group. At least two tabs.
 *            Only tabs and panels owned by the group are used: those inside a nested group belong to that group.
 *   State    The DOM: aria-selected on tabs (the first marked true, else the first), tabIndex 0 on the selected tab and -1 on the others,
 *            `hidden` on the other panels. A wired group gets data-wlg-tabs-ready, which is what makes its tab list visible (CSS keeps the list
 *            hidden, and every panel readable, until then).
 *   Keys     ArrowLeft/ArrowRight (wrapping), Home and End select and focus a tab. Combinations with Ctrl, Alt or Meta are ignored.
 *            Click selects. Nothing is sent, stored or fetched.
 *   Scope    initTabs(scope) wires every group in scope, including scope itself. It is safe to repeat: a wired group is skipped, also when
 *            another copy of this module wired it. Invalid groups are left untouched (readable, unenhanced). Teardown and structural changes
 *            to a wired group are not supported.
 */

const GROUP = '[data-wlg-tabs]';
// Shared across copies of this module (a bundler may duplicate it), so a group is never wired twice.
const WIRED = Symbol.for('html-skill.tabs.wired');

/**
 * Elements of a group matching `selector`, excluding those that belong to a nested group.
 * @param {Element} group
 * @param {string} selector
 * @returns {HTMLElement[]}
 */
function owned(group, selector) {
  return /** @type {HTMLElement[]} */ (Array.from(group.querySelectorAll(selector))).filter((element) => element.closest(GROUP) === group);
}

/**
 * The panels of a valid group in tab order, or null when the group is not a complete, consistent tabs structure.
 * @param {HTMLElement} list
 * @param {HTMLElement[]} tabs
 * @param {HTMLElement[]} panels
 * @returns {HTMLElement[] | null}
 */
function linkedPanels(list, tabs, panels) {
  if (tabs.length < 2 || tabs.length !== panels.length || tabs.some((tab) => !tab.id || !list.contains(tab))) return null;
  if (new Set(tabs.map((tab) => tab.id)).size !== tabs.length || new Set(panels.map((panel) => panel.id)).size !== panels.length) return null;
  /** @type {HTMLElement[]} */
  const linked = [];
  for (const tab of tabs) {
    const target = tab.getAttribute('aria-controls');
    const panel = panels.find((candidate) => target !== null && target !== '' && candidate.id === target && candidate.getAttribute('aria-labelledby') === tab.id);
    if (!panel || linked.includes(panel)) return null;
    linked.push(panel);
  }
  return linked;
}

/** @param {HTMLElement} group */
function enhance(group) {
  const marked = /** @type {any} */ (group);
  if (marked[WIRED]) return;
  const lists = owned(group, '[role="tablist"]');
  if (lists.length !== 1) return;
  const [list] = lists;
  const tabs = owned(group, '[role="tab"]');
  const linked = linkedPanels(list, tabs, owned(group, '[role="tabpanel"]'));
  if (!linked) return;
  const panels = linked;

  /** @param {number} index @param {boolean} [focus] */
  function activate(index, focus = false) {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
    if (focus) tabs[index].focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(index));
    tab.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const last = tabs.length - 1;
      /** @type {number} */
      let next;
      switch (event.key) {
        case 'ArrowLeft': next = index === 0 ? last : index - 1; break;
        case 'ArrowRight': next = index === last ? 0 : index + 1; break;
        case 'Home': next = 0; break;
        case 'End': next = last; break;
        default: return;
      }
      event.preventDefault();
      activate(next, true);
    });
  });
  activate(Math.max(0, tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true')));
  marked[WIRED] = true;
  group.setAttribute('data-wlg-tabs-ready', '');
}

/**
 * Wire the tab groups inside `scope`, including `scope` itself when it is a group.
 * @param {ParentNode} scope
 * @returns {void}
 */
export function initTabs(scope) {
  if (!scope || typeof scope.querySelectorAll !== 'function') throw new TypeError('initTabs expects a DOM scope (a document or an element)');
  if (typeof Element !== 'undefined' && scope instanceof Element && scope.matches(GROUP)) enhance(/** @type {HTMLElement} */ (scope));
  scope.querySelectorAll(GROUP).forEach((group) => enhance(/** @type {HTMLElement} */ (group)));
}
