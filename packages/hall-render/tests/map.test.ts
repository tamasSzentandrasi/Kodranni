import { describe, expect, it } from 'vitest';
import { mapInner } from '../src/map.js';

describe('mapInner', () => {
  it('sends a dead status with the roster', () => {
    const html = mapInner(
      { nodes: [], edges: [] },
      {
        meta: {
          campaign: 'Aspalath',
          groups: [],
          labels: [],
          roster: [{ slug: 'jakov', labelIds: [], status: 'dead' }],
        },
      },
    );
    expect(html).toContain('"slug":"jakov"');
    expect(html).toContain('"status":"dead"');
  });
});
