import {
  refreshCharacterDerived,
  FACTION_GROUP_ID,
  upsertFactionLabel,
  type CharacterRecord,
  type CommunityRecord,
  type CommunityStorePort,
  type FortuneKey,
  type FortuneMeta,
} from '@kodranni/store';

export type { FortuneKey };

function requireCharacter(store: CommunityStorePort, slug: string): CharacterRecord {
  const ch = store.getCharacterBySlug(slug);
  if (!ch) throw new Error(`unknown character slug: ${slug}`);
  if (ch.status === 'dead') throw new Error(`${ch.name} is dead`);
  return ch;
}

export interface ReclaimExertionCommand {
  characterSlug: string;
  /** Points to reclaim (default: fill to max). */
  points?: number;
  actor?: string;
  clientEventId?: string;
  note?: string;
}

export function reclaimExertion(
  store: CommunityStorePort,
  cmd: ReclaimExertionCommand,
): CharacterRecord {
  if (cmd.clientEventId && store.hasClientEvent(cmd.clientEventId)) {
    throw new Error(`duplicate clientEventId: ${cmd.clientEventId}`);
  }
  const ch = requireCharacter(store, cmd.characterSlug);
  refreshCharacterDerived(ch);
  const before = ch.exertion.current;
  const want = cmd.points ?? ch.exertion.max - before;
  if (want < 0) throw new Error('points must be ≥ 0');
  ch.exertion.current = Math.min(ch.exertion.max, before + want);
  refreshCharacterDerived(ch);
  store.putCharacter(ch);
  store.appendEvent({
    type: 'ResourceChanged',
    actor: cmd.actor,
    clientEventId: cmd.clientEventId,
    payload: {
      kind: 'exertion_reclaim',
      characterSlug: ch.slug,
      before,
      after: ch.exertion.current,
      note: cmd.note,
    },
  });
  return ch;
}

export interface HealHarmCommand {
  characterSlug: string;
  track: string;
  points: number;
  actor?: string;
  clientEventId?: string;
  note?: string;
}

export function healHarm(store: CommunityStorePort, cmd: HealHarmCommand): CharacterRecord {
  if (cmd.clientEventId && store.hasClientEvent(cmd.clientEventId)) {
    throw new Error(`duplicate clientEventId: ${cmd.clientEventId}`);
  }
  if (cmd.points <= 0 || !Number.isInteger(cmd.points)) {
    throw new Error('points must be a positive integer');
  }
  const ch = requireCharacter(store, cmd.characterSlug);
  const before = ch.harm[cmd.track] ?? 0;
  if (before <= 0) throw new Error(`no harm on track ${cmd.track}`);
  ch.harm[cmd.track] = Math.max(0, before - cmd.points);
  // Clear dying if no track at 3
  if (!Object.values(ch.harm).some((p) => p >= 3)) {
    ch.dying = false;
  }
  refreshCharacterDerived(ch);
  store.putCharacter(ch);
  store.appendEvent({
    type: 'ResourceChanged',
    actor: cmd.actor,
    clientEventId: cmd.clientEventId,
    payload: {
      kind: 'harm_heal',
      characterSlug: ch.slug,
      track: cmd.track,
      before,
      after: ch.harm[cmd.track],
      note: cmd.note,
    },
  });
  return ch;
}

export interface ShiftFortuneCommand {
  fortune: FortuneKey;
  /** Usually −1 or +1; result clamped 0–3. */
  delta: number;
  actor?: string;
  clientEventId?: string;
  note?: string;
  /** Default `'st'`. Founding uses setStartingFortunes, not this command. */
  source?: 'st' | 'pivotal';
}

const FORTUNE_KEYS: FortuneKey[] = [
  'vitality',
  'cohesion',
  'surplus',
  'standing',
  'tradition',
];

export function shiftFortune(
  store: CommunityStorePort,
  cmd: ShiftFortuneCommand,
): CommunityRecord {
  if (cmd.clientEventId && store.hasClientEvent(cmd.clientEventId)) {
    throw new Error(`duplicate clientEventId: ${cmd.clientEventId}`);
  }
  if (!Number.isInteger(cmd.delta) || cmd.delta === 0) {
    throw new Error('delta must be a non-zero integer');
  }
  const source = cmd.source ?? 'st';
  if (source !== 'st' && source !== 'pivotal') {
    throw new Error(`source must be 'st' or 'pivotal'`);
  }
  const community = store.getCommunity();
  const before = community.fortunes[cmd.fortune];
  if (before === undefined) throw new Error(`unknown fortune: ${cmd.fortune}`);
  const after = Math.max(0, Math.min(3, before + cmd.delta));
  community.fortunes[cmd.fortune] = after;
  const now = new Date().toISOString();
  const meta: FortuneMeta = { at: now, source };
  if (cmd.note) meta.note = cmd.note;
  community.fortuneMeta = { ...community.fortuneMeta, [cmd.fortune]: meta };
  store.putCommunity(community);
  store.appendEvent({
    type: 'ResourceChanged',
    actor: cmd.actor,
    clientEventId: cmd.clientEventId,
    payload: {
      kind: 'fortune_shift',
      fortune: cmd.fortune,
      before,
      after,
      source,
      note: cmd.note,
    },
  });
  return community;
}

export interface SetStartingFortunesCommand {
  fortunes: Record<FortuneKey, 0 | 1 | 2 | 3>;
  actor?: string;
  clientEventId?: string;
  note?: string;
}

function requireFortuneLevel(value: unknown, key: FortuneKey): 0 | 1 | 2 | 3 {
  if (value !== 0 && value !== 1 && value !== 2 && value !== 3) {
    throw new Error(`${key} must be an integer 0–3`);
  }
  return value;
}

export function fortuneLevels(raw: {
  vitality: number;
  cohesion: number;
  surplus: number;
  standing: number;
  tradition: number;
}): Record<FortuneKey, 0 | 1 | 2 | 3> {
  return {
    vitality: requireFortuneLevel(raw.vitality, 'vitality'),
    cohesion: requireFortuneLevel(raw.cohesion, 'cohesion'),
    surplus: requireFortuneLevel(raw.surplus, 'surplus'),
    standing: requireFortuneLevel(raw.standing, 'standing'),
    tradition: requireFortuneLevel(raw.tradition, 'tradition'),
  };
}

function parseFortuneMap(raw: Record<FortuneKey, 0 | 1 | 2 | 3>): Record<FortuneKey, 0 | 1 | 2 | 3> {
  const fortunes = {} as Record<FortuneKey, 0 | 1 | 2 | 3>;
  for (const key of FORTUNE_KEYS) {
    if (raw[key] === undefined) {
      throw new Error(`missing fortune: ${key}`);
    }
    fortunes[key] = requireFortuneLevel(raw[key], key);
  }
  return fortunes;
}

export function setStartingFortunes(
  store: CommunityStorePort,
  cmd: SetStartingFortunesCommand,
): CommunityRecord {
  if (cmd.clientEventId && store.hasClientEvent(cmd.clientEventId)) {
    throw new Error(`duplicate clientEventId: ${cmd.clientEventId}`);
  }
  const community = store.getCommunity();
  if (community.fortunesFoundedAt) {
    throw new Error('starting fortunes already founded');
  }
  const fortunes = parseFortuneMap(cmd.fortunes);
  const now = new Date().toISOString();
  community.fortunes = fortunes;
  community.fortunesFoundedAt = now;
  const fortuneMeta: NonNullable<CommunityRecord['fortuneMeta']> = {};
  for (const key of FORTUNE_KEYS) {
    fortuneMeta[key] = { at: now, source: 'founding' };
  }
  community.fortuneMeta = fortuneMeta;
  store.putCommunity(community);
  store.appendEvent({
    type: 'ResourceChanged',
    actor: cmd.actor,
    clientEventId: cmd.clientEventId,
    payload: {
      kind: 'fortunes_founded',
      fortunes,
      note: cmd.note,
    },
  });
  return community;
}

export interface SetFortunesCommand {
  fortunes: Record<FortuneKey, 0 | 1 | 2 | 3>;
  actor?: string;
  clientEventId?: string;
  note?: string;
}

/** Storyteller desk: overwrite all five after founding (source `'st'`). */
export function setFortunes(store: CommunityStorePort, cmd: SetFortunesCommand): CommunityRecord {
  if (cmd.clientEventId && store.hasClientEvent(cmd.clientEventId)) {
    throw new Error(`duplicate clientEventId: ${cmd.clientEventId}`);
  }
  const community = store.getCommunity();
  if (!community.fortunesFoundedAt) {
    return setStartingFortunes(store, cmd);
  }
  const fortunes = parseFortuneMap(cmd.fortunes);
  const now = new Date().toISOString();
  community.fortunes = fortunes;
  const fortuneMeta: NonNullable<CommunityRecord['fortuneMeta']> = {
    ...community.fortuneMeta,
  };
  for (const key of FORTUNE_KEYS) {
    fortuneMeta[key] = { at: now, source: 'st' };
    if (cmd.note) fortuneMeta[key]!.note = cmd.note;
  }
  community.fortuneMeta = fortuneMeta;
  store.putCommunity(community);
  store.appendEvent({
    type: 'ResourceChanged',
    actor: cmd.actor,
    clientEventId: cmd.clientEventId,
    payload: {
      kind: 'fortunes_set',
      fortunes,
      note: cmd.note,
    },
  });
  return community;
}

export interface AddHallOutsiderCommand {
  name: string;
  /** Faction name — upserts a faction label and attaches it. */
  faction?: string;
  labelIds?: string[];
  actor?: string;
}

export function addHallOutsider(
  store: CommunityStorePort,
  cmd: AddHallOutsiderCommand,
): CommunityRecord {
  const name = cmd.name.trim().slice(0, 80);
  if (!name) throw new Error('name required');
  const community = store.getCommunity();
  const exists = (community.outsiders ?? []).some(
    (o) => o.name.toLowerCase() === name.toLowerCase(),
  );
  if (exists) throw new Error('that outsider is already on the porch');
  const labelIds = [...(cmd.labelIds ?? [])];
  const faction = cmd.faction?.trim();
  if (faction) {
    const lab = upsertFactionLabel(community, faction);
    if (!labelIds.includes(lab.id)) labelIds.push(lab.id);
  }
  community.outsiders = [
    ...(community.outsiders ?? []),
    { name, labelIds: labelIds.length ? labelIds : undefined },
  ];
  store.putCommunity(community);
  store.appendEvent({
    type: 'ResourceChanged',
    actor: cmd.actor,
    payload: { kind: 'outsider_added', name, labelIds, faction },
  });
  return store.getCommunity();
}

export interface AddCommunityFactionCommand {
  name: string;
  hue: number;
  actor?: string;
}

export function addCommunityFaction(
  store: CommunityStorePort,
  cmd: AddCommunityFactionCommand,
): CommunityRecord {
  const name = cmd.name.trim().slice(0, 48);
  if (!name) throw new Error('faction name required');
  const hue = Number.isFinite(cmd.hue) ? ((cmd.hue % 360) + 360) % 360 : 0;
  const community = store.getCommunity();
  const existing = (community.labels ?? []).find(
    (l) => l.groupId === FACTION_GROUP_ID && l.name.toLowerCase() === name.toLowerCase(),
  );
  if (existing) throw new Error('faction already listed');
  upsertFactionLabel(community, name, hue);
  store.putCommunity(community);
  store.appendEvent({
    type: 'ResourceChanged',
    actor: cmd.actor,
    payload: { kind: 'faction_added', name, hue },
  });
  return store.getCommunity();
}

export interface SetSuppliesCommand {
  characterSlug: string;
  foodDays?: number;
  waterDays?: number;
  actor?: string;
  clientEventId?: string;
  note?: string;
}

export function setSupplies(
  store: CommunityStorePort,
  cmd: SetSuppliesCommand,
): CharacterRecord {
  if (cmd.clientEventId && store.hasClientEvent(cmd.clientEventId)) {
    throw new Error(`duplicate clientEventId: ${cmd.clientEventId}`);
  }
  const ch = requireCharacter(store, cmd.characterSlug);
  const before = {
    foodDays: ch.inventory.foodDays,
    waterDays: ch.inventory.waterDays,
  };
  if (cmd.foodDays != null) {
    if (cmd.foodDays < 0 || !Number.isInteger(cmd.foodDays)) {
      throw new Error('foodDays must be a non-negative integer');
    }
    ch.inventory.foodDays = cmd.foodDays;
  }
  if (cmd.waterDays != null) {
    if (cmd.waterDays < 0 || !Number.isInteger(cmd.waterDays)) {
      throw new Error('waterDays must be a non-negative integer');
    }
    ch.inventory.waterDays = cmd.waterDays;
  }
  store.putCharacter(ch);
  store.appendEvent({
    type: 'ResourceChanged',
    actor: cmd.actor,
    clientEventId: cmd.clientEventId,
    payload: {
      kind: 'supplies',
      characterSlug: ch.slug,
      before,
      after: {
        foodDays: ch.inventory.foodDays,
        waterDays: ch.inventory.waterDays,
      },
      note: cmd.note,
    },
  });
  return ch;
}

export interface InventoryItemCommand {
  characterSlug: string;
  name: string;
  note?: string;
  actor?: string;
  clientEventId?: string;
}

export function addInventoryItem(
  store: CommunityStorePort,
  cmd: InventoryItemCommand,
): CharacterRecord {
  if (cmd.clientEventId && store.hasClientEvent(cmd.clientEventId)) {
    throw new Error(`duplicate clientEventId: ${cmd.clientEventId}`);
  }
  const ch = requireCharacter(store, cmd.characterSlug);
  const name = cmd.name.trim();
  if (!name) throw new Error('item name required');
  ch.inventory.items.push({ name, note: cmd.note });
  store.putCharacter(ch);
  store.appendEvent({
    type: 'ResourceChanged',
    actor: cmd.actor,
    clientEventId: cmd.clientEventId,
    payload: {
      kind: 'inventory_add',
      characterSlug: ch.slug,
      name,
      note: cmd.note,
    },
  });
  return ch;
}

export function removeInventoryItem(
  store: CommunityStorePort,
  cmd: InventoryItemCommand,
): CharacterRecord {
  if (cmd.clientEventId && store.hasClientEvent(cmd.clientEventId)) {
    throw new Error(`duplicate clientEventId: ${cmd.clientEventId}`);
  }
  const ch = requireCharacter(store, cmd.characterSlug);
  const name = cmd.name.trim();
  const idx = ch.inventory.items.findIndex(
    (i) => i.name.toLowerCase() === name.toLowerCase(),
  );
  if (idx < 0) throw new Error(`item not found: ${name}`);
  const [removed] = ch.inventory.items.splice(idx, 1);
  store.putCharacter(ch);
  store.appendEvent({
    type: 'ResourceChanged',
    actor: cmd.actor,
    clientEventId: cmd.clientEventId,
    payload: {
      kind: 'inventory_remove',
      characterSlug: ch.slug,
      name: removed?.name,
    },
  });
  return ch;
}
