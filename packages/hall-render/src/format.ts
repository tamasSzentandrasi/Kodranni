import { HIERARCHY_TIERS } from '@kodranni/domain';
import type { CharacterRecord, PublicSnapshot } from '@kodranni/store/types';

export const TIERS = [...HIERARCHY_TIERS];

export const FORTUNE_ORDER = [
  'vitality',
  'cohesion',
  'surplus',
  'standing',
  'tradition',
] as const;

export const FORTUNE_LABELS: Record<number, string> = {
  0: 'Crisis',
  1: 'Strained',
  2: 'Steady',
  3: 'Abundance',
};

const AXIS_KEY: Record<string, string> = {
  Arms: 'arms',
  Faith: 'faith',
  Coin: 'coin',
  Blood: 'blood',
};

const AXIS_HUE_CYCLE = ['arms', 'faith', 'coin', 'blood'] as const;

export function axisKey(axis: string, index = 0): string {
  if (AXIS_KEY[axis]) return AXIS_KEY[axis]!;
  if (index >= AXIS_HUE_CYCLE.length) return 'other';
  return AXIS_HUE_CYCLE[index]!;
}

export function inspectId(name: string, slug?: string): string {
  return (slug || name).trim().toLowerCase();
}

function factionHue(faction: string): number {
  let h = 0;
  for (let i = 0; i < faction.length; i++) h = (h * 31 + faction.charCodeAt(i)) >>> 0;
  return h % 360;
}

type FactionOpt = { name: string; hue: number };

export function resolveFactionHue(name: string, listed?: FactionOpt[]): number {
  const n = name.trim().toLowerCase();
  const hit = listed?.find((f) => f.name.toLowerCase() === n);
  return hit ? hit.hue : factionHue(name);
}

export function collectFactions(
  listed: FactionOpt[] | undefined,
  outsiders: { faction?: string; labelIds?: string[] }[],
  labels?: { id: string; groupId: string; name: string; hue?: number }[],
): FactionOpt[] {
  const out: FactionOpt[] = [];
  const seen = new Set<string>();
  for (const f of listed ?? []) {
    const n = f.name.trim();
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push({ name: n, hue: f.hue });
  }
  for (const l of labels ?? []) {
    if (l.groupId === 'g-tag') continue;
    const n = l.name.trim();
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push({ name: n, hue: l.hue ?? factionHue(n) });
  }
  for (const o of outsiders) {
    const n = (o.faction ?? '').trim();
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push({ name: n, hue: factionHue(n) });
  }
  return out;
}

export function monogram(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

export function avatarUrl(slug: string, avatar?: string): string | null {
  if (!avatar) return null;
  if (avatar.startsWith('http://') || avatar.startsWith('https://') || avatar.startsWith('/')) {
    return avatar;
  }
  return `/api/avatar/${encodeURIComponent(slug)}`;
}

export function roman(n: number): string {
  return ['∅', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] ?? String(n);
}

/** Three-level pool. Rank 0 is empty. Rank 4 is the full pool with a star. */
export function foundationPool(rank: number): string {
  const n = Math.max(0, Math.min(4, Math.round(rank)));
  const star =
    '<svg class="found-pool__star" viewBox="0 0 12 12" aria-hidden="true"><polygon points="6,0.4 7.45,4.15 11.5,4.35 8.35,6.9 9.4,10.9 6,8.75 2.6,10.9 3.65,6.9 0.5,4.35 4.55,4.15" fill="currentColor"></polygon></svg>';
  return `<span class="found-pool" data-roman data-rank="${n}">${star}<span class="found-pool__level"></span><span class="found-pool__level"></span><span class="found-pool__level"></span></span>`;
}

export function harmPips(n: number, max = 3): boolean[] {
  return Array.from({ length: max }, (_, i) => i < Math.min(max, Math.max(0, n)));
}

export const WEIGHT_BAND: Record<1 | 2 | 3, string> = {
  1: 'Individual',
  2: 'Group',
  3: 'Pivotal',
};

export function rosterCaption(ch: CharacterRecord): { line: string; placeholder: boolean } {
  const npc = ch.kind === 'npc' || ch.kind === 'notable';
  const placeholder = Boolean(ch.creation?.placeholder);
  if (npc) return { line: placeholder ? 'NPC · placeholder' : 'NPC', placeholder };
  const handle = ch.player?.displayName?.trim();
  if (handle) return { line: `Main — ${handle}`, placeholder: false };
  return { line: 'Main — Unclaimed', placeholder: false };
}

export type HallView = {
  generatedAt: string;
  community: PublicSnapshot['community'];
  characters: CharacterRecord[];
};

export function hallViewFromSnapshot(snap: PublicSnapshot): HallView {
  return {
    generatedAt: snap.generatedAt,
    community: snap.community,
    characters: snap.characters,
  };
}

export function parseSnapshot(raw: string): PublicSnapshot | null {
  try {
    const snap = JSON.parse(raw) as PublicSnapshot;
    if (!snap?.community?.name || !Array.isArray(snap.characters)) return null;
    return snap;
  } catch {
    return null;
  }
}
