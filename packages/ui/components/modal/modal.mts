// Modal renderer. The caller supplies validated data and the common placement number.
// modal.css and modal.js own styling and client behavior.
import { escape } from "../../util.mts";
import type { Modal } from "./modal.contract.mts";

export function render(c: Modal, ctx: { n: number }): string {
  const p = `modal-${ctx.n}`;
  const f = c.children.body[0];
  return `<section class="modal-host"><button type="button" class="wlg-button" data-wlg-modal-open="${p}-dialog" aria-haspopup="dialog">${escape(c.triggerLabel)}</button><p class="modal-result" id="${p}-result" role="status" aria-live="polite"></p><dialog class="modal-dialog wlg-glass wlg-modal" id="${p}-dialog" data-glass-fx aria-labelledby="${p}-title"><form method="dialog" class="wlg-modal__close-form"><button class="wlg-modal__close" aria-label="Close dialog"><span aria-hidden="true">×</span></button></form><h2 class="modal-title" id="${p}-title">${escape(c.title)}</h2><form class="modal-form" id="${p}-form" novalidate><label class="modal-label" for="${p}-field">${escape(f.field.label)}</label><input class="modal-input wlg-input" id="${p}-field" type="text" required aria-describedby="${p}-error" autocomplete="off"><p class="modal-error" id="${p}-error" role="alert" hidden></p><div class="modal-actions wlg-modal__actions"><button type="button" class="modal-cancel wlg-button" data-wlg-modal-cancel>Cancel</button><button type="button" class="modal-confirm wlg-button wlg-button--primary">Confirm</button></div></form></dialog></section>`;
}
