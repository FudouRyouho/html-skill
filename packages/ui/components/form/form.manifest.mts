import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'form', kind: 'contract-only', pageBlock: false,
  // The modal body resolves to this contract; its field is a prop, not a child slot.
  category: 'form-content',
  contract: { module: './form.contract.mts', export: 'FormSchema', schema: './form.schema.json' },
});
