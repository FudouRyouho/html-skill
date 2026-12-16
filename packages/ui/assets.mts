/** Metadata must already have been validated by the host's manifest registry. */
export type AssetManifest = {
  name: string;
  css?: string;
  clientScript?: string;
  renderer?: string;
  fixtures?: { json: string };
};

export type ComponentAssets = Readonly<{
  css: string | undefined;
  clientScript: string | undefined;
  fixtureJson: string | undefined;
  renderer: string | undefined;
}>;

const roots = Object.freeze(['core.css', 'dialog.js', 'init.js'] as const);

/** Snapshot declared assets; returned paths are relative to the host's UI or component root. */
export function assemblyAssets(manifests: Iterable<AssetManifest>) {
  const components = new Map<string, ComponentAssets>();
  for (const m of manifests) {
    if (components.has(m.name)) throw new Error(`Duplicate UI component ${JSON.stringify(m.name)}`);
    components.set(m.name, Object.freeze({ css: m.css, clientScript: m.clientScript, fixtureJson: m.fixtures?.json, renderer: m.renderer }));
  }
  return Object.freeze({
    roots,
    root(name: string): string {
      if (!(roots as readonly string[]).includes(name)) throw new Error(`Unknown UI root asset ${JSON.stringify(name)}`);
      return name;
    },
    component(name: string): ComponentAssets {
      const result = components.get(name);
      if (!result) throw new Error(`Unknown UI component ${JSON.stringify(name)}`);
      return result;
    },
  });
}
