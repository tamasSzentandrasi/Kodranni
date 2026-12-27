import type { CommunityRecord } from './types.js';
import { DEFAULT_LABEL_GROUPS } from './labels.js';

export function emptyCommunity(slug: string, name: string): CommunityRecord {
  return {
    slug,
    name,
    fortunes: {
      vitality: 2,
      cohesion: 2,
      surplus: 2,
      standing: 2,
      tradition: 2,
    },
    myths: [],
    hierarchyAxes: ['Arms', 'Faith', 'Coin', 'Blood'],
    ruler: null,
    placements: [],
    outsiders: [],
    labelGroups: DEFAULT_LABEL_GROUPS.map((g) => ({ ...g })),
    labels: [],
  };
}
