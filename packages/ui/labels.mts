// Fixed texts that the renderers write around the author's content, by page language.
// A language without a table uses English. English is also what the client scripts say on their own, so a renderer
// passes them a text (as a data attribute) only when the page speaks another language.

const EN = {
  indexTitle: "On this page",
  indexSummary: "Page index",
  textAlternative: "Text alternative",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Clipboard blocked: code selected, press Ctrl+C",
  plainText: "Plain text",
  closeDialog: "Close dialog",
  cancel: "Cancel",
  confirm: "Confirm",
  valueRequired: "Enter a value to continue.",
  confirmed: "Confirmed:",
  changeTheme: "Change theme",
  theme: "Theme",
  palette: "Palette",
  dark: "Dark",
  light: "Light",
  glassFinish: "Glass finish",
  glass: "Glass",
  themeApplied: "Matches the applied theme",
  themePreview: "Preview, not applied yet:",
};

export type Labels = Readonly<Record<keyof typeof EN, string>>;

const ES: Labels = {
  indexTitle: "En esta página",
  indexSummary: "Índice",
  textAlternative: "Alternativa en texto",
  copy: "Copiar",
  copied: "Copiado",
  copyFailed: "Portapapeles bloqueado: código seleccionado, presione Ctrl+C",
  plainText: "Texto sin formato",
  closeDialog: "Cerrar diálogo",
  cancel: "Cancelar",
  confirm: "Confirmar",
  valueRequired: "Escriba un valor para continuar.",
  confirmed: "Confirmado:",
  changeTheme: "Cambiar tema",
  theme: "Tema",
  palette: "Paleta",
  dark: "Oscuro",
  light: "Claro",
  glassFinish: "Acabado de vidrio",
  glass: "Vidrio",
  themeApplied: "Coincide con el tema aplicado",
  themePreview: "Vista previa, sin aplicar:",
};

const TABLES: ReadonlyMap<string, Labels> = new Map([["en", Object.freeze(EN)], ["es", Object.freeze(ES)]]);

/** The texts for a language tag. Only the primary subtag counts ("es-AR" is "es"). */
export function labelsFor(lang: string = "en"): Labels {
  return TABLES.get(lang.split("-")[0].toLowerCase()) ?? EN;
}

/** ` name="text"` for each client text that differs from English; "" on an English page. Values are fixed texts of this file, without HTML characters. */
export function clientLabels(labels: Labels, attributes: Readonly<Record<string, keyof Labels>>): string {
  return Object.entries(attributes).map(([name, key]) => (labels[key] === EN[key] ? "" : ` ${name}="${labels[key]}"`)).join("");
}
