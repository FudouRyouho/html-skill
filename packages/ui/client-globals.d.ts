// Client APIs installed by the inline scripts, not renderer data contracts.
interface WLGInitAPI {
  init(scope?: ParentNode | null): void;
}

interface WLGDialogAPI extends WLGInitAPI {
  open(dialog: HTMLDialogElement | null, opener?: HTMLElement | null): boolean;
  close(dialog: HTMLDialogElement, value: string): void;
}

interface WLGPageNavInstance {
  destroy(): void;
}

interface WLGPageNavAPI {
  init(nav?: Element | null): WLGPageNavInstance | null;
  initAll(scope?: ParentNode | null): WLGPageNavInstance[];
}

declare var WLG: WLGInitAPI;
declare var WLGDialog: WLGDialogAPI;
declare var WLGDock: WLGInitAPI;
declare var WLGCopy: WLGInitAPI;
declare var WLGPageNav: WLGPageNavAPI;

// These non-bubbling events originate on the dialog; ancestors can listen in capture.
interface WLGDialogEventMap {
  'wlg-dialog-open': CustomEvent<{ opener: HTMLElement | null }>;
  'wlg-dialog-confirm': CustomEvent<{ returnValue: 'confirm' }>;
  'wlg-dialog-dismiss': CustomEvent<{ returnValue: string }>;
}

interface WindowEventMap extends WLGDialogEventMap {}
interface DocumentEventMap extends WLGDialogEventMap {}
interface HTMLElementEventMap extends WLGDialogEventMap {}

// Only a wired tab group has this expando.
interface HTMLElement {
  wlgActivate?(index: number, focus?: boolean): void;
}

// Minimal CommonJS hook used by the UMD wrappers; absent in the browser.
declare var module: { exports: unknown } | undefined;
