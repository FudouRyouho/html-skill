import type { Tabs } from './tabs.contract.mts';

export const fixtures = [{
  name: 'request-response',
  data: {
    type: 'tabs', label: 'Example output', children: { panel: [
      { type: 'tab-panel', label: 'Request', children: { content: [{ type: 'code', language: 'plaintext', source: 'GET /events?limit=2' }] } },
      { type: 'tab-panel', label: 'Response', children: { content: [{ type: 'code', language: 'plaintext', source: '{ "events": ["evt_01", "evt_02"], "next_cursor": "sample_2" }' }] } },
    ] },
  },
}] satisfies { name: string; data: Tabs }[];
